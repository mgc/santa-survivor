import assert from 'node:assert/strict'
import test from 'node:test'
import {
  atBed,
  bedDirection,
  beds,
  bedStep,
  doorstep,
  entry,
  furniture,
  indoors,
  loftScale,
  loftX,
  readingNookZ,
  runnerEnd,
} from '../src/game/interior.ts'
import { clear, free, resolve } from '../src/game/movement.ts'
import { target, stationAt } from '../src/game/interaction.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import { canUnstrap } from '../src/game/wearables.ts'
import { tune } from '../src/game/rules.ts'
import { defaults } from '../src/game/profile.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function walk(t: Trial, id: string, x: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    t.game.input(id, { x, z, yaw: 0, seq: ++t.sequence, round: t.s.round }, t.s.now)
    t.step()
    if (!indoors(t.s.players[id])) break
  }
}

test('walk in from the porch, up the carpet to bed, and down to leave without using E', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { a, s } = t
  Object.assign(a, doorstep, { yaw: 0, face: 0 })
  t.ok('a', 'e')
  assert.equal(a.x, entry.x)
  assert.equal(a.z, entry.z)
  assert.equal(a.yaw, 0)
  assert(!target(a, s))
  walk(t, 'a', 0, 1, Math.floor(tune.hz / 2))
  assert(a.z > runnerEnd.z && indoors(a), 'walk clear of the fringe before exiting')
  walk(t, 'a', 0, -1, 4 * tune.hz)
  assert.equal(stationAt(a, s), undefined)
  assert.equal(target(a, s), undefined, 'the recorder is crafted at the Workbench')
  walk(t, 'a', -1, 0, 14)
  assert.equal(target(a, s)?.kind, 'bed')
  walk(t, 'a', 0, 1, 4 * tune.hz)
  assert(!indoors(a))
  assert.equal(a.yaw, 0)
  assert.equal(a.face, Math.PI)
  assert.equal(a.aim, Math.PI)
  assert.equal(target(a, s)?.kind, 'door')
  assert.equal(s.phase, 'working')
})

test('the runner, reading nook, chest, stove and every mattress have a clear approach', () => {
  const step = tune.speed / tune.hz
  const point = (x: number, z: number) => ({ x: loftX + x / loftScale, z: z / loftScale })
  const starts = [entry]
  for (const side of [-1, 1]) {
    // Leave room between the posts and in front of the latch and grate.
    for (const z of [-2.08, -0.027, readingNookZ, 4.365]) {
      const wall = point(side * 5.4, z)
      assert(free(wall, tune.radius))
      assert(clear(point(0, z), wall, undefined, undefined, undefined, tune.radius))
      starts.push(wall)
    }
    const alcove = point(side * 4.78, -3.26)
    assert(free(alcove, tune.radius))
    assert(clear(point(side * 4.78, -2.08), alcove, undefined, undefined, undefined, tune.radius))
    starts.push(alcove)
  }
  for (const obstacle of furniture) assert(!free(obstacle, tune.radius))
  for (const i of beds.keys()) {
    assert(free(bedStep(i), tune.radius))
    for (const start of starts) {
      const p = { i, ...start }
      for (let k = 0; k < 6 * tune.hz; k++) {
        const key = bedDirection(p)
        if (!key) break
        if (key === 'W') p.z -= step
        if (key === 'S') p.z += step
        if (key === 'A') p.x -= step
        if (key === 'D') p.x += step
        resolve(p)
        assert(free(p, tune.radius - 1e-6))
      }
      assert(atBed(p), JSON.stringify({ start, p }))
    }
  }
})

test('ten players can only use their own bed, independent of profile or connection order', () => {
  const t = new Trial(10)
  const { s } = t
  assert.equal(beds.length, 10)
  assert(beds[0].x < loftX && beds[1].x > loftX && beds[0].z === beds[1].z)
  for (const id of t.ids) {
    const p = s.players[id]
    p.profile = defaults[4]
    for (const i of beds.keys()) {
      const q = t.by(id, bedStep(i), 0, 0)
      assert.equal(atBed(q), q.i === i)
      assert.equal(target(q, s)?.kind === 'bed', q.i === i)
    }
    t.by(id, bedStep(p.i), 0, 0)
  }
  for (const id of t.ids.toReversed()) {
    assert.equal(s.phase, 'working')
    t.ok(id, 'e')
    assert.equal(s.bedtime, id === 'a')
  }
  assert.equal(s.phase, 'tally')
  assert.equal(s.started, s.now + tune.bedtimeMs)
})

test('a drop at the foot of a bed is still accessible to its owner', () => {
  const t = new Trial()
  const { a, s } = t
  t.by(a.id, bedStep(a.i), 0, 0)
  const item = { kind: 'axe', id: ++s.serial } as const
  a.hand = item
  t.ok(a.id, 'x')
  t.advance(1000)
  assert.equal(target(a, s)?.kind, 'drop')
  t.ok(a.id, 'e')
  assert.deepEqual(a.hand, item)
  assert.equal(target(a, s)?.kind, 'bed')
})

test('sleep is reversible and durable, without walking, playing, jumping or losing gear', () => {
  const t = new Trial()
  const { a, s } = t
  const view = replica(t.game)
  t.by('a', bedStep(0), 0, 0)
  const recorder = (a.hand = { kind: 'recorder', id: ++s.serial })
  const armor = (a.armor = { kind: 'armor', id: ++s.serial })
  a.footwear = { kind: 'skis', id: ++s.serial }
  t.ok('a', 'e')
  assert.equal(s.phase, 'working')
  assert.equal(a.sleepRound, s.round)
  assert.equal(view.sync().players.a.sleepRound, s.round)
  const joined = view.join().players.a
  assert(indoors(joined) && atBed(joined))
  assert.deepEqual(joined.hand, recorder)
  assert.deepEqual(joined.armor, armor)
  assert.equal(target(a, s)?.label, 'Get out of bed')
  t.by('b', bedStep(0), 0, 0.75)
  assert.equal(t.send('b', 'snatch'), 'Face a carrier in reach')
  t.ok('a', 'jump')
  t.ok('a', 'x')
  assert(!canUnstrap(s, a))
  t.ok('a', 'unstrap')
  assert.equal(a.footwear.kind, 'skis')
  t.game.input(
    'a',
    { x: 1, z: 1, yaw: 0, recorder: a.hand.id, seq: ++t.sequence, round: s.round },
    s.now,
  )
  t.step(10)
  assert(!a.playingRecorder)
  assert.equal(a.hand.kind, 'recorder')
  assert.deepEqual({ x: a.x, z: a.z }, bedStep(0))
  assert.equal(a.y, 0)
  t.ok('a', 'e')
  assert.equal(view.sync().players.a.sleepRound, null)
  assert(canUnstrap(s, a))
  assert.equal(target(a, s)?.label, 'Go to bed')
  t.by('b', bedStep(1), 0, 0)
  t.ok('b', 'e')
  assert.equal(s.phase, 'working')
  t.ok('a', 'e')
  assert.equal(s.phase, 'tally')
  t.reveal()
  t.unanimous()
  assert.equal(s.phase, 'working')
  assert(!a.sleepRound && !t.b.sleepRound && !indoors(a))
  assert.deepEqual(a.hand, recorder)
  assert.deepEqual(a.armor, armor)
})

test('guests publish their own choice and only the coordinator settles a unanimous crew', () => {
  const t = new Trial()
  t.game.coordinator = false
  for (const p of [t.a, t.b]) {
    t.by(p.id, bedStep(p.i), 0, 0)
    t.ok(p.id, 'e')
  }
  assert.equal(t.s.phase, 'working')
  assert(!t.s.bedtime)
  t.game.coordinator = true
  const wolf = spawnEnemy(t.s, 'wolf', { x: 2, z: 4 })
  t.advance(50)
  assert.equal(t.s.phase, 'working')
  assert.equal(target(t.a, t.s)?.label, 'Get out of bed')
  t.ok('a', 'e')
  assert.equal(target(t.a, t.s)?.blocked, 'Clear the square first')
  wolf.hp = 0
  hurt(t.s, t.b, 1)
  assert(!t.b.sleepRound)
  t.ok('a', 'e')
  assert.equal(t.s.phase, 'working')
  t.game.disconnect('b', t.s.now)
  assert.equal(t.s.phase, 'tally')
})

test('disconnect, reconnect, a natural bell and an old round cannot leave a sleeping vote', () => {
  const t = new Trial()
  const { s } = t
  t.by('a', bedStep(0), 0, 0)
  t.ok('a', 'e')
  t.game.disconnect('a', s.now)
  t.game.join('a')
  assert(!t.a.sleepRound)
  t.ok('a', 'e')
  t.bell()
  assert.equal(s.phase, 'tally')
  assert(!s.bedtime)
  assert(!t.a.sleepRound)
  t.reveal()
  t.unanimous()
  t.a.sleepRound = s.round - 1
  t.by('b', bedStep(1), 0, 0)
  t.ok('b', 'e')
  assert.equal(s.phase, 'working')
})
