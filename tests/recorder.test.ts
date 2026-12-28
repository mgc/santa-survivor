import test from 'node:test'
import assert from 'node:assert/strict'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowPosition } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { bed, bedside, doorstep, indoors } from '../src/game/interior.ts'
import { tune } from '../src/game/rules.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function pickup(t: Trial) {
  t.by('a', bedside, 1.48, 1.25)
  assert.equal(target(t.a, t.s)?.kind, 'recorder')
  const id = t.s.bedsideRecorder
  t.ok('a', 'e')
  assert.deepEqual(t.a.hand, { kind: 'recorder', id })
  return id
}

function hold(t: Trial, recorder?: number) {
  t.game.input(
    'a',
    {
      x: 0,
      z: 0,
      yaw: 0,
      round: t.s.round,
      seq: ++t.sequence,
      recorder,
    },
    t.s.now,
  )
  t.step()
}

test('one bedside recorder shares ordinary belt slots, drops and ownership without masking sleep', () => {
  const t = new Trial()
  const view = replica(t.game)
  t.by('a', bed, 0, 0.66)
  assert.equal(target(t.a, t.s)?.kind, 'bed')
  const id = pickup(t)
  assert.equal(view.sync().bedsideRecorder, 0)
  assert.equal(view.join().players.a.hand?.id, id)
  t.by('b', bedside, 0, 0.8)
  assert.notEqual(target(t.b, t.s)?.kind, 'recorder')
  hold(t, id)
  assert(t.a.playingRecorder)
  t.ok('a', 'equip', { qty: 2 })
  assert(!t.a.playingRecorder)
  assert.equal(t.a.pack[1]?.id, id)
  hold(t, id)
  assert(!t.a.playingRecorder)
  t.ok('a', 'equip', { qty: 2 })
  hold(t, id)
  t.ok('a', 'x')
  assert(!t.a.playingRecorder)
  t.advance(tune.flight)
  t.ok('b', 'e')
  assert.equal(t.b.hand?.id, id)
  assert.equal(view.sync().players.b.hand?.id, id)
})

test('the sound is a held pose, never a permanent room edit or a stale input', () => {
  const t = new Trial()
  const id = pickup(t)
  const listener = new Trial()
  listener.a.hand = t.a.hand
  const incoming = new MotionStream(),
    outgoing = new MotionStream()
  const view = replica(t.game)
  const frame = () => outgoing.frame(t.game, 'a', beforeStep(t.s))!
  hold(t, id + 1)
  assert(!t.a.playingRecorder)
  hold(t, id)
  const start = frame()
  incoming.receive(listener.game, start, 'b')
  assert(listener.a.playingRecorder)
  view.sync()
  assert.equal(view.commits, 0)
  hold(t)
  incoming.receive(listener.game, frame(), 'b')
  incoming.receive(listener.game, start, 'b')
  assert(!listener.a.playingRecorder)
  hold(t, id)
  t.advance(tune.inputTimeout + 1)
  assert(!t.a.playingRecorder)
  hold(t, id)
  t.game.disconnect('a', t.s.now)
  assert(!t.a.playingRecorder)
  assert.equal(t.s.dropped[0].item.id, id)
})

test('a song interrupts attacks, pulls the whole map and releases enemies to ordinary targeting', () => {
  const t = new Trial()
  const id = pickup(t)
  t.by('a', { x: 2, z: 16 }, 0, 0)
  t.by('b', { x: 0, z: 5 }, 0, 0)
  const wolf = spawnEnemy(t.s, 'wolf', { x: 0, z: 3.6 }, 0)
  const bear = spawnEnemy(t.s, 'bear', { x: 43, z: -46 }, 0)
  const start = { ...bear }
  t.step()
  assert(wolf.attackAt)
  assert.equal(dist(wolf.attackPos, t.b), 0)
  assert.equal(dist(bear, start), 0)
  const d = dist(wolf, t.a)
  hold(t, id)
  assert(!wolf.attackAt)
  assert(dist(wolf, t.a) < d)
  assert(dist(bear, start) > 0)
  const stop = { ...bear }
  hold(t)
  assert.equal(dist(bear, stop), 0)
  assert(wolf.attackAt)
  assert.equal(dist(wolf.attackPos, t.b), 0)
})

test('even a newly spawned minion and Santa ignore nearer players and turrets while lured', () => {
  const t = new Trial()
  const id = pickup(t)
  t.s.phase = 'siege'
  t.s.started -= 30_000
  t.by('a', { x: 2, z: 16 }, 0, 0)
  t.by('b', { x: 0, z: 5 }, 0, 0)
  const boss = spawnEnemy(t.s, 'santa', { x: 0, z: 3 }, 0)
  hold(t, id)
  assert.equal(boss.attack, 'coal')
  assert.equal(dist(boss.attackPos, t.a), 0)
  const guard = spawnEnemy(t.s, 'minion', { x: 0, z: 6.2 }, 0)
  t.s.defenses.push({
    id: ++t.s.serial,
    kind: 'turret',
    x: 1,
    z: 6.2,
    hp: 100,
    yaw: 0,
    fireAt: t.s.now,
    hitAt: 0,
  })
  hold(t, id)
  assert(!guard.attackAt)
  assert(guard.z > 6.2)
  hold(t)
  assert.notEqual(boss.attack, 'coal')
  assert(guard.attackAt)
})

test('a lured wolf passes a nearby barricade but breaks through one blocking the route', () => {
  const t = new Trial()
  const id = pickup(t)
  t.by('a', { x: 0, z: 16 }, 0, 0)
  const wolf = spawnEnemy(t.s, 'wolf', { x: 0, z: 6 }, 0)
  const wall = {
    id: ++t.s.serial,
    kind: 'barricade' as const,
    x: 2.1,
    z: 6,
    hp: 20,
    yaw: 0,
    fireAt: 0,
    hitAt: 0,
  }
  t.s.defenses.push(wall)
  hold(t, id)
  assert(!wolf.attackAt)
  assert(wolf.z > 6)
  Object.assign(wall, { x: 0, z: wolf.z + 1.2 })
  hold(t, id)
  assert(wolf.attackAt)
  assert.equal(dist(wolf.attackPos, wall), 0)
  for (let i = 0; i < 2 * tune.hz; i++) hold(t, id)
  assert.equal(wall.hp, 0)
  assert(wolf.z > wall.z)
})

test('a wolf can enter the cabin, bite the musician and return through the door on release', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const id = pickup(t)
  const wolf = spawnEnemy(t.s, 'wolf', doorstep, 0)
  for (let i = 0; i < 3 * tune.hz && t.a.hp === 100; i++) hold(t, id)
  assert(indoors(wolf))
  assert(t.a.hp < 100)
  const hp = t.a.hp
  hold(t)
  t.step(2 * tune.hz)
  assert(!indoors(wolf))
  assert(!wolf.attackAt)
  assert.equal(t.a.hp, hp)
})

for (const inside of [true, false])
  test(
    'crows travel to the recorder ' +
      (inside ? 'indoors' : 'in the yard') +
      ' and return on release',
    () => {
      const t = new Trial()
      const id = pickup(t)
      if (!inside) t.by('a', { x: 1, z: 12 }, 0, 0)
      t.s.crows = [0, 1, 2].map(perched)
      const view = replica(t.game)
      hold(t, id)
      assert(t.s.crows.every((c) => c.orbit?.player === 'a' && c.transit))
      assert.deepEqual(view.sync().crows, t.s.crows)
      for (let i = 0; i < 16 * tune.hz && t.a.hp === 100; i++) hold(t, id)
      assert(t.a.hp < 100)
      assert(t.s.crows.every((c) => dist(crowPosition(c, t.s.now), t.a) < 6))
      hold(t)
      assert(t.s.crows.every((c) => !c.orbit && c.transit))
      t.step(16 * tune.hz)
      assert(t.s.crows.every((c) => c.mode === 'perch'))
    },
  )
