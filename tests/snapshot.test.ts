import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Snapshots, readSnapshot } from '../src/coop/snapshot.ts'
import { flash, hurt, strike } from '../src/game/damage.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { tune } from '../src/game/rules.ts'
import type { World } from '../src/game/world.ts'
import { Trial } from './simulation.ts'

test('every local frame reconstructs the current world without changing earlier snapshots', () => {
  const t = new Trial()
  const { s, a } = t
  const writer = new Snapshots()
  let last: World | undefined
  function receive() {
    const data = structuredClone(writer.encode(s))
    const world = readSnapshot(data, last)
    assert.deepEqual(world, s)
    last = world
    return world
  }

  hurt(s, a, 1)
  strike(s, spawnEnemy(s, 'wolf', a), 100, a)
  const first = receive()
  const original = structuredClone(first)
  t.step()
  a.x++
  a.ack++
  const frame = writer.encode(s)
  for (const key of ['patches', 'timber', 'stats', 'blood', 'corpses', 'flashes'] as const)
    assert.equal(frame[key], undefined)
  const second = receive()
  assert.notEqual(first.players.a, second.players.a)
  assert.equal(first.patches, second.patches)
  assert.equal(first.stats, second.stats)
  assert.equal(first.blood, second.blood)
  assert.equal(first.corpses, second.corpses)
  // Shift.advance filters flashes even if none have expired.
  assert.equal(first.flashes, second.flashes)

  s.timber.wood0={notch:0,at:s.now}
  s.patches.wood--
  s.patches.spruce = 0
  s.stats.a.resources++
  hurt(s, a, 5)
  flash(s, 'hit', a)
  const changed = receive()
  assert.notEqual(changed.patches, first.patches)
  assert.notEqual(changed.stats, first.stats)
  assert.notEqual(changed.timber, first.timber)
  assert.notEqual(changed.blood, first.blood)
  delete s.patches.spruce
  t.advance(800)
  assert.equal(receive().flashes.length, 0)
  s.blood = []
  s.corpses = []
  receive()
  assert.deepEqual(first, original)
})

test('bounded histories survive rollover, remote replacements and new rounds', () => {
  const { s, a } = new Trial()
  const writer = new Snapshots()
  for (let i = 0; i < tune.maxSpills; i++) hurt(s, a, 0.1)
  const before = readSnapshot(structuredClone(writer.encode(s)))
  assert.equal(before.blood.length, tune.maxSpills)
  hurt(s, a, 1)
  const after = readSnapshot(structuredClone(writer.encode(s)), before)
  assert.deepEqual(after, s)
  assert.notEqual(before.blood[0][0], after.blood[0][0])
  s.blood = [...s.blood]
  s.blood[1] = [++s.serial, s.now, 0, 0, 0, 0, 1]
  assert.deepEqual(readSnapshot(structuredClone(writer.encode(s)), after), s)
  s.round++
  assert.deepEqual(structuredClone(writer.encode(s)), s)
  assert.deepEqual(structuredClone(new Snapshots().encode(s)), s)
})
