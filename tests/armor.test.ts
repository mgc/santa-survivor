import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnEnemy } from '../src/game/combat.ts'
import { enemyHit, hurt } from '../src/game/damage.ts'
import { designs } from '../src/game/designs.ts'
import { flightTime } from '../src/game/drops.ts'
import { canStow, isPlaceable } from '../src/game/items.ts'
import { tune } from '../src/game/rules.ts'
import { wornHat } from '../src/game/world.ts'
import { bench } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

test('armor costs eight sticks, fits over a full loadout and follows its owner until departure', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', bench)
  s.stock.stick = 8
  assert.equal(designs.armor.family, 'Defenses')
  assert.deepEqual(designs.armor.requires, ['barricade'])
  const recipe = { choice: 'armor' }
  assert.equal(t.send('a', 'craft', recipe), 'Design not learned')
  s.owned.push('barricade', 'armor')
  s.stock.stick--
  assert.equal(t.send('a', 'craft', recipe), 'Need 1 stick')
  assert.equal(s.stock.stick, 7)
  s.stock.stick++
  const hand = (a.hand = { kind: 'axe', id: ++s.serial })
  const belt = (a.pack = a.pack.map(() => ({ kind: 'sword', id: ++s.serial })))
  const feet = (a.footwear = { kind: 'shoes', id: ++s.serial })
  s.crowns[++s.serial] = { kind: 'wolfHat', by: a.id, yaw: 0, at: s.now, x: a.x, z: a.z }
  a.hp = 200
  const peer = replica(t.game)
  t.ok('a', 'craft', recipe)
  assert.equal(s.stock.stick, 0)
  const [drop] = s.dropped
  assert.equal(drop.item.kind, 'armor')
  assert.equal(isPlaceable(drop.item), false)
  assert.equal(canStow(drop.item), false)
  assert.equal(peer.sync().dropped[0].item.id, drop.item.id)
  t.advance(flightTime(drop))
  t.ok('a', 'e')
  for (const world of [s, peer.sync(), peer.join()]) {
    const p = world.players.a
    assert.deepEqual(p.armor, drop.item)
    assert.deepEqual([p.hand, p.pack, p.footwear], [hand, belt, feet])
    assert.equal(wornHat(world, p), 'wolfHat')
    assert.equal(p.hp, 200)
    assert(!world.dropped.some((d) => d.item.id === drop.item.id))
  }
  assert(enemyHit(s, a, 36, bench))
  assert.equal(a.hp, 173)
  assert(hurt(s, a, 9))
  assert.equal(a.hp, 164)
  t.next()
  assert.deepEqual(t.a.armor, drop.item)
  t.game.disconnect(a.id, s.now)
  assert.deepEqual(t.game.join(a.id).armor, drop.item)
  t.game.leave(a.id, s.now)
  assert.equal(s.dropped.filter((d) => d.item.id === drop.item.id).length, 1)
})

test('a wolf bite takes 25% less from the armored elf than the unarmored elf', () => {
  function bite(armored: boolean) {
    const t = new Trial()
    const { s, a } = t
    t.by('a', { x: 0, z: 8 })
    t.by('b', a, 7, 0)
    if (armored) a.armor = { id: ++s.serial, kind: 'armor' }
    spawnEnemy(s, 'wolf', { x: a.x, z: a.z - 1.6 }, 0)
    for (let i = 0; i < tune.hz * 4 && a.hp === 100; i++) t.step()
    return 100 - a.hp
  }
  const plain = bite(false)
  assert(plain > 0)
  assert.equal(bite(true), plain * 0.75)
})
