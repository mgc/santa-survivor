import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDoc, Projection } from '../src/coop/state.ts'
import { isMapSeed, randomMapSeed } from '../src/game/map-seed.ts'
import type { Action } from '../src/game/player.ts'
import { Practice } from '../src/game/practice.ts'
import { Shift } from '../src/game/shift.ts'
import { holly, valley } from '../src/game/terrain.ts'
import { cannonOrigin, patches, selectValley } from '../src/game/yard.ts'
import { replica } from './replica.ts'

afterEach(() => selectValley(0))

function lobby(mapSeed?: number) {
  const game = new Shift(42, mapSeed)
  game.join('a', 10000)
  let seq = 0
  function press(key: Action['key'], extra?: Partial<Action>, id = 'a') {
    game.press(id, { key, round: game.s.round, seq: ++seq, yaw: 0, ...extra }, game.s.now)
  }
  return { game, press }
}

test('New rooms choose a random map independently of the campaign rolls', (t) => {
  const rolls = [0, 0xffff_ffff, 0xffff_ffff]
  t.mock.method(crypto, 'getRandomValues', (out: Uint32Array) => {
    out[0] = rolls.shift()!
    return out
  })
  for (const invalid of [undefined, null, '1', -1, 1.5, NaN, 0x1_0000_0000])
    assert(!isMapSeed(invalid))
  for (const expected of [0, 0xffff_ffff]) {
    const { game } = lobby()
    assert.equal(game.s.mapSeed, expected)
    assert.equal(valley.seed, expected)
    assert(patches.every((p) => p.id in game.s.patches))
    const practice = new Practice()
    practice.reset(false)
    assert.equal(practice.shift.s.mapSeed, expected)
    practice.reset(true)
    assert.equal(practice.shift.s.mapSeed, expected)
  }
  assert.equal(randomMapSeed(0xffff_ffff), 0)
  assert.equal(rolls.length, 0)
})

test('An obsolete map command cannot change the lobby, seats or readiness', () => {
  const { game, press } = lobby(123)
  game.join('b')
  press('difficulty', { choice: 'hard' })
  press('campaign', { qty: 5 })
  press('ready')
  const old = game.s.round
  press('map' as Action['key'], { qty: 0 }, 'b')
  const s = game.s
  assert.equal(s.round, old)
  assert.equal(s.mapSeed, 123)
  assert.equal(s.difficulty, 'hard')
  assert.equal(s.days, 5)
  assert(s.players.a.ready)
  assert.equal(s.players.b.i, 1)
})

test('Saved rooms restore one map across dawns and roll once per replay or restart', () => {
  const { game, press } = lobby(123)
  const doc = replica(game)
  press('campaign', { qty: 12 })
  press('solo')
  assert.equal(doc.sync().mapSeed, 123)
  assert.deepEqual(game.s.cannon?.parked, cannonOrigin)
  for (let day = 2; day <= 12; day++) {
    game.advance(game.s.deadline)
    game.advance(game.s.deadline)
    if (game.s.phase === 'snowflake') press('ready')
    assert.equal(game.s.day, day)
    assert.equal(doc.sync().mapSeed, 123)
    if (day !== 3 && day !== 12) continue
    selectValley(0)
    const saved = doc.join()
    assert.equal(saved.mapSeed, 123)
    assert.equal(valley.seed, 123)
    assert.deepEqual(saved.cannon?.parked, cannonOrigin)
  }
  assert.equal(game.s.horse?.parked.x, holly.x)
  assert.equal(game.s.horse?.parked.z, holly.z)
  game.advance(game.s.deadline)
  game.advance(game.s.deadline)
  assert.equal(game.s.phase, 'siege')
  assert.equal(doc.sync().mapSeed, 123)
  press('restart')
  const next = game.s.mapSeed
  assert(isMapSeed(next) && next !== 123)
  assert.equal(doc.sync().mapSeed, next)
  assert.equal(doc.join().mapSeed, next)
  press('solo')
  assert.equal(game.s.mapSeed, next)
  game.s.players.a.hp = 0
  game.step(game.s.now + 34)
  assert.equal(game.s.phase, 'defeat')
  press('ready')
  assert.equal(game.s.phase, 'waiting')
  assert(isMapSeed(game.s.mapSeed) && game.s.mapSeed !== next)
  assert.equal(doc.sync().mapSeed, game.s.mapSeed)
  assert.equal(doc.join().mapSeed, game.s.mapSeed)
})

test('Peers reading an old unseeded room agree on the same generated layout', () => {
  const original = createDoc(lobby(42).game, 'a')
  Reflect.deleteProperty(original.world, 'mapSeed')
  for (const seed of [7, 42]) {
    const { game } = lobby(seed)
    new Projection().read(game, original, game.s.now, true)
    assert.equal(game.s.mapSeed, 0)
    assert.equal(valley.seed, 0)
  }
})
