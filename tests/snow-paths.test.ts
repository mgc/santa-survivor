import assert from 'node:assert/strict'
import test from 'node:test'
import { PathHistory } from '../src/client/path-history.ts'
import { Prediction } from '../src/client/prediction.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { packMotion, readMotion } from '../src/coop/pose-wire.ts'
import { speed } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { SnowPaths, type TrailStamp } from '../src/game/snow-paths.ts'
import { snowCover, snowDepth, walkingDrag } from '../src/game/snowpack.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

// A long, walkable windrow with deep snow at both ends.
trialMap(78)

const north = { x: 0, z: -1, yaw: 0 }
const lane = 13.5
const pocket = { x: lane, z: -48.6 }
const tick = 1000 / tune.hz

function drift() {
  const t = new Trial(2)
  Object.assign(t.s, { day: 3, weather: 'sun', lastStormDay: 2, crows: [] })
  Object.assign(t.a, { x: lane, z: -44 })
  Object.assign(t.b, { x: lane, z: -42 })
  return t
}

function drive(t: Trial, id: string, z = -1) {
  t.game.input(id, { ...north, z, seq: ++t.sequence, round: t.s.round }, t.s.now)
  t.step()
}

test('the next elf can follow a remote cut through packet loss, then lead into fresh snow', () => {
  const host = drift(),
    guest = drift()
  host.game.localSeat = 'a'
  guest.game.localSeat = 'b'
  guest.game.coordinator = false
  const sender = new MotionStream(),
    receiver = new MotionStream()
  const view = new Prediction(guest.b)
  const paths = guest.game.paths
  const copy = replica(host.game)
  let first = 0
  for (let i = 0; i < 130; i++) {
    const before = beforeStep(host.s)
    drive(host, 'a')
    if (!first && host.a.z <= pocket.z) first = -host.a.vz
    const motion = sender.frame(host.game, 'a', before)
    // Lose two successive moves out of every five. The passenger gets
    // only ordinary poses, never a copy of the first worker's field.
    if (motion && i % 5 >= 2)
      receiver.receive(guest.game, readMotion(structuredClone(packMotion(motion)))!, 'a')
    guest.step()
    view.reconcile(guest.b, guest.s)
  }
  assert(first > 2 && first < 2.4)
  for (const field of [host.game.paths, paths, view.paths])
    for (let z = -45; z >= -52; z -= 0.1) {
      assert(field.pressure(lane, z) > 0.86)
      assert.equal(field.pressure(lane + 1, z), 0)
    }
  copy.sync()
  const joined = copy.join()
  const late = new SnowPaths()
  late.sample(joined)
  assert.equal(late.pressure(pocket.x, pocket.z), 0)
  assert(!('paths' in joined))
  let following = 0
  for (let i = 0; i < 100 && guest.b.z > -51; i++) {
    drive(guest, 'b')
    if (!following && guest.b.z <= pocket.z) following = -guest.b.vz
  }
  assert(following > 0.99 * tune.speed && following <= tune.speed)
  assert.equal(paths.ahead(guest.b, { x: 1, z: 0 }), 0)
  // End the lead player's walk without obstructing the new leader.
  guest.a.connected = false
  for (let i = 0; i < 90 && guest.b.z > -55; i++) drive(guest, 'b')
  assert(guest.b.z < -54.9)
  assert.equal(paths.ahead(guest.b, north), 0)
  for (let i = 0; i < 35; i++) drive(guest, 'b', 1)
  assert(guest.b.vz > tune.speed * 0.98)
})

test('only confirmed movement packs snow and a prediction can use the trail without extending it', () => {
  const { s, a, b } = drift()
  const view = new Prediction(b)
  for (let i = 0; i <= 16; i++) {
    a.z = -44 - i * 0.5
    s.now += tick
    view.reconcile(b, s)
  }
  const n = view.paths.count
  assert(n > 0)
  for (let i = 0; i < 40; i++) {
    view.sent({ ...north, round: s.round, seq: i + 1 })
    view.advance(north, tick / 1000)
  }
  assert(view.local.z < -47 && -view.local.vz > tune.speed * 0.98)
  view.reconcile(b, s)
  assert.equal(view.paths.count, n)
  assert.equal(view.paths.pressure(lane, -43), 0)
  assert.equal(b.z, -42)
})

test('the old shift cannot give an elf a boost on the first step of a new shift', () => {
  const t = drift()
  const { s, a, b, game } = t
  a.z = -49
  game.paths.sample(s)
  a.z = -50
  s.now += tick
  game.paths.sample(s)
  Object.assign(b, pocket)
  assert(game.paths.ahead(b, north) > 0.86)
  s.phase = 'clearing'
  game.paths.sample(s)
  assert(game.paths.ahead(b, north) > 0.86)
  s.phase = 'working'
  s.day++
  s.lastStormDay = s.day - 1
  b.vz = -tune.speed
  drive(t, 'b')
  assert(-b.vz < tune.speed)
  assert.equal(game.paths.ahead(b, north), 0)
  a.z = -49
  game.paths.sample(s)
  assert(game.paths.pressure(lane, -49.5) > 0.86)
  s.round++
  game.paths.sample(s)
  assert.equal(game.paths.pressure(lane, -49.5), 0)
})

test('the final tally regroups the crew without losing the paths prepared for the siege', () => {
  const t = drift()
  const { s, a, b, game } = t
  s.day = s.days
  s.lastStormDay = s.day - 1
  let view = new Prediction(b)
  for (let i = 0; i < 55; i++) {
    drive(t, 'a')
    view.reconcile(b, s)
  }
  const cut = { x: lane, z: a.z + 1 }
  const count = view.paths.count
  assert(count > 0)
  t.bell()
  view = new Prediction(b, view.paths)
  view.reconcile(b, s)
  t.reveal()
  assert.equal(s.phase, 'siege')
  t.step()
  view = new Prediction(b, view.paths)
  view.reconcile(b, s)
  assert.equal(view.paths.count, count)
  for (const field of [game.paths, view.paths]) {
    assert(field.ahead(cut, north) > 0.86)
    assert.equal(field.pressure(lane, -39), 0)
  }
})

test('jumps, rides, disconnected players, long gaps and corrections never draw bridges', () => {
  for (const state of [
    { y: 0.1 },
    { vy: 1 },
    { sled: 19 },
    { on: 'b' },
    { connected: false },
    { hp: 0 },
  ]) {
    const { s, a, game } = drift()
    const start = { ...a }
    game.paths.sample(s)
    Object.assign(a, state, { z: -44.6 })
    s.now += tick
    game.paths.sample(s)
    Object.assign(a, start, { z: -45.2 })
    s.now += tick
    game.paths.sample(s)
    assert.equal(game.paths.pressure(lane, -44.6), 0)
    a.z = -49
    s.now += tick
    game.paths.sample(s)
    assert.equal(game.paths.pressure(lane, -47), 0)
    a.z = -50
    s.now += 500
    game.paths.sample(s)
    assert.equal(game.paths.pressure(lane, -49.5), 0)
  }
})

test('a sled helps followers, boots deepen its track and snowshoes never stack with packed speed', () => {
  const { s, a, game } = drift()
  Object.assign(a, pocket, { sled: 8 })
  const sled = { ...pocket, id: 8, yaw: 0, vx: 0, vz: 0, riders: [], pusher: '', cargo: [] }
  s.sleds.push(sled)
  const paths = game.paths
  paths.sample(s)
  s.now += tick
  a.z = sled.z = -50
  paths.sample(s)
  const packed = paths.ahead(pocket, north)
  assert(Math.abs(packed - 0.4) < 0.01)
  const pace = () => speed(s.players.b, s, s.now, paths.ahead(pocket, north))
  Object.assign(s.players.b, pocket)
  assert(pace() > speed(s.players.b, s) && pace() < tune.speed)
  a.sled = 0
  paths.sample(s)
  a.z = pocket.z
  s.now += tick
  paths.sample(s)
  assert.equal(pace(), tune.speed)
  s.owned.push('walk', 'shoes')
  assert(pace() > speed(s.players.b, s))
  s.players.b.footwear = { kind: 'shoes', id: ++s.serial }
  assert.equal(pace(), speed(s.players.b, s))
  paths.sample(s)
  // An equipped elf never erases the packed trail for teammates in boots.
  assert(paths.ahead(pocket, north) > 0)
})

test('new snowfall buries a path until the crew cuts through again', () => {
  const { s, a, game } = drift()
  delete s.lastStormDay
  s.weather = 'storm'
  s.now = s.started + (s.deadline - s.started) * 0.39
  const paths = game.paths
  Object.assign(a, pocket)
  paths.sample(s)
  a.z -= 1
  s.now += tick
  paths.sample(s)
  const cut = paths.ahead(pocket, north)
  const left = () => snowDepth(lane, pocket.z, snowCover(s) - paths.ahead(pocket, north))
  assert(cut > 0.1 && left() < 0.24)
  s.now = s.deadline
  assert(left() > 0.65 && walkingDrag(s, pocket, s.now, cut) < 0.8)
  paths.sample(s)
  a.z += 1
  s.now += tick
  paths.sample(s)
  assert(left() < 0.24)
})

test('a crew can break a fast path through Timber Run each morning as the banks settle', () => {
  const t = new Trial(2, 72566, 'easy', 12)
  const { a, b, game, s } = t
  const spot = { x: 12, z: -77 }
  Object.assign(s, { weather: 'sun', lastStormDay: 2 })
  const fresh = []
  for (s.day = 3; s.day <= 7; s.day++) {
    s.round++
    Object.assign(a, spot)
    Object.assign(b, spot)
    game.paths.sample(s)
    const pace = () => speed(b, s, s.now, game.paths.ahead(b, north))
    assert.equal(game.paths.ahead(b, north), 0)
    fresh.push(pace())
    s.now += tick
    a.z -= 1
    game.paths.sample(s)
    assert.equal(pace(), tune.speed)
  }
  assert.equal(fresh[0], fresh[1])
  assert(fresh[0] < 0.4 * tune.speed)
  assert(fresh[1] < fresh[2] && fresh[2] < fresh[3] && fresh[3] < fresh[4])
  assert.equal(fresh[4], tune.speed)
})

test('a display can catch up in small batches and replay the same route after a reset', () => {
  const { s, a } = drift()
  const history = new PathHistory()
  history.sample(s)
  for (let i = 0; i < 10; i++) {
    a.z -= 0.3
    s.now += tick
    history.sample(s)
  }
  const strokes: Parameters<TrailStamp>[] = []
  const stamp: TrailStamp = (...args) => strokes.push(args)
  assert.equal(history.replay(0, 3, stamp), 3)
  assert.equal(history.replay(3, 16, stamp), 10)
  assert.equal(history.replay(10, 4, stamp), 10)
  assert.equal(strokes.length, 10)
  assert.deepEqual(strokes[9], [lane, -47, 0, -0.3, 1, false])
  assert.equal(history.replay(0, 10, stamp), 10)
  assert.deepEqual(strokes.slice(0, 10), strokes.slice(10))
  for (let i = 0; i < 10; i++) {
    a.z += 0.3
    s.now += tick
    history.sample(s)
  }
  assert.equal(history.count, 10, 'an identical trip back needs no additional strokes')
  history.clear()
  assert.equal(history.replay(10, 100, stamp), 0)
  assert.equal(history.pressure(lane, -46), 0)
})
