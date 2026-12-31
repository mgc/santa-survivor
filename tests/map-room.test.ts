import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { createDoc, Projection } from '../src/coop/state.ts'
import { isMapSeed, requestedMapSeed } from '../src/game/map-seed.ts'
import type { Action } from '../src/game/player.ts'
import { Practice } from '../src/game/practice.ts'
import { Shift } from '../src/game/shift.ts'
import { holly, valley } from '../src/game/terrain.ts'
import { cannonOrigin, patches, selectValley, spawn } from '../src/game/yard.ts'
import { replica } from './replica.ts'

afterEach(() => selectValley())

function lobby(mapSeed?: number) {
  const game = new Shift(42, mapSeed)
  game.join('a', 10000)
  let seq = 0
  function press(key: Action['key'], extra?: Partial<Action>, id = 'a') {
    game.press(id, { key, round: game.s.round, seq: ++seq, yaw: 0, ...extra }, game.s.now)
  }
  return { game, press }
}

test('Classic is the default. Seed zero is valid and invalid URL values cannot select a layout', () => {
  const requested = (query: string) => requestedMapSeed(new URLSearchParams(query))
  for (const query of ['', 'seed=', 'seed=-1', 'seed=1.5', 'seed=4294967296', 'seed=NaN'])
    assert.equal(requested(query), undefined)
  assert.equal(requested('random&seed=0'), 0)
  assert.equal(requested('seed=4294967295'), 0xffff_ffff)
  assert(isMapSeed(requested('random')))
  const original = { ...cannonOrigin }
  const { game } = lobby(0)
  assert.equal(game.s.mapSeed, 0)
  assert.equal(valley?.seed, 0)
  assert.notDeepEqual(cannonOrigin, original)
  const practice = new Practice()
  assert.equal(valley?.seed, 0)
  assert.equal(practice.shift.s.mapSeed, undefined)
  assert.deepEqual(cannonOrigin, original)
  lobby(42)
  const classic = lobby()
  assert.equal(classic.game.s.mapSeed, undefined)
  assert.equal(valley, undefined)
  assert.deepEqual(cannonOrigin, original)
})

test('A lobby reroll preserves seats and settings, resets roaming and invalidates old requests', () => {
  const { game, press } = lobby()
  game.join('b')
  press('difficulty', { choice: 'hard' })
  press('campaign', { qty: 5 })
  press('ready')
  const old = game.s.round
  Object.assign(game.s.players.a, { x: 40, z: -45, roaming: true })
  for (const qty of [-1, 0x1_0000_0000, 2.5, NaN]) press('map', { qty })
  assert.equal(game.s.round, old)
  press('map', { qty: 0 }, 'b')
  const s = game.s
  assert.equal(s.round, old + 1)
  assert.equal(s.mapSeed, 0)
  assert.equal(s.difficulty, 'hard')
  assert.equal(s.days, 5)
  assert.equal(s.players.a.x, spawn[0].x)
  assert.equal(s.players.a.z, spawn[0].z)
  assert(!s.players.a.ready && !s.players.a.roaming)
  assert.equal(s.players.b.i, 1)
  assert(patches.every((p) => p.id in s.patches))
  press('map', { qty: 8, round: old })
  press('map', { qty: 0 })
  assert.equal(game.s.round, old + 1)
  assert.equal(game.s.mapSeed, 0)
  press('map')
  assert.equal(game.s.mapSeed, undefined)
  assert.equal(valley, undefined)
})

test('Saved rooms restore one map across dawns and roll once per replay or restart', () => {
  const { game, press } = lobby(123)
  const doc = replica(game)
  press('campaign', { qty: 12 })
  press('solo')
  press('map', { qty: 99 })
  assert.equal(doc.sync().mapSeed, 123)
  assert.deepEqual(game.s.cannon?.parked, cannonOrigin)
  for (let day = 2; day <= 12; day++) {
    game.advance(game.s.deadline)
    game.advance(game.s.deadline)
    if (game.s.phase === 'snowflake') press('ready')
    assert.equal(game.s.day, day)
    assert.equal(doc.sync().mapSeed, 123)
    if (day !== 3 && day !== 12) continue
    selectValley()
    const saved = doc.join()
    assert.equal(saved.mapSeed, 123)
    assert.equal(valley?.seed, 123)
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
  press('map')
  assert.equal(doc.sync().mapSeed, undefined)
  assert.equal(doc.join().mapSeed, undefined)
  press('solo')
  press('restart')
  assert.equal(game.s.mapSeed, undefined)
  assert.equal(valley, undefined)
})

test('Only the coordinator applies a guest request. A legacy save always restores classic', () => {
  const { game, press } = lobby()
  game.localSeat = 'a'
  game.coordinator = false
  const original = createDoc(game, 'a')
  press('map', { qty: 0 })
  assert.equal(game.s.mapSeed, undefined)
  assert.deepEqual(game.s.mapRequest, { round: 0, seed: 0 })
  game.coordinator = true
  game.step(game.s.now + 34)
  assert.equal(game.s.mapSeed, 0)
  assert.equal(game.s.mapRequest, undefined)
  game.s.mapRequest = { round: 0, seed: 77 }
  game.step(game.s.now + 34)
  assert.equal(game.s.mapSeed, 0)
  new Projection().read(game, original, game.s.now, true)
  assert.equal(game.s.mapSeed, undefined)
  assert.equal(game.s.mapRequest, undefined)
  assert.equal(valley, undefined)
})
