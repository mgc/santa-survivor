import { drawTime } from '../src/game/bow.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { replica } from './replica.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { needsSeek, scoreAt, upcoming } from '../src/score.ts'
import { tune } from '../src/game/rules.ts'
import { fire, hurt } from '../src/game/damage.ts'
import { newWorld } from '../src/game/world.ts'
import { Trial } from './simulation.ts'

test('The waiting room loops the quiet winter theme and keeps the morning cue ready', () => {
  const s = newWorld()
  for (const age of [0, 7300, 483000]) {
    const cue = scoreAt(s, age)!
    assert.equal(cue.name, 'dreams')
    assert.equal(cue.seconds, age / 1000)
    assert(cue.loop && cue.level > 0.1 && cue.level < 0.15)
  }
  assert.equal(upcoming(s), 'daybreak')
})

test('Practice plays the current fight without queuing Slumber or the victory fanfare', () => {
  const s = newWorld()
  s.drill = 'live'
  s.phase = 'working'
  s.dusk = true
  s.deadline = 49_000
  assert.equal(scoreAt(s, 0)?.name, 'blue-hour')
  assert.equal(upcoming(s), undefined)
  s.phase = 'siege'
  assert.equal(scoreAt(s, 0)?.name, 'last-stand')
  assert.equal(upcoming(s), undefined)
})

test('Music follows the room timeline and leaves most of the working day quiet', () => {
  const t = new Trial()
  const day = t.s
  const heard = () => scoreAt(day, day.now)
  assert.equal(heard()?.name, 'daybreak')
  t.advance(13100)
  assert.equal(heard()?.seconds, 13.1) // late gesture
  t.advance(12000)
  assert.equal(heard(), undefined)
  t.advance(day.deadline - day.now - tune.duskStart - 9000)
  assert.equal(heard(), undefined)
  assert.equal(upcoming(day), 'blue-hour')
  t.advance(9000)
  assert.equal(heard()?.name, 'blue-hour')
  assert.equal(heard()?.seconds, 0)
  t.advance(18499)
  assert.equal(heard()?.name, 'blue-hour')
  t.advance(1)
  assert.equal(heard(), undefined)
  t.advance(10499)
  assert.equal(heard(), undefined)
  t.advance(1)
  assert.equal(day.deadline - day.now, 31000)
  assert.equal(heard()?.name, 'blue-hour')
  assert.equal(heard()?.seconds, 35.8)
  const start = heard()!.level
  t.advance(20000)
  assert.equal(heard()?.seconds, 55.8)
  assert(heard()!.level > start)
  t.bell()
  assert.equal(heard(), undefined)
  assert.equal(upcoming(day), 'dreams')
  t.reveal()
  assert.equal(heard()?.name, 'dreams')
  t.advance(120000)
  assert(heard()?.loop)
  t.unanimous()
  assert.equal(heard()?.name, 'daybreak')
})

test('Rejoining during dusk preserves the forest break and the final build', () => {
  const s = newWorld()
  s.phase = 'working'
  s.dusk = true
  s.deadline = tune.duration
  const heard = (left: number) => scoreAt(s, s.deadline - left * 1000)
  assert.equal(heard(50)?.seconds, 10)
  assert.equal(heard(37), undefined)
  assert.equal(heard(3)?.seconds, 63.8)
  assert(heard(1)!.level > heard(3)!.level)
  assert.equal(heard(0), undefined)
})

test('a delayed frame cannot replay the opening of the victory cue', () => {
  const active = { origin: 535.41 }
  assert(!needsSeek(active, 535.42, 0.01))
  assert(!needsSeek(active, 536.3, 0.03))
  assert(!needsSeek(active, 536.31, 0.9))
  assert(!needsSeek(active, 538, 0.91))
  assert(!needsSeek(active, 538.15, 1.06))
  assert(needsSeek(active, 538.23, 1.14))
})
test('Santa strikes lift the battle score, a wipe closes it, and endings resolve once', () => {
  const t = new Trial()
  t.siege()
  const s = t.s
  const score = () => scoreAt(s, s.now)
  const boss = s.enemies.find((e) => e.kind === 'santa')!
  const low = score()!
  assert.equal(low.name, 'last-stand')
  assert.equal(low.loop, true)
  boss.attackAt = s.now + 1340
  assert(score()!.level > low.level)
  boss.attackAt = 0
  boss.hp = s.retreat + 1
  assert(score()!.level > low.level)
  boss.hp--
  t.advance(1)
  assert.equal(s.phase, 'freedom')
  for (const phase of ['vacation', 'freedom', 'defeat'] as const) {
    s.phase = phase
    s.started = s.now
    assert.equal(score()?.name, phase === 'defeat' ? 'loss' : 'victory')
    assert(!score()?.loop)
    t.advance(23000)
    assert.equal(score(), undefined)
  }
})

test('Only health loss produces a spray, using the incoming direction and height', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', { x: 1, z: 7 }, 0, 0)
  t.by('b', a, 0, -1.4)
  t.ok('b', 'f', {}, b.yaw)
  t.advance(tune.windup + 1)
  assert(a.hitAt > 0 && a.hp === 100)
  assert(!s.blood.length)
  a.healAt = s.now
  assert(!hurt(s, a, 15, b))
  a.healAt = 0
  assert(!hurt(s, a, 0, b))
  assert(!s.blood.length)
  a.y = 1.76
  b.angle = 0.82
  b.hand = { kind: 'bow', id: ++s.serial }
  b.drawing = { at: s.now - drawTime, item: b.hand.id }
  fire(s, b, 'bow')
  t.advance(65)
  assert.equal(a.hp, 89)
  assert.equal(s.blood.length, 1)
  const [, at, x, z, height, yaw, damage] = s.blood[0]
  assert.deepEqual([at, x, z, height, Math.abs(yaw), damage], [s.now, 100, 700, 176, 294, 11])
  assert(hurt(s, a, 250, b))
  assert(!hurt(s, a, 15, b))
  assert.equal(s.blood.length, 2)
  t.advance(16500)
  assert.equal(s.blood.length, 2)
  t.next()
  assert.equal(s.blood.length, 0)
})

test('Spills arrive once even on repeated motion messages and stay bounded for a long fight', () => {
  const t = new Trial(),
    remote = new Trial()
  const { s, a, b } = t
  const out = new MotionStream(),
    incoming = new MotionStream()
  for (let i = 0; i < tune.maxSpills * 3; i++) {
    const before = beforeStep(s)
    a.hp = 100
    hurt(s, a, 15, b)
    t.advance(24)
    const packet = out.frame(t.game, a.id, before)!
    assert.equal(packet.spills?.length, 1)
    for (let j = 0; j < 2; j++) incoming.receive(remote.game, structuredClone(packet), a.id)
    assert.deepEqual(remote.s.blood, s.blood)
    assert(!out.frame(t.game, a.id, beforeStep(s))?.spills)
  }
  assert.equal(remote.s.blood.length, tune.maxSpills)
  assert.deepEqual(replica(t.game).join().blood, [])
  t.next()
  assert.deepEqual(s.blood, [])
})
