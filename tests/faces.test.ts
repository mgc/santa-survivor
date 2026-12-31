import { drawTime } from '../src/game/bow.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3, type BufferAttribute } from 'three'
import { Follow } from '../src/camera.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { replica } from './replica.ts'
import { danger, eyeContact, station } from '../src/faces/attention.ts'
import { features, sculpt, targets } from '../src/faces/head.ts'
import { compact } from '../src/faces/light.ts'
import { reactions } from '../src/faces/reactions.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { blast, fire, ignite, strike } from '../src/game/damage.ts'
import { bearing, diff, dist } from '../src/game/geometry.ts'
import { newElf } from '../src/game/player.ts'
import { elevation } from '../src/game/terrain.ts'
import { mill, spawn, tree, wrap } from '../src/game/yard.ts'
import { lobbyPortrait } from '../src/lobby.ts'
import { Trial } from './simulation.ts'

const blink = targets.indexOf('Blink')
const wink = targets.indexOf('Wink')
function crew() {
  const t = new Trial()
  const { s, a, b } = t
  s.enemies = []
  s.crows = []
  Object.assign(a, { x: 2.51, z: 16.46, face: 0, yaw: 0 })
  Object.assign(b, { x: 2.51, z: 14.46, face: Math.PI, yaw: Math.PI })
  return t
}

test('Waiting elves face the initial lens, keep each face distinct and leave all spawns intact', () => {
  const { s } = crew()
  s.phase = 'waiting'
  for (let n = 1; n <= spawn.length; n++)
    for (let seat = 0; seat < spawn.length; seat++) {
      const people = Array.from({ length: n }, (_, i) => newElf((seat + i) % spawn.length))
      const me = people[0]
      const original = structuredClone(people)
      const follow = new Follow()
      follow.reset(me)
      follow.resize(1280, 720)
      follow.update(me, 1 / 60, people, undefined, s)
      const c = follow.camera
      const group = lobbyPortrait(people, c.position)
      assert.equal(group[0].i, seat)
      assert.equal(dist(group[0], me), 0)
      assert.equal(follow.reach, 7.02)
      assert(!c.view?.enabled)
      const faces = []
      for (const p of group) {
        assert(Math.abs(diff(bearing(p, c.position), p.face)) < 0.001)
        assert.equal(dist(p, spawn[p.i]), 0)
        const head = new Vector3(p.x, elevation(p.x, p.z) + 1.43, p.z)
        const radius = (0.242 * c.projectionMatrix.elements[0]) / head.distanceTo(c.position)
        const x = head.project(c).x
        faces.push({ x, radius })
        assert(Math.abs(x) < 0.45)
      }
      faces.sort((a, b) => a.x - b.x)
      for (let i = 1; i < n; i++) {
        const a = faces[i - 1],
          b = faces[i]
        assert(a.x + a.radius < b.x - b.radius)
      }
      follow.yaw += 0.51
      follow.update(me, 1 / 60, people, undefined, s)
      assert.deepEqual(lobbyPortrait(people, c.position), group)
      assert.deepEqual(people, original)
    }
})

test('Join and leave ease the original camera back and up, then return it to the solo view', () => {
  const { s } = crew()
  s.phase = 'waiting'
  const players = spawn.map((_, i) => newElf(i))
  const me = players[0]
  const setup = () => {
    const view = new Follow()
    view.reset(me)
    view.resize(1280, 720)
    return view
  }
  const solo = setup()
  solo.update(me, 1 / 60, [me])
  for (const hz of [30, 60, 120]) {
    const follow = setup()
    const at = (count: number) => follow.update(me, 1 / hz, players.slice(0, count), undefined, s)
    const c = follow.camera
    at(1)
    assert.deepEqual(c.matrixWorld, solo.camera.matrixWorld)
    let count = 1
    for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]) {
      const expected = setup()
      expected.update(me, 1 / hz, players.slice(0, n), undefined, s)
      const goal = expected.camera.position
      const start = c.position.clone()
      const sign = Math.sign(n - count)
      assert(sign * (dist(me, goal) - dist(me, start)) > 0)
      assert(sign * (goal.y - start.y) > 0)
      // A join must move gradually in both axes with no overshoot.
      const span = start.distanceTo(goal)
      for (let i = 0; i < 3 * hz; i++) {
        const prev = c.position.clone()
        at(n)
        if (i === 0) {
          assert(start.distanceTo(c.position) > 0)
          assert(start.distanceTo(c.position) < span * 0.06)
        }
        assert(c.position.distanceTo(goal) <= prev.distanceTo(goal) + 1e-9)
        assert(Math.abs(c.rotation.x - solo.camera.rotation.x) < 0.01)
      }
      assert.deepEqual(c.position, goal)
      count = n
    }
    assert.deepEqual(c.matrixWorld, solo.camera.matrixWorld)
    // The round may start halfway through a pullback. Keep the same
    // first frame, then ease back to the ordinary chase distance.
    for (let i = 0; i < hz / 3; i++) at(6)
    assert(c.position.y > solo.camera.position.y)
    const last = c.matrixWorld.clone()
    follow.reset(me, true)
    const playing = { ...s, phase: 'working' as const }
    const chase = setup()
    chase.update(me, 3, players, undefined, playing)
    follow.update(me, 0, players, undefined, playing)
    assert.deepEqual(c.matrixWorld, last)
    for (let i = 0; i < hz * 3; i++) {
      const before = c.position.distanceTo(chase.camera.position)
      follow.update(me, 1 / hz, players, undefined, playing)
      assert(c.position.distanceTo(chase.camera.position) <= before + 1e-9)
    }
    assert(c.position.distanceTo(chase.camera.position) < 1e-8)
    assert(c.quaternion.angleTo(chase.camera.quaternion) < 1e-6)
  }
})

test('Ten minutes of waiting give mostly rest, occasional blinks, two smiles and a rare wink', () => {
  const { s, a, b } = crew()
  s.phase = 'waiting'
  spawnEnemy(s, 'wolf', b)
  let seed = 4711
  const animate = reactions(() => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  let rests = 0,
    blinks = 0,
    winks = 0,
    gestures = 0,
    lastWink = -Infinity
  let shut = false,
    winking = false,
    resting = true
  const seen = new Set<string>()
  for (let dt = 0; dt < 600000; dt += 32) {
    const frame = animate(s, a, [a, b], s.now + dt)
    seen.add(frame.name)
    if (frame.name === 'Rest') rests++
    else if (resting) gestures++
    resting = frame.name === 'Rest'
    if (frame.eyes[blink] > 0.5 && !shut) blinks++
    if (frame.eyes[wink] > 0.5 && !winking) {
      assert(dt - lastWink >= 45000)
      lastWink = dt
      winks++
    }
    shut = frame.eyes[blink] > 0.5
    winking = frame.eyes[wink] > 0.5
    assert(!shut || !winking)
    assert(frame.pose.every((x) => x >= 0 && x <= 1))
  }
  assert.deepEqual(seen, new Set(['Rest', 'Grin', 'Smirk']))
  assert(rests > (600000 / 32) * 0.72)
  assert(blinks > 80 && blinks < 211)
  assert(gestures > 45 && gestures < 95)
  assert(winks > 0 && winks < gestures * 0.15)
})

test('Eye contact requires a nearby player actually looking back and releases when they turn away', () => {
  const { s, a, b } = crew()
  const people = [a, b]
  const animate = reactions(() => 0.91)
  const at = (dt: number) => animate(s, a, people, s.now + dt)
  assert.equal(eyeContact(s, a, people)?.id, b.id)
  at(0)
  at(300)
  assert(at(610).eyes[wink] > 0.9)
  let grin = false
  for (let i = 700; i <= 6300; i += 100) if (at(i).name === 'Grin') grin = true
  assert(grin)
  b.yaw = 0
  assert.equal(eyeContact(s, a, people), undefined)
  assert.equal(at(6510).eyes[wink], 0)
  b.yaw = Math.PI
  b.connected = false
  assert.equal(eyeContact(s, a, people), undefined)
  b.connected = true
  b.z = a.z - 4
  assert.equal(eyeContact(s, a, people), undefined)
  b.z = a.z + 2
  b.yaw = 0
  assert.equal(eyeContact(s, a, people), undefined)
})

test('Only visible threats interrupt social cues, alarm settles into worry and attack takes focus', () => {
  const { s, a, b } = crew()
  const animate = reactions(() => 0.4)
  const read = (dt: number) => animate(s, a, [a, b], s.now + dt)
  const wolf = spawnEnemy(s, 'wolf', { x: a.x, z: a.z + 4 })
  assert(!danger(s, a, s.now))
  wolf.z = a.z - 5
  s.defenses.push({
    x: a.x,
    z: a.z - 2.5,
    hp: 1,
    kind: 'barricade',
    id: 99,
    yaw: 0,
    hitAt: 0,
    fireAt: 0,
  })
  assert(!danger(s, a, s.now))
  s.defenses = []
  assert.equal(read(0).name, 'Alarm')
  assert.equal(read(615).name, 'Worry')
  a.swingAt = s.now + 650
  assert.equal(read(730).name, 'Focus')
  a.hitAt = s.now + 790
  assert.equal(read(825).name, 'Alarm')
  s.phase = 'waiting'
  s.round++
  const idle = read(830)
  assert.equal(idle.name, 'Rest')
  assert(idle.eyes.every((x) => x === 0))
})

test('A mill refusal is doubt, a successful queue or wrapping interaction is focus', () => {
  const t = crew()
  const { s, a, b } = t
  const read = () => reactions()(s, a, [a, b], s.now).name
  t.by('a', mill)
  assert.equal(read(), 'Focus')
  assert.match(t.send('a', 'queue', { choice: 'car', qty: 999 }, a.yaw, 150)!, /limit/)
  assert.equal(a.activity?.kind, 'blocked')
  assert.equal(read(), 'Doubt')
  t.ok('a', 'queue', { choice: 'car', qty: 1 })
  assert.equal(s.mill.running, null)
  assert.equal(read(), 'Doubt')
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'car', qty: 1 })
  assert.equal(a.activity?.kind, 'work')
  assert.equal(read(), 'Focus')
  t.by('a', wrap)
  a.hand = { kind: 'car', id: ++s.serial }
  t.ok('a', 'e')
  assert.equal(s.fold?.owner, 'a')
  assert.equal(read(), 'Focus')
  t.by('b', wrap, 0.74)
  assert(station(s, b, s.now)?.doubtful)
})

test('A successful delivery reaches another client, expires and never rewards a refused hand-in', () => {
  const t = crew(),
    other = crew()
  const { s, a } = t
  const sender = new MotionStream(),
    receiver = new MotionStream()
  t.by('a', tree)
  a.hand = { kind: 'car', id: ++s.serial }
  assert(t.send('a', 'e', {}, a.yaw, 150))
  assert(!a.activity)
  const before = beforeStep(s)
  a.hand.wrap = 'basic'
  t.ok('a', 'e')
  const msg = sender.frame(t.game, 'a', before)!
  assert.equal(msg.pose?.activity?.kind, 'deliver')
  receiver.receive(other.game, structuredClone(msg), 'a')
  const read = reactions()
  assert.equal(read(other.s, other.a, [other.a, other.b], s.now + 150).name, 'Grin')
  assert.notEqual(read(other.s, other.a, [other.a, other.b], s.now + 1910).name, 'Grin')
  s.now += 2111
  const later = sender.frame(t.game, 'a', beforeStep(s))!
  assert(later.pose && !('activity' in later.pose))
})

test('the elf grins while casting, but a hit still gets an immediate reaction', () => {
  const { s, a } = crew()
  const act = reactions()
  assert.equal(act(s, a, [a], s.now, true).name, 'Grin')
  a.hitAt = s.now
  assert.equal(act(s, a, [a], s.now + 32, true).name, 'Alarm')
  assert.notEqual(act(s, a, [a], s.now + 410, false).name, 'Grin')
})

test('Only the finishing player smirks, including chain reactions and a falling crow', () => {
  const t = crew()
  const { s, a, b } = t
  const spot = { x: 2.51, z: 11.46 }
  const peer = replica(t.game)
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, 1, b)
  assert.equal(s.corpses.length, 0)
  strike(s, wolf, 999, a)
  assert.equal(peer.sync().corpses.at(-1)?.by, a.id)
  const render = (p: typeof a) => reactions()(s, p, [a, b], s.now)
  assert.equal(render(a).pose[features.indexOf('Smirk')], 1)
  assert(render(b).pose[features.indexOf('Smirk')] < 0.8)
  const victim = () => spawnEnemy(s, 'minion', spot)
  strike(s, victim(), 999, b, 0, true)
  assert.equal(s.corpses.at(-1)?.by, undefined)
  const barrel = { id: ++s.serial, explosive: true as const, x: spot.x + 1, z: spot.z }
  s.barrels.push(barrel)
  const grenade = { id: ++s.serial, owner: b.id, ...spot }
  ignite(s, barrel, grenade)
  victim()
  blast(s, barrel, 999)
  assert.equal(s.corpses.at(-1)?.by, b.id)
  b.x += 5
  s.crows.push({
    id: 0,
    mode: 'dive',
    epoch: s.now,
    start: s.now - 900,
    end: s.now + 1000,
    aim: spot,
    hitAt: s.now,
    targetId: a.id,
  })
  assert(danger(s, a, s.now)?.urgent)
  Object.assign(a, { hp: 100, knock: null, x: spot.x, z: spot.z + 1.1 })
  a.yaw = -0.2
  a.angle = 0.035
  a.hand = { kind: 'bow', id: ++s.serial }
  a.drawing = { at: s.now - drawTime, item: a.hand.id }
  fire(s, a, 'bow')
  t.advance(32)
  assert.equal(s.corpses.at(-1)?.kind, 'crow')
  assert.equal(s.corpses.at(-1)?.by, a.id)
})

test('Every elf looks with both eyes, closes both for a blink and only one for a wink', () => {
  for (let seat = 0; seat < spawn.length; seat++) {
    for (const light of [true, false]) {
      const { eyes } = sculpt(seat, light)
      const rest = eyes.attributes.position
      const poses = eyes.morphAttributes.position!
      const left = poses[targets.indexOf('Left')]
      const right = poses[targets.indexOf('Right')]
      let winking = 0
      for (const side of [-1, 1]) {
        // Only the dark marks follow a glance. Find them independently of
        // tessellation, then measure how tall each is after applying a pose.
        const pupil: number[] = []
        for (let i = 0; i < rest.count; i++) {
          if (rest.getX(i) * side <= 0 || left.getX(i) === 0) continue
          assert(left.getX(i) > 0 && right.getX(i) < 0)
          pupil.push(i)
        }
        assert(pupil.length > 0)
        const height = (pose?: number) => {
          const ys = pupil.map((i) => rest.getY(i) + (pose === undefined ? 0 : poses[pose].getY(i)))
          return Math.max(...ys) - Math.min(...ys)
        }
        assert(height(targets.indexOf('Alarm')) > height())
        assert(height(blink) < height() / 2)
        if (height(wink) < height() / 2) winking++
      }
      assert.equal(winking, 1)
    }
  }
})

test('Steady poses skip GPU writes and an isolated blink changes only the eye prefix', () => {
  const parts = sculpt(0, true)
  const model = compact(parts)
  const position = model.geometry.attributes.position as BufferAttribute
  const pose = features.map(() => 0),
    eyes = targets.map(() => 0)
  model.apply(pose, eyes)
  assert.equal(position.version, 0)
  pose[0] = eyes[0] = 1
  model.apply(pose, eyes)
  const smile = position.array.slice()
  const version = position.version
  const full = position.updateRanges[0].count
  model.apply(pose, eyes)
  assert.equal(position.version, version)
  eyes[0] = 0
  eyes[blink] = 1
  model.apply(pose, eyes)
  assert.equal(position.updateRanges[0].count, full, 'pending edits survive culling')
  position.clearUpdateRanges()
  eyes[blink] = 0
  eyes[0] = 1
  model.apply(pose, eyes)
  assert.equal(position.updateRanges[0].count, parts.eyes.attributes.position.count * 3)
  assert.deepEqual(position.array, smile)
})
