import assert from 'node:assert/strict'
import test from 'node:test'
import { movement } from '../src/client/keys.ts'
import { Prediction } from '../src/client/prediction.ts'
import { Projection } from '../src/coop/state.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import {
  atRest,
  fullGallop,
  gallop,
  moveHorse,
  requestHorse,
  seatHorse,
  settleHorse,
  saddleHeight,
  seatOffset,
} from '../src/game/horse.ts'
import { icePatches, onIce } from '../src/game/ice.ts'
import { bridge, creek, onBridge, pond, routes } from '../src/game/terrain.ts'
import { target } from '../src/game/interaction.ts'
import { free, speed } from '../src/game/movement.ts'
import { workshopOffset } from '../src/game/outpost.ts'
import { tune } from '../src/game/rules.ts'
import { holly, patches } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

function hollow() {
  const t = new Trial(3)
  t.next()
  t.next()
  return { t, h: t.s.horse! }
}

// Keep the gallop aimed down the same aisle between the chest and bench.
function pair(start = { x: workshopOffset, z: 24, yaw: 0 }) {
  const { t, h } = hollow()
  t.by('a', holly)
  t.a.hand = { kind: 'bundle', id: ++t.s.serial, items: ['berry'] }
  t.ok('a', 'e')
  t.ok('a', 'e')
  t.by('b', holly, 0, -1.51)
  t.b.hand = { kind: 'bundle', id: ++t.s.serial, items: ['wood', 'wood', 'wood', 'wood'] }
  t.ok('b', 'e')
  h.motion = { ...atRest(start, t.s.now), mode: 'ride', until: 0 }
  seatHorse(t.s)
  return { t, h }
}

function move(t: Trial, n: number, f = 1, r = 0, yaw = 0, who = 'a') {
  for (let i = 0; i < n; i++) {
    const u = movement(yaw, f, r, true)
    t.game.input(who, { ...u, round: t.s.round, seq: ++t.sequence }, t.s.now)
    t.step()
  }
}

test('The horse appears at dawn on Day 3. A real hand-picked berry tames without mounting', () => {
  const t = new Trial()
  assert.equal(t.s.horse, null)
  t.next()
  assert.equal(t.s.day, 2)
  assert.equal(t.s.horse, null)
  t.next()
  const s = t.game.s
  assert.equal(s.day, 3)
  const h = s.horse!
  assert.equal(dist(h.motion, holly), 0)
  assert.equal(h.tamedAt, null)
  t.by('a', holly)
  assert.match(t.send('a', 'e')!, /berry/)
  const berry = patches.find((q) => q.id === 'berry2')!
  t.by('a', berry, 0, 1.72)
  t.ok('a', 'e')
  assert.equal(t.a.hand?.kind, 'bundle')
  t.by('a', holly)
  assert.equal(target(t.a, s)?.label, 'Tame Horse')
  t.ok('a', 'e')
  assert.equal(t.a.hand, null)
  assert.equal(h.tamedAt, s.now)
  assert.equal(target(t.a, s)?.label, 'Ride Horse')
  t.ok('b', 'nameHorse', { choice: 'Wrong player' })
  t.ok('a', 'nameHorse', { choice: '   ' })
  assert.equal(h.name, null)
  t.ok('a', 'nameHorse', { choice: '  Dr. Neigh  ' })
  t.ok('a', 'nameHorse', { choice: 'Replacement' })
  assert.equal(target(t.a, s)?.label, 'Ride Dr. Neigh')
  assert.deepEqual(h.riders, [])
  t.by('b', h.motion, 0, -1.5)
  t.ok('b', 'e')
  t.ok('a', 'e')
  assert.deepEqual(h.riders, ['b', 'a'])
  t.next()
  assert.equal(s.horse?.tamedAt, h.tamedAt)
  assert.equal(s.horse?.name, 'Dr. Neigh')
  assert.deepEqual(s.horse?.riders, [])
  assert.equal(t.a.horse, null)
})

test('one berry leaves all other supplies in the same bundle and a third elf cannot board', () => {
  const { t, h } = hollow()
  const hand = {
    kind: 'bundle',
    id: ++t.s.serial,
    items: ['ice', 'berry', 'wood', 'berry'],
  } as const
  t.a.hand = { ...hand, items: [...hand.items] }
  t.by('a', h.motion)
  t.ok('a', 'e')
  assert.deepEqual(t.a.hand, { ...hand, items: ['ice', 'wood', 'berry'] })
  t.ok('a', 'e')
  t.by('b', h.motion, 0, -1.8)
  t.ok('b', 'e')
  t.by('c', h.motion, -1.8, 0)
  assert.match(t.send('c', 'e')!, /Both seats/)
  assert.deepEqual(h.riders, ['a', 'b'])
  assert.equal(t.s.players.c.horse, null)
})

test('a loaded rear rider cannot steer. Dismounting passes the reins and keeps the load through turns', () => {
  const { t, h } = pair()
  const load = structuredClone(t.b.hand)
  move(t, 20, 1, 0, 1, 'b')
  assert.equal(h.motion.z, 24)
  assert.equal(h.motion.yaw, 0)
  move(t, 23)
  assert.ok(h.motion.vz < -4)
  assert.equal(t.b.y, saddleHeight)
  assert.ok(Math.abs(dist(t.a, t.b) - (seatOffset(false) - seatOffset(true))) < 1e-6)
  t.ok('a', 'e')
  assert.equal(t.b.horse, 'front')
  move(t, 17, 1, 1, 0.3, 'b')
  assert.ok(h.motion.vx > 1)
  t.ok('b', 'e')
  assert.equal(h.motion.mode, 'stand')
  assert.deepEqual([t.a.hp, t.b.hp], [100, 100])
  assert.equal(t.b.horse, null)
  assert.deepEqual(t.b.hand, load)
  const parked = { ...h.motion }
  t.step(90)
  assert.equal(dist(h.motion, parked), 0)
  t.step(22)
  assert.equal(h.motion.mode, 'graze')
  t.step(175)
  assert.ok(dist(h.motion, parked) > 0.4)
  assert.ok(dist(h.motion, parked) < 4.5)
})

test('two riders with wood outpace Walk Faster and Snowshoes even with a Berry Popsicle', () => {
  const { t, h } = pair()
  t.s.owned = ['walk']
  const walker = t.by('c', holly)
  walker.footwear = { kind: 'shoes', id: ++t.s.serial }
  const onFoot = speed(walker, t.s)
  walker.swiftUntil = t.s.now + 30000
  const boosted = speed(walker, t.s)
  assert.ok(Math.abs(onFoot - 8.4) < 0.001)
  assert.ok(boosted > onFoot)
  move(t, 96)
  assert.deepEqual(h.riders, ['a', 'b'])
  const pace = Math.hypot(h.motion.vx, h.motion.vz)
  assert.ok(Math.abs(14 - pace) < 0.001)
  assert.ok(pace > boosted)
})

test('a crash costs both riders 35 HP once and spills both loads. Slow contact is safe', () => {
  const { t, h } = pair()
  const gift = { kind: 'train', wrap: 'bag', id: ++t.s.serial } as const
  t.a.hand = gift
  const load = structuredClone(t.b.hand)
  move(t, 40)
  const trot = -h.motion.vz
  assert.ok(trot > 5 && trot < 9)
  move(t, 55)
  assert.ok(-h.motion.vz >= gallop - 0.01)
  while (h.riders.length && t.s.now < t.s.started + 6000) move(t, 1)
  assert.equal(h.motion.mode, 'bounce')
  assert.ok(h.motion.vz > 4)
  assert.deepEqual(h.riders, [])
  const at = h.motion.z
  for (const p of [t.a, t.b]) {
    assert.equal(p.hp, 65)
    assert.equal(p.hitAt, t.s.now)
    assert.equal(p.horse, null)
    assert.equal(p.knock?.cause, 'fall')
    assert.equal(p.knock?.from.y, saddleHeight)
    assert.ok(free(p, 0.33, t.s))
  }
  assert.ok(dist(t.a, t.b) > 1.2)
  assert.equal(t.a.hand, null)
  assert.equal(t.b.hand, null)
  assert.equal(t.s.dropped.length, 2)
  const drops = t.s.dropped.slice()
  for (const [p, d] of [
    [t.a, drops[0]],
    [t.b, drops[1]],
  ] as const) {
    assert.ok(d.thrown && d.height === saddleHeight)
    assert.ok(dist(p, d) < 0.9 && free(d, 0.14, t.s))
    assert.ok(!target(p, t.s))
  }
  t.step(20)
  assert.ok(h.motion.z > at + 0.7)
  assert.equal(h.motion.mode, 'stand')
  t.ok('a', 'e', {}, bearing(t.a, drops[0]))
  t.ok('b', 'e', {}, bearing(t.b, drops[1]))
  assert.deepEqual(t.a.hand, gift)
  assert.deepEqual(t.b.hand, load)
  assert.deepEqual(t.s.dropped, [])
  t.by('b', h.motion, 0, 1.7)
  t.ok('b', 'e')
  move(t, 35, 1, 0, 0, 'b')
  assert.equal(t.b.horse, 'front')
  assert.ok(Math.abs(h.motion.vz) < 0.01)
  assert.deepEqual(t.b.hand, load)
  assert.deepEqual([t.a.hp, t.b.hp], [65, 65])
})

test('a solo crash subtracts 35 HP from an injured rider and spares the elf who got off', () => {
  const { t, h } = pair()
  t.ok('b', 'e')
  t.a.hp = 50
  t.a.hitAt = t.s.now
  move(t, 130)
  assert.deepEqual(h.riders, [])
  assert.equal(t.a.knock?.cause, 'fall')
  assert.equal(t.a.hp, 15)
  assert.equal(t.b.hp, 100)
  assert.equal(t.b.hand?.kind, 'bundle')
})

test('a crash can down both riders without duplicating their cargo or preventing a revive', () => {
  const { t, h } = pair()
  t.a.hand = { kind: 'axe', id: ++t.s.serial }
  const cargo = [t.a.hand, t.b.hand]
  t.a.hp = 35
  t.b.hp = 20
  t.a.hitAt = t.b.hitAt = t.s.now
  move(t, 130)
  assert.deepEqual(h.riders, [])
  assert.deepEqual(
    t.s.dropped.map((d) => d.item),
    cargo,
  )
  for (const p of [t.a, t.b]) {
    assert.equal(p.hp, 0)
    assert.equal(p.horse, null)
    assert.equal(p.hand, null)
    assert.equal(p.knock?.cause, 'fall')
    assert.equal(p.hitAt, p.knock?.at)
    assert.equal(t.s.flashes.filter((f) => f.kind === 'down' && f.victimId === p.id).length, 1)
  }
  assert.equal(t.s.players.c.hp, 100)
  t.by('c', t.b)
  t.holdE('c')
  assert.equal(t.b.hp, 50)
  assert.equal(t.b.knock, null)
  assert.equal(t.a.hp, 0)
})

test('from Holly Hollow across the bridge and ice, a diagonal fence crash separates the riders and their loads', (test) => {
  trialMap(6)
  test.after(() => trialMap(1))
  const road = routes.west.toReversed()
  const { t, h } = pair({ ...holly, yaw: bearing(road[0], road[1]) })
  const m = h.motion
  t.a.hand = { kind: 'axe', id: ++t.s.serial }
  t.a.pack[0] = { kind: 'pickaxe', id: ++t.s.serial }
  t.b.strongUntil = t.s.now + 15000
  t.b.hand = { kind: 'bundle', id: ++t.s.serial, items: Array(8).fill('wood') }
  const cargo = structuredClone([t.a.hand, t.b.hand])
  const belt = structuredClone(t.a.pack)
  let crossed = false,
    ice = false
  for (const q of [...road, { x: -16, z: 0 }, icePatches[0], { x: -8, z: 28 }]) {
    for (let i = 0; i < 150 && h.riders.length && dist(m, q) > 2.5; i++) {
      move(t, 1, 1, 0, bearing(m, q))
      crossed ||= onBridge(m.x, m.z)
      ice ||= onIce(m.x, m.z)
    }
  }
  assert.ok(crossed && ice && m.z > 24)
  assert.equal(m.mode, 'bounce')
  assert.ok(dist(t.a, t.b) > 3.5)
  assert.deepEqual(t.a.pack, belt)
  assert.equal(t.s.dropped.length, 2)
  t.step(22)
  for (const [i, p] of [t.a, t.b].entries()) {
    const drop = t.s.dropped.find((d) => d.item.id === cargo[i].id)!
    assert.ok(free(p, 0.33, t.s) && free(drop, 0.14, t.s) && dist(p, drop) < 0.9)
    t.ok(p.id, 'e', {}, bearing(p, drop))
    assert.deepEqual(p.hand, cargo[i])
  }
  assert.deepEqual(t.s.dropped, [])
})

test('turning on the frozen pond keeps sideways momentum until the snow grips again', () => {
  const yaw = Math.PI / 2
  const { t, h } = pair({ x: pond.x - 2, z: pond.z, yaw })
  const m = h.motion
  m.vx = 7
  move(t, 14, 0, -1, yaw)
  assert.ok(m.yaw < 0.5 && m.vx > 6 && m.vz < -0.5)
  const release = m.x
  move(t, 15, 0, 0, yaw)
  assert.ok(m.x > release + 2.8 && onIce(m.x, m.z))
  assert.equal(t.b.vx, m.vx)
  t.step(55)
  assert.ok(!onIce(m.x, m.z) && !m.vx && !m.vz)
  assert.deepEqual(h.riders, ['a', 'b'])
  assert.deepEqual(t.s.iceHoles, {})
  assert.deepEqual([t.a.hp, t.b.hp], [100, 100])
})

test('snow catches a sideways slide without stopping forward travel when the reins are loose', () => {
  const { t, h } = pair({ x: pond.x + pond.r - 0.15, z: pond.z, yaw: 0 })
  const m = h.motion
  m.vx = 12
  m.vz = -6
  t.step()
  assert.ok(!onIce(m.x, m.z) && m.vx > 11)
  t.step(8)
  assert.ok(Math.abs(m.vx) < 0.01 && m.vz < -4)
})

test('a rider’s snowshoes leave the horse’s ice braking unchanged and the bridge has normal grip', () => {
  const yaw = Math.PI / 2
  const banks = [creek.z - 5, creek.z + 5].map((z) => ({ x: creek.x, z }))
  for (const spot of [...icePatches, pond, ...banks, bridge]) {
    const { t, h } = pair({ x: spot.x - 1, z: spot.z, yaw })
    for (const p of [t.a, t.b]) p.footwear = { kind: 'shoes', id: ++t.s.serial }
    h.motion.vx = 5
    move(t, 12, -1, 0, yaw)
    if (spot === bridge) assert.ok(h.motion.vx < 0)
    else assert.ok(h.motion.vx > 3 && h.motion.vx < 5)
  }
})

test('changing riders preserves a slide and the horse grazes where it finally stops', () => {
  const { t, h } = pair({ x: pond.x - 4, z: pond.z, yaw: Math.PI / 2 })
  h.motion.vx = 6
  t.ok('a', 'e')
  t.ok('b', 'e')
  t.step(7)
  assert.equal(h.motion.mode, 'slide')
  assert.ok(h.motion.vx > 5)
  const pace = h.motion.vx
  t.by('c', h.motion, 0, 1.4)
  t.ok('c', 'e')
  assert.equal(h.motion.vx, pace)
  t.ok('c', 'e')
  t.step(75)
  assert.equal(h.motion.mode, 'stand')
  assert.ok(h.parked.x > pond.x + pond.r && !h.motion.vx)
  t.step(120)
  assert.equal(h.motion.mode, 'graze')
  assert.equal(dist(h.motion, h.parked), 0)
})

test('at full gallop a direct hit detonates unlit or burning powder and downs both riders once', () => {
  for (const lit of [false, true]) {
    const { t, h } = pair()
    const { s, a, b } = t
    const barrel = s.barrels[0]
    // Only a centimetre of travel remains before the chest hits the barrel.
    Object.assign(barrel, { x: h.motion.x, z: h.motion.z - 1.77 })
    if (lit) barrel.explodeAt = s.now + tune.barrelFuse
    h.motion.vz = -fullGallop
    a.hp = 25
    const load = b.hand
    const { sync, join } = replica(t.game)
    move(t, 1, tune.fullSpeed)
    for (const world of [s, sync(), join()]) {
      assert(!world.barrels.some((q) => q.id === barrel.id))
      assert.deepEqual(world.horse!.riders, [])
      for (const p of [world.players.a, world.players.b]) {
        assert.equal(p.hp, 0)
        assert.equal(p.horse, null)
        assert.equal(p.knock?.id, barrel.id)
        assert.equal(p.knock?.from.y, saddleHeight)
      }
      assert(dist(world.players.a, world.players.b) > 1.2)
      assert.deepEqual(
        world.dropped.map((d) => d.item),
        [load],
      )
    }
    const flashes = s.flashes.filter((f) => f.barrelId === barrel.id)
    assert.deepEqual(
      flashes.map((f) => f.kind),
      ['blast'],
    )
    assert.equal(flashes[0].at, s.now)
    t.advance(tune.barrelFuse)
    assert.equal(s.blood.length, 2)
  }
})

test('a recently revived passenger survives the blast and takes the reins after the bounce', () => {
  const { t, h } = pair()
  Object.assign(t.s.barrels[0], { x: h.motion.x, z: h.motion.z - 2 })
  t.b.healAt = t.s.now
  h.motion.vz = -gallop
  move(t, 1)
  assert.equal(t.a.hp, 0)
  assert.equal(t.b.hp, 100)
  assert.deepEqual(h.riders, ['b'])
  assert.equal(t.b.horse, 'front')
  assert.equal(h.motion.mode, 'bounce')
  move(t, 30, 1, 0, 0, 'b')
  assert.equal(h.motion.mode, 'ride')
  assert(h.motion.vz < 0)
})

test('a head-on bump just below full gallop leaves both riders and the barrel intact', () => {
  const { t, h } = pair()
  const barrel = t.s.barrels[0]
  Object.assign(barrel, { x: h.motion.x, z: h.motion.z - 2 })
  h.motion.vz = -(fullGallop - 0.01)
  move(t, 2, -h.motion.vz / gallop)
  assert(t.s.barrels.includes(barrel) && !barrel.explodeAt)
  assert.deepEqual(h.riders, ['a', 'b'])
  assert.deepEqual([t.a.hp, t.b.hp], [100, 100])
  assert.ok(Math.abs(h.motion.vz) < 0.01)
})

test('sliding into a barrel at full speed blasts both riders even with the reins released', () => {
  const { t, h } = pair({ x: pond.x - 3, z: pond.z, yaw: Math.PI / 2 })
  h.motion.vx = gallop
  const id = ++t.s.serial
  t.s.barrels.push({ id, x: pond.x + 2, z: pond.z, explosive: true })
  t.step(9)
  assert.equal(h.motion.mode, 'bounce')
  assert.ok(h.motion.vx < 0)
  t.step(45)
  assert.deepEqual(h.riders, [])
  assert.deepEqual([t.a.hp, t.b.hp], [0, 0])
  assert.deepEqual([t.a.knock?.id, t.b.knock?.id], [id, id])
  assert.equal(t.s.dropped.length, 1)
})

test('a guest can dismount immediately after spurring, before the coordinator replies', () => {
  const { t, h } = pair()
  requestHorse(t.s, t.a, 'spur', false)
  requestHorse(t.s, t.a, 'dismount', false)
  settleHorse(t.s)
  assert.deepEqual(h.riders, ['b'])
  assert.equal(t.a.knock?.cause, 'dismount')
  assert.equal(t.b.horse, 'front')
})

test('a crash interrupts a passenger using the recorder and drops that same instrument once', () => {
  const { t, h } = pair()
  const item = { kind: 'recorder', id: t.s.bedsideRecorder } as const
  t.s.bedsideRecorder = 0
  t.b.hand = item
  for (let i = 0; i < 130 && h.riders.length; i++) {
    t.game.input(
      'b',
      {
        round: t.s.round,
        seq: ++t.sequence,
        yaw: 1,
        x: 0,
        z: 0,
        recorder: item.id,
      },
      t.s.now,
    )
    move(t, 1)
    if (h.riders.length) assert.equal(t.b.playingRecorder?.item, item.id)
  }
  assert.equal(h.motion.mode, 'bounce')
  assert.equal(t.b.playingRecorder, null)
  assert.equal(t.b.hand, null)
  assert.deepEqual(
    t.s.dropped.map((d) => d.item),
    [item],
  )
})

test('an ejected barrel remains the same live barrel, never an extra dropped item', () => {
  const { t, h } = pair()
  const id = ++t.s.serial
  t.s.barrels.push({ id, x: t.b.x, z: t.b.z, carrier: t.b.id, explosive: true })
  t.b.hand = { id, kind: 'barrel' }
  move(t, 130)
  assert.equal(h.riders.length, 0)
  assert.equal(t.b.hand, null)
  const barrel = t.s.barrels.find((b) => b.id === id)!
  assert.ok(!barrel.carrier && dist(barrel, t.b) < 1)
  assert.ok(!t.s.dropped.some((d) => d.item.id === id))
  t.ok('b', 'e', {}, bearing(t.b, barrel), 800)
  assert.deepEqual(t.b.hand, { kind: 'barrel', id })
})

test('full impacts count at any point in a tick, a glancing brush with a barrel does not', () => {
  const { t, h } = pair()
  const controls = new Map([['a', { at: t.s.now, x: 0, z: -1, yaw: 0 }]])
  function start(z: number) {
    h.riders = ['a', 'b']
    h.motion = { ...atRest({ x: 0, z, yaw: 0 }, t.s.now), mode: 'ride', vz: -gallop, until: 0 }
    seatHorse(t.s)
  }
  for (let i = 0; i < 50; i++) {
    start(10 + i * 0.009)
    for (let j = 0; j < 52 && h.riders.length; j++) moveHorse(t.s, controls)
    assert.equal(h.motion.mode, 'bounce')
    assert.deepEqual(h.riders, [])
  }
  start(24)
  const barrel = t.s.barrels[0]
  Object.assign(barrel, { x: 0.949, z: 20 })
  move(t, 16)
  assert(t.s.barrels.includes(barrel) && !barrel.explodeAt)
  assert.deepEqual(h.riders, ['a', 'b'])
  assert.ok(h.motion.x < 0 && h.motion.z < 18)
})

test('spur shortens the run-up. Braking and reverse keep both seats facing the trail', () => {
  const { t, h } = pair()
  t.ok('a', 'jump')
  move(t, 11)
  assert.ok(h.motion.vz < -4)
  move(t, 30, -1)
  assert.ok(h.motion.vz > 2)
  assert.equal(h.motion.yaw, 0)
  t.game.disconnect(t.a.id, t.s.now)
  assert.deepEqual(h.riders, ['b'])
  assert.equal(t.b.horse, 'front')
})

test('unattended wandering stays in the hollow and bolts from a nearby live enemy', () => {
  const { t, h } = hollow()
  const saved = new Projection()
  saved.remember(t.game)
  let walks = 0,
    grazes = 0
  for (let i = 0; i < 950; i++) {
    const before = h.motion.mode
    t.step()
    assert.ok(dist(h.motion, holly) < 4.6)
    if (before !== h.motion.mode) h.motion.mode === 'walk' ? walks++ : grazes++
  }
  assert.ok(walks > 1 && grazes > 1)
  assert.equal(saved.changes(t.game).length, 0)
  const e = spawnEnemy(t.s, 'wolf', { x: h.motion.x + 2.1, z: h.motion.z + 0.12 })
  const start = dist(h.motion, e)
  t.step()
  assert.equal(h.motion.mode, 'flee')
  t.step(55)
  assert.ok(dist(h.motion, e) > start + 3)
})

test('rider poses follow one interpolated transform and release on the crash snapshot', () => {
  const { t, h } = pair()
  const prediction = new Prediction(t.b)
  prediction.reconcile(t.b, structuredClone(t.s))
  const controls = { x: 0, z: 1, yaw: 0 }
  for (let i = 0; i < 120; i++) {
    move(t, 1)
    const s = structuredClone(t.s)
    prediction.reconcile(s.players.b, s)
    const [local, driver] = prediction.advance(controls, 1 / 60)
    if (h.riders.length) {
      const view = prediction.drivingView(s)
      assert.ok(Math.abs(dist(local, view.horse!.motion) - 0.51) < 0.0001)
      assert.ok(Math.abs(dist(driver, view.horse!.motion) - 0.32) < 0.0001)
    }
  }
  assert.equal(prediction.local.horse, null)
  assert.ok(prediction.local.knock)
})
