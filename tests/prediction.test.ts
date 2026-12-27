import assert from 'node:assert/strict'
import test from 'node:test'
import { Lifts } from '../src/client/lifts.ts'
import { Prediction } from '../src/client/prediction.ts'
import { moveSleds, syncStacks } from '../src/game/hauling.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { newWorld, type World } from '../src/game/world.ts'

const idle = { x: 0, z: 0, yaw: 0 }

function receive(view: Prediction, world: World) {
  const snapshot = structuredClone(world)
  view.reconcile(snapshot.players[view.local.id], snapshot)
}

test('both riders follow downhill runners between packets at 60 and 120 Hz', () => {
  for (const fps of [60, 120]) {
    const s = newWorld()
    s.phase = 'working'
    const red = (s.players.red = newElf(0, 'red'))
    const blue = (s.players.blue = newElf(1, 'blue'))
    red.sled = blue.sled = 8
    const sled = {
      id: 8,
      x: 0,
      z: -50,
      yaw: Math.PI,
      vx: 0,
      vz: 0,
      pusher: '',
      riders: [red.id, blue.id],
      cargo: [],
    }
    s.sleds.push(sled)
    moveSleds(s, new Map())
    const view = new Prediction(red)
    receive(view, s)
    const offsets = [red.z - sled.z, blue.z - sled.z]
    const dt = 1 / fps
    let rendered = sled.z
    for (let i = 0; i < tune.hz; i++) {
      // Worker snapshots at the maximum downhill speed.
      s.now += 1000 / tune.hz
      const step = 10.6 / tune.hz
      sled.z += step
      red.z += step
      blue.z += step
      const previous = view.local.z
      receive(view, s)
      assert.equal(view.local.z, previous)
      for (let frame = 0; frame < fps / tune.hz; frame++) {
        rendered += (sled.z - rendered) * (1 - Math.exp(-26 * dt))
        const before = view.local.z
        const crew = view.advance({ ...idle, x: 1 }, dt)
        assert(view.local.z > before)
        assert(view.local.z - before < 0.26)
        for (let j = 0; j < crew.length; j++) {
          assert(Math.abs(crew[j].z - rendered - offsets[j]) < 1e-9)
        }
        assert.equal(view.local.x, red.x)
      }
    }
    // A true correction snaps immediately even if the same seat is occupied.
    red.x += 4
    receive(view, s)
    assert.equal(view.local.x, red.x)
    red.sled = 0
    red.x -= 0.45
    red.y = 0
    receive(view, s)
    assert.equal(view.local.x, red.x)
    assert.equal(view.local.y, 0)
  }
})

test('lifted elves follow a moving, jumping base in all six independent views', () => {
  const s = newWorld()
  s.phase = 'working'
  for (let i = 0; i < 6; i++) {
    const p = (s.players[i] = newElf(i))
    if (i) p.on = String(i - 1)
  }
  const base = s.players[0]
  syncStacks(s)
  const predictions = Object.values(s.players).map((p) => new Prediction(p))
  for (const view of predictions) receive(view, s)
  base.x += 0.167
  base.y = 0.181
  base.vy = tune.jump - tune.gravity / tune.hz
  base.vx = 5
  syncStacks(s)
  const authoritative = structuredClone(s)
  for (const view of predictions) {
    receive(view, s)
    for (let frame = 0; frame < 2; frame++) {
      const crew = view.advance({ ...idle, x: 1 }, 1 / 60)
      const root = crew.find((q) => q.i === 0)!
      for (const p of crew) {
        assert.equal(p.x, root.x)
        assert.equal(p.z, root.z)
        assert(Math.abs(p.y - root.y - (s.players[p.id].y - base.y)) < 1e-9)
      }
    }
  }
  assert.deepEqual(s, authoritative)
})

test('socket resume in the same round rejects unacknowledged input and resets seat poses', () => {
  const room = new Shift(1912)
  room.join('a')
  room.join('b')
  for (const id of ['a', 'b']) room.press(id, { key: 'ready', seq: 1, round: 0, yaw: 0 }, 100)
  const s = room.s
  const view = new Prediction(s.players.a)
  receive(view, s)
  const round = s.round
  for (let seq = 90; seq < 99; seq++) {
    view.sent({ ...idle, x: 1, seq, round })
    view.advance({ ...idle, x: 1 }, 1 / tune.hz)
  }
  assert(view.local.x > s.players.a.x)
  room.disconnect('a', 500)
  view.suspend()
  assert.equal(view.remotes.size, 0)
  room.leave('b', 550)
  room.join('c', 600)
  const rejoined = room.join('a', 650)
  assert.equal(rejoined.ack, 0)
  assert.equal(s.round, round)
  receive(view, s)
  assert.equal(view.local.x, rejoined.x)
  assert.equal(view.local.vx, 0)
  assert.deepEqual([...view.remotes.keys()], ['c'])
  view.sent({ ...idle, x: -1, seq: 99, round })
  receive(view, s)
  assert.equal(view.local.vx, -tune.acceleration / tune.hz)
})

test('assisted hops clear the carrier, land to one side and never move the actual target', () => {
  for (const fps of [30, 60, 120]) {
    const lift = new Lifts()
    const a = newElf(0),
      b = newElf(1)
    Object.assign(a, { x: 1, z: 5 })
    Object.assign(b, { x: 1, z: 3.63 })
    const crew = [a, b],
      dt = 1 / fps
    lift.update(crew, dt)
    b.z = 5
    b.y = 1.76
    b.on = a.id
    let lastY = 0
    for (let n = 0; n < fps; n++) {
      const rider = lift.update(crew, dt)[1]
      assert(Math.abs(lastY - rider.y) < 0.29)
      if (rider.z > 4.47) assert(rider.y > 1.41, 'headroom on the way up')
      assert.equal(b.y, 1.76)
      assert.equal(b.z, 5)
      lastY = rider.y
    }
    assert.equal(lastY, 1.76)
    b.on = ''
    b.x = 2
    b.y = 0
    for (let n = 0; n < fps; n++) {
      const rider = lift.update(crew, dt)[1]
      assert(Math.abs(lastY - rider.y) < 0.29)
      if (rider.x < 1.5) assert(rider.y > 1.4)
      assert.equal(b.y, 0)
      assert.equal(b.x, 2)
      lastY = rider.y
    }
    assert.equal(lastY, 0)
    assert.equal(lift.update(crew, dt)[1], b)
  }
})

test('pending inputs and a delayed snapshot cannot repeat the dodge burst', () => {
  for (const fps of [30, 60, 120]) {
    const s = newWorld()
    s.phase = 'working'
    s.now = 5000
    const red = (s.players.a = newElf(0, 'a'))
    red.x = 0
    red.z = 7
    const view = new Prediction(red)
    receive(view, s)
    for (let seq = 1; seq <= 5; seq++) view.sent({ ...idle, seq, round: s.round })
    red.dodgeAt = s.now
    red.dodgeYaw = Math.PI
    s.now += 1000 / tune.hz
    // The first snapshot is one step into a backstep. Delay the next one
    // past the landing and check every visible frame for overshoot.
    red.z += 0.48
    red.vz = 14.5
    receive(view, s)
    assert(view.local.z <= red.z)
    for (let i = 0; i < fps / 2; i++) {
      const z = view.advance(idle, 1 / fps)[0].z
      assert(z < 9.8)
    }
    assert(view.local.z > 9)
    assert.equal(view.local.vz, 0)
  }
})
