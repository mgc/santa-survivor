import assert from 'node:assert/strict'
import test from 'node:test'
import { Prediction } from '../src/client/prediction.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import type { Vec } from '../src/game/geometry.ts'
import { ice, icePatches, onIce, onPond } from '../src/game/ice.ts'
import { target } from '../src/game/interaction.ts'
import { free, speed } from '../src/game/movement.ts'
import { stepLength, tune } from '../src/game/rules.ts'
import { elevation, groundElevation, pond } from '../src/game/terrain.ts'
import { cabin, spawn, wood } from '../src/game/yard.ts'
import type { Sled } from '../src/game/world.ts'
import { snowHeight } from '../src/snow.ts'
import { Trial } from './simulation.ts'

const [west, east] = icePatches
const dt = 1 / tune.hz

function travel(t: Trial, x: number, ticks = 1, z = 0) {
  for (let i = 0; i < ticks; i++) {
    const u = { x, z, yaw: Math.atan2(x, -z), round: t.s.round, seq: ++t.sequence }
    t.game.input('a', u, t.s.now)
    t.step()
  }
}

test('two level, walkable sheets leave snow at spawn and up the central lane', () => {
  assert.equal(icePatches.length, 2)
  assert(west.x < wood.x && west.z > wood.z + 6)
  assert(onIce(-15, 18) && !onIce(cabin.x, 3.42))
  for (const p of spawn) assert(!onIce(p.x, p.z))
  for (let z = -3; z < 16; z += 0.25) {
    for (const x of [-5, 0, 5]) assert(!onIce(x, z))
  }
  for (const p of icePatches) {
    for (let x = p.x - 4; x <= p.x + 4; x += 0.25) {
      assert(onIce(x, p.z) && free({ x, z: p.z }, 0.79))
      assert.equal(snowHeight(x, p.z), 0)
    }
    assert(!onIce(p.x, p.z + 5))
    assert(!onIce(p.x, p.z - 5))
  }
})

test('the fen is level and walkable above the original submerged basin', () => {
  assert(groundElevation(pond.x, pond.z) < pond.h - 0.5)
  for (let i = 0; i < 24; i++) {
    const a = (Math.PI * i) / 12
    for (let r = 0; r < 7; r += 0.25) {
      const x = pond.x + r * Math.cos(a)
      const z = pond.z + r * Math.sin(a)
      assert.equal(onIce(x, z), r <= pond.r)
      assert(free({ x, z }, 0.79))
      if (onPond(x, z)) {
        assert.equal(elevation(x, z), pond.h)
        assert.equal(snowHeight(x, z), pond.h)
      }
    }
  }
})

test('walking out from the wisp bank gives the same three strides and recovery', () => {
  const t = new Trial()
  const p = t.by('a', pond, 0, 8)
  const falls: number[] = []
  for (let i = 0; i < 114; i++) {
    const up = !p.slip
    travel(t, 0, 1, -1)
    if (up && p.slip) falls.push(p.z)
  }
  assert.equal(falls.length, 2)
  assert(Math.abs(pond.z + pond.r - falls[0] - 3 * stepLength(tune.speed)) < 0.4)
  assert(!p.slip && !p.iceSteps && p.z < pond.z - pond.r)
})

test('a sharp turn and a release keep entry momentum on ice, with normal grip on the snow', () => {
  const t = new Trial()
  t.by('a', west, -2, 0)
  t.a.vx = tune.speed
  travel(t, 0, 6, 1)
  assert(t.a.vx > 4.6 && t.a.vz > 0 && t.a.vz < 1)
  travel(t, 0, 5)
  assert(t.a.vx > 4.4)
  t.by('a', west, 4.6, 0)
  t.a.vx = tune.speed
  travel(t, 0, 8)
  assert(!onIce(t.a.x, t.a.z))
  assert.equal(t.a.vx, 0)
  assert.equal(t.a.iceSteps, 0)
  assert(!t.a.slip)
})

test('three grounded strides trigger a harmless slide, even after letting go of the keys', () => {
  const t = new Trial()
  const p = t.by('a', west, -3.35, 0)
  p.hand = { id: ++t.s.serial, kind: 'bundle', items: ['wood', 'wood'] }
  const cargo = structuredClone(p.hand)
  t.s.owned.push('shoes')
  assert(speed(p, t.s) < tune.speed)
  t.step(90)
  assert(!p.slip && !p.iceSteps)
  p.vx = 5
  let steps = 0
  for (let i = 0; i < 40 && !p.slip; i++) {
    const x = p.x
    t.step()
    steps += (p.x - x) / stepLength(p.vx)
  }
  assert(steps >= 3 && steps < 3.2)
  const fall = t.a.slip
  assert(fall && !fall.riseAt)
  const at = p.x
  t.send('a', 'jump')
  t.send('a', 'x')
  t.step(90)
  assert(p.x - at > 1.5 && onIce(p.x, p.z))
  assert.equal(p.vx, 0)
  assert.equal(p.y, 0)
  assert.equal(p.hp, 100)
  assert.deepEqual(p.hand, cargo)
  assert(!p.knock && !target(p, t.s) && !t.s.blood.length)
  assert.deepEqual(p.slip, fall)
  travel(t, -1, 1)
  assert(t.a.slip?.riseAt && t.a.slip.riseAt > fall.at + ice.fallTime)
  assert(!fall.riseAt, 'an older snapshot must keep its own pose')
  travel(t, -1, 12)
  assert(!t.a.slip && t.a.vx < 0 && t.a.iceSteps > 0)
})

test('holding a direction across either patch gives fresh steps between two falls and gets out', () => {
  for (const patch of icePatches) {
    const t = new Trial()
    const p = t.by('a', patch, -3.35, 0)
    const falls: number[] = []
    let recovered = 0
    for (let tick = 0; tick < 125; tick++) {
      const down = !!p.slip
      travel(t, 1)
      if (p.slip && !down) falls.push(p.x)
      if (!p.slip && down) recovered++
    }
    assert.equal(falls.length, 2)
    assert(falls[1] - falls[0] > 4)
    assert.equal(recovered, 2)
    assert(p.x > patch.x + 6 && !p.slip && !p.iceSteps)
  }
})

test('the entire crew can slip together and each elf can get up independently', () => {
  const t = new Trial(6)
  const crew = Object.values(t.s.players)
  for (const p of crew) {
    const side = p.i < 3 ? -1 : 1
    t.by(p.id, side < 0 ? west : east, -3 * side, 0.87 * ((p.i % 3) - 1))
    p.vx = side * tune.speed
  }
  t.step(84)
  assert.equal(t.s.phase, 'working')
  assert(crew.every((p) => p.slip && !p.vx && p.hp === 100))
  travel(t, 1, 13)
  assert(!t.a.slip && t.a.vx > 0)
  assert(crew.every((p) => p === t.a || (p.slip && !p.slip.riseAt)))
})

test('airtime and pushing into a wall do not accumulate footsteps or trapped speed', () => {
  const t = new Trial()
  const p = t.by('a', west, -2, 0)
  t.send('a', 'jump')
  travel(t, 1, 17)
  assert(p.y > 0 && !p.slip && !p.iceSteps)
  t.by('a', west, -1, 0)
  t.s.defenses.push({
    id: ++t.s.serial,
    kind: 'barricade',
    x: west.x,
    z: west.z,
    yaw: Math.PI / 2,
    hp: 180,
    fireAt: 0,
    hitAt: 0,
  })
  travel(t, 1, 75)
  assert(!p.slip && p.iceSteps < 1)
  assert(Math.abs(p.vx) < 0.001)
  travel(t, -1)
  assert(p.vx < 0)
})

test('a slipping carrier sets the rider down, and actual defeat still requires a revive', () => {
  const t = new Trial()
  t.by('a', west, -3, 0)
  t.by('b', west, -2, 0)
  t.ok('a', 'lift', {}, Math.PI / 2, 0)
  assert.equal(t.b.on, 'a')
  travel(t, 1, 34)
  assert(t.a.slip && !t.b.on && !t.b.slip)
  assert.equal(t.b.y, 0)
  hurt(t.s, t.a, 100)
  travel(t, 1, 60)
  assert(!t.a.slip && !t.a.hp && !t.a.iceSteps)
})

function trap(t: Trial, { x, z }: Vec) {
  t.s.defenses.push({
    id: ++t.s.serial,
    kind: 'trap',
    x,
    z,
    yaw: 0,
    hp: tune.defenseHP.trap,
    fireAt: 0,
    hitAt: 0,
  })
}

test('slipping interrupts a rescue and a trap pins a sliding elf until release', () => {
  const t = new Trial()
  const p = t.by('a', west, 0, 0)
  t.by('b', west, 1.3, 0).hp = 0
  t.ok('a', 'e', {}, Math.PI / 2, 0)
  assert.equal(p.revive?.id, 'b')
  p.iceSteps = ice.steps - 0.01
  p.vx = 2
  t.step()
  assert(p.slip && !p.revive)
  trap(t, p)
  t.step()
  assert(p.trap && !p.slip && !p.iceSteps)
  travel(t, 1, tune.hz)
  assert.equal(t.b.hp, 0)
  assert.equal(p.x, p.trap.x)
  travel(t, 1, tune.hz * 1.5)
  assert(p.vx > 0 && p.iceSteps > 0)
})

test('a trap stops a skidding wolf at the jaws', () => {
  const t = new Trial()
  const e = spawnEnemy(t.s, 'wolf', { x: west.x, z: west.z }, 0)
  e.slide = { vx: 5, vz: 0 }
  trap(t, e)
  t.step()
  const at = e.x
  assert(e.stunUntil > t.s.now && !e.slide)
  t.step(tune.hz)
  assert.equal(e.x, at)
})

function runners(t: Trial) {
  const v: Sled = {
    id: ++t.s.serial,
    x: east.x - 4,
    z: east.z,
    yaw: Math.PI / 2,
    vx: 6,
    vz: 0,
    riders: [],
    pusher: '',
    cargo: [{ id: ++t.s.serial, kind: 'bundle', items: ['wood'] }],
  }
  t.s.sleds.push(v)
  t.by('a', v, -1.45, 0)
  return v
}

test('loaded runners coast across ice, both empty and with a rider, then brake in snow', () => {
  for (const ride of [false, true]) {
    const t = new Trial()
    const v = runners(t)
    if (ride) t.send('a', 'ride')
    const start = v.x
    t.step(42)
    assert(v.x - start > 7 && v.vx > 5)
    if (ride) {
      assert.equal(t.a.sled, v.id)
      assert(!t.a.slip && !t.a.iceSteps && t.a.vx === v.vx)
    }
    t.step(70)
    assert(!onIce(v.x, v.z) && v.vx < 0.1)
    assert.equal(v.cargo.length, 1)
  }
})

test('a rider or pusher can steer gradually and release a sliding sled without killing its momentum', () => {
  for (const key of ['ride', 'push'] as const) {
    const t = new Trial()
    const v = runners(t)
    t.send('a', key)
    travel(t, -1, 12)
    assert(v.vx > 4 && v.vx < 6 && t.a.sled === v.id && !t.a.slip)
    t.send('a', key)
    assert(!t.a.sled && !v.pusher && !v.riders.length)
    assert.equal(t.a.vx, v.vx)
    const at = v.x
    travel(t, 0, 24)
    assert(v.x > at + 3 && v.vx > 3)
    assert(t.a.slip, 'stepping off a moving sled on ice carries the elf into a slide')
  }
})

test('pursuers skid through a reversal and a cooldown without a knockdown or a stun', () => {
  for (const kind of ['wolf', 'bear', 'minion', 'santa'] as const) {
    const t = new Trial()
    t.by('a', west, 6, 0)
    t.by('b', west, 8, 0)
    const e = spawnEnemy(t.s, kind, { x: -20, z: west.z }, 0)
    for (let i = 0; i < 60 && !e.slide; i++) t.step()
    assert(e.slide && e.slide.vx > 2.5)
    const at = e.x
    t.by('a', west, -9, 0)
    t.by('b', west, -10, 0)
    t.step(12)
    assert(e.x > at + 0.7 && e.slide.vx > 0 && Math.sin(e.yaw) < 0)
    const turn = e.x
    e.readyAt = t.s.now + 500
    t.step(6)
    assert(e.x > turn && e.hp === e.maxHp && !e.stunUntil)
    t.step(150)
    assert(e.x < at && !e.slide, kind + ' resumed pursuit on snow')
  }
})

test('prediction and the other peer see the slip, recovery and return to walking', () => {
  const t = new Trial()
  const peer = new Trial()
  t.by('a', west, -3.35, 0)
  const view = new Prediction(t.a)
  const send = new MotionStream()
  const receive = new MotionStream()
  const poses = new Set<string>()
  for (let tick = 0; tick < 68; tick++) {
    view.reconcile(t.a, t.s)
    const before = beforeStep(t.s)
    const u = { x: 1, z: 0, yaw: Math.PI / 2 }
    view.advance(u, dt)
    travel(t, 1)
    const msg = send.frame(t.game, 'a', before)
    if (msg) receive.receive(peer.game, structuredClone(msg), 'a')
    assert.deepEqual(view.local.slip, t.a.slip)
    assert.deepEqual(peer.a.slip, t.a.slip)
    assert(Math.abs(peer.a.x - t.a.x) < 0.006)
    poses.add(t.a.slip ? (t.a.slip.riseAt ? 'rising' : 'seated') : 'walking')
  }
  assert.equal(poses.size, 3)
})

test('a late sliding pose cannot put a downed elf back into a recoverable slip', () => {
  const t = new Trial()
  t.by('a', west, -3, 0)
  travel(t, 1, 34)
  const packet = new MotionStream().frame(t.game, 'a', beforeStep(t.s))
  assert(packet?.pose?.slip)
  const peer = new Trial()
  hurt(peer.s, peer.a, 100)
  new MotionStream().receive(peer.game, packet, 'a')
  assert.equal(peer.a.slip, null)
  assert.equal(peer.a.hp, 0)
  assert.equal(peer.a.iceSteps, 0)
})

test('a new day and a reconnect both restore ordinary footing', () => {
  const t = new Trial()
  t.by('a', west, -3, 0)
  travel(t, 1, 34)
  assert(t.a.slip)
  t.game.disconnect('a', t.s.now)
  t.game.join('a', t.s.now)
  assert(!t.a.slip && !t.a.iceSteps)
  travel(t, -1, 34)
  assert(t.a.slip)
  t.next()
  assert.equal(t.s.day, 2)
  assert(!t.a.slip && !t.a.iceSteps)
})
