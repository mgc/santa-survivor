import assert from 'node:assert/strict'
import test from 'node:test'
import { carriedRadio, radioRange, radioReceiver } from '../src/client/radio.ts'
import { names, preview } from '../src/client/signs.ts'
import { voiceDistance, voiceRange } from '../src/client/spatial.ts'
import { bedside } from '../src/game/interior.ts'
import { canStow, isToy, itemName, type Toy } from '../src/game/items.ts'
import { demand, goods, unmade, wispNeed } from '../src/game/orders.ts'
import { budget, offer, stockYard } from '../src/game/planner.ts'
import { recipes } from '../src/game/recipes.ts'
import { builtIn } from '../src/game/tuning.ts'
import { newWorld } from '../src/game/world.ts'
import { bench, bowMat, mill, split, tree, wrap } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const kind = 'walkieTalkie'

test('each Walkie Talkie spends 4 ore, 4 sticks and 1 wisp and keeps its tag through delivery', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', mill)
  s.owned.push('pickaxe', 'mechanical')
  assert.match(t.send('a', 'queue', { choice: kind })!, /Design not learned/)
  s.owned.push('electronic')
  s.orders = [{ day: s.day, kind, done: 0, qty: 2 }]
  assert.equal(names(s.orders), '2 walkie talkies')
  assert.equal(wispNeed(s), 2)
  assert.deepEqual(recipes[kind].inputs, { ore: 4, stick: 4, wisp: 1 })
  assert.equal(recipes[kind].tool, 'wand')
  Object.assign(s.stock, { ore: 8, stick: 3 })
  t.ok('a', 'queue', { choice: kind, qty: 2 })
  assert.equal(s.mill.running, null)
  assert.equal(s.stock.ore, 8)
  s.stock.stick++
  t.step()
  assert.equal(s.mill.running, null)
  assert.equal(s.stock.stick, 4)
  assert.equal(s.stock.ore, 8)
  s.stock.wisp++
  t.step()
  assert.equal(s.stock.ore, 4)
  assert.equal(s.stock.stick, 0)
  assert.equal(s.stock.wisp, 0)
  assert.equal(wispNeed(s), 1)
  assert.equal(unmade(s)[kind], 1)
  t.advance(recipes[kind].duration)
  assert.equal(s.mill.running, null)
  s.stock.wisp++
  const helper = t.by('b', mill, 1)
  helper.hand = { id: ++s.serial, kind: 'bundle', items: ['stick', 'stick', 'stick', 'stick'] }
  t.step()
  assert.equal(helper.hand, null)
  t.advance(recipes[kind].duration)
  assert.equal(s.stock.ore + s.stock.stick + s.stock.wisp, 0)
  assert.equal(wispNeed(s), 0)
  assert.equal(s.mill.output.length, 2)
  assert.equal(unmade(s)[kind], 0)
  const ids = s.mill.output.map((toy) => toy.id)
  assert.notEqual(ids[0], ids[1])
  for (const id of ids) {
    t.by('a', mill)
    t.ok('a', 'e')
    assert.equal(carriedRadio(a), id)
    assert.equal(itemName(a.hand!), 'Walkie Talkie')
    t.ok('a', 'equip', { qty: 3 })
    assert.equal(a.hand, null)
    assert.equal(a.pack[2]?.id, id)
    assert(isToy(a.pack[2]))
    assert.equal(carriedRadio(a), id)
    assert.equal(unmade(s)[kind], 0)
    assert.equal(wispNeed(s), 0)
    t.ok('a', 'equip', { qty: 3 })
    t.by('a', wrap)
    t.ok('a', 'e')
    assert.equal(carriedRadio(a), undefined)
    t.game.advance(s.fold!.finish)
    const toy = t.a.hand
    assert(isToy(toy))
    assert.deepEqual(toy, { id, kind, wrap: 'basic' })
    assert.equal(carriedRadio(a), undefined)
    assert.equal(canStow(toy), false)
    assert.match(t.send('a', 'equip', { qty: 3 })!, /belt slot/)
    assert.match(preview(s, toy), /Walkie Talkie \+2/)
    t.by('a', tree)
    t.ok('a', 'e')
  }
  assert.deepEqual(
    s.parked.map((toy) => toy.id),
    ids,
  )
  assert.equal(s.orders[0].done, 2)
  t.bell()
  assert.equal(s.tally?.giftBonus, 4)
  assert.equal(s.tally?.extra, 0)
})

test('the bow mat and belt both count toward a radio order, and delivery bonuses stack', () => {
  const t = new Trial()
  const { s, a } = t
  s.owned.push('mechanical', 'electronic', 'fancy', 'ribbon')
  s.orders = [{ day: s.day, kind, done: 0, qty: 2 }]
  const parcel: Toy = { id: ++s.serial, kind, wrap: 'fancy' }
  const radio = { id: ++s.serial, kind } as const
  a.hand = parcel
  a.pack[0] = radio
  t.by('a', bowMat)
  t.ok('a', 'e')
  assert.equal(s.tying?.toy, parcel)
  assert.equal(wispNeed(s), 0)
  t.game.advance(s.tying!.finish)
  t.ok('a', 'e')
  assert.equal(carriedRadio(a), radio.id)
  assert.equal(canStow(parcel), false)
  assert.match(preview(s, parcel), /Walkie Talkie \+2 · Fancy \+2/)
  t.by('a', tree)
  t.ok('a', 'e')
  t.bell()
  assert.equal(s.tally?.giftBonus, 2)
  assert.equal(s.tally?.fancy, 2)
})

test('radio and console jobs share wisps and account for custom costs and dusk cycles', () => {
  const { s } = new Trial()
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  s.orders = [
    { day: 1, kind, qty: 2, done: 0 },
    { day: 1, kind: 'console', qty: 2, done: 1 },
  ]
  Object.assign(s.stock, { ore: 10, stick: 8, wisp: 2 })
  assert.equal(wispNeed(s), 3)
  const before = budget(s, [])
  assert.equal(before.wisp, 1)
  assert(before.ok)
  const rules = { ...builtIn['easy-5'], walkieTalkie_wisp: 2, walkieTalkie_seconds: 24 }
  s.tuning = { active: { 'easy-5': rules }, proposed: {} }
  assert.equal(wispNeed(s), 5)
  assert.equal(budget(s, []).wisp, 3)
  s.stock.wisp = 4
  assert.equal(budget(s, []).duskMs, before.duskMs + 17_000)
  assert(budget(s, []).problems.includes('Dusk window'))
})

test('a second pickup stows a radio like an axe, or drops it if the belt is full', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', mill)
  const radio = { kind, id: ++s.serial } as const
  const axe = { kind: 'axe', id: ++s.serial } as const
  a.hand = radio
  a.pack[1] = axe
  s.mill.output.push({ kind: 'train', id: ++s.serial })
  t.ok('a', 'e')
  assert.equal(a.hand?.kind, 'train')
  assert.equal(a.pack[0]?.id, radio.id)
  assert.equal(carriedRadio(a), radio.id)
  assert.match(t.send('a', 'equip', { qty: 1 })!, /belt slot/)
  t.ok('a', 'x')
  t.ok('a', 'equip', { qty: 1 })
  t.ok('a', 'equip', { qty: 2 })
  assert.deepEqual(a.hand, axe)
  assert.deepEqual(a.pack[1], radio)
  t.ok('a', 'equip', { qty: 2 })
  a.pack[0] = { kind: 'pickaxe', id: ++s.serial }
  a.pack[2] = { kind: 'scissors', id: ++s.serial }
  s.mill.output.push({ kind: 'car', id: ++s.serial })
  t.ok('a', 'e')
  assert.equal(carriedRadio(a), undefined)
  assert.equal(s.dropped.filter((d) => d.item.id === radio.id).length, 1)
  assert.equal(goods(s).filter((toy) => toy.id === radio.id).length, 1)
})

test('belt radios keep a live serial through swaps and reach nearby listeners on a fresh peer', () => {
  const t = new Trial(3)
  const { s, a, b } = t
  t.by('a', split)
  t.by('b', bench)
  t.by('c', bench, 1)
  const id = ++s.serial
  a.hand = { id, kind }
  a.pack[2] = { id: ++s.serial, kind }
  b.hand = { id: ++s.serial, kind }
  const view = replica(t.game)
  t.ok('a', 'equip', { qty: 3 })
  t.ok('b', 'equip', { qty: 1 })
  assert.equal(carriedRadio(a), a.hand?.id)
  assert.equal(carriedRadio(a, id), id)
  for (const world of [s, view.sync(), view.join()]) {
    const { a, b, c } = world.players
    assert.equal(radioReceiver(world, a, b, id), b)
    assert.equal(radioReceiver(world, a, c, id), b)
    assert.equal(goods(world).length, 3)
  }
  t.ok('a', 'equip', { qty: 3 })
  t.ok('a', 'x')
  assert(carriedRadio(a))
  assert.equal(radioReceiver(s, a, b, id), undefined)
})

test('Santa sometimes asks for a feasible set of radios late in either calendar', () => {
  for (const days of [5, 12] as const) {
    for (const crew of [2, 6, 10]) {
      const s = newWorld(0, 'easy', days)
      stockYard(s, crew)
      s.patches.wood = s.patches.berry = 0
      s.owned.push('pickaxe', 'mechanical')
      s.day = days
      s.stock.ore = 2
      s.stock.wisp = 2
      // Compare recipes at the same target size.
      const draw = (roll: number) => offer(s, () => roll, crew, 0)
      assert.equal(demand(draw(0.5))[kind], 0)
      s.owned.push('electronic')
      const first = days === 5 ? 4 : 7
      for (s.day = 1; s.day < first; s.day++) assert.equal(demand(draw(0.5))[kind], 0)
      s.stock.wisp = days === 5 ? 0 : 1
      assert.equal(demand(draw(0.5))[kind], 0)
      s.stock.wisp++
      const basic = draw(0.9)
      const mixed = draw(0.5)
      const amount = demand(mixed)[kind]
      assert.equal(demand(basic)[kind], 0)
      assert.equal(amount, 2)
      assert.equal(mixed.filter((o) => o.kind === kind).length, 1)
      assert.equal(
        mixed.reduce((n, o) => n + o.qty, 0),
        basic.reduce((n, o) => n + o.qty, 0),
      )
      assert(budget(s, mixed, crew).ok)
      if (days === 5 && crew === 6) {
        s.stock.wisp = 4
        s.stock.ore = 4
        assert.equal(demand(draw(0.5))[kind], 3)
        s.stock.ore = 8
        assert.equal(demand(draw(0.5))[kind], 4)
      }
    }
  }
})

test('12 Days reserves the daily robot and console before offering a pair of radios', () => {
  const s = newWorld(0, 'easy', 12)
  stockYard(s, 6)
  s.day = 12
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  Object.assign(s.stock, { ore: 24, wood: 24, berry: 12, stick: 16, cone: 6, wisp: 2 })
  s.tuning = { active: { 'easy-12': { ...builtIn['easy-12'], limit12: 10 } }, proposed: {} }
  const draw = () => offer(s, () => 0.5, 6)
  const before = draw()
  assert.equal(demand(before)[kind], 0)
  s.stock.wisp++
  const after = draw()
  const due = demand(after)
  assert.equal(due[kind], 2)
  assert.equal(due.console, 1)
  assert(due.robot >= 1)
  assert.equal(new Set(after.map((o) => o.kind)).size, after.length)
  assert.equal(
    after.reduce((total, o) => total + o.qty, 0),
    before.reduce((total, o) => total + o.qty, 0),
  )
  assert(budget(s, after, 6).ok)
})

test('a radio pair must fit alongside debt, and a single stored radio cannot trigger a singleton fallback', () => {
  const s = newWorld()
  s.day = 5
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  s.orders = [{ day: 4, kind, qty: 2, done: 1 }]
  Object.assign(s.stock, { ore: 50, wood: 50, berry: 50, wisp: 10, stick: 11 })
  const draw = () => demand(offer(s, () => 0.5, 2))[kind]
  assert.equal(draw(), 0)
  s.stock.stick++
  assert.equal(draw(), 2)
  s.stock.ore = 11
  assert.equal(draw(), 0)
  const empty = newWorld()
  empty.day = 5
  empty.owned.push('pickaxe', 'mechanical', 'electronic')
  empty.shelf.push({ id: ++empty.serial, kind })
  assert.equal(demand(offer(empty, () => 0.5, 2))[kind], 0)
})

test('a keyed radio reaches another carrier across the valley or cabin door and nearby bystanders only', () => {
  const t = new Trial(3)
  const { s, a, b } = t
  const c = s.players.c
  const corner = { x: 52, z: 16 }
  t.by('a', { x: -60, z: -90 }, 0, 0)
  t.by('b', corner, 0, 0)
  t.by('c', corner, 1, 0)
  assert(voiceDistance(a, b) > voiceRange)
  const tx: Toy = { id: ++s.serial, kind }
  const rx: Toy = { id: ++s.serial, kind }
  a.hand = tx
  const receive = () => radioReceiver(s, a, b, tx.id)
  assert.equal(receive(), undefined)
  b.hand = rx
  assert.equal(receive(), b)
  assert.equal(radioReceiver(s, a, b), undefined)
  assert.equal(radioReceiver(s, a, b, tx.id + 1), undefined)
  assert.equal(radioReceiver(s, a, a, tx.id), undefined)
  t.by('b', bedside, 0, 0)
  assert.equal(receive(), b)
  b.hand = null
  c.hand = rx
  assert.equal(receive(), undefined)
  t.by('c', bedside, radioRange - 0.1, 0)
  assert.equal(receive(), c)
  c.x += 0.2
  assert.equal(receive(), undefined)
  c.x -= 1
  c.connected = false
  assert.equal(receive(), undefined)
  c.connected = true
  tx.wrap = 'fancy'
  assert.equal(receive(), undefined)
  delete tx.wrap
  a.hp = 0
  assert.equal(receive(), undefined)
  a.hp = 100
  s.phase = 'tally'
  assert.equal(receive(), undefined)
})

test('the closest loose receiver plays once, including a dropped radio, sled cargo and the chute', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', split)
  t.by('b', mill, 0, 2)
  const id = ++s.serial
  a.hand = { id, kind }
  const receive = () => radioReceiver(s, a, b, id)
  const toy: Toy = { id: ++s.serial, kind }
  s.shelf.push(toy)
  assert.equal(receive(), undefined)
  s.shelf.pop()
  s.mill.output.push(toy)
  assert.equal(receive(), mill)
  s.sleds.push({
    id: ++s.serial,
    x: b.x + 1,
    z: b.z,
    cargo: [{ id: ++s.serial, kind }],
    yaw: 0,
    vx: 0,
    vz: 0,
    riders: [],
    pusher: '',
  })
  assert.equal(receive(), s.sleds[0])
  const dropped: Toy = { id: ++s.serial, kind }
  s.dropped.push({ item: dropped, x: b.x, z: b.z, at: s.now, from: mill })
  assert.equal(receive(), s.dropped[0])
  dropped.wrap = 'bag'
  assert.equal(receive(), s.sleds[0])
  s.sleds.length = s.mill.output.length = 0
  assert.equal(receive(), undefined)
  b.hand = { id: ++s.serial, kind, wrap: 'basic' }
  assert.equal(receive(), undefined)
})
