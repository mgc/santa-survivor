import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt, strike } from '../src/game/damage.ts'
import { swings } from '../src/game/duel.ts'
import { cycle, foldTime, kitchenSupplies } from '../src/game/machine.ts'
import { Trial } from './simulation.ts'
import { replica } from './replica.ts'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import {
  indoors,
  bedStep,
  exitMat,
  doorstep,
  porchDoor,
  porchBell,
  bellCooldown,
  entry,
} from '../src/game/interior.ts'
import { clear, free, speed, walk } from '../src/game/movement.ts'
import { target, stationAt, placement } from '../src/game/interaction.ts'
import { tune } from '../src/game/rules.ts'
import { berry, chest, mill, wrap, snackbar, snowPile, patches } from '../src/game/yard.ts'
import { capacity, type Elf } from '../src/game/player.ts'
import { Prediction } from '../src/client/prediction.ts'
import { crownFor } from '../src/game/world.ts'

function approach(t: Trial, p: Elf) {
  Object.assign(p, doorstep, { face: 0, yaw: 0 })
  assert.equal(target(p, t.s)?.label, 'Enter cabin')
  t.ok(p.id, 'e')
  assert(indoors(p))
}
function move(t: Trial, p: Elf, x: number, z: number, steps = 40) {
  for (let i = 0; i < steps; i++) walk(p, { x, z, yaw: 0 }, 1 / tune.hz, [], t.s)
}
test('turn at the right stair to ring the bell without entering or eating', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', porchBell, -1.1, 1.4)
  t.by('b', porchBell, 0, 1.6)
  a.hand = { kind: 'popsicle', id: ++s.serial }
  const snack = a.hand
  const other = replica(t.game)
  a.yaw = bearing(a, porchDoor)
  assert.equal(target(a, s)?.kind, 'door')
  a.yaw = bearing(a, porchBell)
  assert.equal(target(a, s)?.kind, 'bell')
  t.ok('a', 'e')
  const strike = s.now
  assert(!indoors(a))
  assert.equal(a.hand, snack)
  assert.equal(other.sync().cabinBellAt, strike)
  b.yaw = bearing(b, porchBell)
  assert.equal(t.send('b', 'e'), 'Bell ringing')
  assert.equal(s.cabinBellAt, strike)
  t.advance(bellCooldown)
  t.ok('b', 'e', {}, bearing(b, porchBell))
  assert(s.cabinBellAt > strike)
  assert.equal(other.sync().cabinBellAt, s.now)
})

test('the yard bell still works in a siege, only within reach on the front of the cabin', () => {
  const t = new Trial()
  t.siege()
  const { a, s } = t
  for (const dz of [-1.25, 3.2]) {
    t.by('a', porchBell, 0, dz)
    a.yaw = bearing(a, porchBell)
    assert.notEqual(target(a, s)?.kind, 'bell')
  }
  t.by('a', porchBell, 0, 1.7)
  a.yaw = Math.PI
  assert.notEqual(target(a, s)?.kind, 'bell')
  t.ok('a', 'e', {}, 0)
  assert.equal(s.cabinBellAt, s.now)
})

function walkOut(t: Trial, p: Elf) {
  assert(indoors(p))
  for (let i = 0; indoors(p) && i < 4 * tune.hz; i++) {
    t.game.input(p.id, { x: 0, z: 1, yaw: 0, round: t.s.round, seq: ++t.sequence }, t.s.now)
    t.step()
  }
  assert(!indoors(p))
}

test('the wreath door leads to a bounded, shared room and the rug leads back outside', () => {
  const t = new Trial(6)
  const players = Object.values(t.s.players)
  for (const p of players) {
    approach(t, p)
    assert(!target(p, t.s))
    assert(free(p, tune.radius, t.s))
    assert(!clear(p, doorstep, undefined, t.s))
    for (const q of players) if (q !== p) assert(dist(p, q) > 0.7)
  }
  const { a, s } = t
  move(t, a, 0, -1, 80)
  assert.equal(stationAt(a, s), undefined)
  assert.equal(target(a, s), undefined, 'the recorder is crafted at the Workbench')
  assert.match(t.send('a', 'craft', { choice: 'popsicle' })!, /Move closer/)
  for (const side of [-1, 1]) {
    move(t, a, side, 0)
    assert(free(a, tune.radius - 0.001, s))
    assert(indoors(a))
    assert.equal(target(a, s)?.kind, side < 0 ? 'bed' : undefined)
  }
  walkOut(t, a)
  assert(free(a, tune.radius, s))
  assert.equal(target(a, s)?.kind, 'door')
  assert(indoors(t.b))
})
test('aim selects the Snack bar or wrapping table and each draws on its own nearby helpers', () => {
  const t = new Trial()
  const { a, b, s } = t
  s.owned.push('ribbon')
  assert(!free(snackbar, tune.radius, s))
  t.by('a', snackbar, 0, 1.35)
  assert(free(a, tune.radius, s))
  assert.equal(target(a, s)?.label, 'Snack bar')
  t.by('b', wrap)
  b.hand = { kind: 'bundle', id: ++s.serial, items: ['ice'] }
  s.stock.berry = 1
  assert.match(t.send('a', 'craft', { choice: 'popsicle' })!, /icicle/)
  assert.deepEqual(b.hand.items, ['ice'])
  assert.equal(s.stock.berry, 1)
  t.by('a', wrap, (snackbar.x - wrap.x) / 2, 1.75)
  assert.equal(stationAt(a, s), 'wrap')
  a.yaw = bearing(a, snackbar)
  assert.equal(stationAt(a, s), 'kitchen')
  t.by('a', snackbar, 0, tune.reach.kitchen + 0.1)
  assert.equal(stationAt(a, s), undefined)
  assert.match(t.send('a', 'craft', { choice: 'popsicle' })!, /Move closer/)
  spawnEnemy(s, 'wolf', { x: 0, z: 8 })
  t.bell()
  assert.equal(s.phase, 'clearing')
  t.by('a', snackbar)
  t.by('b', snackbar, -1)
  t.ok('a', 'craft', { choice: 'popsicle' })
  assert.equal(a.hand?.kind, 'popsicle')
  assert.equal(b.hand, null)
})

test('gathered ingredients turn into one transferable serial, from counter to belt, rug, chest and hand', () => {
  const t = new Trial()
  const { s, a, b } = t
  const icicle = patches.find((p) => p.item === 'ice' && s.patches[p.id])!
  for (const site of [berry, icicle]) {
    t.by('a', site)
    t.ok('a', 'e')
  }
  assert.equal(a.hand?.kind, 'bundle')
  assert.deepEqual(a.hand.items, ['berry', 'ice'])
  t.by('a', snackbar)
  t.ok('a', 'craft', { choice: 'popsicle' })
  const pop = s.players.a.hand
  assert.equal(pop?.kind, 'popsicle')
  assert.equal(target(a, s)?.kind, 'eat')
  t.ok('a', 'equip', { qty: 2 })
  assert.equal(a.pack[1], pop)
  t.ok('a', 'equip', { qty: 2 })
  approach(t, a)
  move(t, a, 0, 1)
  t.ok('a', 'x')
  assert.equal(s.dropped[0].item, pop)
  t.advance(tune.flight)
  assert.equal(target(a, s)?.kind, 'drop')
  t.ok('a', 'e')
  assert.equal(a.hand, pop)
  walkOut(t, a)
  t.by('a', chest)
  assert.equal(target(a, s)?.kind, 'chest')
  t.ok('a', 'e')
  assert.equal(s.shelf[0], pop)
  assert.equal(a.swiftUntil, 0)
  t.by('b', chest)
  t.ok('b', 'take', { id: pop.id })
  assert.equal(b.hand, pop)
  assert.equal(s.shelf.length, 0)
  assert.match(t.send('a', 'take', { id: pop.id })!, /taken/)
})
test('the Snack bar spends local bundles before shared stock and keeps other ingredients and extra servings', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', snackbar, -0.6)
  t.by('b', snackbar, 0.6)
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['berry', 'ice', 'berry'] }
  b.hand = { kind: 'bundle', id: ++s.serial, items: ['ice', 'wood'] }
  s.stock.berry = 3
  const stock = { ...s.stock }
  const batch = { choice: 'popsicle', qty: 3 }
  assert.match(t.send('a', 'craft', batch)!, /1 icicle/)
  assert.deepEqual(s.stock, stock)
  assert.equal(a.hand.items.length, 3)
  assert.equal(b.hand.items.length, 2)
  for (const qty of [-1, 0, 1.5, tune.queue + 1]) t.send('a', 'craft', { choice: 'popsicle', qty })
  assert.equal(s.dropped.length, 0)
  s.stock.ice = 1
  t.ok('a', 'craft', batch)
  assert.deepEqual(b.hand.items, ['wood'])
  assert.equal(s.stock.berry, 2)
  assert.equal(s.stock.ice, 0)
  assert.equal(s.dropped.length, 2)
  assert.equal(new Set([a.hand.id, ...s.dropped.map((d) => d.item.id)]).size, 3)
  for (const d of s.dropped) {
    assert(!indoors(d))
    assert.deepEqual(d.from, snackbar)
    assert.equal(d.item.kind, 'popsicle')
    assert(free(d, 0.14, s))
    assert(clear(d, a, undefined, s))
  }
  const serials = s.dropped.map((d) => d.item.id)
  t.next()
  assert(!indoors(t.a))
  assert.deepEqual(
    s.dropped.filter((d) => !indoors(d)).map((d) => d.item.id),
    serials,
  )
  assert.equal(t.a.hand?.kind, 'popsicle')
})
test('Hand Jam costs one wisp and one berry, heals half a bar and grants no invulnerability', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', snackbar)
  const recipe = { choice: 'handJam' }
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['wisp'] }
  assert.match(t.send('a', 'craft', recipe)!, /1 berry/)
  assert.deepEqual(a.hand.items, ['wisp'])
  s.stock.berry = 2
  assert.match(t.send('a', 'craft', { ...recipe, qty: 2 })!, /1 wisp/)
  assert.equal(s.stock.berry, 2)
  t.ok('a', 'craft', recipe)
  assert.equal(s.stock.berry, 1)
  const jam = s.players.a.hand
  assert.equal(jam?.kind, 'handJam')
  assert.equal(target(a, s)?.blocked, 'Health full')
  assert.equal(t.send('a', 'e'), 'Health full')
  assert.equal(a.hand, jam)
  assert(hurt(s, a, 80))
  assert.equal(target(a, s)?.label, 'Eat hand jam')
  t.ok('a', 'e')
  assert.equal(a.hp, 70)
  assert.equal(b.hp, 100)
  assert.equal(a.hand, null)
  assert.equal(a.useCue, 'bite')
  assert.equal(a.jamAt, s.now)
  assert.equal(a.swiftUntil + a.strongUntil + a.quickUntil, 0)
  assert(hurt(s, a, 5))
  assert.equal(a.hp, 65)
  s.stock.wisp = 1
  t.ok('a', 'craft', recipe)
  assert.equal(s.stock.wisp + s.stock.berry, 0)
  t.ok('a', 'e')
  assert.equal(a.hp, 100)
  assert.equal(a.hand, null)
})
test('E gives Hand Jam to the injured elf in the sights, including across a room sync', () => {
  const t = new Trial(3)
  const { a, b, s } = t
  t.by('a', { x: 0, z: 10 }, 0, 0)
  t.by('b', a, 0, -1.94).hp = 25
  t.by('c', a, 0.48, -1.1).hp = 79
  a.hand = { id: ++s.serial, kind: 'handJam' }
  const peer = replica(t.game)
  a.yaw = 0
  assert.equal(target(a, s)?.label, 'Heal Blue')
  t.ok('a', 'e', { id: a.hand.id, choice: b.id })
  for (const view of [s, peer.sync(), peer.join()]) {
    assert.equal(view.players.a.hand, null)
    assert.equal(view.players.a.hp, 100)
    assert.equal(view.players.a.jamAt, 0)
    assert.equal(view.players.b.hp, 75)
    assert.equal(view.players.b.jamAt, s.now)
    assert.equal(view.players.c.hp, 79)
  }
  assert(hurt(s, b, 5))
  a.hand = { id: ++s.serial, kind: 'handJam' }
  t.ok('a', 'e', {}, bearing(a, s.players.c))
  assert.equal(s.players.c.hp, 100)
  assert.equal(b.hp, 70)
})

test('a stale jam target, obstruction, or rescue never wastes a serving', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', { x: 0, z: 10 }, 0, 0)
  t.by('b', a, 0, -1.75).hp = 20
  a.hp = 40
  a.yaw = 0
  const jam = { id: ++s.serial, kind: 'handJam' as const }
  a.hand = jam
  const request = { id: jam.id, choice: b.id }
  assert.equal(target(a, s)?.elf, b)
  t.ok('a', 'e', request, Math.PI)
  assert.equal(target(a, s)?.kind, 'eat')
  t.by('b', a, 0, -2.8)
  t.ok('a', 'e', request, 0)
  t.by('b', a, 0, -1.75)
  s.defenses.push({
    id: ++s.serial,
    kind: 'barricade',
    x: a.x,
    z: a.z - 1,
    yaw: 0,
    hp: 180,
    fireAt: 0,
    hitAt: 0,
  })
  t.ok('a', 'e', request)
  s.defenses.length = 0
  b.hp = 100
  t.ok('a', 'e', request)
  b.hp = 0
  assert.equal(target(a, s)?.kind, 'revive')
  t.holdE(a.id)
  assert.equal(b.hp, 50)
  assert.equal(a.hp, 40)
  assert.equal(a.hand, jam)
  t.ok('a', 'e', { id: jam.id, choice: a.id }, Math.PI)
  assert.equal(a.hp, 90)
  assert.equal(a.hand, null)
})

test('with the fixed cabin camera the jam follows the last walking direction', () => {
  const t = new Trial()
  const { a, b, s } = t
  approach(t, a)
  t.by('b', a, 1.2, 0).hp = 35
  a.hand = { id: ++s.serial, kind: 'handJam' }
  a.face = Math.PI / 2
  assert.equal(target(a, s)?.elf, b)
  t.ok('a', 'e')
  assert.equal(b.hp, 85)
})

test('a popsicle increases walking speed by 60% for 30 seconds, refreshing instead of stacking', () => {
  const t = new Trial()
  const { a, b, s } = t
  s.owned.push('walk')
  for (const elf of [a, b]) elf.footwear = { kind: 'shoes', id: ++s.serial }
  const base = speed(a, s)
  const eat = () => {
    a.hand = { kind: 'popsicle', id: ++s.serial }
    t.ok('a', 'e')
    assert.equal(a.hand, null)
    assert.equal(a.swiftUntil, s.now + 30000)
    assert(Math.abs(speed(a, s) - base * 1.6) < 1e-8)
    assert.equal(speed(b, s), base)
  }
  eat()
  t.advance(12500)
  eat()
  t.advance(29999)
  assert(Math.abs(speed(a, s) - base * 1.6) < 1e-8)
  assert.equal(speed(a, s, s.now + 1), base)
  t.advance(1)
  assert.equal(speed(a, s), base)
  t.ok('a', 'e')
  assert.equal(speed(a, s), base)
})
test('predicted walking and the worker agree on both sides of the door and at boost expiry', () => {
  const t = new Trial()
  const { a, s } = t
  const prediction = new Prediction(a)
  prediction.reconcile(a, s)
  approach(t, a)
  prediction.reconcile(a, s)
  assert.equal(prediction.local.x, entry.x)
  assert.equal(prediction.local.z, entry.z)
  a.hand = { kind: 'popsicle', id: ++s.serial }
  t.ok('a', 'e')
  walkOut(t, a)
  prediction.reconcile(a, s)
  assert(!indoors(prediction.local))
  t.advance(29500)
  prediction.reconcile(a, s)
  for (let i = 0; i < 24; i++) {
    const input = { x: 1, z: 0, yaw: Math.PI / 2 }
    const dt = 1 / tune.hz
    t.advance(dt * 1000)
    walk(a, input, dt, [], s)
    const [local] = prediction.advance(input, dt)
    assert(Math.abs(local.vx - a.vx) < 1e-6)
    assert(dist(local, a) < 1e-6)
  }
  assert.equal(a.vx, tune.speed)
})
test('the two benches enforce different recipes and the threshold stays clear of kits', () => {
  const t = new Trial()
  const { s, a } = t
  s.stock.berry = s.stock.ice = 1
  s.stock.stick = s.stock.stone = 5
  t.settings('a', 'bench')
  assert(t.send('a', 'craft', { choice: 'popsicle' }))
  t.by('a', snackbar)
  assert(t.send('a', 'craft', { choice: 'axe' }))
  assert(t.send('a', 'craft', { choice: 'snowball' }))
  assert.equal(a.hand, null)
  a.hand = { kind: 'barricade', id: ++s.serial }
  approach(t, a)
  assert(!placement(a, s))
  t.by('a', doorstep, 0, 2.28)
  assert.match(placement(a, s)?.blocked ?? '', /entrance/)
  t.by('a', porchDoor, 0, -8.5)
  assert.notEqual(target(a, s)?.kind, 'door')
  Object.assign(a, doorstep, { yaw: bearing(doorstep, porchDoor), vy: tune.jump })
  assert.notEqual(target(a, s)?.kind, 'door')
})

test('an elf can carry a snack outside, turn toward the workshop and eat it', () => {
  for (const side of [-1, 0, 1]) {
    const t = new Trial()
    const { a, s } = t
    Object.assign(a, { x: entry.x + side * 1.76, z: entry.z })
    a.hand = { kind: 'popsicle', id: ++s.serial }
    assert.equal(target(a, s)?.kind, 'eat')
    walkOut(t, a)
    assert.equal(a.hand.kind, 'popsicle')
    assert.equal(target(a, s)?.kind, 'door')
    a.yaw = Math.PI / 2
    assert.equal(target(a, s)?.kind, 'eat')
    t.ok('a', 'e')
    assert.equal(a.hand, null)
    const run = { ...forward(a.yaw), yaw: a.yaw }
    for (let i = 0; i < tune.hz * 2; i++) {
      walk(a, run, 1 / tune.hz, [], s)
      assert(!a.slip)
    }
    assert(a.x > 2)
  }
})
test('a dropped serving stays available to another elf after the cook disconnects', () => {
  const t = new Trial()
  const { s, a, b } = t
  approach(t, a)
  approach(t, b)
  a.hand = { kind: 'popsicle', id: ++s.serial }
  const serial = a.hand.id
  t.game.disconnect('a', s.now)
  assert.equal(a.hand, null)
  assert.equal(s.dropped.length, 1)
  assert(indoors(s.dropped[0]))
  t.advance(tune.flight)
  t.ok('b', 'e')
  assert.equal(b.hand?.id, serial)
  assert.equal(s.dropped.length, 0)
  t.ok('b', 'e')
  assert.equal(b.swiftUntil, s.now + 30000)
  assert.equal(a.swiftUntil, 0)
})

test('loading, unloading and taking a popsicle from a teammate preserves the serving until eaten', () => {
  const t = new Trial()
  const { s, a, b } = t
  const sled = {
    id: ++s.serial,
    x: 4,
    z: 4,
    yaw: 0,
    vx: 0,
    vz: 0,
    cargo: [],
    riders: [],
    pusher: '',
  }
  s.sleds.push(sled)
  const pop = { kind: 'popsicle' as const, id: ++s.serial }
  a.hand = pop
  t.by('a', sled)
  assert.equal(target(a, s)?.label, 'Load sled')
  t.ok('a', 'e')
  assert.equal(a.hand, null)
  assert.equal(sled.cargo[0], pop)
  t.by('b', sled, -1.65, 0)
  assert.equal(target(b, s)?.label, 'Take cargo')
  t.ok('b', 'e')
  assert.equal(b.hand, pop)
  assert.equal(sled.cargo.length, 0)
  t.by('a', b, -1.25, 0)
  t.ok('a', 'snatch')
  assert.equal(b.hand, null)
  assert.equal(a.hand, pop)
  assert.equal(a.swiftUntil, 0)
  assert.equal(b.swiftUntil, 0)
  t.by('a', sled, -4, 0)
  t.ok('a', 'e')
  assert.equal(a.hand, null)
  assert.equal(a.swiftUntil, s.now + 30000)
  assert.equal(b.swiftUntil, 0)
})

test('the fixed cabin camera lets an elf pick up a nearby drop just behind them', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', entry, 0, -2.5)
  t.by('b', entry, 1.04, -1.98)
  const pop = { kind: 'popsicle' as const, id: ++s.serial }
  b.hand = pop
  t.ok('b', 'x')
  assert.equal(target(a, s), undefined)
  t.advance(tune.flight)
  assert.equal(target(a, s)?.kind, 'drop')
  t.by('a', entry, -1.15, -2.5)
  assert.equal(target(a, s), undefined)
  t.by('a', entry, 0, -2.5)
  t.ok('a', 'e')
  assert.equal(a.hand, pop)
  assert.equal(s.dropped.length, 0)
})

test('chopping a fallen wolf yields one block, recoverable from the ground and cookable from the chest', () => {
  const t = new Trial()
  const { s, a, b } = t
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 6 })
  strike(s, wolf, wolf.hp - 1, a)
  assert(!s.dropped.length)
  strike(s, wolf, 1, a, 1.5)
  strike(s, wolf, 100, b)
  assert.equal(s.dropped.length, 0)
  t.by('a', wolf)
  a.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'click')
  t.advance(swings.axe.contact)
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['meat', 'bone', 'wolfHead'],
  )
  const drop = s.dropped[0]
  assert.equal(drop.item.kind, 'meat')
  assert(dist(wolf, drop) < 1.2)
  assert(free(drop, 0.14, s))
  t.by('a', drop)
  assert.notEqual(target(a, s)?.kind, 'drop')
  t.advance(tune.flight)
  assert.equal(target(a, s)?.label, 'Pick up Wolf meat')
  t.ok('a', 'e')
  assert.equal(a.hand, drop.item)
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(s.shelf[0], drop.item)
  t.by('b', snackbar)
  assert.match(t.send('b', 'craft', { choice: 'hotdog', qty: 2 })!, /Need 1 block of wolf meat/)
  assert.equal(s.shelf[0], drop.item)
  t.ok('b', 'craft', { choice: 'hotdog' })
  assert.equal(b.hand?.kind, 'hotdog')
  assert.equal(s.shelf.length, 0)
  assert.match(t.send('b', 'craft', { choice: 'hotdog' })!, /wolf meat/)
  t.ok('b', 'e')
  assert.equal(b.hand, null)
  assert.equal(b.jumpUntil, s.now + 60_000)
  assert.equal(b.strongUntil, 0)
  assert.equal(capacity(b, s), 4)
  assert.equal(capacity(a, s), 4)
  assert.equal(b.quickUntil, 0)
})

test('one bear crowns the finisher and yields one shared cut for a berry Bearrito', () => {
  const t = new Trial()
  const { s, a, b } = t
  const bear = spawnEnemy(s, 'bear', { x: 0, z: 6 })
  strike(s, bear, bear.hp - 1, a)
  assert.deepEqual(s.crowns, {})
  assert.equal(s.dropped.length, 0)
  strike(s, bear, 1, b, 1.5)
  strike(s, bear, 100, a)
  assert.equal(crownFor(s, a), undefined)
  const award = crownFor(s, b)
  assert(award)
  assert.equal(award.by, b.id)
  assert.equal(award.at, s.now)
  assert.equal(s.dropped.length, 0)
  t.by('a', bear)
  a.hand = { kind: 'sword', id: ++s.serial }
  t.ok('a', 'click')
  t.advance(swings.sword.recover)
  t.ok('a', 'equip', { qty: 1 })
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['bearMeat', 'bone'],
  )
  const [cut] = s.dropped
  assert.deepEqual(cut.item, { kind: 'bearMeat', id: bear.id })
  assert(free(cut, 0.14, s))
  t.advance(tune.flight)
  t.by('b', cut)
  assert.equal(target(b, s)?.label, 'Pick up Bear meat')
  t.ok('b', 'e')
  t.by('b', chest)
  t.ok('b', 'e')
  t.by('a', snackbar)
  assert.match(t.send('a', 'craft', { choice: 'hotdog' })!, /wolf meat/)
  const recipe = { choice: 'bearrito' }
  assert.match(t.send('a', 'craft', recipe)!, /1 berry/)
  assert.equal(s.shelf[0], cut.item)
  s.stock.berry = 2
  assert.match(t.send('a', 'craft', { ...recipe, qty: 2 })!, /bear meat/)
  assert.equal(s.stock.berry, 2)
  t.ok('a', 'craft', recipe)
  assert.equal(s.shelf.length, 0)
  assert.equal(s.stock.berry, 1)
  assert.deepEqual(a.hand, { kind: 'bearrito', id: bear.id })
  t.ok('a', 'e')
  assert.equal(a.strongUntil, s.now + 60_000)
  assert.equal(capacity(a, s), 8)
  assert.equal(capacity(b, s), 5)
  assert.equal(a.jumpUntil, 0)
  assert.equal(crownFor(s, b), award)
})

test('an automatic kill leaves a bear without a crown award, while delayed hits credit their owner', () => {
  const { s, a, b } = new Trial()
  const source = { x: 1, z: 5 }
  for (const [i, from] of [
    a,
    { ...source, owner: a.id },
    { ...source, ignitedBy: b.id },
  ].entries()) {
    const bear = spawnEnemy(s, 'bear', { x: 0, z: 6 })
    strike(s, bear, bear.hp, from, 0, i === 0)
    assert.equal(s.crowns[bear.id]?.by, [undefined, a.id, b.id][i])
    assert.equal(s.corpses[i].id, bear.id)
    assert.equal(s.corpses[i].kind, 'bear')
    assert.equal(s.dropped.length, 0)
  }
  assert.equal(Object.keys(s.crowns).length, 2)
})

test('the crown follows the same elf through a knockdown, reconnect, dawn and the siege', () => {
  const t = new Trial()
  const { s, a, b } = t
  const bear = spawnEnemy(s, 'bear', { x: 0, z: 6 })
  strike(s, bear, bear.hp, a)
  const original = crownFor(s, a)
  assert(original)
  t.advance(5000)
  hurt(s, a, a.hp, bear)
  assert(!a.hp)
  assert.equal(crownFor(s, a), original)
  t.game.disconnect(a.id, s.now)
  t.game.join(a.id)
  assert.equal(crownFor(s, t.a), original)
  assert(!crownFor(s, b))
  t.siege()
  assert.equal(crownFor(t.s, t.a), original)
  assert.deepEqual(t.s.corpses.map((body) => body.id), [bear.id])
  assert(!crownFor(t.s, t.b))
  for (const elf of [t.a, t.b]) hurt(t.s, elf, elf.hp)
  t.step()
  assert.equal(t.s.phase, 'defeat')
  assert.equal(crownFor(t.s, t.a), original)
  t.unanimous()
  assert.equal(t.s.day, 1)
  assert.deepEqual(t.s.crowns, {})
})

test('a hotdog lets a solo elf jump to a pair branch for a minute, with taller tiers still out of reach', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { a, s } = t
  const branch = patches.find((p) => p.item === 'cone' && p.high === 1)!
  const high = patches.find((p) => p.item === 'cone' && p.high === 2)!
  const n = s.patches[branch.id]
  t.by('a', branch)
  t.ok('a', 'jump')
  t.step(10)
  assert(a.y > 0 && a.y < tune.liftHeight)
  assert.match(t.send('a', 'e')!, /Lift a friend/)
  t.step(15)
  a.hand = { id: ++s.serial, kind: 'hotdog' }
  t.ok('a', 'e')
  assert.equal(a.jumpUntil, s.now + 60_000)
  assert.match(t.send('a', 'e')!, /Jump to reach/)
  t.ok('a', 'jump')
  t.step(16)
  assert(a.y > tune.liftHeight)
  assert.equal(t.send('a', 'e'), undefined)
  assert.equal(s.patches[branch.id], n - 1)
  const bundle = s.players.a.hand
  assert(bundle?.kind === 'bundle')
  assert.deepEqual(bundle.items, ['cone'])
  t.by('a', high, 0, -1.65)
  t.ok('a', 'jump')
  t.step(16)
  assert.match(t.send('a', 'e')!, /Stack 3 elves/)
  const next = patches.find((p) => p !== branch && p.item === 'cone' && p.high === 1)!
  t.by('a', next, 0, 0.55)
  t.advance(a.jumpUntil - s.now)
  t.ok('a', 'jump')
  assert.equal(a.vy, tune.jump)
  t.step(10)
  assert.match(t.send('a', 'e')!, /Lift a friend/)
})

test('hotdogs also use meat brought straight to the Snack bar, with each extra portion safely dropped', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', snackbar)
  t.by('b', snackbar, 1)
  a.hand = { id: ++s.serial, kind: 'meat' }
  b.hand = { id: ++s.serial, kind: 'meat' }
  const spare = (b.pack[0] = { id: ++s.serial, kind: 'meat' })
  assert.equal(target(a, s)?.menu, 'kitchen')
  assert.equal(kitchenSupplies(s, a).extras.meat.length, 2)
  t.ok('a', 'craft', { choice: 'hotdog', qty: 2 })
  assert.equal(s.players.a.hand?.kind, 'hotdog')
  assert.equal(b.hand, null)
  assert.equal(b.pack[0], spare)
  assert.equal(s.dropped[0].item.kind, 'hotdog')
  assert.notEqual(s.dropped[0].item.id, s.players.a.hand?.id)
  Object.assign(a, entry)
  walkOut(t, a)
  assert.equal(indoors(a), false)
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(s.shelf[0].kind, 'hotdog')
  assert(!a.strongUntil)
})

test('a Bearrito lets one elf harvest eight materials, then leaves every excess item at their feet', () => {
  const t = new Trial()
  const { s, a, b } = t
  a.hand = { id: ++s.serial, kind: 'bearrito' }
  t.ok('a', 'e')
  const expires = s.now + 60_000
  s.patches.berry = 10
  t.by('a', berry)
  for (let k = 0; k < 8; k++) t.ok('a', 'e')
  const stack = s.players.a.hand
  assert(stack?.kind === 'bundle')
  assert.equal(stack.items.length, 8)
  assert.match(t.send('a', 'e')!, /Hands full/)
  t.advance(expires - s.now - 1)
  assert.equal(stack.items.length, 8)
  t.advance(1)
  assert.equal(capacity(a, s), 4)
  assert.deepEqual(stack.items, Array(4).fill('berry'))
  assert.equal(s.dropped.length, 1)
  const d = s.dropped[0]
  assert.notEqual(d.item.id, stack.id)
  assert(d.item.kind === 'bundle')
  assert.deepEqual(d.item.items, Array(4).fill('berry'))
  t.advance(tune.flight)
  t.by('b', d)
  t.ok('b', 'e')
  assert.equal(b.hand, d.item)
  for (const id of ['a', 'b']) {
    t.by(id, chest)
    t.ok(id, 'e')
  }
  assert.equal(s.stock.berry, 8)
  assert(!s.dropped.length)
})

test('a strong elf can pass a full stack to another elf without exceeding their capacity', () => {
  const t = new Trial()
  const { s, a, b } = t
  a.strongUntil = s.now + 60_000
  a.hand = {
    kind: 'bundle',
    id: ++s.serial,
    items: ['berry', 'wood', 'wood', 'stick', 'cone', 'stone', 'ice', 'ice'],
  }
  t.by('b', a, 1.1, 0)
  t.ok('b', 'snatch')
  assert.equal(a.hand, null)
  assert(b.hand?.kind === 'bundle')
  assert.deepEqual(b.hand.items, ['berry', 'wood', 'wood', 'stick'])
  const rest = s.dropped[0].item
  assert(rest.kind === 'bundle')
  assert.deepEqual(rest.items, ['cone', 'stone', 'ice', 'ice'])
})

test('a real snowball from the pile, four berries and a pinecone make one ice cream cone, with no partial charges', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', snowPile)
  t.ok('a', 'e')
  const ball = s.players.a.hand
  assert.equal(ball?.kind, 'snowball')
  t.ok('a', 'equip', { qty: 2 })
  t.by('a', snackbar)
  t.by('b', snackbar, -1)
  b.hand = { kind: 'bundle', id: ++s.serial, items: ['berry', 'berry', 'berry', 'cone'] }
  assert.match(t.send('a', 'craft', { choice: 'iceCream' })!, /1 berry/)
  assert.equal(a.pack[1], ball)
  assert.equal(b.hand.items.length, 4)
  s.stock.berry = 5
  s.stock.cone = 1
  assert.match(t.send('a', 'craft', { choice: 'iceCream', qty: 2 })!, /1 snowball/)
  assert.equal(s.stock.berry, 5)
  assert.equal(s.stock.cone, 1)
  t.ok('a', 'craft', { choice: 'iceCream' })
  assert.equal(s.players.a.hand?.kind, 'iceCream')
  assert.equal(a.pack[1], null)
  assert.equal(b.hand, null)
  assert.equal(s.stock.berry, 4)
  assert.equal(s.stock.cone, 1)
  t.ok('a', 'e')
  assert.equal(a.quickUntil, s.now + 30_000)
  assert.equal(a.strongUntil, 0)
  assert.equal(capacity(a, s), 4)
  assert.equal(b.quickUntil, 0)
})

test('an ice cream cone doubles only the eater’s mill queue and wrapping during its 30 seconds', () => {
  const t = new Trial()
  const { a, s } = t
  a.hand = { kind: 'iceCream', id: ++s.serial }
  t.ok('a', 'e')
  const start = s.now
  s.stock.wood = 8
  t.by('a', mill)
  t.by('b', mill, 0.98)
  t.ok('a', 'queue', { choice: 'car', qty: 2 })
  t.ok('b', 'queue', { choice: 'car' })
  const cycleMs = cycle(s, 'car')
  const first = s.mill.running!
  assert.equal(first.owner, 'a')
  assert.equal(first.duration, cycleMs / 2)
  t.advance(first.finish - s.now)
  const second = s.mill.running!
  assert.equal(second.finish, first.finish + cycleMs / 2)
  t.advance(second.finish - s.now)
  assert.equal(s.mill.running!.owner, 'b')
  assert.equal(s.mill.running!.duration, cycleMs)
  t.ok('a', 'e')
  t.by('a', wrap)
  t.ok('a', 'wrap', { choice: 'basic' })
  assert.equal(s.fold!.duration, foldTime('basic') / 2)
  t.advance(s.fold!.duration)
  assert.equal(s.fold, null)
  t.by('b', mill)
  t.ok('b', 'e')
  t.by('b', wrap)
  t.ok('b', 'wrap', { choice: 'basic' })
  assert.equal(s.fold!.duration, foldTime('basic'))
  t.advance(start + 28_000 - s.now)
  t.by('a', mill)
  t.ok('a', 'queue', { choice: 'car' })
  assert.equal(s.mill.running!.duration, cycleMs - (a.quickUntil - s.now))
  t.advance(a.quickUntil - s.now)
  assert.equal(s.mill.running!.finish - s.now, cycleMs - 2 * 1850)
})

test('eating during a job accelerates its remaining work and refreshing cannot quadruple it', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', mill)
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'car' })
  const job = s.mill.running!
  t.by('a', wrap)
  a.hand = { kind: 'car', id: ++s.serial }
  t.ok('a', 'wrap', { choice: 'basic' })
  const task = s.fold!
  const millEnd = job.finish,
    wrapEnd = task.finish
  t.advance(500)
  a.hand = { kind: 'iceCream', id: ++s.serial }
  t.ok('a', 'e')
  assert.equal(job.finish - s.now, (millEnd - s.now) / 2)
  assert.equal(task.finish - s.now, (wrapEnd - s.now) / 2)
  const newFinish = [job.finish, task.finish]
  t.advance(220)
  a.hand = { kind: 'iceCream', id: ++s.serial }
  t.ok('a', 'e')
  assert.deepEqual([job.finish, task.finish], newFinish)
  assert.equal(a.quickUntil, s.now + 30_000)
})

test('the last sleeper settles the day once, pauses paid jobs, and wakes the crew without buffs', () => {
  const t = new Trial()
  const { s, a, b } = t
  a.hand = { kind: 'iceCream', id: ++s.serial }
  t.ok('a', 'e')
  t.by('a', mill)
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'car' })
  const start = s.now
  t.advance(1000)
  const supper = (b.hand = { kind: 'hotdog', id: ++s.serial })
  t.by('a', bedStep(0), 0, 0)
  t.ok('a', 'e')
  assert(!s.bedtime)
  t.by('b', bedStep(1), 0, 0)
  assert.equal(target(b, s)?.kind, 'bed')
  const before = s.round
  t.ok('b', 'e')
  const remaining = cycle(s, 'car') - 2 * (s.now - start)
  assert(s.bedtime)
  assert.equal(s.phase, 'tally')
  assert.equal(s.round, before + 1)
  assert.equal(s.tally?.day, 1)
  assert.equal(s.deadline - s.started, tune.tally)
  assert.equal(s.started - s.now, tune.bedtimeMs)
  assert.equal(b.hand, supper)
  t.reveal()
  assert.equal(t.s.phase, 'snowflake')
  t.unanimous()
  assert.equal(t.s.day, 2)
  assert(!t.s.bedtime)
  assert(!indoors(b))
  assert.equal(t.s.players.b.hand?.id, supper.id)
  assert.equal(t.a.quickUntil, 0)
  assert.equal(s.mill.running!.finish - s.now, remaining)
  t.advance(remaining)
  assert.equal(s.mill.output.length, 1)
})

test('the Snack bar stays open on day five but the bed cannot skip Christmas Eve', () => {
  const t = new Trial()
  const { s, a } = t
  s.day = 5
  t.by('a', snackbar)
  assert.equal(target(a, s)?.menu, 'kitchen')
  approach(t, a)
  t.by('a', bedStep(0), 0, 0)
  const deadline = s.deadline
  assert.notEqual(target(a, s)?.kind, 'bed')
  t.ok('a', 'e')
  assert(!s.bedtime)
  assert.equal(s.phase, 'working')
  assert.equal(s.deadline, deadline)
  assert(indoors(a))

  t.bell()
  assert.equal(s.deadline - s.started, tune.lastTally)
  t.reveal()
  assert.equal(s.phase, 'siege')
  assert(!indoors(s.players.a))
})

test('elves can share ingredients, cook and eat at the Snack bar during the siege', () => {
  const t = new Trial()
  t.siege()
  const { s, a, b } = t
  t.by('a', snackbar, -0.55)
  t.by('b', snackbar, 0.55)
  assert.equal(stationAt(a, s), 'kitchen')
  assert.equal(target(a, s)?.menu, 'kitchen')
  s.stock.berry = 1
  b.hand = { kind: 'bundle', id: ++s.serial, items: ['ice'] }
  t.ok('a', 'craft', { choice: 'popsicle' })
  assert.equal(a.hand?.kind, 'popsicle')
  assert.equal(b.hand, null)
  assert.equal(s.stock.berry, 0)
  t.ok('a', 'e')
  assert.equal(a.hand, null)
  assert.equal(a.swiftUntil, s.now + 30000)
  assert.equal(s.phase, 'siege')
})

test('the cabin entrance closes for the whole crew during Santa’s siege', () => {
  const t = new Trial()
  t.siege()
  for (const p of [t.a, t.b]) {
    Object.assign(p, doorstep, { face: 0, yaw: 0 })
    assert.notEqual(target(p, t.s)?.kind, 'door')
    t.ok(p.id, 'e')
    assert(!indoors(p))
  }
  // Leave a way out for an elf still indoors during a phase change.
  t.by('b', exitMat, 0, 0)
  assert.notEqual(target(t.b, t.s)?.kind, 'door')
  walkOut(t, t.b)
})
