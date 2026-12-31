import test from 'node:test'
import assert from 'node:assert/strict'
import { Trial } from './simulation.ts'
import {
  bench,
  chest,
  smallTrees,
  stickTrees,
  mill,
  patches,
  wood,
  wrap,
} from '../src/game/yard.ts'
import { type Ingredient, type Bundle, type GearItem } from '../src/game/items.ts'
import {
  emergenceMs,
  emerging,
  millStock,
  contributing,
  stationSupplies,
} from '../src/game/machine.ts'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import { clear, free } from '../src/game/movement.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import { alongBole, trunkSize, logLength } from '../src/game/timber.ts'
import { tune } from '../src/game/rules.ts'

function bundle(t: Trial, ...items: Ingredient[]): Bundle {
  return { kind: 'bundle', id: ++t.s.serial, items }
}
function fullBelt(t: Trial) {
  const belt: GearItem[] = [
    { kind: 'saw', id: ++t.s.serial },
    { kind: 'scissors', id: ++t.s.serial },
    { kind: 'bow', id: ++t.s.serial },
  ]
  t.a.pack = [...belt]
  return belt
}

test('the mill charges the operator, then nearby bundles, then storage, leaving other materials in hand', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', mill, -0.75)
  t.by('b', mill, 0.75)
  a.hand = bundle(t, 'stone', 'wood', 'wood', 'berry')
  b.hand = bundle(t, 'wood', 'cone')
  const [first, second] = [a.hand.id, b.hand.id]
  s.stock.wood = 2
  assert.equal(millStock(s).wood, 5)
  t.ok('b', 'queue', { choice: 'train', qty: 2 })
  assert.deepEqual(b.hand, { id: second, kind: 'bundle', items: ['cone'] })
  assert.deepEqual(a.hand, { id: first, kind: 'bundle', items: ['stone', 'wood'] })
  assert.equal(s.stock.wood, 2)
  const available = millStock(s)
  t.advance(s.mill.running!.duration)
  assert.deepEqual(millStock(s), available)
  assert.equal(s.mill.running, null)
  assert.equal(s.mill.queue[0].qty, 1)
  s.stock.berry = 1
  t.step()
  assert.equal(s.stock.wood, 1)
  assert.equal(s.stock.berry, 0)
  assert.equal(s.mill.queue.length, 0)
  assert.deepEqual(a.hand.items, ['stone'])
})

test('a waiting job starts on arrival without E, never consumes remote, disconnected or downed hands', () => {
  const t = new Trial()
  const { s, b } = t
  t.by('a', mill)
  t.by('b', chest)
  b.hand = bundle(t, 'wood', 'wood')
  t.ok('a', 'queue', { choice: 'car' })
  assert.equal(s.mill.running, null)
  assert.equal(millStock(s).wood, 0)
  t.by('b', mill, 1.25)
  for (const bad of [{ connected: false }, { hp: 0 }, { on: 'a' }, { sled: 55 }]) {
    assert(!contributing(s, { ...b, ...bad }))
  }
  b.yaw += Math.PI
  assert.equal(millStock(s).wood, 2)
  t.step()
  assert.equal(b.hand, null)
  assert.equal(s.stock.wood, 0)
  assert.equal(t.s.mill.running?.kind, 'car')
  assert.equal(t.s.mill.queue.length, 0)
})

test('the very first visible conveyor frame permits exactly one claim and promotes the next paid job', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', mill, -0.65)
  t.by('b', mill, 0.65)
  a.hand = { id: ++s.serial, kind: 'saw' }
  const saw = a.hand
  s.stock.wood = 4
  t.ok('a', 'queue', { choice: 'car', qty: 2 })
  const first = s.mill.running!
  t.advance(first.duration - emergenceMs - 1)
  assert.equal(target(a, s)?.menu, 'mill')
  assert.equal(emerging(s), undefined)
  t.advance(1)
  assert.equal(emerging(s)?.id, first.id)
  assert.equal(target(a, s)?.label, 'Take Wooden car')
  assert.equal(target(b, s)?.label, 'Take Wooden car')
  t.send('a', 'e')
  t.send('b', 'e')
  assert.deepEqual(a.hand, { kind: 'car', id: first.id })
  assert.equal(b.hand, null)
  assert.equal(a.pack[0], saw)
  assert.equal(s.made, 1)
  const second = s.mill.running!
  assert.notEqual(second.id, first.id)
  assert.equal(second.finish, s.now + second.duration)
  assert.equal(s.stock.wood, 0)
  t.advance(emergenceMs)
  assert.equal(s.mill.output.length, 0)
  t.advance(second.finish - s.now)
  assert.equal(s.made, 2)
  assert.deepEqual(s.mill.output, [{ id: second.id, kind: 'car' }])
})

test('the chute stays FIFO throughout emergence, occupied hands cannot claim or accelerate it', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', mill, -0.7)
  t.by('b', mill, 0.7)
  s.stock.wood = 4
  t.ok('a', 'queue', { choice: 'car', qty: 2 })
  t.advance(s.mill.running!.duration)
  const paid = s.mill.running!
  const previous = s.mill.output[0]
  t.advance(paid.duration - emergenceMs)
  t.send('a', 'e')
  assert.equal(a.hand, previous)
  assert.equal(s.mill.running, paid)
  assert.equal(target(a, s)?.menu, 'mill')
  t.send('a', 'e', {}, a.yaw, 120)
  assert.equal(s.made, 1)
  t.send('b', 'e')
  assert.equal(b.hand?.id, paid.id)
  assert.equal(s.made, 2)
  assert.equal(s.mill.running, null)
})

test('the Workbench turns a complete hand bundle into an axe without a chest trip', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', bench)
  a.hand = bundle(t, 'stick', 'stone', 'stick')
  assert.equal(stationSupplies(s, 'bench').stock.stick, 2)
  assert.equal(millStock(s).stick, 0)
  t.ok('a', 'craft', { choice: 'axe' })
  assert.equal(t.a.hand?.kind, 'axe')
  assert.equal(s.dropped.length, 0)
  assert.equal(s.stock.stick + s.stock.stone, 0)
})

test('Workbench batches spend crafter, helpers and chest in order, keeping leftovers and dropping gear', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', bench, -0.75)
  t.by('b', bench, 0.75)
  a.hand = bundle(t, 'stick', 'stick', 'stick', 'stone')
  b.hand = bundle(t, 'stick', 'stick', 'berry')
  const helper = a.hand.id,
    crafter = b.hand.id
  Object.assign(s.stock, { stick: 4, stone: 2 })
  t.ok('b', 'craft', { choice: 'axe', qty: 2 })
  assert.deepEqual(b.hand, { kind: 'bundle', id: crafter, items: ['berry'] })
  assert.deepEqual(a.hand, { kind: 'bundle', id: helper, items: ['stick'] })
  assert.equal(s.stock.stick, 4)
  assert.equal(s.stock.stone, 1)
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['axe', 'axe'],
  )
})

test('a short Workbench batch spends nothing and cannot use a helper at the mill', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', bench)
  t.by('b', mill)
  a.hand = bundle(t, 'stick', 'stone')
  b.hand = bundle(t, 'stick')
  Object.assign(s.stock, { stick: 2, stone: 1 })
  const before = structuredClone([a.hand, b.hand, s.stock])
  assert.equal(t.send('a', 'craft', { choice: 'axe', qty: 2 }), 'Need 1 stick')
  assert.deepEqual([a.hand, b.hand, s.stock], before)
  assert.equal(s.dropped.length, 0)
  t.by('b', bench, 1)
  for (const bad of [{ connected: false }, { hp: 0 }, { on: 'a' }, { sled: 55 }])
    assert(!contributing(s, { ...b, ...bad }, 'bench'))
  t.ok('a', 'craft', { choice: 'axe', qty: 2 })
  assert.equal(t.a.hand?.kind, 'axe')
  assert.equal(b.hand, null)
  assert.equal(s.stock.stick + s.stock.stone, 0)
  assert.equal(s.dropped.length, 1)
})

test('crafting with occupied hands tosses distinct paid items from the bench, even with a full shelf', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', bench)
  s.shelf = Array.from({ length: tune.shelf }, () => ({ kind: 'car', id: ++s.serial }))
  const existing = (a.hand = bundle(t, 'ice'))
  s.stock.stick = 4
  s.stock.stone = 2
  t.ok('a', 'craft', { choice: 'axe', qty: 2 })
  assert.equal(a.hand, existing)
  assert.equal(s.shelf.length, tune.shelf)
  assert.equal(s.dropped.length, 2)
  assert.equal(s.stock.stick + s.stock.stone, 0)
  const [u, v] = s.dropped
  assert.notEqual(u.item.id, v.item.id)
  assert(dist(u, v) > 0.67)
  for (const drop of s.dropped) {
    assert.deepEqual(drop.from, bench)
    assert.equal(drop.at, s.now)
    assert.equal(drop.item.kind, 'axe')
    assert(free(drop, 0.42, s) && clear(a, drop, undefined, s))
    assert(dist(drop, a) <= tune.reach.drop)
  }
  t.ok('a', 'x')
  assert.notEqual(target(a, s)?.kind, 'drop')
  t.advance(tune.flight)
  t.ok('a', 'e', {}, bearing(a, u))
  assert.equal(t.a.hand?.kind, 'axe')
})

test('tools and weapons stow automatically for loot and harvesting, or land beside a full belt', () => {
  for (const full of [false, true]) {
    const t = new Trial()
    const { s, a } = t
    const belt = full ? fullBelt(t) : []
    t.by('a', wood)
    const bow = (a.hand = { kind: 'bow', id: ++s.serial })
    t.ok('a', 'e')
    assert.equal(t.a.hand?.kind, 'bundle')
    if (full) {
      assert.deepEqual(a.pack, belt)
      assert.equal(s.dropped[0].item, bow)
      assert(dist(a, s.dropped[0]) <= tune.reach.drop)
    } else assert.equal(a.pack[0], bow)
    t.by('a', chest)
    t.ok('a', 'e')
    t.by('a', { x: 0, z: 8 })
    const axe = (a.hand = { kind: 'axe', id: ++s.serial })
    const parcel = { kind: 'car', wrap: 'basic', id: ++s.serial } as const
    s.dropped.push({ item: parcel, x: 0, z: 8, from: { x: 0, z: 8 }, at: s.now })
    t.advance(tune.flight)
    t.ok('a', 'e')
    assert.equal(a.hand, parcel)
    assert(!s.dropped.some((d) => d.item === parcel))
    if (full) {
      assert.deepEqual(a.pack, belt)
      assert.equal(s.dropped.at(-1)?.item, axe)
    } else assert.equal(a.pack[1], axe)
  }
})

test('stale pickups and missed snatches never release tools, successful ones preserve all serials', () => {
  const t = new Trial()
  const { s, a, b } = t
  fullBelt(t)
  t.by('a', chest)
  const tool = (a.hand = { kind: 'axe', id: ++s.serial })
  t.send('a', 'take', { id: 124 })
  t.send('a', 'snatch')
  assert.equal(a.hand, tool)
  assert.equal(s.dropped.length, 0)
  const saw = { kind: 'saw', id: ++s.serial } as const
  s.shelf.push(saw)
  t.ok('a', 'take', { id: saw.id })
  assert.equal(a.hand, saw)
  assert.equal(a.useCue, 'handle')
  assert.equal(s.dropped[0].item, tool)
  t.by('a', { x: 0, z: 4 })
  t.by('b', a, 0, -1.4)
  const cone = (b.hand = bundle(t, 'cone'))
  t.ok('a', 'snatch')
  assert.equal(b.hand, null)
  assert.equal(a.hand, cone)
  assert.equal(a.useCue, null)
  assert.equal(s.dropped[1].item, saw)
})

test('a full belt cannot obstruct a valid chop, a barrel pickup or parcel collection', () => {
  const t = new Trial()
  const { s, a } = t
  fullBelt(t)
  const oak = patches.find((q) => q.tool === 'axe')!
  t.by('a', oak)
  const axe = (a.hand = { kind: 'axe', id: ++s.serial })
  t.ok('a', 'click', { choice: oak.id })
  assert.equal(a.hand, axe)
  assert.equal(s.dropped.length, 1)
  assert.equal(s.dropped[0].source, oak.id)
  t.ok('a', 'e', {}, a.yaw, tune.flight)
  assert.equal(t.a.hand?.kind, 'bundle')
  assert.equal(s.dropped[0].item, axe)
  t.ok('a', 'x')
  const barrel = s.barrels[0]
  t.by('a', barrel)
  const cane = (a.hand = { kind: 'cane', id: ++s.serial })
  t.ok('a', 'e')
  assert.equal(barrel.carrier, a.id)
  assert.equal(s.dropped.at(-1)?.item, cane)
  t.ok('a', 'x')
  t.by('a', wrap)
  const blade = (a.hand = { kind: 'sword', id: ++s.serial })
  const toy = { kind: 'car', id: ++s.serial, wrap: 'basic' } as const
  s.fold = { toy, owner: 'b', wrap: 'basic', finish: s.now, duration: tune.fold }
  t.ok('a', 'e')
  assert.equal(a.hand, toy)
  assert.equal(a.useCue, 'wrap')
  assert.equal(s.dropped.at(-1)?.item, blade)
})

test('a simultaneous axe strike leaves the other player’s wisp cue intact', () => {
  const t = new Trial()
  const { s, a, b } = t
  const wisp = patches.find((q) => q.item === 'wisp')!
  const oak = patches.find((q) => q.tool === 'axe')!
  s.patches[wisp.id] = 1
  t.by('a', wisp, 0, 0)
  t.by('b', oak)
  b.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'e')
  t.ok('b', 'click', { choice: oak.id }, b.yaw, 0)
  assert.equal(b.chopAt, a.useAt)
  assert.equal(b.useCue, null)
  assert.equal(a.useCue, 'wisp')
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(a.useCue, 'handle')
})

test('every small tree yields four loose sticks and no timber, even with a teammate collecting', () => {
  assert(stickTrees.size > 300)
  for (const site of stickTrees.values()) {
    const t = new Trial()
    const { s, a } = t
    const axe = (a.hand = { kind: 'axe', id: ++s.serial })
    let found = false
    for (let i = 0; i < 24; i++) {
      const angle = (i * Math.PI) / 12
      t.by('a', site, 2 * Math.sin(angle), 2 * Math.cos(angle))
      if (free(a, tune.radius, s) && target(a, s)?.patch === site) {
        found = true
        break
      }
    }
    assert(found, site.id)
    t.ok('a', 'e')
    assert.equal(s.dropped.length, 0)
    const cut = () => t.ok('a', 'click', { choice: site.id }, a.yaw, tune.chopDelay)
    const laden = patches.filter((p) => p.trunk?.id === site.id)
    const clusterSize = laden.reduce((n, p) => n + p.capacity, 0)
    const sticks = () => s.dropped.filter((d) => d.source === site.id)
    assert.equal(s.patches[site.id], undefined)
    for (let i = 1; i <= 4; i++) {
      if (i === 2 && smallTrees.has(site.id)) {
        const tree = s.timber[site.id]
        assert.equal(tree.notch, bearing(site, a))
        const moved = [0.5, -0.5, 0.375, -0.375, 0.75, -0.75, 1, 0.32, -0.32].some((side) => {
          const v = forward(tree.notch + side * Math.PI)
          t.by('a', site, 1.6 * v.x, 1.6 * v.z)
          return free(a, tune.radius, s) && toolSite(a, target(a, s)) === site.id
        })
        assert(moved, 'side approach ' + site.id)
        cut()
        const fall = tree.fall!
        assert.equal(fall.yaw, tree.notch)
        assert.equal(s.patches[site.id], 3)
        assert.equal(s.dropped.length, 1)
        t.advance(fall.end - s.now)
        assert(fall.settled)
        for (const branch of laden) {
          const pieces = s.dropped.filter((d) => d.source === branch.id)
          assert.equal(pieces.length, branch.capacity)
          for (const d of pieces)
            assert(d.item.kind === 'bundle' && d.item.items[0] === branch.item)
        }
        assert.equal(a.hp, 100, site.id)
        const aim = alongBole(fall.rest, fall.yaw, 0.5 * logLength(1, trunkSize(site.id)))
        let reached = false
        for (let j = 0; j < 24; j++) {
          const side = forward(fall.yaw + Math.PI * (0.5 + j / 12))
          t.by('a', aim, 1.5 * side.x, 1.5 * side.z)
          if (free(a, tune.radius, s) && toolSite(a, target(a, s)) === site.id) {
            reached = true
            break
          }
        }
        assert(reached, 'reachable log ' + site.id)
      }
      cut()
      if (!smallTrees.has(site.id)) assert(!s.timber[site.id])
      assert.equal(s.patches[site.id], 4 - i, site.id)
      assert.equal(sticks().length, i)
      assert.equal(s.dropped.length, i + (i > 1 ? clusterSize : 0))
      assert.equal(a.hand, axe)
    }
    cut()
    assert(!s.timber[site.id])
    assert.equal(sticks().length, 4)
    for (const d of sticks()) {
      assert(d.item.kind === 'bundle')
      assert.deepEqual(d.item.items, ['stick'])
    }
    for (let i = 0; i < 4; i++) {
      // Face the stick when cones or icicles have landed among the cuttings.
      t.by('b', sticks()[0], 0, clusterSize ? 0.4 : 0)
      t.ok('b', 'e')
    }
    assert.equal(s.dropped.length, clusterSize)
    assert(t.b.hand?.kind === 'bundle')
    assert.deepEqual(t.b.hand.items, ['stick', 'stick', 'stick', 'stick'])
    if (site.id === 'tree') {
      a.hand = { kind: 'car', id: ++s.serial, wrap: 'basic' }
      t.ok('a', 'e')
      assert.equal(s.delivered, 1)
    }
  }
})
