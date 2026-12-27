import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3, type BufferAttribute } from 'three'
import { Follow } from '../src/camera.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { danger, eyeContact, station } from '../src/faces/attention.ts'
import { features, sculpt, targets } from '../src/faces/head.ts'
import { compact } from '../src/faces/light.ts'
import { reactions } from '../src/faces/reactions.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { blast, fire, ignite, strike } from '../src/game/damage.ts'
import { bearing, diff, dist } from '../src/game/geometry.ts'
import { newElf } from '../src/game/player.ts'
import { elevation } from '../src/game/terrain.ts'
import { mill, tree, wrap } from '../src/game/yard.ts'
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

test('Waiting portraits keep every local seat in front, clear the roster and leave the spawn intact', () => {
  const { s } = crew()
  s.phase = 'waiting'
  for (let n = 1; n <= 6; n++)
    for (let seat = 0; seat < n; seat++) {
      const people = Array.from({ length: n }, (_, i) => newElf((seat + i) % n))
      const original = structuredClone(people)
      const follow = new Follow()
      follow.reset(people[0])
      for (const [w, h] of [
        [1280, 720],
        [1024, 576],
        [768, 600],
        [390, 844],
        [320, 640],
      ]) {
        follow.resize(w, h)
        follow.update(people[0], 1, people, undefined, s)
        const c = follow.camera
        const group = lobbyPortrait(people, c.position)
        assert.equal(group[0].i, seat)
        const xs = []
        for (const p of group) {
          assert(Math.abs(diff(bearing(p, c.position), p.face)) < 0.001)
          assert(dist(group[0], c.position) <= dist(p, c.position) + 0.01)
          const q = new Vector3(p.x, elevation(p.x, p.z) + 1.43, p.z).project(c)
          const x = (q.x + 1) / 2,
            y = (1 - q.y) / 2
          xs.push(x)
          if (w > 590) {
            assert(x > 0.095 && x < (w <= 850 ? 0.6 : 0.67), [n, seat, w, x].join(' '))
            assert(y > 0.18 && y < 0.49)
          } else {
            assert(x > 0.1 && x < 0.9 && y > 0.1 && y < 0.34)
          }
        }
        xs.sort((a, b) => a - b)
        for (let i = 1; i < n; i++) assert(xs[i] - xs[i - 1] > 0.056)
        assert.deepEqual(people, original)
      }
      // Playing again must restore the gameplay projection, including after resize.
      follow.update(people[0], 1, people, undefined, { ...s, phase: 'working' })
      assert(!follow.camera.view?.enabled)
      const fresh = new Follow()
      fresh.resize(320, 640)
      assert.deepEqual(follow.camera.projectionMatrix, fresh.camera.projectionMatrix)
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

test('Only the finishing player smirks, including chain reactions and a falling crow', () => {
  const t = crew()
  const { s, a, b } = t
  const spot = { x: 2.51, z: 11.46 }
  const before = beforeStep(s)
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, 1, b)
  assert.equal(s.corpses.length, 0)
  strike(s, wolf, 999, a)
  const msg = new MotionStream().frame(t.game, 'a', before)!
  assert.equal(msg.falls?.at(-1)?.by, a.id)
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
  fire(s, a, 'bow')
  assert.equal(s.corpses.at(-1)?.kind, 'crow')
  assert.equal(s.corpses.at(-1)?.by, a.id)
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
