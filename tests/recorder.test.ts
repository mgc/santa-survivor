import test from 'node:test'
import assert from 'node:assert/strict'
import { carols, shuffleCarols } from '../src/game/carols.ts'
import { playRecorder } from '../src/game/player.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { fenWolves, spawnEnemy } from '../src/game/combat.ts'
import { crowPosition } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { hurt, strike } from '../src/game/damage.ts'
import { designs } from '../src/game/designs.ts'
import { dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { bedStep, bedside, doorstep, entry, exitMat, indoors } from '../src/game/interior.ts'
import { speed } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { east, spawn, split } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

// The fen is east of camp and Split Crown is beyond the recorder's reach.
trialMap(32)

test('each run of three presses plays the whole repertoire without adjacent repeats', () => {
  for (const roll of [0, 0.4, 0.6, 0.999]) {
    const next = shuffleCarols(() => roll)
    const picks = Array.from({ length: 30 }, next)
    assert.equal(picks[0], carols[Math.floor(carols.length * roll)])
    for (let i = 0; i < picks.length; i++) {
      assert.notEqual(picks[i], picks[i - 1])
      if (i % carols.length === 0)
        assert.deepEqual(new Set(picks.slice(i, i + carols.length)), new Set(carols))
    }
  }
})

test('the first input selects the tune and a held control preserves both tune and lure clock', () => {
  const t = new Trial()
  const p = t.a
  p.hand = { id: 30, kind: 'recorder' }
  playRecorder(p, 30, 100, carols[1])
  playRecorder(p, 30, 900, carols[2])
  assert.deepEqual(p.playingRecorder, { at: 100, item: 30, carol: carols[1] })
  playRecorder(p, undefined, 910)
  playRecorder(p, 30, 920, carols[2])
  assert.equal(p.playingRecorder?.carol, carols[2])
  playRecorder(p, undefined, 950)
  playRecorder(p, 30, 980)
  assert.equal(p.playingRecorder?.carol, carols[0])
})

function makeRecorder(t: Trial) {
  t.s.owned.push('barricade', 'recorder')
  t.s.stock.stick = 4
  t.settings('a', 'bench')
  t.ok('a', 'craft', { choice: 'recorder' })
  t.by('a', bedside, 1.48, 1.25)
  assert.equal(t.a.hand?.kind, 'recorder')
  return t.a.hand!.id
}

function input(t: Trial, recorder?: number, x = 0, z = 0) {
  t.game.input(
    'a',
    {
      x,
      z,
      yaw: 0,
      round: t.s.round,
      seq: ++t.sequence,
      recorder,
    },
    t.s.now,
  )
}

function hold(t: Trial, recorder?: number, x = 0) {
  input(t, recorder, x)
  t.step()
}

function play(t: Trial, id: number, ticks = tune.hz + 1) {
  for (let i = 0; i < ticks; i++) hold(t, id)
}

test('a real hit squeaks once per blow, including a knockout that drops the recorder', () => {
  const t = new Trial()
  const { a, s } = t
  const id = makeRecorder(t)
  const sounds = () => s.flashes.filter((f) => f.kind === 'recorderSqueak')
  hurt(s, a, 1)
  assert.equal(sounds().length, 0)
  hold(t, id)
  const at = a.playingRecorder?.at
  hurt(s, a, 0)
  assert.equal(sounds().length, 0)
  hurt(s, a, 20)
  assert.equal(sounds().length, 1)
  assert.equal(sounds()[0].victimId, a.id)
  assert.equal(a.playingRecorder?.at, at)
  hold(t, id)
  hurt(s, a, 100)
  assert.equal(sounds().length, 2)
  assert.equal(a.hand, null)
  assert.equal(a.playingRecorder, null)
  hurt(s, a, 100)
  assert.equal(sounds().length, 2)
})

test('a mitten slap squeaks before the instrument drops', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  t.by('a', spawn[0], 0, 0)
  t.by('b', t.a, 0, 1.3)
  hold(t, id)
  t.ok('b', 'f')
  t.advance(tune.windup)
  assert.equal(t.a.hand, null)
  assert.equal(t.s.flashes.filter((f) => f.kind === 'recorderSqueak').length, 1)
  assert.equal(t.a.hp, 100)
})

test('a recorder is learned under Defenses and costs exactly four sticks at the workbench', () => {
  const t = new Trial()
  const order = { choice: 'recorder' }
  assert.equal(designs.recorder.family, 'Defenses')
  t.settings('a', 'bench')
  assert.equal(t.send('a', 'craft', order), 'Design not learned')
  t.s.made = 4
  t.next('barricade', 'recorder')
  t.settings('b', 'bench')
  t.s.stock.stick = 3
  assert.equal(t.send('b', 'craft', order), 'Need 1 stick')
  assert.equal(t.s.stock.stick, 3)
  t.s.stock.stick++
  t.ok('b', 'craft', order)
  assert.equal(t.s.stock.stick, 0)
  assert.equal(t.b.hand?.kind, 'recorder')
})

test('no free cabin recorder, crafted instruments share belt slots, drops and ownership', () => {
  const t = new Trial()
  const view = replica(t.game)
  t.by('a', bedStep(0), 0, 0)
  assert.equal(target(t.a, t.s)?.kind, 'bed')
  t.by('a', bedside, 1.48, 1.25)
  assert(!('bedsideRecorder' in t.s))
  assert.notEqual(target(t.a, t.s)?.label, 'Pick up Recorder')
  const id = makeRecorder(t)
  view.sync()
  assert.equal(view.join().players.a.hand?.id, id)
  t.by('b', bedside, 0, 0.8)
  assert.notEqual(target(t.b, t.s)?.label, 'Pick up Recorder')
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

test('playing indoors only sends the held pose and never leaves a stale input', () => {
  const t = new Trial()
  const id = makeRecorder(t)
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

test('one quick outdoor tap brings a single trail wolf after the musician past a closer teammate', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  play(t, id)
  hold(t)
  assert.equal(t.s.recorderHunt, null)
  assert.equal(t.s.enemies.length, 0)
  t.by('a', spawn[0], 0, 0)
  t.by('b', east, 0, 0)
  hold(t, id + 1)
  assert.equal(t.s.recorderHunt, null)
  const view = replica(t.game)
  // Both mouse edges can reach the worker in one tick.
  input(t, id)
  hold(t)
  const wolf = t.s.enemies[0]
  assert.equal(wolf.kind, 'wolf')
  const calls = t.s.flashes.filter((f) => f.kind === 'wolfHowl')
  assert.equal(calls.length, 1)
  assert.equal(dist(calls[0], wolf), 0)
  assert.equal(calls[0].at, t.s.now)
  assert(wolf.x > east.x && wolf.z < east.z && dist(wolf, east) < 20)
  assert(dist(wolf, t.a) > 25)
  assert.deepEqual(view.sync().recorderHunt, { player: 'a', wolf: wolf.id })
  assert.deepEqual(view.join().recorderHunt, t.s.recorderHunt)
  const start = { ...wolf }
  t.step(tune.hz - 1)
  assert.equal(dist(wolf, start), 0)
  t.ok('a', 'equip', { qty: 1 })
  for (let i = 0; i < 12 * tune.hz && t.a.hp === 100; i++) t.step()
  assert(t.a.hp < 100)
  assert.equal(t.b.hp, 100)
  t.ok('a', 'equip', { qty: 1 })
  hold(t, id)
  assert.equal(t.s.enemies.length, 1)
  strike(t.s, wolf, wolf.hp, t.a)
  play(t, id)
  assert.equal(t.s.enemies.length, 0)
  t.next()
  assert.equal(t.a.hand?.id, id)
  play(t, id)
  assert.equal(t.s.enemies.length, 0)
})

test('crossing the threshold while playing starts the hunt and retreating indoors cannot end it', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const id = makeRecorder(t)
  play(t, id)
  t.by('a', exitMat, 0, 0)
  input(t, id, 0, 1)
  t.step()
  assert(!indoors(t.a))
  hold(t)
  assert.equal(t.s.enemies.length, 1)
  t.by('a', bedside, 1.48, 1.25)
  for (let i = 0; i < 14 * tune.hz && t.a.hp === 100; i++) t.step()
  assert(indoors(t.s.enemies[0]))
  assert(t.a.hp < 100)
})

test('playing immediately reduces walking speed by 40% and preserves upgrades on release', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  t.by('a', spawn[0], 0, 0)
  for (const upgraded of [false, true]) {
    if (upgraded) t.s.owned.push('walk')
    const pace = speed(t.a, t.s)
    for (let i = 0; i < 6; i++) hold(t, id, 1)
    assert(Math.abs(t.a.vx - pace * 0.6) < 0.001)
    for (let i = 0; i < 6; i++) hold(t, undefined, 1)
    assert.equal(t.a.vx, pace)
  }
})

test('both Wisp Fen wolves hear a sustained tune from every yard spawn, but Split Crown stays quiet', () => {
  for (const start of spawn) {
    const t = new Trial()
    const id = makeRecorder(t)
    t.by('a', start, 0, 0)
    const wolves = fenWolves.map((pos) => spawnEnemy(t.s, 'wolf', pos, 0))
    const bear = spawnEnemy(t.s, 'bear', split, 0)
    play(t, id, tune.hz - 1)
    hold(t)
    play(t, id, tune.hz - 1)
    wolves.forEach((wolf, i) => assert.equal(dist(wolf, fenWolves[i]), 0))
    play(t, id, 2)
    wolves.forEach((wolf, i) => assert(dist(wolf, fenWolves[i]) > 0))
    assert.equal(dist(bear, split), 0)
    hold(t)
    const stopped = wolves.map((wolf) => ({ ...wolf }))
    t.step(5)
    wolves.forEach((wolf, i) => assert.equal(dist(wolf, stopped[i]), 0))
  }
})

test('only attacks within earshot switch to the musician and revert on release', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  t.by('a', { x: 2, z: 16 }, 0, 0)
  t.by('b', { x: 0, z: 5 }, 0, 0)
  play(t, id, tune.hz - 3)
  const wolf = spawnEnemy(t.s, 'wolf', { x: 0, z: 3.6 }, 0)
  hold(t, id)
  assert(wolf.attackAt)
  assert.equal(dist(wolf.attackPos, t.b), 0)
  const d = dist(wolf, t.a)
  play(t, id, 3)
  assert(!wolf.attackAt)
  assert(dist(wolf, t.a) < d)
  hold(t)
  assert(wolf.attackAt)
  assert.equal(dist(wolf.attackPos, t.b), 0)
})

test('a moving musician cannot interrupt a distant attack until entering range', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  t.by('a', spawn[0], 0, 0)
  t.by('b', split, 0, 1.7)
  play(t, id, tune.hz - 4)
  const bear = spawnEnemy(t.s, 'bear', split, 0)
  hold(t, id)
  const bite = bear.attackAt
  assert(bite)
  play(t, id, 6)
  assert.equal(bear.attackAt, bite)
  t.by('a', { x: -15, z: 0 }, 0, 0)
  hold(t, id)
  assert(!bear.attackAt)
  t.by('a', spawn[0], 0, 0)
  hold(t, id)
  assert(bear.attackAt)
  assert.equal(dist(bear.attackPos, t.b), 0)
  const resumed = bear.attackAt
  hold(t)
  assert.equal(bear.attackAt, resumed)
})

test('even a newly spawned minion and Santa ignore nearer players and turrets while lured', () => {
  const t = new Trial()
  const id = makeRecorder(t)
  play(t, id)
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
  const id = makeRecorder(t)
  play(t, id)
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
  const id = makeRecorder(t)
  const wolf = spawnEnemy(t.s, 'wolf', doorstep, 0)
  for (let i = 0; i < 6 * tune.hz && t.a.hp === 100; i++) hold(t, id)
  assert(indoors(wolf))
  assert(t.a.hp < 100)
  const hp = t.a.hp
  hold(t)
  t.step(5 * tune.hz)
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
      const id = makeRecorder(t)
      // Start beyond earshot even with the flock closer to the yard.
      t.by('a', { x: -16, z: 19 }, 0, 0)
      t.s.crows = [0, 1, 2].map(perched)
      play(t, id)
      assert(t.s.crows.every((c) => c.mode === 'perch'))
      // Only the flock should be able to damage the musician during this test.
      const wolf = t.s.enemies[0]
      strike(t.s, wolf, wolf.hp, t.a)
      hold(t)
      t.by('a', inside ? entry : { x: 1, z: 0 }, 0, 0)
      const view = replica(t.game)
      play(t, id, tune.hz - 1)
      assert(t.s.crows.every((c) => c.mode === 'perch'))
      play(t, id, 2)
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
