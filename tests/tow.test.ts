import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { Follow } from '../src/camera.ts'
import { movement } from '../src/client/keys.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { spawnPresent } from '../src/game/big-present.ts'
import { offset } from '../src/game/cannon-body.ts'
import { bearing, diff, dist, type Vec } from '../src/game/geometry.ts'
import { cargoSize, driver } from '../src/game/hauling.ts'
import { atRest, requestHorse, settleHorse } from '../src/game/horse.ts'
import { horsePress, target } from '../src/game/interaction.ts'
import { clear, free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { bridge, elevation, onBridge, pond, routes } from '../src/game/terrain.ts'
import type { Sled } from '../src/game/world.ts'
import { bench } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

function rig(gap = 3.4, start = { x: 0, z: 19.8, yaw: 0 }) {
  const t = new Trial(4)
  t.next()
  t.next()
  const { s } = t
  const h = s.horse!
  h.parked = start
  h.motion = atRest(start, s.now)
  h.tamedAt = s.now
  h.name = 'Bracken'
  const v: Sled = {
    ...offset(start, 0, -gap),
    yaw: start.yaw,
    id: ++s.serial,
    cargo: [],
    riders: [],
    pusher: '',
    vx: 0,
    vz: 0,
  }
  s.sleds.push(v)
  function ropes(id = 'a') {
    const mid = { x: (v.x + h.motion.x) / 2, z: (v.z + h.motion.z) / 2, yaw: bearing(v, h.motion) }
    const q = offset(mid, 1.1, 0)
    return t.by(id, mid, q.x - mid.x, q.z - mid.z)
  }
  function hitch() {
    const p = ropes()
    assert.equal(target(p, s)?.action, 'hitch')
    t.ok(p.id, 'e')
    assert(v.hitched)
  }
  function mount() {
    const p = t.by('a', h.motion, 1.42, 0)
    assert.equal(target(p, s)?.action, 'ride')
    t.ok('a', 'e')
    assert.equal(t.a.horse, 'front')
  }
  return { t, s, h, v, hitch, mount, ropes }
}

function drive(t: Trial, ticks: number, yaw = 0, throttle = 1, id = 'a') {
  for (let i = 0; i < ticks; i++) {
    const u = movement(yaw, throttle, 0, true)
    t.game.input(id, { ...u, round: t.s.round, seq: ++t.sequence }, t.s.now)
    t.step()
  }
}

test('E from the handles releases the pusher, then E at the ropes frees the sled', () => {
  const { t, s, h, v, ropes } = rig(5.4, { x: 0, z: 16, yaw: 0 })
  t.by('a', v, 0, 1.45)
  t.ok('a', 'push')
  drive(t, 2 * tune.hz)
  assert(Math.abs(dist(v, h.motion) - 3.2) < 0.001)
  assert.equal(target(t.a, s)?.label, 'Hitch sled to Bracken')
  t.ok('a', 'e')
  assert(v.hitched)
  assert.equal(t.a.sled, 0)
  assert.equal(t.a.pushing, false)
  assert.equal(v.pusher, '')
  assert.match(t.send('a', 'push')!, /Unhitch/)
  const parked = { x: h.motion.x, z: h.motion.z }
  drive(t, 10 * tune.hz, 0, 0)
  assert.equal(dist(h.motion, parked), 0)
  assert.equal(target(ropes(), s)?.label, 'Unhitch sled')
  t.ok('a', 'e')
  assert(!v.hitched)
  t.by('a', v)
  t.ok('a', 'push')
  assert.equal(v.pusher, 'a')
})

test('a tame horse needs a clear, aligned sled and only accepts the requested one', () => {
  const { t, s, h, v, ropes } = rig()
  const pos = { x: v.x, z: v.z }
  for (const [dx, dz] of [
    [0, -3],
    [3, 0],
    [-2, 3.5],
    [0, 5.2],
  ]) {
    v.x = h.motion.x + dx
    v.z = h.motion.z + dz
    assert.notEqual(target(ropes(), s)?.action, 'hitch')
  }
  Object.assign(v, pos)
  h.tamedAt = null
  assert.notEqual(target(ropes(), s)?.action, 'hitch')
  h.tamedAt = s.now
  s.defenses.push({
    x: v.x,
    z: v.z - 1.7,
    yaw: 0,
    id: ++s.serial,
    kind: 'barricade',
    hp: 60,
    hitAt: 0,
    fireAt: 0,
  })
  assert.notEqual(target(ropes(), s)?.action, 'hitch')
  s.defenses.length = 0
  const other = { ...v, id: ++s.serial }
  s.sleds.push(other)
  requestHorse(s, t.a, 'hitch', false, v.id)
  v.x += 5
  settleHorse(s)
  assert(!v.hitched && !other.hitched)
  requestHorse(s, t.a, 'hitch', false, other.id)
  settleHorse(s)
  assert(other.hitched)
  v.x -= 5
  requestHorse(s, t.a, 'hitch', false, v.id)
  settleHorse(s)
  assert(!v.hitched && other.hitched)
})

test('two queued E presses cannot turn a hitch into an unhitch or a berry offer into a ride', () => {
  const { t, s, h, v, ropes } = rig()
  const queue = () => {
    const { yaw, id } = t.a
    const intent = horsePress(s, id, yaw)
    assert(intent)
    return () =>
      t.game.press(id, { key: 'e', round: s.round, seq: ++t.sequence, yaw, ...intent }, s.now)
  }
  h.tamedAt = null
  for (const id of ['a', 'b']) {
    const p = t.by(id, h.motion, id === 'a' ? 1.4 : -1.4, 0)
    p.hand = { kind: 'bundle', items: ['berry'], id: ++s.serial }
  }
  const offer = queue()
  t.ok('b', 'e')
  offer()
  assert.equal(h.tamer, 'b')
  assert.deepEqual(h.riders, [])
  assert.equal(t.a.hand?.kind, 'bundle')
  t.a.hand = null
  ropes()
  ropes('b')
  const hitch = queue()
  t.ok('b', 'e')
  hitch()
  assert(v.hitched)
  const release = queue()
  t.ok('b', 'e')
  release()
  assert(!v.hitched)
})

test('a big present in the gap blocks the hitch even from the handles', () => {
  const { t, s, h, v } = rig(3.8, { x: 0, z: 15, yaw: 0 })
  t.by('a', v, 0, 1.45)
  t.ok('a', 'push')
  assert.equal(target(t.a, s)?.action, 'hitch')
  spawnPresent(s, { ...offset(h.motion, 0, -1.9), yaw: 0 })
  assert.notEqual(target(t.a, s)?.action, 'hitch')
  requestHorse(s, t.a, 'hitch', true, v.id)
  assert(!v.hitched && t.a.pushing)
})

test('two sled passengers and their load follow the horse through a curve without steering it', () => {
  const { t, s, h, v, hitch, mount } = rig(3.1)
  t.by('b', v, 1.3, 0)
  t.b.hand = { kind: 'bundle', id: ++s.serial, items: ['ore', 'stick', 'wood', 'stone'] }
  t.ok('b', 'e')
  assert.equal(cargoSize(v), 4)
  for (const id of ['b', 'c']) {
    t.by(id, v, -1.2, 0)
    t.ok(id, 'ride')
  }
  hitch()
  assert(!driver(v))
  mount()
  const initial = { x: v.x, z: v.z }
  drive(t, 8)
  assert.equal(dist(v, initial), 0)
  assert(h.motion.z < 19.6)
  const trail: Vec[] = [{ x: 0, z: 19.8 }]
  for (let i = 0; i < 61; i++) {
    const yaw = Math.min(Math.PI / 2, Math.max(0, i - 17) * 0.045)
    t.game.input('b', { x: -1, z: 0, yaw: -Math.PI / 2, round: s.round, seq: ++t.sequence }, s.now)
    drive(t, 1, yaw)
    trail.push({ x: h.motion.x, z: h.motion.z })
    const gap = dist(h.motion, v)
    assert(gap > 2.45 && gap < 4.51, 'rope length ' + gap)
    if (v.z < 19.8) assert(Math.min(...trail.map((q) => dist(v, q))) < 0.5)
    for (const id of v.riders) {
      const p = s.players[id]
      assert.equal(p.sled, v.id)
      assert(Math.abs(dist(p, v) - Math.hypot(0.4, 0.55)) < 0.001)
      assert.equal(p.face, v.yaw)
    }
  }
  assert(v.x > 2)
  assert(Math.abs(diff(v.yaw, bearing(v, h.motion))) < 0.32)
  assert.deepEqual(v.riders, ['b', 'c'])
  assert.equal(cargoSize(v), 4)
  drive(t, 60, Math.PI / 2, 0)
  t.ok('b', 'ride')
  t.by('b', v, 0, 1.4)
  t.ok('b', 'e')
  assert.equal(cargoSize(v), 0)
  assert.equal(t.b.hand?.kind, 'bundle')
})

test('a full gallop crash also downs the hitched sled passengers above Easy', () => {
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const { t, s, h, v, hitch, mount } = rig()
    s.difficulty = difficulty
    const load = { kind: 'axe' as const, id: ++s.serial }
    v.cargo.push(load)
    hitch()
    mount()
    t.by('b', h.motion, 0, -1.5)
    t.ok('b', 'e')
    for (const id of ['c', 'd']) {
      t.by(id, v, 0, 1.28)
      t.ok(id, 'ride')
    }
    for (let i = 0; i < 150 && h.riders.length; i++) drive(t, 1)
    assert.deepEqual(h.riders, [])
    assert(v.hitched)
    assert.deepEqual(v.cargo, [load])
    if (difficulty === 'easy') {
      assert.equal(h.motion.mode, 'bounce')
      assert.deepEqual(v.riders, ['c', 'd'])
      assert.deepEqual(t.ids.map((id) => s.players[id].hp), [65, 65, 100, 100])
    } else {
      assert.equal(v.crashAt, s.now)
      assert.deepEqual(v.riders, [])
      assert(t.ids.every((id) => !s.players[id].hp))
      assert.equal(s.phase, 'defeat')
    }
  }
})

test('the wider runners can ram a crafted barrel that the horse just cleared', () => {
  const { t, s, v, hitch, mount } = rig()
  s.owned.push('cane', 'pickaxe', 'barrel')
  s.stock.stick = 8
  s.stock.ore = 2
  t.by('c', bench)
  t.ok('c', 'craft', { choice: 'barrel' })
  const powder = s.barrels.at(-1)!
  t.by('c', { x: 1.08, z: 12 }, 0, 2.28)
  t.ok('c', 'e')
  t.by('c', bench)
  const kit = { kind: 'axe' as const, id: ++s.serial }
  v.cargo.push(kit)
  hitch()
  mount()
  t.by('b', v, 1.3, 0)
  t.ok('b', 'ride')
  for (let i = 0; i < 3 * tune.hz && s.barrels.includes(powder); i++) drive(t, 1)
  assert(!s.barrels.includes(powder))
  assert.equal(s.flashes.filter((f) => f.kind === 'blast' && f.barrelId === powder.id).length, 1)
  assert.equal(t.b.hp, 0)
  assert.equal(t.b.sled, 0)
  assert(v.hitched && !v.riders.length)
  assert.deepEqual(v.cargo, [kit])
})

test('backing up compresses the gap and the runners stop at a barricade', () => {
  const { t, s, h, v, hitch, mount } = rig(3.8, { x: 0, z: 13, yaw: 0 })
  hitch()
  mount()
  const wall = {
    x: 0,
    z: 20,
    yaw: 0,
    id: ++s.serial,
    kind: 'barricade' as const,
    hp: 60,
    hitAt: 0,
    fireAt: 0,
  }
  s.defenses.push(wall)
  drive(t, 100, 0, -1)
  assert(v.z > 18 && free(v, 0.78, s))
  assert(dist(v, h.motion) > 2.4 && dist(v, h.motion) < 2.8)
  assert(v.hitched && t.a.horse)
  drive(t, 42)
  assert(v.z < 17 && v.hitched)
})

test('a low-speed U-turn swings the runners around without flinging them sideways', () => {
  const { t, h, v, hitch, mount } = rig(3.55, { x: 0, z: 18, yaw: 0 })
  hitch()
  mount()
  drive(t, 57, 0, 0.34)
  let speed = Math.hypot(v.vx, v.vz)
  for (let i = 0; i < 100; i++) {
    drive(t, 1, Math.PI, 0.34)
    const next = Math.hypot(v.vx, v.vz)
    assert(next < 7 && Math.abs(next - speed) < 1.6)
    assert(Math.abs(diff(h.motion.yaw, bearing(v, h.motion))) < 1.06)
    speed = next
  }
  assert(v.vz > 4 && v.z < h.motion.z)
})

test('the ropes can brush the corner of the bridge without pinning the team', () => {
  // A tight entry from the west bank, with the horse just inside the north
  // railing and the sled still partway around the corner.
  const { t, s, h, v, mount } = rig(3.5, { x: bridge.x - 4.63, z: bridge.z - 1.55, yaw: 1.78 })
  Object.assign(v, { x: bridge.x - 7.95, z: bridge.z - 2.75, yaw: 1.95, hitched: true })
  mount()
  for (let i = 0; i < 48; i++) {
    drive(t, 1, 1.78)
    assert(free(v, 0.78, s) && clear(v, h.motion, undefined, s, undefined, 0.37))
  }
  assert(onBridge(v.x, v.z) && v.hitched)
})

test('a full load and four elves cross the Holly Hollow bridge and return to the yard', (test) => {
  trialMap(6)
  test.after(() => trialMap(1))
  const road = routes.west.toReversed()
  const { t, s, h, v, hitch, mount } = rig(3.55, { ...road[0], yaw: bearing(road[0], road[1]) })
  for (let i = 0; i < 4; i++) {
    t.by('b', v, 0, 1.3)
    t.b.hand = { id: ++s.serial, kind: 'bundle', items: ['wood', 'wood', 'wood', 'wood'] }
    t.ok('b', 'e')
  }
  assert.equal(cargoSize(v), tune.sledCapacity)
  hitch()
  mount()
  t.by('b', h.motion, -1.5, 0)
  t.ok('b', 'e')
  for (const id of ['c', 'd']) {
    t.by(id, v, 0, 1.28)
    t.ok(id, 'ride')
  }
  let crossed = false
  for (const q of road.slice(1)) {
    for (let i = 0; dist(h.motion, q) > 1.65; i++) {
      assert(i < 120, 'stuck on the way to ' + JSON.stringify(q))
      drive(t, 1, bearing(h.motion, q), 0.6)
      assert(free(v, 0.78, s) && dist(v, h.motion) < 4.51)
      crossed ||= onBridge(v.x, v.z)
    }
  }
  assert(crossed && v.hitched)
  assert.deepEqual(h.riders, ['a', 'b'])
  assert.deepEqual(v.riders, ['c', 'd'])
  assert.equal(cargoSize(v), tune.sledCapacity)
})

test('horse and runner poses arrive together, with stationary checkpoints for late arrivals', () => {
  const { t, s, h, v, hitch, mount, ropes } = rig()
  const copy = replica(t.game)
  hitch()
  assert(copy.sync().sleds[0].hitched)
  mount()
  copy.sync()
  const count = copy.commits
  const stream = new MotionStream()
  const before = beforeStep(s)
  drive(t, 40)
  const packet = stream.frame(t.game, 'a', before)!
  assert.deepEqual(packet.horse?.sled?.id, v.id)
  assert(!packet.sleds)
  copy.sync()
  assert.equal(copy.commits, count)
  t.ok('a', 'e')
  copy.sync()
  const arrival = copy.join()
  assert(arrival.sleds[0].hitched)
  assert.equal(dist(arrival.sleds[0], v), 0)
  assert.equal(dist(arrival.horse!.motion, h.motion), 0)
  drive(t, 45, 0, 0)
  ropes('c')
  t.ok('c', 'e')
  assert(!v.hitched)
  assert(!copy.sync().sleds[0].hitched)
  assert.equal(dist(copy.join().sleds[0], v), 0)
})

test('an empty saddle still tows the runners until a slide on ice finishes', () => {
  const { t, h, v, hitch, mount } = rig(3.5, { x: pond.x - 4, z: pond.z, yaw: Math.PI / 2 })
  hitch()
  mount()
  h.motion.vx = 6
  const start = v.x
  t.ok('a', 'e')
  t.step(18)
  assert.equal(h.motion.mode, 'slide')
  assert(v.x > start + 2 && v.vx > 0)
  t.step(110)
  assert(h.parked.x > pond.x + pond.r)
  assert.equal(dist(h.motion, h.parked), 0)
  assert(v.hitched && !v.vx && !v.vz && dist(v, h.parked) < 4.51)
})

test('the overnight checkpoint parks both ends, clears the seats and keeps the load', () => {
  const { t, s, h, v, hitch, mount } = rig()
  v.cargo.push({ id: ++s.serial, kind: 'axe' })
  t.by('b', v, 1.35, 0)
  t.ok('b', 'ride')
  hitch()
  mount()
  const copy = replica(t.game)
  drive(t, 49)
  const stop = { x: v.x, z: v.z }
  assert(stop.z < 17)
  t.next()
  assert.equal(s.day, 4)
  for (const state of [s, copy.sync(), copy.join()]) {
    const sled = state.sleds[0]
    assert(sled.hitched)
    assert.deepEqual(sled.cargo, v.cargo)
    assert.deepEqual(sled.riders, [])
    assert.deepEqual(state.horse!.riders, [])
    assert.equal(dist(sled, stop), 0)
    assert.equal(dist(state.horse!.motion, h.motion), 0)
  }
})

test('a motion packet can precede the hitch, but cannot move the sled after release', () => {
  const { t, s, h, v, hitch, mount, ropes } = rig()
  t.by('b', v, -1.3, 0)
  t.ok('b', 'ride')
  const remote = new Shift(42, 1)
  remote.coordinator = false
  const incoming = new Projection()
  const out = new MotionStream()
  const receiver = new MotionStream()
  incoming.read(remote, createDoc(t.game, 'a'), s.now, true)
  hitch()
  mount()
  const attached = createDoc(t.game, 'a')
  const before = beforeStep(s)
  drive(t, 44)
  const packet = structuredClone(out.frame(t.game, 'a', before)!)
  receiver.receive(remote, packet, 'a')
  assert(dist(remote.s.sleds[0], v) > 3)
  incoming.read(remote, attached, s.now)
  receiver.hydrate(remote.s)
  assert.equal(dist(remote.s.horse!.motion, h.motion), 0)
  assert.equal(dist(remote.s.sleds[0], v), 0)
  assert.equal(dist(remote.s.players.b, t.b), 0)
  drive(t, 48, 0, 0)
  ropes('c')
  t.ok('c', 'e')
  incoming.read(remote, createDoc(t.game, 'a'), s.now)
  receiver.receive(remote, { ...packet, tick: packet.tick + 1 }, 'a')
  assert(!remote.s.sleds[0].hitched)
  assert.equal(driver(remote.s.sleds[0]), 'b')
  assert.equal(dist(remote.s.sleds[0], v), 0)
  assert.equal(dist(remote.s.horse!.motion, h.motion), 0)
})

test('the default driving view fits the saddle and rear rail above the controls', () => {
  const { t, s, h, v, hitch, mount } = rig(4.5)
  hitch()
  mount()
  const view = new Follow()
  view.resize(1280, 720)
  view.reset(t.a)
  const screenY = (q: Vec, height: number) => {
    const at = new Vector3(q.x, elevation(q.x, q.z) + height, q.z)
    return (1 - at.project(view.camera).y) / 2
  }
  for (const yaw of [0, 0.6, -1.1]) {
    view.yaw = yaw
    for (let i = 0; i < 90; i++) view.update(t.a, 1 / 60, [t.a], undefined, s)
    assert(screenY(t.a, 3.74) > 0.1)
    assert(screenY(offset(v, 0, -1.15), 0.05) < 0.82)
    assert(screenY(offset(h.motion, 0, 15), 0) > 0)
  }
})
