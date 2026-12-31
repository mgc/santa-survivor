import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Shift } from '../src/game/shift.ts'
import { beforeStep, MotionStream, type Motion } from '../src/coop/motion.ts'
import { packMotion, readMotion } from '../src/coop/pose-wire.ts'

function seat() {
  const game = new Shift(42, 1)
  game.join('red', 100)
  const stream = new MotionStream()
  const frame = () => stream.frame(game, 'red', beforeStep(game.s))!
  return { game, frame }
}

function roundTrip(m: Motion) {
  const packet = packMotion(m)
  assert(!packet.pose && packet.pose1)
  const copy = readMotion(structuredClone(packet))!
  assert.deepEqual(copy, m)
  return copy
}

test('pose1 fixes the order and preserves explicit clears and a false lobby flag', () => {
  const { game, frame } = seat()
  const p = game.s.players.red
  Object.assign(p, {
    x: 1.1221,
    y: 2,
    z: 3,
    vx: 4,
    vy: 5,
    vz: 6,
    face: 7,
    yaw: 8,
    aim: 9,
    guardAt: 10,
    guardItem: 11,
    dodgeAt: 12,
    dodgeYaw: 13,
    angle: 14,
    shotPower: 15,
    fireAt: 16,
    swingAt: 17,
    impactAt: 18,
    useAt: 19,
    useCue: 'wisp',
    chopAt: 20,
    boostAt: 21,
    revive: { id: 'blue', at: 22, hitAt: 23 },
    drawing: { at: 24, item: 25 },
    activity: { at: 99, kind: 'work' },
  })
  const packet = frame()
  Object.assign(packet.pose!, {
    knockId: 25,
    support: 26,
    present: 27,
    saw: 28,
    saddle: 29,
    iceAt: 30,
    trapUntil: 31,
    slip: { at: 32 },
    iceSteps: 33,
    playingRecorder: { at: 34, item: 35 },
    driving: { id: 36, x: 3, z: -2, vx: 0, vz: 6, yaw: 1, turnRate: 0, gliding: true },
  })
  // Group the slots by movement, attachments, actions and item cues.
  // prettier-ignore
  assert.deepEqual(packMotion(packet).pose1, [
    false, 1.12, 2, 3, 4, 5, 6, 7,
    25, 26, 27, 28, 29, 30, 31,
    p.revive, { at: 32 }, 33, 8, 9, null, 10, 11, 12, 13, p.drawing, { at: 34, item: 35 },
    14, 15, 16, 17, 18, 19, 'wisp', 20, 21, p.activity, packet.pose!.driving,
  ])
  const first = roundTrip(packet)
  assert.equal(first.pose?.roaming, false)
  assert.equal(readMotion(packet), packet)
  p.drawing = p.revive = null
  game.s.now += 2100
  const next = roundTrip(frame())
  assert(!Object.hasOwn(next.pose!, 'activity'))
  assert(Object.hasOwn(next.pose!, 'slip'))
  assert.equal(next.pose?.slip, undefined)
  assert.equal(next.pose?.drawing, null)
  assert.equal(next.pose?.revive, null)
})

test('rider poses never overwrite a transform from the mount or sled', () => {
  const { game, frame } = seat()
  game.s.phase = 'working'
  const p = game.s.players.red
  p.horse = 'front'
  const riding = roundTrip(frame())
  assert(!Object.hasOwn(riding.pose!, 'roaming'))
  p.horse = null
  p.sled = 23
  p.yaw += 1
  const seated = roundTrip(frame())
  for (const packet of [riding, seated]) {
    for (const key of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'face'])
      assert(!Object.hasOwn(packet.pose!, key))
    assert.equal(Object.assign({ x: 12 }, packet.pose).x, 12)
  }
})

test('a compact stop repairs a dropped move and remains newer than a delayed legacy frame', () => {
  const { game, frame } = seat()
  const remote = seat().game,
    incoming = new MotionStream()
  const previous = frame()
  game.s.players.red.x = 2
  frame()
  game.s.players.red.x = 3
  incoming.receive(remote, roundTrip(frame()), 'red')
  incoming.receive(remote, previous, 'red')
  assert.equal(remote.s.players.red.x, 3)
  game.s.players.red.x = 6
  frame()
  game.s.now += 1600
  incoming.receive(remote, roundTrip(frame()), 'red')
  assert.equal(remote.s.players.red.x, 6)
})

test('motion without a pose passes through, malformed compact poses are dropped', () => {
  const m: Motion = {
    type: 'motion',
    id: 'red',
    round: 1,
    tick: 2,
    reins: { x: 0, z: 1, yaw: 0, revision: 3 },
  }
  assert.equal(packMotion(m), m)
  assert.equal(readMotion(m), m)
  const p = seat().frame()
  const row = packMotion(p).pose1!
  assert.equal(readMotion({ ...p, pose1: row }), undefined)
  assert.equal(readMotion({ ...m, pose1: row.slice(1) }), undefined)
  assert.equal(readMotion({ ...m, pose1: [...row, null] }), undefined)
})
