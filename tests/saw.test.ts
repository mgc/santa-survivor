import { iceSeeds } from './ice-seeds.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MotionStream } from '../src/coop/motion.ts'
import { fits } from '../src/game/carry.ts'
import {
  carriedSaw,
  liftWindow,
  newSaw,
  offset,
  sawSlots,
  station,
  type Mount,
  type Saw,
} from '../src/game/cannon-body.ts'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import { ice } from '../src/game/ice.ts'
import { canChop, chopTimber, touches } from '../src/game/felling.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import { craft, queue } from '../src/game/machine.ts'
import { tune } from '../src/game/rules.ts'
import { requestSaw, sawDelay, sawWindow, sawWork } from '../src/game/saw.ts'
import { elevation, limits, pond } from '../src/game/terrain.ts'
import {
  alongBole,
  fell,
  timberPose,
  timberSites,
  timberTarget,
  trunkSize,
} from '../src/game/timber.ts'
import {
  bench,
  mill,
  patches,
  redwoods,
  smallTrees,
  stickTrees,
  type Patch,
} from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

// Leave space beside the fallen redwoods to pick up the saw.
trialMap(5)

const oak = timberSites[0]
const beside = (p: Patch) => ({ x: p.x, z: p.z + (p.radius ?? 0.68) + 0.34, yaw: 0 })

function setUp(t: Trial, at: Mount) {
  const saw = newSaw(++t.s.serial, at)
  t.s.saws[saw.id] = saw
  positions(t, saw)
  return saw
}

function positions(t: Trial, saw: Saw) {
  for (const [i, slot] of sawSlots.entries()) t.by(t.ids[i], station(saw.motion, slot), 0, 0)
}

function lift(t: Trial, saw: Saw) {
  t.ok('a', 'e')
  t.ok('b', 'e')
  assert.deepEqual([saw.grips.a?.slot, saw.grips.b?.slot], sawSlots)
  assert.equal(saw.liftedAt, t.s.now)
}

function pair(t: Trial, delay: number = sawDelay) {
  t.advance(delay)
  const key = carriedSaw(t.s, 'a')?.stroke?.direction === 'sawLeft' ? 'sawRight' : 'sawLeft'
  t.ok('a', key, {}, 0, 0)
  t.ok('b', key, {}, 0, 0)
}

function walk(t: Trial, ticks: number, a: number, b = a) {
  for (let i = 0; i < ticks; i++) {
    for (const [id, yaw] of [
      ['a', a],
      ['b', b],
    ] as const)
      t.game.input(id, { round: t.s.round, seq: ++t.sequence, ...forward(yaw), yaw }, t.s.now)
    t.step()
  }
}

test('the Workbench spends the existing recipe and sets each saw down with two reachable ends', () => {
  const t = new Trial()
  const { s } = t
  t.by('a', bench)
  s.stock.wood = 1
  s.stock.stone = 4
  assert.equal(t.send('a', 'craft', { choice: 'saw' }), 'Design not learned')
  s.owned.push('saw')
  assert.match(t.send('a', 'craft', { choice: 'saw', qty: 2 })!, /Need/)
  assert.deepEqual(s.saws, {})
  t.a.hand = { kind: 'bundle', items: ['wood'], id: ++s.serial }
  t.ok('a', 'craft', { choice: 'saw', qty: 2 })
  assert.equal(t.a.hand, null)
  assert.equal(s.stock.wood + s.stock.stone, 0)
  const tools = Object.values(s.saws)
  assert.equal(tools.length, 2)
  assert.ok(dist(tools[0].motion, tools[1].motion) > 1.5)
  assert.ok(!s.dropped.some((d) => d.item.kind === 'saw'))
  for (const saw of tools) {
    positions(t, saw)
    assert.equal(target(t.a, s)?.saw, saw)
    assert.equal(target(t.b, s)?.saw, saw)
    lift(t, saw)
    t.ok('a', 'x')
    assert.deepEqual(saw.grips, {})
  }
})

test('simultaneous saw and present orders leave both crews free to lift and steer', () => {
  for (const first of ['saw', 'bigPresent'] as const) {
    const t = new Trial(4)
    const { s } = t
    s.owned.push('bigPresent', 'saw')
    Object.assign(s.stock, { wood: 1, stone: 2, stick: 8 })
    const second = first === 'saw' ? 'bigPresent' : 'saw'
    for (const [id, kind] of [
      ['b', first],
      ['c', second],
    ] as const) {
      const p = t.settings(id, 'bench')
      assert.equal(craft(s, p, kind, 1, 'bench', false), undefined)
    }
    assert.equal(s.stock.wood, 1)
    t.step()
    const saw = Object.values(s.saws)[0]
    const box = Object.values(s.presents)[0]
    assert.equal(s.stock.wood + s.stock.stone + s.stock.stick, 0)
    positions(t, saw)
    lift(t, saw)
    for (const [id, slot] of [
      ['c', 1],
      ['d', 4],
    ] as const) {
      const p = t.by(id, station(box.motion, slot), 0, 0)
      t.ok(id, 'e', {}, bearing(p, box.motion))
    }
    assert.notEqual(box.liftedAt, null)
    assert.equal(saw.revision, box.revision)
    // Matching revisions alone must not let a late pull steer the wrong load.
    const stream = new MotionStream()
    const packet = { type: 'motion' as const, round: s.round, tick: 1 }
    const pull = { revision: saw.revision, x: 1, z: 0 }
    stream.receive(t.game, { ...packet, id: 'b', pull: { ...pull, present: box.id } }, 'a')
    stream.receive(t.game, { ...packet, id: 'd', pull: { ...pull, saw: saw.id } }, 'a')
    for (const id of ['b', 'd']) assert.equal(t.game.pads.get(id)!.x, 0)
    stream.receive(t.game, { ...packet, tick: 2, id: 'b', pull: { ...pull, saw: saw.id } }, 'a')
    assert.equal(t.game.pads.get('b')!.x, 1)
    t.ok('b', 'x')
    assert.equal(saw.liftedAt, null)
    assert.notEqual(box.liftedAt, null)
  }
})

test('one elf cannot lift, even with a Bearrito. The second needs free hands and the opposite handle', () => {
  const t = new Trial(3)
  const saw = setUp(t, beside(oak))
  t.a.strongUntil = t.s.now + 4000
  t.ok('a', 'e')
  t.ok('a', 'sawLeft')
  assert.equal(saw.liftedAt, null)
  assert.equal(saw.waiting, null)
  t.by('c', t.a, 0, 0)
  assert.equal(t.send('c', 'e'), 'Take the other handle')
  t.b.hand = { kind: 'bundle', items: ['wood'], id: ++t.s.serial }
  assert.match(t.send('b', 'e')!, /Empty your hands/)
  t.advance(1200)
  assert.equal(saw.landing?.cause, 'light')
  assert.deepEqual(saw.grips, {})
  t.b.hand = null
  lift(t, saw)
  assert.equal(target(t.s.players.c, t.s)?.saw, undefined)
  t.send('c', 'e')
  t.ok('a', 'jump')
  t.ok('a', 'lift')
  t.ok('a', 'equip', { qty: 1 })
  assert.equal(t.a.vy, 0)
  assert.deepEqual(Object.keys(saw.grips), ['a', 'b'])
  t.ok('b', 'e')
  assert.deepEqual(saw.grips, {})
})

test('the one-second lift window uses the partner’s press time, even on a late tick', () => {
  for (const delay of [liftWindow, liftWindow + 1]) {
    const t = new Trial()
    const saw = setUp(t, beside(oak))
    t.ok('a', 'e')
    t.advance(delay)
    requestSaw(t.s, saw, t.b, 'grab', false)
    t.advance(150)
    assert.equal(saw.liftedAt !== null, delay === liftWindow)
    if (delay > liftWindow) assert.deepEqual(Object.keys(saw.grips), ['b'])
  }
})

test('matching taps count at 360 ms and miss at 361 ms, ignoring repeats and stale targets', () => {
  assert.equal(sawWindow, 360)
  const t = new Trial()
  const saw = setUp(t, beside(oak))
  lift(t, saw)
  const { s } = t
  assert.equal(sawWork(s, saw)?.site, oak.id)
  t.send('a', 'sawLeft', { id: saw.id + 1 })
  t.send('a', 'sawLeft', { choice: 'wood1' })
  assert.ok(!saw.waiting?.site)
  t.send('a', 'sawLeft')
  const at = s.now
  t.ok('a', 'sawLeft', {}, 0, sawWindow - 1)
  assert.equal(saw.waiting?.at, at)
  t.advance(at + sawWindow + 1 - s.now)
  t.send('b', 'sawLeft')
  assert.equal(saw.waiting?.by, 'b')
  assert.equal(s.timber[oak.id], undefined)
  t.ok('a', 'sawLeft', {}, 0, sawWindow)
  assert.equal(saw.stroke?.count, 1)
  assert.ok(s.timber[oak.id] && !s.timber[oak.id].fall)
  assert.equal(s.patches[oak.id], oak.capacity - 1)
  assert.equal(s.dropped.filter((d) => d.source === oak.id).length, 1)
  pair(t, sawDelay - 1)
  assert.equal(saw.stroke?.count, 1)
  pair(t, 1)
  assert.equal(saw.stroke?.count, 2)
  assert.equal(s.patches[oak.id], oak.capacity - 1)
  const fall = s.timber[oak.id].fall!
  assert.ok(fall && !fall.settled)
  assert.equal(sawWork(s, saw), undefined)
  pair(t)
  assert.equal(saw.stroke?.count, 2)
  t.advance(fall.end - s.now)
  assert.ok(fall.settled)
  assert.equal(sawWork(s, saw)?.kind, 'log')
  pair(t)
  assert.equal(s.patches[oak.id], oak.capacity - 2)
  assert.equal(s.dropped.filter((d) => d.source === oak.id).length, 2)
})

test('both elves choose the same side and reverse only after success, regardless of camera yaw', () => {
  const t = new Trial()
  const saw = setUp(t, beside(redwoods[0]))
  lift(t, saw)
  t.send('a', 'click')
  t.send('b', 'click')
  assert.equal(saw.waiting, null)
  t.send('a', 'sawLeft')
  t.send('b', 'sawRight')
  assert.equal(saw.waiting, null)
  assert.equal(t.s.timber[redwoods[0].id], undefined)

  t.send('b', 'sawRight', {}, Math.PI)
  t.send('a', 'sawRight')
  assert.equal(saw.stroke?.direction, 'sawRight')
  const first = saw.stroke
  const blade = { ...saw.motion }
  t.advance(sawDelay)
  t.send('b', 'sawRight')
  t.send('a', 'sawRight')
  t.send('a', 'sawLeft')
  t.send('b', 'sawRight')
  assert.equal(saw.stroke, first)
  assert.deepEqual(saw.motion, blade)
  assert.equal(t.s.timber[redwoods[0].id].strokes, 1)
  t.send('a', 'sawLeft')
  t.send('b', 'sawLeft', {}, Math.PI, sawWindow)
  assert.equal(saw.stroke?.direction, 'sawLeft')
  assert.equal(t.s.timber[redwoods[0].id].strokes, 2)
})

test('out-of-order taps use the press times and a late miss cannot displace a newer tap', () => {
  const t = new Trial()
  const saw = setUp(t, beside(oak))
  lift(t, saw)
  t.advance(450)
  const at = t.s.now
  requestSaw(t.s, saw, t.a, 'sawLeft', true, oak.id, at)
  requestSaw(t.s, saw, t.b, 'sawLeft', true, oak.id, at - sawWindow - 1)
  assert.equal(saw.waiting?.at, at)
  t.advance(300)
  requestSaw(t.s, saw, t.b, 'sawLeft', true, oak.id, at - sawWindow)
  assert.equal(saw.stroke?.pairedAt, at)
  assert.equal(saw.stroke?.at, at + 300)
  pair(t, sawDelay - 300)
  assert.ok(t.s.timber[oak.id].fall)
})

test('the blade and both sets of boots fit at every tree the axe can reach', () => {
  const { s } = new Trial()
  for (const tree of [...timberSites, ...stickTrees.values()]) {
    let found = false
    // Try the same 32 headings around each trunk, allowing for the
    // fence, the boundary, other trunks and the size of this tree.
    for (let i = 0; i < 32 && !found; i++) {
      const yaw = (i * Math.PI) / 16
      const pos = offset({ ...tree, yaw }, 0, -(tree.radius ?? 0.68) - 0.38)
      const saw = newSaw(++s.serial, { ...pos, yaw })
      saw.grips = { a: { slot: 1, at: s.now }, b: { slot: 4, at: s.now } }
      saw.liftedAt = s.now
      found = fits(s, saw, saw.motion) && sawWork(s, saw)?.site === tree.id
    }
    assert.ok(found, tree.id)
  }
})

test('an axe and a saw share the notch and harvest on large and small trees', () => {
  for (const tree of [oak, smallTrees.get('forest12')!]) {
    const t = new Trial(3)
    const { s } = t
    const saw = setUp(t, beside(tree))
    const helper = t.by('c', tree, 0, -1.65)
    helper.hand = { kind: 'axe', id: ++s.serial }
    t.ok('c', 'click', { choice: tree.id })
    assert.ok(s.timber[tree.id] && !s.timber[tree.id].fall)
    t.by('c', tree, 4, 0) // step out of the path of the falling trunk
    lift(t, saw)
    assert.equal(sawWork(s, saw)?.site, tree.id)
    pair(t)
    const fall = s.timber[tree.id].fall!
    assert.equal(fall.yaw, s.timber[tree.id].notch)
    assert.equal(s.patches[tree.id], tree.capacity - 1)
    assert.equal(s.dropped.filter((d) => d.source === tree.id).length, 1)
    t.advance(fall.end - s.now)
    assert.ok(fall.settled)
    const log = alongBole(fall.rest, fall.yaw, 2.1)
    t.by('c', log, 1.5, 0)
    t.ok('c', 'click', { choice: tree.id })
    assert.equal(s.patches[tree.id], tree.capacity - 2)
  }
})

test('three redwoods take ten paired strokes, then yield four oak harvests each', () => {
  assert.equal(redwoods.length, 3)
  assert.deepEqual(
    patches.filter((p) => p.tool === 'saw'),
    redwoods,
  )
  for (const tree of redwoods) {
    const t = new Trial(3)
    const { s } = t
    const remote = replica(t.game)
    const { id } = tree
    assert.equal(tree.capacity, oak.capacity * 4)
    assert.ok(trunkSize(id).radius > trunkSize(oak.id).radius)
    const helper = t.by('c', tree, 0, -1.85)
    helper.hand = { kind: 'axe', id: ++s.serial }
    assert.match(target(helper, s)?.blocked ?? '', /two-handled saw/)
    assert.equal(toolSite(helper, target(helper, s)), undefined)
    t.send('c', 'click', { choice: id })
    chopTimber(s, helper, tree, false) // even a queued guest axe stroke is rejected
    t.advance(sawDelay)
    assert.equal(Object.hasOwn(s.timber, id), false)
    assert.equal(s.patches[id], 64)
    t.by('c', bench)
    const saw = setUp(t, beside(tree))
    lift(t, saw)
    assert.equal(sawWork(s, saw)?.site, id)
    t.ok('a', 'sawLeft')
    t.ok('b', 'sawLeft', {}, 0, sawWindow + 1)
    assert.equal(Object.hasOwn(s.timber, id), false)
    let last = saw.motion.z
    for (let i = 1; i <= 10; i++) {
      pair(t)
      assert.equal(s.timber[id].strokes, i)
      assert.equal(saw.stroke?.count, i)
      assert.ok(saw.motion.z < last)
      last = saw.motion.z
      if (i === 10) break
      assert.ok(Math.abs(last - tree.z - tree.radius * (1 - i / 5)) < 0.001)
      assert.equal(s.patches[id], 64)
      assert.equal(s.dropped.length, 0)
      assert.equal(s.timber[id].fall, undefined)
      assert.equal(sawWork(s, saw)?.site, id)
      if (i === 5) {
        walk(t, 5, Math.PI / 2)
        assert.equal(saw.motion.z, last)
        assert.equal(saw.motion.x, tree.x)
        remote.sync()
        const late = remote.join()
        assert.deepEqual(late.timber[id], s.timber[id])
        assert.equal(dist(late.saws[saw.id].motion, tree), 0)
      }
    }
    const fall = s.timber[id].fall!
    assert.ok(fall && !fall.settled)
    assert.ok(fits(s, saw, saw.motion))
    assert.equal(remote.sync().patches[id], 60)
    assert.deepEqual([s.stats.a.wood, s.stats.b.wood, s.stats.c.wood], [4, 4, 0])
    assert.equal(timberTarget(s, tree, helper), undefined)
    t.advance(fall.end - s.now)
    assert.deepEqual(fall.hits, [])
    t.ok('b', 'x')
    const log = alongBole(fall.rest, fall.yaw, 1)
    t.by('c', log, 1.8, 0)
    const site = timberTarget(s, tree, helper)!
    assert.equal(canChop(helper, site, s), true)
    assert.equal(toolSite(helper, target(helper, s)), id)
    t.ok('c', 'click', { choice: id })
    assert.equal(s.patches[id], 56)
    assert.equal(helper.hand?.kind, 'axe')
    t.advance(tune.chopDelay)
    // A guest can keep chopping with loose blocks under the crosshair.
    assert.equal(toolSite(helper, target(helper, s)), id)
    chopTimber(s, helper, site, false)
    t.step()
    assert.equal(remote.sync().patches[id], 52)
    assert.equal(remote.join().stats.c.wood, 8)
    const buck = setUp(t, { x: log.x + 1.38, z: log.z, yaw: -Math.PI / 2 })
    lift(t, buck)
    for (let left = 52; left > 0; left -= 4) {
      assert.equal(sawWork(s, buck)?.site, 'log-' + fall.id)
      // One guest request arrives as the final section is being sawn.
      if (left === 4) {
        t.advance(sawDelay)
        t.ok('a', 'sawLeft', { choice: 'log-' + fall.id }, 0, 0)
        chopTimber(s, helper, site, false)
        t.ok('b', 'sawLeft', { choice: 'log-' + fall.id }, 0, 0)
        t.step()
      } else pair(t)
      assert.equal(s.patches[id], left - 4)
    }
    pair(t)
    remote.sync()
    for (const world of [s, remote.join()]) {
      assert.equal(world.patches[id], 0)
      const pieces = world.dropped.filter((d) => d.source === id)
      assert.equal(pieces.length, 64)
      assert.equal(new Set(pieces.map((d) => d.item.id)).size, 64)
      assert.ok(pieces.every((d) => d.item.kind === 'bundle' && d.item.items.join() === 'wood'))
    }
  }
})

test('an axe can finish a whole redwood log alone, only after it has settled', () => {
  const t = new Trial(3)
  const { s } = t
  const tree = redwoods[0]
  const saw = setUp(t, beside(tree))
  lift(t, saw)
  for (let i = 0; i < 9; i++) pair(t)
  const p = t.by('c', tree, 0, -1.8)
  p.hand = { kind: 'axe', id: ++s.serial }
  chopTimber(s, p, tree, false)
  t.step()
  assert.equal(s.timber[tree.id].strokes, 9)
  assert.equal(s.patches[tree.id], 64)
  t.by('c', bench)
  pair(t)
  const fall = s.timber[tree.id].fall!
  t.ok('a', 'x')
  const butt = alongBole(fall.rest, fall.yaw, 1)
  t.by('c', butt, 1.8, 0)
  assert.equal(toolSite(p, target(p, s)), undefined)
  chopTimber(s, p, tree, true)
  assert.equal(s.patches[tree.id], 60)
  t.advance(fall.end - s.now)
  for (let left = 60; left > 0; left -= 4) {
    assert.equal(toolSite(p, target(p, s)), tree.id)
    t.ok('c', 'click', { choice: tree.id }, p.yaw, tune.chopDelay)
    assert.equal(s.patches[tree.id], left - 4)
  }
  assert.equal(toolSite(p, target(p, s)), undefined)
  assert.equal(s.dropped.filter((d) => d.source === tree.id).length, 64)
})

test('a redwood keeps its cut across early and late releases, even with a second saw nearby', () => {
  const tree = redwoods[0]
  const t = new Trial(4)
  const { s } = t
  const saw = setUp(t, beside(tree))
  lift(t, saw)
  const other = newSaw(++s.serial, { ...beside(tree), z: tree.z - 1.4 })
  s.saws[other.id] = other
  for (const [i, key] of ['c', 'd'].entries()) {
    t.by(key, station(other.motion, sawSlots[i]), 0, 0)
    t.ok(key, 'e')
  }
  assert.equal(sawWork(s, other)?.site, tree.id)
  for (let i = 1; i <= 9; i++) {
    pair(t)
    assert.equal(s.timber[tree.id].strokes, i)
    assert.notEqual(sawWork(s, other)?.site, tree.id)
    if (i !== 3 && i !== 8) continue
    t.ok('b', 'x')
    assert.ok(fits(s, saw, saw.motion))
    assert.ok(dist(tree, saw.motion) > tree.radius)
    assert.equal(sawWork(s, other)?.site, tree.id)
    lift(t, saw)
  }
  t.game.disconnect('a', s.now)
  assert.equal(saw.liftedAt, null)
  assert.equal(sawWork(s, other)?.site, tree.id)
  t.ok('c', 'sawRight')
  t.ok('d', 'sawRight', {}, 0, 0)
  assert.equal(s.timber[tree.id].strokes, 10)
  assert.ok(s.timber[tree.id].fall)
})

test('a redwood falling near the valley edge lands in bounds and clears both handles', () => {
  for (const tree of redwoods) {
    for (let i = 0; i < 72; i++) {
      const notch = (i * Math.PI) / 36
      const f = fell(tree, { at: 0, notch }, i, 0)
      const tip = alongBole(f.rest, f.yaw, trunkSize(tree.id).length)
      assert.ok(tip.x < limits.right && tip.z > limits.north)
      const exit = { ...offset({ ...tree, yaw: notch }, 0, -tree.radius - 0.28), yaw: notch }
      for (const slot of sawSlots) {
        const p = station(exit, slot)
        const y = elevation(p.x, p.z)
        for (let at = f.at; at < f.impact + 450; at += 45) {
          assert.ok(!touches(timberPose(tree, f, at), f, p.x, y, p.z))
        }
      }
    }
  }
})

test('the Christmas and mistletoe trees yield sticks without losing their trunks', () => {
  for (const { id } of stickTrees.values()) {
    if (smallTrees.has(id)) continue
    const t = new Trial()
    const tree = stickTrees.get(id)!
    const saw = setUp(t, beside(tree))
    lift(t, saw)
    assert.equal(sawWork(t.s, saw)?.kind, 'trim')
    for (let i = 0; i <= tree.capacity; i++) pair(t)
    assert.equal(t.s.patches[id], 0)
    assert.equal(t.s.dropped.filter((d) => d.source === id).length, tree.capacity)
    assert.equal(sawWork(t.s, saw), undefined)
    assert.equal(t.s.timber[id], undefined)
  }
})

test('the tool can still speed up wooden toys with a matched pair at the mill', () => {
  const t = new Trial()
  const { s } = t
  s.stock.wood = 2
  queue(s, 'car')
  const job = s.mill.running!
  const finish = job.finish
  const saw = setUp(t, { x: mill.x, z: mill.z + 1.8, yaw: 0 })
  lift(t, saw)
  assert.equal(sawWork(s, saw)?.kind, 'mill')
  pair(t)
  assert.equal(job.finish, finish - 2 * tune.clickGain)
})

test('leaving the tree cancels a pending tap. Opposing pulls drop the saw like the cannon', () => {
  const t = new Trial()
  const saw = setUp(t, beside(oak))
  lift(t, saw)
  t.ok('a', 'sawLeft')
  assert.ok(saw.waiting)
  walk(t, 15, Math.PI)
  assert.equal(saw.waiting, null)
  assert.equal(sawWork(t.s, saw), undefined)
  walk(t, 42, Math.PI / 2, -Math.PI / 2)
  assert.equal(saw.landing?.cause, 'split')
  assert.deepEqual(saw.grips, {})
  assert.equal(saw.liftedAt, null)
})

test('snowshoes give a saw crew extra strides before the pond breaks under one handle', () => {
  const t = new Trial()
  for (const p of [t.a, t.b]) p.footwear = { kind: 'shoes', id: ++t.s.serial }
  const saw = setUp(t, { x: pond.x, z: pond.z + 4, yaw: 0 })
  lift(t, saw)
  t.step()
  for (const pull of Object.values(saw.motion.pulls)) pull.iceSeed = iceSeeds.protected
  let mostSteps = 0
  for (let i = 0; i < 120 && saw.liftedAt !== null; i++) {
    walk(t, 1, 0)
    mostSteps = Math.max(mostSteps, t.a.iceSteps, t.b.iceSteps)
  }
  assert.ok(mostSteps > ice.steps && mostSteps < 6)
  assert.equal(saw.landing?.cause, 'ice')
  assert.equal([t.a, t.b].filter((p) => p.slip?.water).length, 1)
  assert.deepEqual(saw.grips, {})
})

test('a spill on the ice drops both handles and reaches the other replica exactly once', () => {
  const t = new Trial()
  const saw = setUp(t, { x: 15, z: 2.5, yaw: -Math.PI / 2 })
  const remote = replica(t.game)
  lift(t, saw)
  remote.sync()
  for (let i = 0; i < 80 && saw.liftedAt !== null; i++) walk(t, 1, -Math.PI / 2)
  assert.equal(saw.landing?.cause, 'ice')
  const copy = remote.sync()
  for (const id of t.ids) {
    assert.ok(t.s.players[id].slip)
    assert.deepEqual(copy.players[id].slip, t.s.players[id].slip)
  }
  copy.players.a.slip = null
  t.s.stock.wood++
  assert.equal(remote.sync().players.a.slip, null)
  assert.equal(remote.join().players.b.slip, null)
})

test('disconnection, knockout or the bell frees both carriers and cancels all pending work', () => {
  for (const why of ['disconnect', 'knockout', 'bell']) {
    const t = new Trial(3)
    const saw = setUp(t, beside(oak))
    lift(t, saw)
    t.ok('a', 'sawLeft')
    if (why === 'disconnect') t.game.disconnect('b', t.s.now)
    if (why === 'knockout') {
      t.b.hp = 0
      t.step()
    }
    if (why === 'bell') t.bell()
    assert.deepEqual(saw.grips, {})
    assert.equal(saw.waiting, null)
    assert.equal(saw.liftedAt, null)
    assert.equal(t.s.timber[oak.id], undefined)
    assert.deepEqual(t.s.saws[saw.id].motion, saw.motion)
  }
})

test('delayed partner requests are judged by press time and cannot cross a landing or a shift', () => {
  const t = new Trial()
  const { s } = t
  const saw = setUp(t, beside(oak))
  requestSaw(s, saw, t.b, 'grab', false)
  t.ok('a', 'e')
  assert.ok(saw.liftedAt !== null)
  t.send('a', 'sawLeft')
  t.advance(sawWindow - 1)
  requestSaw(s, saw, t.b, 'sawLeft', false)
  const early = saw.requests.b
  t.advance(200)
  assert.equal(saw.stroke?.count, 1)
  t.ok('a', 'x')
  s.dropped = []
  lift(t, saw)
  t.advance(sawDelay)
  t.send('a', 'sawLeft')
  saw.requests.b = { ...early, at: s.now }
  t.advance(0)
  saw.requests.b = { ...early, at: s.now, revision: saw.revision, round: s.round - 1 }
  t.advance(0)
  assert.ok(!s.timber[oak.id].fall)
  assert.equal(saw.stroke, null)
})

test('the moving saw writes no per-tick history. Dropping saves its position for both peers and a late join', () => {
  const t = new Trial()
  const saw = setUp(t, { x: -6.5, z: 12, yaw: 0 })
  const remote = replica(t.game)
  lift(t, saw)
  remote.sync()
  const before = remote.commits
  for (let i = 0; i < 40; i++) {
    walk(t, 1, 0)
    remote.sync()
  }
  assert.equal(remote.commits, before)
  assert.ok(dist(saw.motion, saw.parked) > 3)
  t.ok('b', 'x')
  const parked = remote.sync().saws[saw.id]
  assert.deepEqual(parked.parked, saw.parked)
  assert.deepEqual(remote.join().saws[saw.id], parked)
})
