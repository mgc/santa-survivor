import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { hurt, knockDown } from '../src/game/damage.ts'
import { dist } from '../src/game/geometry.ts'
import { icePatches } from '../src/game/ice.ts'
import { walk } from '../src/game/movement.ts'
import { angelDuration, angelLinger, canMakeSnowAngel, snowAngel } from '../src/game/snow-angel.ts'
import { bridge, deck, pond } from '../src/game/terrain.ts'
import { angelArc, angelPose } from '../src/stride.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

const snow = { x: 0, z: 7 }

test('One tap anchors a downed elf through the sweep, then held movement resumes crawling', () => {
  const t = new Trial()
  const p = t.by('b', snow, 0, 0)
  hurt(t.s, p, p.hp)
  p.vx = 0.7
  p.face = 1.2
  const before = beforeStep(t.s)
  const doc = replica(t.game)
  t.ok('b', 'e', {}, -0.58, 0)
  const at = t.s.now
  const mark = { kind: 'angel', at, ...snow, face: 1.2 }
  assert.deepEqual(p.activity, mark)
  assert.equal(Math.hypot(p.vx, p.vz), 0)
  const motion = new MotionStream().frame(t.game, 'b', before)
  assert.deepEqual(motion?.pose?.activity, mark)
  doc.sync()
  assert.equal(doc.commits, 0)

  const move = { x: 1, z: 0, yaw: 0.7 }
  walk(p, move, 0.1, [], t.s, at + 200)
  assert.equal(p.yaw, move.yaw)
  assert.equal(p.face, mark.face)
  t.ok('b', 'e', {}, 0, angelDuration - 100)
  assert.deepEqual(p.activity, mark, 'a second tap cannot restart the roll')
  t.game.input('b', { ...move, seq: ++t.sequence, round: t.s.round }, t.s.now)
  t.step(2)
  assert.equal(dist(p, snow), 0)
  t.step(5)
  assert(!snowAngel(p, t.s.now))
  assert(p.x > snow.x && !p.hp)
  t.ok('b', 'e')
  assert.equal(snowAngel(p, t.s.now)?.x, p.x)
})

test('A friend can revive the elf in the middle of the sweep', () => {
  const t = new Trial()
  t.by('a', snow, 0, 1.25)
  t.by('b', snow, 0, 0)
  hurt(t.s, t.b, t.b.hp)
  t.ok('b', 'e')
  const start = t.s.now
  t.holdE('a')
  assert(t.s.now < start + angelDuration)
  assert.equal(t.b.hp, 50)
  assert(!snowAngel(t.b, t.s.now))
  assert(!canMakeSnowAngel(t.b, t.s))
  walk(t.b, { x: 1, z: 0, yaw: 0 }, 0.1, [], t.s)
  assert(t.b.x > snow.x)
  t.advance(2000)
  hurt(t.s, t.b, t.b.hp)
  assert(!snowAngel(t.b, t.s.now, angelLinger), 'a new fall should not replay the camera move')
})

test('An angel needs solid snow beneath the fallen elf', () => {
  const t = new Trial()
  t.by('b', snow, 0, 0)
  assert(!canMakeSnowAngel(t.b, t.s))
  knockDown(t.s, t.b, 1, { x: 1, z: 0 }, t.a)
  t.ok('b', 'e', {}, 0, 0)
  assert(!t.b.activity)
  t.advance(2000)
  assert(canMakeSnowAngel(t.b, t.s))
  const floor = { x: deck.left + 2, z: deck.south - 2 }
  for (const at of [bridge, pond, floor, ...icePatches]) {
    t.by('b', at, 0, 0)
    assert(!canMakeSnowAngel(t.b, t.s))
    t.ok('b', 'e', {}, 0, 0)
    assert(!t.b.activity)
  }
  t.by('b', snow, 0, 0)
  t.b.y = 0.5
  assert(!canMakeSnowAngel(t.b, t.s))
})

test('The arms and legs close again without erasing the full imprint', () => {
  const start = angelPose(0)
  const peak = angelPose(angelDuration / 2)
  const finish = angelPose(angelDuration)
  assert.equal(start.pressed, 0)
  assert.equal(peak.roll, Math.PI)
  assert.equal(peak.arm, angelArc.high)
  assert.equal(peak.leg, angelArc.leg)
  assert.equal(peak.pressed, 1)
  assert.deepEqual(finish, { ...start, pressed: 1 })
})

test('The camera looks down at the print, preserving aim and respecting reduced motion', () => {
  const t = new Trial()
  const p = t.by('b', snow, 0, 0)
  hurt(t.s, p, p.hp)
  const view = (reducedMotion = false) => {
    const follow = new Follow()
    follow.reset(p)
    follow.resize(1280, 720)
    const pitch = follow.pitch
    for (let i = 0; i < 60; i++) follow.update(p, 1 / 60, [p], undefined, t.s, reducedMotion)
    assert.equal(follow.pitch, pitch)
    return follow.camera.position
  }
  const crawl = view()
  t.ok('b', 'e')
  t.advance(angelDuration / 2)
  assert(view().y > crawl.y + 1)
  assert.deepEqual(view(true), crawl)
  t.advance(angelDuration + angelLinger)
  assert.deepEqual(view(), crawl)
})
