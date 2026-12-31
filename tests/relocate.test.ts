import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnBarrel, takeBarrel } from '../src/game/drops.ts'
import { target } from '../src/game/interaction.ts'
import { gearNames } from '../src/game/items.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function deploy(kind: 'barricade' | 'turret' | 'barrel') {
  const t = new Trial()
  const { a, s } = t
  t.by('a', { x: 10, z: 6 }, 0, 0)
  if (kind === 'barrel') takeBarrel(s, a, spawnBarrel(s, a))
  else a.hand = { kind, id: ++s.serial }
  t.ok('a', 'e', {}, 0)
  t.step()
  return t
}

for (const kind of ['barricade', 'turret'] as const) {
  test('moving a ' + kind + ' keeps its identity, damage and last shot for everyone', () => {
    const t = deploy(kind)
    const { a, s } = t
    const b = s.defenses[0]
    b.hp -= 37
    if (kind === 'turret') b.fireAt = s.now
    const peer = replica(t.game)
    const pickup = { choice: kind, id: b.id }
    assert.equal(target(a, s)?.label, 'Pick up ' + gearNames[kind])
    t.ok('a', 'e', { ...pickup, id: b.id + 1 })
    assert.equal(a.hand, null)
    t.ok('a', 'e', pickup)
    for (const view of [s, peer.sync(), peer.join()]) {
      assert.equal(view.players.a.hand?.id, b.id)
      assert.equal(view.defenses.length, 0)
    }
    t.ok('a', 'e', pickup)
    assert.equal(s.defenses.length, 0)
    t.ok('a', 'e', {}, Math.PI)
    for (const view of [s, peer.sync(), peer.join()]) {
      assert.equal(view.players.a.hand, null)
      assert.equal(view.defenses.length, 1)
      const moved = view.defenses[0]
      assert.equal(moved.id, b.id)
      assert.equal(moved.hp, b.hp)
      assert.equal(moved.fireAt, b.fireAt)
      assert(moved.z > a.z && b.z < a.z)
    }
  })
}

test('either end of a barricade is reachable, but another wall still blocks the aim', () => {
  const t = deploy('barricade')
  const { b, s } = t
  const wall = s.defenses[0]
  for (const sign of [-1, 1]) {
    t.by('b', wall, sign * 2.9, 0)
    assert.equal(target(b, s)?.defense, wall)
  }
  t.by('b', wall, 0, 2.28)
  const cover = { ...wall, id: ++s.serial, z: wall.z + 1.15 }
  s.defenses.push(cover)
  assert.equal(target(b, s)?.defense, cover)
  t.ok('b', 'e', { choice: 'barricade', id: wall.id })
  assert.equal(b.hand, null)
  cover.hp = wall.hp = 0
  assert(!target(b, s)?.defense)
})

test('a newly placed barrel is in reach until its fuse is lit', () => {
  const t = deploy('barrel')
  const { a, s } = t
  const b = target(a, s)?.barrel
  assert(b)
  const pickup = { choice: 'barrel', id: b.id }
  t.ok('a', 'e', pickup)
  assert.equal(b.carrier, a.id)
  t.ok('a', 'e', {}, Math.PI)
  assert(!b.carrier && b.z > a.z)
  assert.equal(target(a, s)?.barrel, b)
  b.explodeAt = s.now + 1000
  assert(!target(a, s)?.barrel)
  t.ok('a', 'e', pickup)
  assert.equal(a.hand, null)
  assert(!b.carrier)
})
