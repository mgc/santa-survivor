import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { movement } from '../src/client/keys.ts'
import { diff, dist, forward, type Vec } from '../src/game/geometry.ts'
import { cargoSize } from '../src/game/hauling.ts'
import { placement } from '../src/game/inventory.ts'
import { icePatches, onIce } from '../src/game/ice.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { timber } from '../src/game/terrain.ts'
import type { Sled } from '../src/game/world.ts'
import { Trial, trialMap } from './simulation.ts'

// Broad eastern ice and a steep approach to Timber Run.
trialMap(16)

const yard = { x: 0, z: 19 }
function rig(mode: 'push' | 'ride', start: Vec = yard, yaw = 0, loaded = false) {
  const t = new Trial()
  const { s, a } = t
  const v: Sled = {
    ...start,
    yaw,
    id: ++s.serial,
    vx: 0,
    vz: 0,
    riders: [],
    pusher: '',
    cargo: loaded
      ? Array.from({ length: 4 }, () => ({
          kind: 'bundle',
          id: ++s.serial,
          items: ['wood', 'wood', 'wood', 'wood'],
        }))
      : [],
  }
  s.sleds.push(v)
  const dir = forward(yaw)
  t.by(a.id, v, -dir.x * 1.45, -dir.z * 1.45)
  t.ok(a.id, mode)
  function step(f = 1, r = 0, look = yaw, coast = false) {
    const input = movement(look, f, r, true, coast)
    t.game.input(a.id, { ...input, round: s.round, seq: ++t.sequence }, s.now)
    t.step()
    return Math.hypot(v.vx, v.vz)
  }
  return { t, v, step }
}

test('a brief D tap trims the line without swinging the runners around the pusher', () => {
  const { t, v, step } = rig('push')
  for (let i = 0; i < 24; i++) step()
  for (let i = 0; i < 3; i++) {
    const before = { ...v }
    step(1, 1)
    assert(dist(v, before) * tune.hz < 6.4)
    assert(Math.abs(diff(v.yaw, before.yaw)) < 0.11)
    const dir = forward(v.yaw)
    assert(Math.abs(t.a.x - (v.x - 1.45 * dir.x)) < 1e-8)
    assert(Math.abs(t.a.z - (v.z - 1.45 * dir.z)) < 1e-8)
  }
  assert(v.x > 0.05 && v.x < 0.15)
  for (let i = 0; i < 15; i++) step()
  assert(Math.abs(v.yaw) < 0.002)
})

test('mouse steering takes the short turn across pi, and reverse keeps both seats facing forward', () => {
  for (const mode of ['push', 'ride'] as const) {
    const { v, step } = rig(mode, { x: 0, z: 12 }, Math.PI - 0.1, true)
    const look = -Math.PI + 0.1
    for (let i = 0; i < 3; i++) step(1, 0, look)
    assert(Math.abs(diff(look, v.yaw)) < 0.09)
    for (let i = 0; i < 20; i++) step(1, 0, look)
    assert(Math.abs(diff(look, v.yaw)) < 0.001)
    for (let i = 0; i < 20; i++) {
      step(-1, 0, look)
      assert(Math.abs(diff(look, v.yaw)) < 0.001)
    }
    assert(v.vz < -2)
  }
})

test('downhill glide follows the mouse with W released and matches riding even with speed upgrades', () => {
  const push = rig('push', timber, Math.PI, true)
  const ride = rig('ride', timber, Math.PI, true)
  push.t.s.owned.push('walk')
  push.t.a.footwear = { kind: 'shoes', id: ++push.t.s.serial }
  for (let i = 0; i < 33; i++) {
    const yaw = Math.PI + Math.max(0, i - 20) * 0.02
    const look = diff(yaw, 0)
    const speed = push.step(i < 6 ? 1 : 0, 0, look, i >= 6)
    const seated = ride.step(1, 0, look)
    assert(push.v.gliding && ride.v.gliding)
    assert(Math.abs(speed - seated) < 1e-7)
    assert(dist(push.v, ride.v) < 1e-7)
    if (i > 12) assert(speed > 10)
  }
  assert(push.v.x < timber.x - 0.15)
})

test('a full sled glides under the handles and crosses the ice after the pusher lets go', () => {
  const { x, z } = icePatches[1]
  const { t, v, step } = rig('push', { x: x - 8.5, z }, Math.PI / 2, true)
  for (let i = 0; i < 22; i++) step()
  assert(onIce(v.x, v.z) && v.vx > 6)
  const entry = v.x
  for (let i = 0; i < 10; i++) step(0, 0, Math.PI / 2, true)
  assert(v.gliding && v.x > entry + 2 && v.vx > 6)
  assert(onIce(t.a.x, t.a.z) && !t.a.slip && !t.a.iceSteps)
  t.ok('a', 'push', {}, v.yaw, 0)
  assert(!v.pusher && !t.a.sled)
  t.step(tune.hz)
  assert(v.x > entry + 8 && v.vx > 5 && t.a.slip)
  t.step(tune.hz)
  assert(!onIce(v.x, v.z) && !v.vx && v.x > x + 5)
  assert.equal(cargoSize(v), tune.sledCapacity)
})

test('a released sled rolls through the foot of the hill, then stops in the level yard', () => {
  for (const mode of ['push', 'ride'] as const) {
    const { v, step } = rig(mode, { x: -6.5, z: -22 }, Math.PI)
    for (let i = 0; i < 9; i++) step()
    assert(v.vz > 9 && v.vz < 10.5 && v.gliding)
    for (let i = 0; i < 3 * tune.hz; i++) step(0, 0, Math.PI, true)
    assert(v.z > -10 && v.z < 0)
    assert.equal(v.vz, 0)
    assert(!v.gliding)
  }
})

test('the downhill run builds up to full speed on the long steep section', (t) => {
  // This descent keeps a straight, unobstructed stretch for two seconds.
  trialMap(24)
  t.after(() => trialMap(16))
  for (const mode of ['push', 'ride'] as const) {
    const { v, step, t } = rig(mode, timber, Math.PI)
    t.s.day = 3
    t.s.lastStormDay = 2
    for (let tick = 0; tick < 2 * tune.hz; tick++) {
      const speed = step(tick < 12 ? 1 : 0, 0, Math.PI, tick >= 12)
      assert(speed <= tune.sledTopSpeed + 1e-6)
      if (tick < tune.hz) assert(speed < tune.fullSpeed * tune.sledTopSpeed)
    }
    assert(v.gliding && v.vz > tune.sledTopSpeed - 0.1)
  }
})

test('a parked sled stays put, braking ends a glide and stale input cannot drive downhill', () => {
  for (const mode of ['push', 'ride'] as const) {
    const { t, v, step } = rig(mode, timber, Math.PI)
    for (let i = 0; i < 20; i++) step(0, 0, 1, true)
    assert(dist(timber, v) < 1e-8)
    for (let i = 0; i < 8; i++) step()
    assert(v.gliding)
    for (let i = 0; i < 14; i++) step(-1)
    assert(!v.gliding)
    assert(v.vz < 0 && v.vz > -6)
    for (let i = 0; i < 8; i++) step()
    step(0, 0, Math.PI, true)
    assert(v.gliding)
    t.step(2 * tune.hz)
    assert(!v.gliding)
    assert.equal(v.vz, 0)
  }
})

test('a second rider adds no uphill power, and a pusher takes priority over a rider', () => {
  const { t, v, step } = rig('ride', { x: 12, z: -74 }, 0, true)
  t.by('b', v, 1.55, 0)
  t.ok('b', 'ride')
  for (let i = 0; i < 22; i++) step()
  assert(-v.vz > 0.5 && -v.vz < 1)
  t.ok('b', 'ride')
  t.by('b', v, 0, 1.45)
  t.ok('b', 'push')
  for (let i = 0; i < 12; i++) {
    t.game.input('b', { round: t.s.round, seq: ++t.sequence, x: 0, z: -1, yaw: 0 }, t.s.now)
    step(-1)
  }
  assert(-v.vz > 4.5 && !v.gliding)
  assert.equal(t.a.vz, v.vz)
})

test('a reversing pusher hits the yard boundary with the handles still attached and can pull clear', () => {
  // Back into the fence beside the south gate.
  const { t, v, step } = rig('push', { x: 5, z: 19 })
  for (let i = 0; i < 60; i++) step(-1)
  assert.equal(v.vz, 0)
  assert(Math.abs(dist(v, t.a) - 1.45) < 1e-6)
  assert(free(t.a, tune.radius - 0.002, t.s))
  for (let i = 0; i < 10; i++) step()
  assert(v.vz < -6)
})

test('A/D trim stays the same during a glide, and cancelling input stops the sled', () => {
  const hold = rig('push', timber, Math.PI)
  const coast = rig('push', timber, Math.PI)
  for (let i = 0; i < 16; i++) {
    const r = i > 7 ? 1 : 0
    hold.step(1, r)
    coast.step(i < 6 ? 1 : 0, r, Math.PI, i >= 6)
    assert(dist(coast.v, hold.v) < 1e-7)
  }
  assert(Math.abs(diff(Math.PI, coast.v.yaw)) < 0.48)
  for (let i = 0; i < 12; i++) coast.step(0)
  assert.equal(coast.v.gliding, false)
  assert.equal(coast.v.vz, 0)
})

test('the camera aims along W over the sled even while the pusher swings around a bend', () => {
  const { t, v, step } = rig('push', timber, Math.PI)
  const camera = new Follow()
  camera.reset(t.a)
  camera.resize(1280, 720)
  for (let i = 0; i < 90; i++) camera.update(t.a, 1 / 60, [t.a], undefined, t.s)
  assert(Math.abs(camera.anchor.z - v.z) < 1e-6)
  assert(Math.abs(diff(-camera.camera.rotation.y, Math.PI)) < 1e-6)
  camera.yaw = Math.PI - 0.36
  step(1, 0, camera.yaw)
  const k = 1 - Math.exp(-19 / 60)
  camera.update(t.a, 1 / 60, [t.a], undefined, t.s)
  assert(Math.abs(camera.anchor.x - (timber.x + k * (v.x - timber.x))) < 1e-6)
  assert(Math.abs(diff(-camera.camera.rotation.y, camera.yaw)) < 1e-6)
})

test('free look leaves the kit aimed, lifts the view and returns to the same preview', () => {
  for (const kind of ['trap', 'sled'] as const) {
    const { a, s } = new Trial()
    Object.assign(a, { x: 0, z: 9, yaw: 0, hand: { id: ++s.serial, kind } })
    const f = new Follow()
    f.reset(a)
    const settle = () => {
      for (let i = 0; i < 120; i++) f.update(a, 1 / 60, [a], undefined, s)
    }
    settle()
    const position = f.camera.position.clone()
    const preview = placement(a, s)
    const pitch = f.pitch
    assert(preview && !preview.blocked)
    f.camera.freeLook.active = true
    f.orbit(Math.PI / 2, -0.13)
    settle()
    assert.equal(f.yaw, 0)
    assert.equal(f.pitch, pitch)
    assert(Math.abs(f.camera.rotation.y + Math.PI / 2) < 0.001)
    assert(f.camera.position.y < position.y - 2)
    assert.deepEqual(placement(a, s), preview)
    f.camera.freeLook.active = false
    settle()
    assert(f.camera.position.distanceTo(position) < 0.01)
  }
})

test('the pusher can look behind without steering the sled around', () => {
  const { t, v, step } = rig('push')
  const f = new Follow()
  f.reset(t.a)
  f.camera.freeLook.active = true
  f.orbit(Math.PI, 0)
  for (let i = 0; i < 15; i++) {
    step(1, 0, f.yaw)
    f.update(t.a, 1 / 60, [t.a], undefined, t.s)
  }
  assert(Math.cos(f.camera.rotation.y) < -0.99)
  assert(v.vz < 0 && Math.abs(v.vx) < 0.001)
  f.reset(t.a)
  assert.deepEqual(f.camera.freeLook, { active: false, yaw: 0, pitch: 0 })
})
