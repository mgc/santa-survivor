import assert from 'node:assert/strict'
import test from 'node:test'
import { Prediction } from '../src/client/prediction.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import { dist, type Vec } from '../src/game/geometry.ts'
import { freezing, ice, icePatches, onIce, onPond, stepOnIce, weakIce } from '../src/game/ice.ts'
import { target } from '../src/game/interaction.ts'
import { free, speed } from '../src/game/movement.ts'
import { stepLength, tune } from '../src/game/rules.ts'
import {
  bridge,
  bridgeRise,
  creek,
  creekRocks,
  elevation,
  groundElevation,
  pond,
} from '../src/game/terrain.ts'
import { cabin, spawn, wood } from '../src/game/yard.ts'
import type { Sled } from '../src/game/world.ts'
import { snowHeight } from '../src/snow.ts'
import { replica } from './replica.ts'
import { iceSeeds } from './ice-seeds.ts'
import { Trial, trialMap } from './simulation.ts'

// A broad eastern sheet for unpowered sled crossings.
trialMap(16)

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
  assert.equal(icePatches.filter((p) => Math.abs(p.x) < 23 && p.z > -14 && p.z < 26).length, 2)
  assert(west.x < wood.x && west.z > wood.z + 6)
  assert(onIce(west.x, west.z) && !onIce(cabin.x, 3.42))
  for (const p of spawn) assert(!onIce(p.x, p.z))
  for (let z = -3; z < 16; z += 0.25) {
    for (const x of [-5, 0, 5]) assert(!onIce(x, z))
  }
  for (const p of [west, east]) {
    for (let x = p.x - p.rx * 0.75; x <= p.x + p.rx * 0.75; x += 0.25) {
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

test('the two halves of the Hollow creek are level below a safe bridge with solid rails', () => {
  const t = new Trial()
  for (const side of [-1, 1]) {
    for (let dz = 3.25; dz <= 13; dz += 0.25) {
      for (let dx = -3.25; dx <= 3.25; dx += 0.25) {
        const x = bridge.x + dx,
          z = bridge.z + side * dz
        assert.equal(weakIce(x, z), side < 0 ? 'hollowNorth' : 'hollowSouth')
        assert(onIce(x, z) && free({ x, z }, tune.radius))
        assert(groundElevation(x, z) < creek.h - 0.1)
        assert.equal(elevation(x, z), creek.h)
        assert.equal(snowHeight(x, z), creek.h)
      }
    }
    const p = t.by('a', bridge, 0, 0)
    assert.equal(elevation(p.x, p.z), bridgeRise(p.x))
    assert(!onIce(p.x, p.z))
    travel(t, 0, 35, side)
    assert(Math.abs(p.z - bridge.z) < bridge.d && p.iceSteps === 0)
    t.by('a', bridge, side * 6, 0)
    travel(t, -side, 76)
    assert((bridge.x - p.x) * side > bridge.w && !p.slip && p.hp === 100)
  }
  assert.deepEqual(t.s.iceHoles, {})
})

function breakNextStep(t: Trial, p: Trial['a']) {
  p.iceSeed = iceSeeds.first
  p.iceSteps = 0.99
  t.game.input(
    p.id,
    { x: Math.sign(p.vx), z: Math.sign(p.vz), yaw: p.yaw, round: t.s.round, seq: ++t.sequence },
    t.s.now,
  )
}

test('the fen and both banks break independently, including for a crew joining mid-rescue', () => {
  const t = new Trial(6)
  const peer = replica(t.game)
  for (const p of [t.by('a', pond, 0, 2), t.by('b', creek, 0, -9), t.by('c', creek, 0, 9)]) {
    p.vx = 5
    breakNextStep(t, p)
  }
  t.step(7)
  const { fen, hollowNorth: north, hollowSouth: south } = t.s.iceHoles
  assert(fen && north && south)
  assert.equal(north.openedAt, south.openedAt)
  assert.equal(fen.openedAt, north.openedAt)
  for (const s of [t.s, peer.sync(), peer.join()]) {
    assert.deepEqual(
      [s.iceHoles.fen?.victim, s.iceHoles.hollowNorth?.victim, s.iceHoles.hollowSouth?.victim],
      ['a', 'b', 'c'],
    )
    for (const id of ['a', 'b', 'c']) assert(freezing(s, id) && !s.players[id].hp)
  }
  t.by('e', north, 0, 1.4)
  t.holdE('e')
  assert(t.b.hp === 50 && !north.victim)
  assert(freezing(t.s, 'a') && freezing(t.s, 'c'))
  t.by('d', fen)
  t.holdE('d')
  t.by('a', north, 0, 0)
  t.step()
  for (const s of [peer.sync(), peer.join()]) {
    assert.equal(s.iceHoles.fen?.victim, '')
    assert.equal(s.iceHoles.hollowNorth?.victim, 'a')
    assert.equal(s.iceHoles.hollowSouth?.victim, 'c')
    assert.equal(s.iceHoles.hollowNorth?.openedAt, fen.openedAt)
    assert(freezing(s, 'a') && !dist(s.players.a, north) && s.players.b.hp === 50)
  }
  t.holdE('e')
  t.by('f', south)
  t.holdE('f')
  assert(Object.values(t.s.iceHoles).every((hole) => !hole.victim))
  t.next()
  for (const s of [t.s, peer.sync(), peer.join()]) assert.deepEqual(s.iceHoles, {})
})

test('a break beside the bridge or a snow cap leaves a reachable opening on the ice', () => {
  for (const [dx, dz] of [[0, 3.25], [0, -3.25], [3.27, -12.93], [-3.27, 12.93], ...creekRocks]) {
    const t = new Trial()
    const p = t.by('a', creek, dx, dz)
    p.vz = -Math.sign(dz) * 5
    breakNextStep(t, p)
    t.step(7)
    const hole = t.s.iceHoles[dz < 0 ? 'hollowNorth' : 'hollowSouth']
    assert(hole && freezing(t.s, 'a'))
    assert(Math.abs(hole.x - creek.x) + ice.holeRadius <= creek.w + 1e-6)
    assert(Math.abs(hole.z - creek.z) + ice.holeRadius <= creek.d + 1e-6)
    assert(Math.abs(hole.z - creek.z) - ice.holeRadius > bridge.d)
    for (const [x, z, r] of creekRocks)
      assert(Math.hypot(hole.x - creek.x - x, hole.z - creek.z - z) >= r + ice.holeRadius - 1e-6)
    const helper = t.by('b', hole, 0, 1.45 * Math.sign(dz))
    assert(free(helper, tune.radius))
    t.holdE('b')
    assert(p.hp === 50 && free(p, tune.radius) && dist(p, hole) > ice.holeRadius)
  }
})

function plunge(t: Trial) {
  const p = t.by('a', pond, 0, 8)
  p.iceSeed = iceSeeds.third
  for (let i = 0; i < 60 && p.hp; i++) travel(t, 0, 1, -1)
  assert(t.s.iceHoles.fen && freezing(t.s, 'a') && !p.hp)
  assert(onPond(p.x, p.z))
  return t.s.iceHoles.fen
}

test('the first fall breaks the fen ice and a teammate has to pull the elf out', () => {
  const t = new Trial()
  t.a.hand = { kind: 'bundle', id: ++t.s.serial, items: ['wisp'] }
  const hole = plunge(t)
  const p = t.a
  assert.equal(p.hand, null)
  assert.equal(t.s.dropped.at(-1)?.item.kind, 'bundle')
  assert(!p.slip && !p.vx && !p.vz && !p.iceSteps)
  assert(!t.s.blood.length && !p.knock)
  assert.equal(target(p, t.s), undefined)
  travel(t, 1, 50)
  t.send('a', 'jump')
  t.advance(14_000)
  assert.deepEqual([p.x, p.z, p.y, p.hp], [hole.x, hole.z, 0, 0])

  const q = t.by('b', hole, 0, 1.65)
  assert.equal(target(q, t.s)?.label, 'Pull Red out')
  q.vz = -4
  q.iceSteps = 2.99
  t.send('b', 'e')
  t.step(7)
  assert(q.revive && !q.slip && !q.vz)
  t.game.input('b', { x: 0, z: 0, yaw: 0, round: t.s.round, seq: ++t.sequence }, t.s.now)
  t.advance(tune.reviveHold)
  assert(freezing(t.s, 'a') && !p.hp && !q.revive)
  assert.equal(t.s.stats.a.nearDeaths, 1)
  assert.equal(t.s.stats.b.rescues, 0)
  t.holdE('b')
  assert(!freezing(t.s, 'a') && !q.iceSteps)
  assert.equal(p.hp, 50)
  assert(p.iceExit && !dist(p.iceExit, p) && !hole.victim)
  assert.equal(t.s.stats.b.rescues, 1)
  assert(Math.hypot(p.x - hole.x, p.z - hole.z) > ice.holeRadius)
  travel(t, 1, 7)
  assert(p.vx > 0 && p.iceSteps > 0)
})

test('an open hole catches the rescuer and the same elf again without another slip', () => {
  const t = new Trial()
  const peer = replica(t.game)
  const hole = plunge(t)
  const { x, z, openedAt } = hole
  peer.sync()
  t.by('b', hole, 0, 1.5)
  t.holdE('b')
  const exit = t.a.iceExit!
  t.b.vz = -4
  t.step(8)
  assert(freezing(t.s, 'b') && !t.b.hp && !t.b.slip && !t.b.iceSteps)
  assert(!freezing(t.s, 'a') && t.a.hp === 50 && !dist(t.a, exit))
  assert(hole.at > openedAt)
  // Let the first rescue and the next plunge arrive in one change.
  for (const s of [peer.sync(), peer.join()]) {
    assert(!dist(s.players.a, exit) && s.players.a.hp === 50)
    assert(freezing(s, 'b') && !dist(s.players.b, hole))
  }
  t.holdE('a')
  assert(!hole.victim && t.b.hp === 50)
  const previous = hole.at
  travel(t, (x - t.a.x) / 1.14, 18, (z - t.a.z) / 1.14)
  assert(freezing(t.s, 'a') && !t.a.hp && !t.a.iceExit)
  assert(hole.at > previous && !dist(hole, { x, z }) && hole.openedAt === openedAt)
  t.holdE('b')
  assert(t.a.hp === 50 && !hole.victim)
  assert(dist(t.a, hole) > ice.holeRadius && dist(t.b, hole) > ice.holeRadius)
})

test('a slide into open water needs rescue, a jump over it is safe', () => {
  const t = new Trial()
  const hole = plunge(t)
  t.by('b', hole, 0, 1.5)
  t.holdE('b')
  t.by('b', pond, -6, 3)
  const p = t.by('a', hole, -2, 0)
  p.vx = tune.speed
  t.send('a', 'jump')
  travel(t, 1, 23)
  assert(p.hp === 50 && !p.y && p.x > hole.x + ice.holeRadius)
  t.by('a', hole, -2, 0)
  p.vx = tune.speed
  p.iceSteps = ice.steps - 0.01
  t.step()
  assert(p.slip && !hole.victim)
  t.step(12)
  assert(freezing(t.s, 'a') && !p.slip && !p.hp)
})

test('crossing beside the hole leaves the normal slip and recovery until dawn', () => {
  const t = new Trial()
  const hole = plunge(t)
  t.by('b', hole, 0, 1.5)
  t.holdE('b')
  t.by('b', pond, -6, 3)
  const p = t.by('a', pond, 1.15, 8)
  const falls: number[] = []
  for (let i = 0; i < 114; i++) {
    const up = !p.slip
    travel(t, 0, 1, -1)
    if (up && p.slip) falls.push(p.z)
  }
  assert.equal(falls.length, 2)
  assert(Math.abs(pond.z + pond.r - falls[0] - 3 * stepLength(tune.speed)) < 0.4)
  assert(!p.slip && !p.iceSteps && p.z < pond.z - pond.r)
  assert.equal(p.hp, 50)
  t.next()
  assert.deepEqual(t.s.iceHoles, {})
  assert.equal(t.a.iceExit, null)
  assert.notEqual(plunge(t).at, hole.at)
})

test('simultaneous slips open only one hole, and disconnecting does not free the victim', () => {
  const t = new Trial()
  for (const id of ['b', 'a']) {
    const p = t.by(id, pond, id === 'a' ? 1 : -1, 2)
    p.vz = -5
    breakNextStep(t, p)
  }
  t.step(8)
  assert(freezing(t.s, 'a') && t.b.slip && t.b.hp === 100)
  t.game.disconnect('a', t.s.now)
  t.game.join('a', t.s.now)
  travel(t, 1, 30)
  assert(!t.a.hp && t.a.x === t.s.iceHoles.fen?.x && !t.a.vx)
  t.game.leave('a', t.s.now)
  assert(t.s.iceHoles.fen && !t.s.iceHoles.fen.victim)
  assert.equal(t.game.join('a', t.s.now).hp, 100)
  assert(!freezing(t.s, 'a'))
})

test('a slightly earlier guest slip wins even when the host sees their own fall first', () => {
  const host = new Trial()
  const guest = new Trial()
  host.game.localSeat = 'a'
  guest.game.localSeat = 'b'
  guest.game.coordinator = false
  host.step()
  for (const [t, id, x] of [
    [host, 'a', 1],
    [guest, 'b', -1],
  ] as const) {
    const p = t.by(id, pond, x, 2)
    p.vz = -5
    breakNextStep(t, p)
  }
  const before = beforeStep(guest.s)
  guest.step(3)
  host.step(2)
  assert(host.a.slip && !host.b.slip)
  const msg = new MotionStream().frame(guest.game, 'b', before)
  assert(msg?.pose?.slip?.water && msg.pose.slip.at < host.a.slip.at)
  new MotionStream().receive(host.game, msg, 'a')
  host.step(6)
  assert(freezing(host.s, 'b') && host.a.hp === 100 && host.a.slip)
  assert.deepEqual(guest.s.iceHoles, {})
})

test('a slip that coasts over the bank breaks the ice within reach of dry snow', () => {
  const t = new Trial()
  const p = t.by('a', pond, 0, pond.r - 0.24)
  p.vz = 5
  breakNextStep(t, p)
  t.step(2)
  assert(p.slip?.water && !onPond(p.x, p.z))
  t.step(5)
  const hole = t.s.iceHoles.fen
  assert(hole && freezing(t.s, 'a'))
  assert(Math.hypot(hole.x - pond.x, hole.z - pond.z) + ice.holeRadius <= pond.r + 1e-6)
  const helper = t.by('b', pond, 0, pond.r + 0.6)
  assert(!onIce(helper.x, helper.z))
  t.holdE('b')
  assert(p.iceExit && p.hp === 50)
})

test('a solo elf finishes the plunge before defeat and stays in the hole', () => {
  const solo = new Trial(1)
  solo.ok('a', 'solo')
  const hole = plunge(solo)
  assert.equal(solo.s.phase, 'working')
  solo.advance(ice.plungeTime - 1)
  assert.equal(solo.s.phase, 'working')
  solo.advance(1)
  assert.equal(solo.s.phase, 'defeat')
  const fallen = solo.s.defeated![0]
  assert(freezing(solo.s, fallen.id) && !dist(fallen, hole))
  assert.equal(fallen.hitAt, hole.at)
})

test('the bell cannot turn a last-second solo plunge into a completed day', () => {
  const solo = new Trial(1)
  solo.ok('a', 'solo')
  plunge(solo)
  solo.s.deadline = solo.s.now + 100
  solo.advance(100)
  assert.equal(solo.s.phase, 'working')
  solo.advance(ice.plungeTime - 100)
  assert.equal(solo.s.phase, 'defeat')
  assert.equal(solo.s.tally, null)
})

test('a teammate can rescue a freezing elf until the rest of the crew goes down', () => {
  const crew = new Trial()
  plunge(crew)
  assert.equal(crew.s.phase, 'working')
  hurt(crew.s, crew.b, 100)
  crew.step()
  assert.equal(crew.s.phase, 'defeat')
})

test('a late join or an old motion packet cannot undo the plunge or the rescue', () => {
  const t = new Trial()
  const peer = replica(t.game)
  const sender = new MotionStream()
  const stale = sender.frame(t.game, 'a', beforeStep(t.s))!
  const hole = plunge(t)
  const incoming = peer.sync()
  const late = peer.join()
  for (const s of [incoming, late]) {
    assert(freezing(s, 'a') && !s.players.a.hp)
    assert.equal(s.players.a.x, hole.x)
    assert.equal(s.players.a.z, hole.z)
  }
  const stream = new MotionStream()
  stream.receive(t.game, stale, 'a')
  assert.equal(t.a.z, hole.z)
  const trapped = sender.frame(t.game, 'a', beforeStep(t.s))!
  t.by('b', hole, 0, 1.4)
  t.holdE('b')
  stream.receive(t.game, trapped, 'a')
  assert.deepEqual([t.a.x, t.a.z], [t.a.iceExit!.x, t.a.iceExit!.z])
  for (const s of [peer.sync(), peer.join()]) {
    assert(!freezing(s, 'a') && s.players.a.hp === 50)
    assert.deepEqual([s.players.a.x, s.players.a.z], [t.a.x, t.a.z])
  }
  assert.equal(peer.commits, 2)
  // A later trap on solid ground takes precedence over the old exit,
  // including for a newcomer who has never seen either pose.
  t.advance(2000)
  t.by('a', east, 0, 0)
  trap(t, east)
  t.step()
  assert(t.a.trap)
  for (const s of [peer.sync(), peer.join()]) {
    assert.deepEqual([s.players.a.x, s.players.a.z], [t.a.x, t.a.z])
  }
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

test('snowshoes brake and turn normally on every ice sheet and grip solid ice', () => {
  for (const sheet of [
    west,
    east,
    pond,
    { ...creek, z: creek.z - 6 },
    { ...creek, z: creek.z + 6 },
  ]) {
    const t = new Trial()
    t.s.owned.push('walk')
    t.a.footwear = { kind: 'shoes', id: ++t.s.serial }
    const p = t.by('a', sheet, -2.3, 0)
    p.iceSeed = iceSeeds.safe
    assert(onIce(p.x, p.z))
    assert.equal(speed(p, t.s), tune.speed * (1 + tune.walkGain))
    travel(t, 1, 19)
    assert(p.x > sheet.x + 1)
    travel(t, -1, 7)
    assert(p.vx < -2)
    travel(t, 0, 4)
    assert.equal(p.vx, 0)
    if (weakIce(p.x, p.z)) assert(p.iceSteps > ice.steps)
    else assert.equal(p.iceSteps, 0)
    assert.equal(p.slip, null)
    assert.deepEqual(t.s.iceHoles, {})
  }
  const t = new Trial()
  t.a.footwear = { kind: 'shoes', id: ++t.s.serial }
  t.s.iceHoles.fen = { ...pond, openedAt: t.s.now, at: t.s.now, victim: '' }
  t.by('a', pond, 0, 0)
  t.step()
  assert(freezing(t.s, 'a'), 'open water is still dangerous')
})

test('skis still slide on solid ice', () => {
  const t = new Trial()
  t.a.footwear = { kind: 'skis', id: ++t.s.serial }
  assert.equal(stepOnIce(t.s, west, t.a, ice.steps, tune.speed, t.a), 'slip')
})

test('skis and snowshoes survive a 14% roll but break through on an 8% roll on every intact sheet', () => {
  for (const start of [pond, { x: creek.x, z: creek.z - 8 }, { x: creek.x, z: creek.z + 8 }]) {
    const sheet = weakIce(start.x, start.z)!
    for (const kind of [null, 'shoes', 'skis'] as const) {
      const t = new Trial()
      t.s.owned.push('shoes', 'skis')
      if (kind) t.a.footwear = { kind, id: ++t.s.serial }
      const p = t.by('a', start, -3.25, 0)
      p.iceSeed = iceSeeds.protected
      p.vx = tune.speed
      const x = p.x
      for (let i = 0; i < 45 && !p.slip; i++) travel(t, 1)
      const steps = (p.x - x) / stepLength(tune.speed)
      const expected = kind ? 6 : 3
      assert(steps >= expected && steps < expected + 0.2, sheet + ' ' + steps)
      assert(p.slip?.water)
      assert.deepEqual(t.s.iceHoles, {})
      t.step(5)
      assert.equal(t.s.iceHoles[sheet]?.victim, 'a')
      assert.equal(p.hp, 0)
    }
  }
})

test('each stride risks 20% running or 5% walking slowly, halved by either pair', () => {
  const t = new Trial()
  const sample = (pace: number) => {
    const feet = { iceSteps: 0, iceSeed: 123456 }
    let breaks = 0
    for (let i = 0; i < 100_000; i++) {
      if (stepOnIce(t.s, pond, feet, 1, pace, t.a)) breaks++
    }
    return breaks / 100_000
  }
  assert(Math.abs(sample(tune.speed) - 0.2) < 0.004)
  assert(Math.abs(sample(ice.carefulSpeed) - 0.05) < 0.002)
  for (const kind of ['shoes', 'skis'] as const) {
    t.a.footwear = { kind, id: ++t.s.serial }
    assert(Math.abs(sample(tune.speed) - 0.1) < 0.004)
    assert(Math.abs(sample(1.6) - 0.025) < 0.002)
  }
})

test('actual walking speed at the footfall sets the risk, including a slow diagonal', () => {
  for (const kind of [null, 'shoes', 'skis'] as const) {
    const t = new Trial()
    if (kind) t.a.footwear = { kind, id: ++t.s.serial }
    const p = t.by('a', pond, -3, -3)
    p.iceSeed = iceSeeds.careful
    for (let i = 0; i < 100 && !p.slip; i++) travel(t, 0.2, 1, 0.2)
    // The fifth roll is 4.2%, the sixth 1.7%. Both would fail at running pace.
    const stride = stepLength(Math.SQRT2 * 0.2 * tune.speed)
    const steps = Math.hypot(p.x - pond.x + 3, p.z - pond.z + 3) / stride
    const expected = kind ? 6 : 5
    assert(steps >= expected && steps < expected + 0.2, String(steps))
    assert(p.slip?.water)
  }
})

test('short taps from the bank keep partial strides and use the actual speed at each step', () => {
  const t = new Trial()
  const p = t.by('a', pond, 0, 7.25)
  p.iceSeed = iceSeeds.protected
  let rolls = 0
  for (let tick = 0; tick < 150 && rolls < 3; tick++) {
    // The keyboard only sends full movement or none. Approach in two short
    // bursts, then keep tapping on the ice with time to brake between taps.
    const down = tick < 26 ? tick % 13 < 8 : (tick - 26) % 14 < 10
    travel(t, 0, 1, down ? -1 : 0)
    if (p.iceSteps < rolls + 1) continue
    assert(down && Math.abs(p.vz) <= ice.carefulSpeed)
    rolls++
  }
  // The same 14% third roll breaks the ice at running speed.
  assert.equal(rolls, 3)
  assert(p.iceSteps >= 3 && !p.slip && !t.s.iceHoles.fen)
})

test('switching to slow input just before a fast footfall still counts as running', () => {
  const t = new Trial()
  const p = t.by('a', pond, -3, 0)
  p.iceSeed = iceSeeds.protected
  p.vx = tune.speed
  travel(t, 1, 16)
  assert(!p.slip && p.iceSteps > 2.85)
  travel(t, 0.2)
  assert(p.vx > ice.carefulSpeed)
  assert(t.a.slip?.water)
})

test('releasing movement after one step brakes on thin ice without spending another roll', () => {
  const t = new Trial()
  const p = t.by('a', pond, 0, 8)
  p.iceSeed = iceSeeds.third
  for (let i = 0; i < 60 && p.iceSteps < 1 && !p.slip; i++) travel(t, 0, 1, -1)
  const { z, iceSeed, iceSteps } = p
  assert(iceSteps >= 1 && iceSteps < 1.2)
  travel(t, 0, 120)
  assert(p.vz === 0 && p.z < z && z - p.z < stepLength(tune.speed))
  assert.equal(p.iceSeed, iceSeed)
  assert.equal(p.iceSteps, iceSteps)
  assert(!t.s.iceHoles.fen && p.hp)
  travel(t, 0, 50, -1)
  assert(freezing(t.s, 'a'))
})

test('an intact pond can be crossed in boots without a forced third-stride slip', () => {
  const t = new Trial()
  const p = t.by('a', pond, -3.8, 4.35)
  p.vx = tune.speed
  p.iceSeed = iceSeeds.safe
  travel(t, 1, 56)
  assert(p.x > pond.x + 4.2 && !onPond(p.x, p.z))
  assert(!p.slip && p.hp === 100 && !t.s.iceHoles.fen)
})

test('three grounded strides trigger a harmless slide, even after letting go of the keys', () => {
  const t = new Trial()
  const p = t.by('a', west, -3.35, 0)
  p.hand = { id: ++t.s.serial, kind: 'bundle', items: ['wood', 'wood'] }
  const cargo = structuredClone(p.hand)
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
  for (const patch of [west, east]) {
    const t = new Trial()
    const p = t.by('a', patch, -patch.rx + 0.1, 0)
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
  const holdTicks = Math.ceil((tune.trapHold * tune.hz) / 1000)
  travel(t, 1, holdTicks - 1)
  assert.equal(t.b.hp, 0)
  assert.equal(p.x, p.trap.x)
  travel(t, 1, 2)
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

test('replaying pending steps predicts the same thin ice roll without spending it twice', () => {
  const t = new Trial()
  const p = t.by('a', pond, -2, 0)
  p.iceSeed = iceSeeds.third
  p.vx = tune.speed
  travel(t, 1, 16)
  const seed = p.iceSeed
  const input = { x: 1, z: 0, yaw: Math.PI / 2, round: t.s.round, seq: ++t.sequence }
  const view = new Prediction(p)
  view.sent(input)
  for (let i = 0; i < 3; i++) {
    view.reconcile(p, t.s)
    assert(view.local.slip?.water)
    assert(!p.slip && p.iceSeed === seed)
  }
  t.game.input('a', input, t.s.now)
  t.step()
  assert.equal(view.local.iceSeed, p.iceSeed)
  assert.deepEqual(view.local.slip?.water, t.a.slip?.water)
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
