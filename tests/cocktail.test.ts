import assert from 'node:assert/strict'
import test from 'node:test'
import { drawTime } from '../src/game/bow.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { contact, fire, weaponStats } from '../src/game/damage.ts'
import { melee, swings } from '../src/game/duel.ts'
import { target } from '../src/game/interaction.ts'
import { kitchen } from '../src/game/interior.ts'
import { weapons } from '../src/game/items.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

test('a Wisp cocktail uses the whole recipe, belongs to the drinker and refreshes for a minute', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', kitchen)
  const recipe = { choice: 'cocktail' }
  Object.assign(s.stock, { berry: 2, ice: 2, wisp: 3 })
  assert.match(t.send('a', 'craft', recipe)!, /Need 1 wisp/)
  a.hand = { id: ++s.serial, kind: 'bundle', items: ['wisp'] }
  assert(t.send('a', 'craft', { ...recipe, qty: 2 }))
  assert.equal(s.stock.berry + s.stock.ice + s.stock.wisp, 7)
  t.ok('a', 'craft', recipe)
  assert.equal(s.players.a.hand?.kind, 'cocktail')
  assert.equal(s.stock.berry + s.stock.ice + s.stock.wisp, 0)
  assert.equal(target(a, s)?.label, 'Drink wisp cocktail')
  const peer = replica(t.game)
  t.ok('a', 'e')
  for (const world of [s, peer.sync(), peer.join()]) {
    assert.equal(world.players.a.cocktailUntil, s.now + 60_000)
    assert.equal(world.players.b.cocktailUntil, 0)
    assert.equal(world.players.a.hand, null)
  }
  t.advance(42_000)
  a.hand = { kind: 'cocktail', id: ++s.serial }
  t.ok('a', 'e')
  assert.equal(a.cocktailUntil, s.now + 60_000)
  assert.equal(b.cocktailUntil, 0)
  t.next()
  assert.equal(t.a.cocktailUntil, 0)
})

for (const weapon of [...weapons, 'axe', 'pickaxe'] as const) {
  test(weapon + ' uses the 50% bonus at attack time, even if the drink wears off in flight', () => {
    const t = new Trial()
    const { a, b, s } = t
    t.by('a', { x: 0, z: 10 }, 0, 0)
    t.by('b', a, 10, 0)
    const distance = melee(weapon) ? 1.68 : weapon === 'grenade' ? 9 : 3
    const bear = spawnEnemy(s, 'bear', { x: 0, z: 10 - distance }, 20_000)
    bear.hp = bear.maxHp = 400
    a.hand = { kind: weapon, id: ++s.serial }
    a.yaw = 0
    a.cocktailUntil = s.now + 1
    if (weapon === 'bow') a.drawing = { at: s.now - drawTime, item: a.hand.id }
    fire(s, a, weapon)
    const base = melee(weapon) ? swings[weapon].damage : weaponStats[weapon].damage
    if (melee(weapon)) {
      s.now += swings[weapon].contact
      contact(s, a, weapon)
    } else t.advance(1500)
    assert.equal(bear.maxHp - bear.hp, base * 1.5)
    assert.equal(s.stats.a.damage, base * 1.5)
    assert.equal(b.hp, 100)
  })
}

test('switching weapons retains the bonus and a shot at the deadline is unboosted', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', { x: 0, z: 10 }, 0, 0)
  const bear = spawnEnemy(s, 'bear', { x: 0, z: 8.3 }, 20_000)
  bear.hp = bear.maxHp = 200
  a.yaw = 0
  a.cocktailUntil = s.now + 5000
  a.hand = { kind: 'cane', id: ++s.serial }
  fire(s, a, 'cane')
  contact(s, a, 'cane')
  assert.equal(bear.maxHp - bear.hp, 12)
  a.hand = { kind: 'shotgun', id: ++s.serial }
  s.now += 2000
  fire(s, a, 'shotgun')
  assert.equal(bear.maxHp - bear.hp, 12 + 81)
  s.now = a.cocktailUntil
  fire(s, a, 'shotgun')
  assert.equal(bear.maxHp - bear.hp, 12 + 81 + 54)
})
