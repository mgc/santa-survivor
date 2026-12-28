import test from 'node:test'
import assert from 'node:assert/strict'
import { tune } from '../src/game/rules.ts'
import { Trial } from './simulation.ts'

function rescue() {
  const t = new Trial(3)
  t.by('a', { x: 10, z: 7 }, 0, 0)
  t.by('b', t.a, -1, 0)
  t.by('c', t.a, 1, 0)
  t.b.hp = t.s.players.c.hp = 0
  t.ok('a', 'e')
  const { a, b, s, game } = t
  function input(ms: number, held = true) {
    const now = s.now + ms
    game.input('a', { round: s.round, seq: ++t.sequence, x: 0, z: 0, yaw: 0, useHeld: held }, now)
    game.advance(now)
  }
  return { a, b, s, game, t, input }
}

test('revival needs 700 continuous ms and only one ally recovers per hold', () => {
  const { a, b, s, input } = rescue()
  const start = s.now
  assert.equal(a.revive?.id, b.id)
  input(350)
  input(349)
  assert.equal(b.hp, 0)
  assert.equal(a.useAt, 0)
  input(1)
  assert.equal(b.hp, 50)
  assert.equal(b.healAt, start + 700)
  assert.equal(a.revive, null)
  assert.deepEqual(
    s.flashes.map((f) => f.kind),
    ['revive'],
  )
  input(350)
  input(350)
  assert.equal(s.players.c.hp, 0)
})

test('releasing at 699 ms discards progress, even when the next hold starts immediately', () => {
  const { a, b, s, t, input } = rescue()
  input(350)
  input(349, false)
  assert.equal(a.revive, null)
  t.send('a', 'e')
  input(1)
  input(349)
  assert.equal(b.hp, 0)
  input(350, false)
  assert.equal(b.hp, 50)
  assert.deepEqual(
    s.flashes.map((f) => f.kind),
    ['revive'],
  )
})

test('range, disconnect, changing actions, lost input and a new knockdown break a hold', () => {
  for (const cancel of ['range', 'disconnect', 'jump', 'timeout', 'knockdown', 'rescuer']) {
    const { a, b, s, t, game, input } = rescue()
    input(290)
    if (cancel === 'range') b.x -= 4
    if (cancel === 'disconnect') game.disconnect(b.id, s.now)
    if (cancel === 'jump') t.send('a', 'jump')
    if (cancel === 'knockdown') b.hitAt = s.now
    if (cancel === 'rescuer') a.hp = 0
    input(cancel === 'timeout' ? tune.inputTimeout + 1 : 200)
    input(220)
    assert.equal(a.revive, null, cancel)
    assert.equal(b.hp, 0, cancel)
    assert.equal(s.players.c.hp, 0, cancel)
    assert(!s.flashes.some((f) => f.kind === 'revive'), cancel)
  }
})
