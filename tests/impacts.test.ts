import assert from 'node:assert/strict'
import test from 'node:test'
import { movement } from '../src/client/keys.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { dist } from '../src/game/geometry.ts'
import { board, seatRiders } from '../src/game/hauling.ts'
import { atRest, gallop, newHorse, seatHorse } from '../src/game/horse.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { timber } from '../src/game/terrain.ts'
import type { Sled } from '../src/game/world.ts'
import { replica } from './replica.ts'
import { Trial, trialMap } from './simulation.ts'

// A straight downhill run with room for a teammate before the first tree.
trialMap(0)

const rides = ['skis', 'horse', 'ride', 'push'] as const
type Ride = (typeof rides)[number]

function course(mode: Ride, difficulty: Difficulty = 'easy') {
  const t = new Trial(4, undefined, difficulty)
  const { s, a, b } = t
  s.day = 3
  s.lastStormDay = 2
  s.crows = []
  const spot = { ...timber, yaw: Math.PI }
  Object.assign(a, spot, { face: spot.yaw })
  if (mode === 'skis') {
    s.owned.push('walk', 'skis')
    a.footwear = { kind: 'skis', id: ++s.serial }
  } else if (mode === 'horse') {
    const h = newHorse(s.now)
    s.horse = h
    h.parked = spot
    h.tamedAt = s.now
    h.motion = { ...atRest(spot, s.now), mode: 'ride', until: 0 }
    h.riders = [a.id, 'd']
    seatHorse(s)
  } else {
    const v: Sled = {
      ...spot,
      id: ++s.serial,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [{ kind: 'axe', id: ++s.serial }],
    }
    s.sleds.push(v)
    a.z -= 1.45
    assert.equal(board(s, a, mode === 'push'), undefined)
    t.by('d', v, 1.5, 0)
    t.ok('d', 'ride')
    seatRiders(s, v)
  }
  t.by(b.id, timber, 0, 30)
  const body = s.horse?.motion ?? s.sleds[0] ?? a
  let ticks = 0
  let top = 0
  function step() {
    const forward = mode === 'horse' || ticks < 13
    const u = movement(Math.PI, forward ? 1 : 0, 0, mode !== 'skis', !forward)
    t.game.input(a.id, { ...u, round: s.round, seq: ++t.sequence }, s.now)
    t.step()
    ticks++
    top = Math.max(top, Math.hypot(body.vx, body.vz))
    return top
  }
  return { t, s, a, b, step, body }
}

for (const mode of rides) {
  test(mode + ' at full speed knocks down a teammate until someone revives them', () => {
    const { t, s, a, b, step } = course(mode)
    const axe = (b.hand = { kind: 'axe', id: ++s.serial })
    const cap = mode === 'horse' ? gallop : mode === 'skis' ? tune.skiTopSpeed : tune.sledTopSpeed
    let top = 0
    for (let i = 0; i < 160 && b.hp; i++) top = step()
    assert(top >= cap * tune.fullSpeed && top <= cap + 1e-6)
    assert.equal(a.hp, 100)
    assert.equal(s.players.d.hp, 100, 'passenger is safe')
    assert.equal(b.hp, 0)
    assert.equal(b.knock?.cause, 'ram')
    assert(b.knock.to.z > b.knock.from.z + 1)
    assert.equal(b.hand, null)
    assert.deepEqual(
      s.dropped.map((d) => d.item),
      [axe],
    )
    const hitAt = b.hitAt
    for (let i = 0; i < 75; i++) step()
    assert.equal(b.hp, 0)
    assert.equal(b.hitAt, hitAt)
    assert.equal(a.hp, 65, 'the tree further down the run causes one crash')
    t.by('c', b, 0, -1.2)
    t.holdE('c')
    assert.equal(b.hp, 50)
    assert.equal(b.knock, null)
  })

  test(mode + ' leaves a teammate standing at low speed or outside the path', () => {
    for (const low of [true, false]) {
      const { t, b, step, body } = course(mode)
      t.by(b.id, timber, low ? 0 : 2, low ? 2.5 : 30)
      const z = b.z
      for (let i = 0; i < 160 && body.z <= z + 1; i++) step()
      assert(body.z > z + 1)
      assert.equal(b.hp, 100)
      assert.equal(b.knock, null)
    }
  })
}

test('a sled crash throws both riders and the pusher, but keeps the load and its final position', () => {
  const { t, s, a, b, step } = course('push')
  const v = s.sleds[0]
  const cargo = structuredClone(v.cargo)
  t.by('b', v, -1.5, 0)
  const bow = (b.hand = { kind: 'bow', id: ++s.serial })
  b.hp = 30
  t.ok('b', 'ride')
  const { sync, join } = replica(t.game)
  let top = 0
  for (let i = 0; i < 120 && !v.crashAt; i++) top = step()
  assert(top > 25.9 && top <= tune.sledTopSpeed + 1e-6)
  assert.equal(v.crashAt, s.now)
  assert.equal(v.vx, 0)
  assert.equal(v.vz, 0)
  assert(!v.gliding && !v.pusher && !v.riders.length)
  for (const world of [s, sync(), join()]) {
    const sled = world.sleds[0]
    assert.deepEqual(sled.cargo, cargo)
    assert.equal(dist(sled, v), 0)
    assert.equal(sled.crashAt, v.crashAt)
    assert.equal(sled.vz, 0)
    assert.deepEqual(
      world.dropped.map((d) => d.item),
      [bow],
    )
    const thrown = [world.players.a, world.players.b, world.players.d]
    assert.deepEqual(
      thrown.map((p) => p.hp),
      [65, 0, 65],
    )
    for (const p of thrown) {
      assert(!p.sled && !p.pushing)
      assert.equal(p.knock?.ride, 'sled')
      assert.equal(p.knock.cause, 'fall')
      assert(free(p, tune.radius - 0.002, world))
      assert(thrown.every((q) => p === q || dist(p, q) > 0.7))
    }
  }
  t.step(24)
  assert.equal(a.hp, 65)
  assert.equal(s.dropped.length, 1)
})

test('Medium and Hard crashes down the whole crew on the vehicle until rescued', () => {
  for (const difficulty of ['medium', 'hard'] as const) {
    for (const mode of ['horse', 'ride', 'push'] as const) {
      const { t, s, a, b, step } = course(mode, difficulty)
      const ids = [a.id, 'd']
      if (mode === 'push') {
        t.by('b', s.sleds[0], -1.5, 0)
        t.ok('b', 'ride')
        ids.push(b.id)
      } else t.by('b', timber, 6, 0)
      const cargo = (s.players.d.hand = { kind: 'bow', id: ++s.serial })
      const { sync, join } = replica(t.game)
      for (let i = 0; i < 225 && !a.knock; i++) step()
      assert.equal(s.phase, 'working')
      for (const world of [s, sync(), join()]) {
        for (const id of ids) {
          const p = world.players[id]
          assert.equal(p.hp, 0, difficulty + ' ' + mode + ' ' + id)
          assert(!p.horse && !p.sled && !p.pushing && !p.hand)
          assert.equal(p.knock?.cause, 'fall')
        }
        assert.deepEqual(world.dropped.map((d) => d.item), [cargo])
        assert.equal(world.players.c.hp, 100)
      }
      assert.equal(s.flashes.filter((f) => f.kind === 'down').length, ids.length)
      t.step(tune.hz)
      t.by('c', a, 0, -1.2)
      t.holdE('c')
      assert.equal(a.hp, 50)
      assert.equal(a.knock, null)
      assert.equal(s.players.d.hp, 0)
    }
  }
})

test('ski crashes still cost 35 HP on Medium and Hard', () => {
  for (const difficulty of ['medium', 'hard'] as const) {
    const { a, step } = course('skis', difficulty)
    for (let i = 0; i < 225 && !a.knock; i++) step()
    assert.equal(a.knock?.ride, 'skis')
    assert.equal(a.hp, 65)
  }
})

test('an elf can jump over the skis and a newly revived elf has normal protection', () => {
  for (const jump of [true, false]) {
    const { s, a, b, step } = course('skis')
    for (let i = 0; i < 90 && a.z < b.z - 2; i++) step()
    if (jump) {
      b.y = 1.8
      b.vy = 0.1
    } else b.healAt = s.now
    for (let i = 0; i < 6; i++) step()
    assert(a.z > b.z)
    assert.equal(b.hp, 100)
    assert.equal(b.knock, null)
  }
})
