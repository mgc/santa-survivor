import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { Lifts } from '../src/client/lifts.ts'
import { Prediction } from '../src/client/prediction.ts'
import { diff, dist } from '../src/game/geometry.ts'
import { moveSleds, syncStacks } from '../src/game/hauling.ts'
import { gallop, newHorse, seatHorse, seatOffset } from '../src/game/horse.ts'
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
  const room = new Shift(1912, 1)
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

test('a confirmed dodge or guard plants a remote elf without snapping horizontal movement', () => {
  for (const action of ['dodgeAt', 'guardAt'] as const) {
    const s = newWorld()
    s.now = 5000
    const red = (s.players.a = newElf(0, 'a'))
    const blue = (s.players.b = newElf(1, 'b'))
    blue[action] = 1000
    blue.y = 0.18
    blue.vy = -4
    const view = new Prediction(red)
    receive(view, s)
    const x = blue.x
    blue.y = blue.vy = 0
    blue.x += 0.4
    receive(view, s)
    const landing = view.advance(idle, 1 / 60)[1]
    assert(landing.y > 0.025, 'ordinary landings still interpolate with an old action')
    const before = landing.x
    s.now += 32
    blue[action] = s.now
    receive(view, s)
    const planted = view.advance(idle, 1 / 60)[1]
    assert.equal(planted.y, 0)
    assert(x < before && before < planted.x && planted.x < blue.x)
    // A later snapshot can carry another action and a subsequent jump.
    s.now += 3000
    blue[action] = s.now - 1000
    blue.y = 0.4
    blue.vy = 4
    receive(view, s)
    const airborne = view.advance(idle, 1 / 60)[1]
    assert(airborne.y > 0 && airborne.y < blue.y)
  }
})

test('a new ground defense interrupts only the descent from a lift, even in one packet', () => {
  for (const action of ['dodgeAt', 'guardAt'] as const) {
    for (const immediate of [true, false]) {
      const lift = new Lifts()
      const crew = [newElf(0), newElf(1)]
      const rider = crew[1]
      rider[action] = 1000
      rider.on = crew[0].id
      rider.y = tune.liftHeight
      lift.update(crew, 1 / 60, 5000)
      rider.on = ''
      rider.y = 0
      rider.x += 1
      if (!immediate) {
        const step = lift.update(crew, 1 / 60, 5020)[1]
        assert(step.y > 1, 'a previous action must not cancel the step down')
      }
      rider[action] = 5040
      const landed = lift.update(crew, 1 / 60, 5040)[1]
      assert.equal(landed, rider)
      assert.equal(lift.update(crew, 1 / 60, 5060)[1], rider)
    }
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

test('local steering interpolates the last runner step at 60 and 120 Hz without replaying it for passengers', () => {
  const s = newWorld()
  s.phase = 'working'
  const p = (s.players.red = newElf(0, 'red'))
  const q = (s.players.blue = newElf(1, 'blue'))
  p.sled = q.sled = 8
  p.pushing = true
  s.sleds.push({
    id: 8,
    x: 1,
    z: -48,
    yaw: -Math.PI + 0.01,
    vx: 0,
    vz: 12,
    turnRate: 1.5,
    pusher: p.id,
    riders: [q.id],
    cargo: [],
  })
  const copy = structuredClone(s)
  const v = s.sleds[0]
  for (const fps of [60, 120]) {
    const view = new Prediction(p)
    view.reconcile(p, s)
    for (let i = 1; i <= fps / tune.hz; i++) {
      view.advance({ ...idle, x: 1 }, 1 / fps)
      const sample = view.drivingView(s).sleds[0]
      const behind = 1 / tune.hz - i / fps
      assert(Math.abs(sample.z - (v.z - 12 * behind)) < 1e-7)
      assert(Math.abs(sample.yaw - (v.yaw - 1.5 * behind)) < 1e-7)
      assert.equal(view.local.x, p.x)
    }
    view.advance(idle, 1 / fps)
    assert.equal(view.drivingView(s), s)
    const rider = new Prediction(q)
    rider.reconcile(q, s)
    rider.advance(idle, 1 / fps)
    assert.equal(rider.drivingView(s), s)
  }
  assert.deepEqual(s, copy)
})

test('a slightly late or early tick cannot make the camera lurch during a steady glide', () => {
  for (const fps of [60, 120, 144]) {
    const s = newWorld()
    s.phase = 'working'
    const p = (s.players.red = newElf(0, 'red'))
    p.sled = 8
    const v = {
      id: 8,
      x: 0,
      z: -60,
      yaw: Math.PI,
      vx: 0,
      vz: 12,
      pusher: '',
      riders: [p.id],
      cargo: [],
    }
    s.sleds.push(v)
    const view = new Prediction(p)
    const follow = new Follow()
    follow.reset({ x: v.x, z: v.z, yaw: v.yaw })
    let before = v.z
    let tick = 0
    for (let i = 0; i < fps * 2; i++) {
      const due = (1000 * tick) / tune.hz + 2 * Math.sin(tick * 3.688)
      if ((1000 * i) / fps >= due) {
        tick++
        v.z += v.vz / tune.hz
        s.now = due
        view.reconcile(p, s)
      }
      view.advance(idle, 1 / fps)
      follow.update(view.local, 1 / fps, [view.local], undefined, view.drivingView(s))
      // Allow the camera to settle, then require less than 6% speed ripple.
      if (i >= fps) assert(Math.abs((follow.anchor.z - before) * fps - v.vz) < v.vz * 0.06)
      before = follow.anchor.z
    }
  }
})

function mountedPair() {
  const s = newWorld()
  s.phase = 'working'
  const front = (s.players.red = newElf(0, 'red'))
  const rear = (s.players.blue = newElf(1, 'blue'))
  const h = (s.horse = newHorse(0))
  h.riders = [front.id, rear.id]
  Object.assign(h.motion, { x: 0, z: -60, yaw: Math.PI, mode: 'ride', vz: gallop })
  seatHorse(s)
  return { s, h, front, rear }
}

test('a steady gallop keeps both saddles and the camera moving between 30 Hz snapshots', () => {
  for (const fps of [60, 120, 144]) {
    const { s, h, front, rear } = mountedPair()
    const views = [front, rear].map((p) => {
      const follow = new Follow()
      follow.reset(h.motion)
      return { rider: new Prediction(p), follow, horseZ: h.motion.z, cameraZ: h.motion.z }
    })
    let world = s
    let tick = 0
    for (let i = 0; i < fps * 2; i++) {
      const due = (1000 * tick) / tune.hz + 2 * Math.sin(tick * 3.688)
      if ((1000 * i) / fps >= due) {
        tick++
        s.now = due
        h.motion.z += gallop / tune.hz
        seatHorse(s)
        world = structuredClone(s)
        for (const { rider } of views) rider.reconcile(world.players[rider.local.id], world)
      }
      for (const v of views) {
        const people = v.rider.advance(idle, 1 / fps)
        const frame = v.rider.drivingView(world)
        const horse = frame.horse!.motion
        for (const p of people)
          assert(Math.abs(p.z - horse.z - seatOffset(p.horse === 'rear')) < 1e-9)
        v.follow.update(v.rider.local, 1 / fps, people, undefined, frame)
        if (i >= fps) {
          const pace = (horse.z - v.horseZ) * fps
          const camera = (v.follow.anchor.z - v.cameraZ) * fps
          assert(Math.abs(pace / gallop - 1) < 0.12, `${fps} Hz saddle speed ${pace}`)
          assert(Math.abs(camera / gallop - 1) < 0.06, `${fps} Hz camera speed ${camera}`)
        }
        v.horseZ = horse.z
        v.cameraZ = v.follow.anchor.z
      }
    }
  }
})

test('lagged reins cannot replay a stale velocity, overshoot a stop or turn the long way round', () => {
  const { s, h, front } = mountedPair()
  const view = new Prediction(front)
  const dt = 1 / 60
  const step = gallop / tune.hz
  const gain = 1 - Math.exp(-26 * dt)
  let world = s
  function packet() {
    seatHorse(s)
    world = structuredClone(s)
    view.reconcile(world.players.red, world)
  }
  function frame() {
    view.advance(idle, dt)
    return view.drivingView(world).horse!.motion
  }
  h.motion.yaw -= 0.02
  packet()
  frame()
  const before = frame()
  h.motion.yaw = -Math.PI + 0.02
  h.motion.z += step
  packet()
  const halfway = frame()
  assert(Math.abs(halfway.z - before.z - step * 0.5 * gain) < 1e-9)
  assert(Math.abs(diff(halfway.yaw, before.yaw) - 0.02 * gain) < 1e-9)
  let last = frame().z
  for (let i = 0; i < 24; i++) {
    // Repeat the host's last moving pose, then leave a gap in the stream.
    if (i < 12) packet()
    const z = frame().z
    assert(z >= last && z <= h.motion.z)
    last = z
  }
  // Two packets arrive before the next frame. The second is a hard stop.
  h.motion.z += step
  packet()
  h.motion.z += step
  h.motion.vz = 0
  packet()
  for (let i = 0; i < 30; i++) {
    const at = frame().z
    assert(at >= last && at <= h.motion.z)
    last = at
  }
  assert(Math.abs(h.motion.z - last) < 1e-5)
  h.motion.z += 5
  packet()
  assert.equal(frame().z, h.motion.z)
  view.suspend()
  h.motion.z += step
  packet()
  assert.equal(frame().z, h.motion.z)
})

test('a passenger can take the reins and step down without replaying a previous ride', () => {
  const { s, h, front, rear } = mountedPair()
  const view = new Prediction(rear)
  const dt = 1 / 60
  function frame() {
    seatHorse(s)
    const world = structuredClone(s)
    const saved = structuredClone(world)
    view.reconcile(world.players.blue, world)
    const [p] = view.advance({ ...idle, x: 1 }, dt)
    const horse = view.drivingView(world).horse!.motion
    assert.deepEqual(world, saved)
    return { p, horse }
  }
  const start = frame()
  assert(Math.abs(dist(start.p, start.horse) - 0.51) < 1e-9)
  h.riders = [rear.id]
  front.horse = null
  h.motion.z += 0.4
  const driving = frame()
  assert.equal(driving.p.horse, 'front')
  assert(Math.abs(dist(driving.p, driving.horse) - 0.32) < 1e-9)
  const gain = 1 - Math.exp(-26 * dt)
  assert(Math.abs(driving.horse.z - start.horse.z - 0.4 * gain) < 1e-9)
  h.riders = [front.id]
  Object.assign(rear, { horse: null, x: 0, y: 0, z: 11, vx: 0, vz: 0 })
  h.motion.z += 0.4
  const walking = frame()
  assert.equal(walking.p.horse, null)
  assert(walking.p.x > 0 && walking.p.z === 11 && walking.p.y === 0)
  const spectator = driving.horse.z + (h.motion.z - driving.horse.z) * gain
  assert(Math.abs(walking.horse.z - spectator) < 1e-9)
  h.riders.push(rear.id)
  const mounted = frame()
  assert.equal(mounted.p.horse, 'rear')
  assert(Math.abs(dist(mounted.p, mounted.horse) - 0.51) < 1e-9)
})
