import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { previousPose, tourFrame, visitor as id } from '../src/client/tour-frame.ts'
import { dist } from '../src/game/geometry.ts'
import { seatRiders } from '../src/game/hauling.ts'
import { newHorse, seatHorse, seatOffset } from '../src/game/horse.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { selectValley } from '../src/game/yard.ts'

function visit() {
  const game = new Shift(67, 67112784)
  game.join(id, 10000)
  game.press(id, { key: 'solo', seq: 1, yaw: 0, round: game.s.round }, game.s.now)
  const p = game.s.players[id]
  Object.assign(p, { x: -6.5, z: -5, yaw: 0, face: 0 })
  return game
}

test('the tour draws the walking elf between simulation ticks at different refresh rates', (t) => {
  t.after(() => selectValley(0))
  const tick = 1000 / tune.hz
  for (const fps of [60, 90, 120, 144]) {
    const game = visit()
    const s = game.s
    let carry = 0,
      previous = previousPose(s),
      seq = 1
    const follow = new Follow()
    follow.reset(s.players[id])
    let anchor = 0,
      last = previous.p
    for (let i = 0; i < fps * 2; i++) {
      carry += 1000 / fps
      while (carry >= tick) {
        game.input(id, { round: s.round, seq: ++seq, yaw: 0, x: 0, z: -1 }, s.now)
        previous = previousPose(s)
        game.step(s.now + tick)
        carry -= tick
      }
      const frame = tourFrame(s, previous, carry / tick)
      const p = frame.players[id]
      follow.update(p, 1 / fps, [p], undefined, frame)
      const gap = p.z - follow.anchor.z
      if (i > fps) {
        assert(Math.abs(dist(last, p) * fps - tune.speed) < 0.001)
        assert(Math.abs(anchor - gap) < 0.001)
      }
      anchor = gap
      last = p
    }
  }
})

test('tour riders stay fixed to a turning saddle or sled and interpolation never edits the simulation', (t) => {
  t.after(() => selectValley(0))
  const s = visit().s
  const p = s.players[id]
  const h = (s.horse = newHorse(s.now))
  h.riders.push(id)
  h.motion.mode = 'ride'
  h.motion.yaw = Math.PI - 0.1
  seatHorse(s)
  const previous = previousPose(s)
  h.motion.z += 0.4
  h.motion.yaw = -Math.PI + 0.1
  seatHorse(s)
  const before = { ...p }
  const frame = tourFrame(s, previous, 0.5)
  const m = frame.horse!.motion
  assert(Math.abs(Math.abs(m.yaw) - Math.PI) < 1e-6)
  assert(Math.abs(m.z - h.motion.z + 0.2) < 1e-6)
  assert(Math.abs(dist(m, frame.players[id]) - seatOffset(false)) < 1e-6)
  assert.deepEqual(p, before)
  h.riders = []
  p.horse = null
  const sled = { id: 1, x: 0, z: 0, yaw: 0, vx: 5, vz: 0, pusher: '', riders: [id], cargo: [] }
  s.sleds = [sled]
  p.sled = sled.id
  seatRiders(s, sled)
  const seated = previousPose(s)
  sled.x += 0.2
  seatRiders(s, sled)
  const mid = tourFrame(s, seated, 0.5)
  assert.equal(mid.sleds[0].x, 0.1)
  assert.equal(mid.players[id].x, mid.sleds[0].x - 0.4)
  assert.equal(sled.x, 0.2)
  p.sled = 0
  p.x += 1
  assert.equal(tourFrame(s, seated, 0.25).players[id].x, p.x)
})
