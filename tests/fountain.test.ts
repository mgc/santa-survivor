import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { placement, target, use } from '../src/game/interaction.ts'
import { canStow } from '../src/game/items.ts'
import { clear, free, resolve } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { Expedition } from './expedition.ts'
import { Trial } from './simulation.ts'

function build(t: Trial, x = 0) {
  const { a, s } = t
  t.by('a', { x, z: 8 }, 0, 2.28)
  a.hand = { id: ++s.serial, kind: 'fountain' }
  t.ok('a', 'e')
  return s.defenses.at(-1)!
}

test('a kit costs eight sticks, four pinecones and four icicles and only E turns it on', () => {
  const t = new Trial()
  const { a, s } = t
  const order = { choice: 'fountain' }
  t.settings('a', 'bench')
  assert.equal(t.send('a', 'craft', order), 'Design not learned')
  s.made = 6
  t.next('barricade', 'recorder', 'fountain')
  assert.equal(s.bank, 0)
  t.settings('a', 'bench')
  s.stock.stick = 7
  s.stock.cone = 3
  s.stock.ice = 3
  assert.equal(t.send('a', 'craft', order), 'Need 1 stick + 1 pinecone + 1 icicle')
  a.hand = { id: ++s.serial, kind: 'bundle', items: ['cone', 'ice'] }
  assert.equal(t.send('a', 'craft', order), 'Need 1 stick')
  assert.deepEqual([s.stock.stick, s.stock.cone, s.stock.ice], [7, 3, 3])
  assert.deepEqual(a.hand.items, ['cone', 'ice'])
  s.stock.stick++
  t.ok('a', 'craft', order)
  const kit = t.a.hand!
  assert.equal(kit.kind, 'fountain')
  assert.equal(s.stock.stick + s.stock.cone + s.stock.ice, 0)
  assert.equal(canStow(kit), false)
  assert.match(t.send('a', 'equip', { qty: 1 })!, /belt/)
  t.by('a', { x: 0, z: 9 }, 0, 0)
  t.ok('a', 'x')
  t.advance(tune.flight)
  assert.equal(s.defenses.length, 0)
  const drop = s.dropped.find((q) => q.item.id === kit.id)!
  t.ok('a', 'e', {}, bearing(a, drop))
  assert.equal(t.a.hand, kit)
  t.ok('a', 'e', {}, 0)
  assert.equal(a.hand, null)
  assert.equal(s.defenses[0].id, kit.id)
  assert.equal(s.defenses[0].kind, 'fountain')
  assert.equal(s.defenses[0].fireAt, 0)
  t.next()
  assert.equal(s.defenses[0].id, kit.id)
})

test('a pair can gather the entire recipe and deploy the kit from an empty second-day chest', () => {
  const expedition = new Expedition(2, 43, 'wooden')
  const { t, s } = expedition
  s.made = 6
  t.next('barricade', 'recorder', 'fountain')
  assert.equal(s.stock.stick + s.stock.cone + s.stock.ice, 0)
  expedition.run(expedition.pine('a', 'b', 4, 0))
  expedition.run(expedition.gather('a', 'ice', 4), expedition.gather('b', 'stick', 8))
  assert.deepEqual([s.stock.stick, s.stock.cone, s.stock.ice], [8, 4, 4])
  expedition.run(expedition.build('a', 'fountain'))
  const kit = t.a.hand!.id
  assert.equal(s.stock.stick + s.stock.cone + s.stock.ice, 0)
  expedition.run(expedition.go('a', { x: 0, z: 9 }, { x: 0, z: 7 }))
  t.ok('a', 'e', {}, 0)
  assert.equal(s.defenses[0].id, kit)
  assert.equal(target(t.a, s)?.kind, 'drink')
  assert.deepEqual(expedition.errors, [])
})

test('only an injured elf spends the shared serving, which returns at exactly 60 seconds', () => {
  const t = new Trial()
  const { a, b, s } = t
  const fountain = build(t)
  assert.equal(target(a, s)?.kind, 'drink')
  assert.equal(t.send('a', 'e'), 'Health full')
  assert.equal(fountain.fireAt, 0)
  const weapon = { kind: 'sword', id: ++s.serial } as const
  a.hand = weapon
  a.hp = 1
  t.ok('a', 'e')
  const at = s.now
  assert.equal(fountain.fireAt, at)
  assert.equal(a.drinkAt, at)
  assert.equal(a.hp, tune.maxHealth)
  assert.equal(a.hand, weapon)
  assert(hurt(s, a, 25), 'drinking grants no revive protection')
  t.by('b', fountain, 1.5, 0)
  b.hp = 37
  assert.equal(t.send('b', 'e'), 'Refills in 60s')
  t.advance(59_999)
  assert.equal(t.send('b', 'e'), 'Refills in 1s')
  assert.equal(fountain.fireAt, at)
  assert.equal(b.hp, 37)
  t.advance(1)
  t.ok('b', 'e', {}, b.yaw, 0)
  assert.equal(b.hp, tune.maxHealth)
  assert.equal(a.hp, 75)
  assert.equal(fountain.fireAt, at + 60_000)
})

test('the basin occupies its footprint, blocks overlapping kits and has its own refill clock', () => {
  const t = new Trial()
  const { a, s } = t
  const left = build(t)
  a.hp = 56
  t.ok('a', 'e')
  assert(!free(left, tune.radius, s))
  const point = { x: left.x, z: left.z + 0.15 }
  resolve(point, tune.radius, s)
  assert(Math.abs(dist(left, point) - tune.radius - tune.fountainRadius) < 1e-6)
  assert(!clear(a, { x: left.x, z: left.z - 2 }, undefined, s))
  a.hand = { id: ++s.serial, kind: 'trap' }
  assert(placement(a, s)?.blocked)
  assert(t.send('a', 'e'))
  assert.equal(a.hand.kind, 'trap')
  const right = build(t, 3)
  a.hp = 13
  t.ok('a', 'e')
  assert.equal(a.hp, tune.maxHealth)
  assert(right.fireAt > left.fireAt)
})

test('drinking needs a live elf facing an intact fountain and never displaces a rescue', () => {
  const t = new Trial()
  const { a, b, s } = t
  const fountain = build(t)
  a.hp = 15
  a.yaw = Math.PI
  assert.notEqual(target(a, s)?.kind, 'drink')
  t.by('a', fountain, 0, 3)
  assert.notEqual(target(a, s)?.kind, 'drink')
  t.by('a', fountain)
  t.by('b', a, 0.8, 0)
  b.hp = 0
  assert.equal(target(a, s)?.kind, 'revive')
  assert.equal(target(b, s), undefined)
  b.hp = 20
  fountain.hp = 0
  assert.notEqual(target(a, s)?.kind, 'drink')
  assert.equal(fountain.fireAt, 0)
})

test('the host discards invalid guest requests without spending the serving', () => {
  for (const change of [
    'left',
    'fallen',
    'knocked',
    'healed',
    'blocked',
    'broken',
    'stale',
    'old round',
  ]) {
    const t = new Trial()
    const { b, s } = t
    const fountain = build(t)
    t.by('b', fountain, 0, -2.34)
    b.hp = 30
    use(b, s, undefined, false)
    assert.equal(b.drink?.id, fountain.id)
    assert.equal(b.hp, 30)
    if (change === 'left') b.z -= 3
    if (change === 'fallen') b.hp = 0
    if (change === 'knocked') {
      const pos = { x: b.x, y: b.y, z: b.z }
      b.knock = { id: ++s.serial, from: pos, to: pos, at: s.now }
    }
    if (change === 'healed') b.hp = tune.maxHealth
    if (change === 'blocked') {
      s.defenses.push({ ...fountain, kind: 'barricade', id: ++s.serial, z: b.z + 1 })
      assert.notEqual(target(b, s)?.kind, 'drink')
    }
    if (change === 'broken') fountain.hp = 0
    if (change === 'stale') b.drink!.at -= 3000
    if (change === 'old round') b.drink!.round--
    const hp = b.hp
    t.advance(30)
    assert.equal(b.drink, null, change)
    assert.equal(b.hp, hp, change)
    assert.equal(fountain.fireAt, 0, change)
    assert.equal(b.drinkAt, 0, change)
  }
})

test('a fountain can shelter a player but never shoots back or serves after breaking', () => {
  const t = new Trial()
  const { a, s } = t
  const basin = build(t)
  const wolf = spawnEnemy(s, 'wolf', { x: basin.x, z: basin.z - 1.52 }, 0)
  assert.equal(basin.hp, tune.defenseHP.fountain)
  assert(!clear(wolf, a, undefined, s))
  t.step(35)
  assert(basin.hp > 0 && basin.hp < tune.defenseHP.fountain)
  assert.equal(a.hp, tune.maxHealth)
  assert.equal(wolf.hp, wolf.maxHp)
  assert.equal(basin.fireAt, 0)
  for (let i = 0; i < 300 && basin.hp; i++) t.step()
  assert.equal(basin.hp, 0)
  assert(clear(wolf, a, undefined, s))
  assert.notEqual(target(a, s)?.kind, 'drink')
})
