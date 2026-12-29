import assert from 'node:assert/strict'
import test from 'node:test'
import { carcassTarget } from '../src/game/carcasses.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowFall, crowPosition } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { strike } from '../src/game/damage.ts'
import { swings } from '../src/game/duel.ts'
import { dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { kitchen } from '../src/game/interior.ts'
import { benchSupplies } from '../src/game/machine.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { crownFor } from '../src/game/world.ts'
import { bench } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

const spot = { x: 0, z: 6 }

for (const kind of ['bear', 'wolf'] as const)
  for (const weapon of ['sword', 'axe'] as const)
    test(
      kind + ' takes a separate ' + weapon + ' swing to harvest, even after a melee kill',
      () => {
        const t = new Trial(1)
        t.ok('a', 'solo')
        const { s, a } = t
        const animal = spawnEnemy(s, kind, spot)
        animal.hp = 1
        t.by('a', animal)
        a.hand = { kind: weapon, id: ++s.serial }
        const { contact, recover } = swings[weapon]
        t.ok('a', 'click')
        t.advance(contact)
        assert.equal(animal.hp, 0)
        assert.equal(s.corpses.length, 1)
        assert.equal(s.corpses[0].id, animal.id)
        assert.equal(s.dropped.length, 0)
        assert.equal(target(a, s)?.label, 'Chop ' + kind + ' carcass')
        t.advance(recover - contact - 100)
        t.send('a', 'e')
        assert.equal(s.dropped.length, 0)
        // Queue just before recovery ends. Rapid taps must not duplicate the loot.
        for (let n = 0; n < 3; n++) t.send('a', 'click')
        t.advance(100)
        assert.equal(a.melee?.carcass, animal.id)
        t.advance(contact - 1)
        assert.equal(s.dropped.length, 0)
        t.advance(1)
        assert.equal(s.corpses.length, 0)
        assert.equal(s.dropped[0].item.id, animal.id)
        assert.notEqual(target(a, s)?.kind, 'drop')
        for (const drop of s.dropped) {
          assert(free(drop, 0.35, s))
          assert(dist(drop, animal) < 1.2)
          assert(!s.dropped.some((d) => d !== drop && dist(drop, d) < 0.67))
        }
        t.advance(recover)
        t.ok('a', 'click')
        t.advance(recover)
        assert.deepEqual(
          s.dropped.map((d) => d.item.kind),
          kind === 'wolf' ? ['meat', 'bone', 'wolfHat'] : ['bearMeat', 'bone'],
        )
        assert.equal(new Set(s.dropped.map((d) => d.item.id)).size, s.dropped.length)
      },
    )

test('a chop checks the tool, aim, range and original body again at contact', () => {
  const t = new Trial()
  const { s, a } = t
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, wolf.hp, spot, 0, true)
  t.step()
  t.by('a', wolf)
  assert.equal(target(a, s)?.blocked, 'Equip an axe or sword')
  for (const kind of ['pickaxe', 'cane', 'boneKnife', 'shotgun'] as const) {
    a.hand = { kind, id: ++s.serial }
    t.ok('a', 'click')
    t.advance(1200)
  }
  assert.equal(s.dropped.length, 0)
  a.hand = { kind: 'axe', id: ++s.serial }
  a.yaw = Math.PI
  assert(!carcassTarget(s, a))
  t.by('a', wolf, 0, 3.6)
  assert(!carcassTarget(s, a))
  t.by('a', wolf)
  t.ok('a', 'click')
  a.z += 3
  t.advance(900)
  assert.equal(s.dropped.length, 0)
  t.by('a', wolf)
  t.ok('a', 'click')
  a.hand = { kind: 'sword', id: ++s.serial }
  t.advance(900)
  assert.equal(s.dropped.length, 0)
  t.ok('a', 'click')
  const second = spawnEnemy(s, 'bear', { x: 0, z: wolf.z + 0.4 })
  strike(s, second, second.hp, t.b)
  assert.equal(carcassTarget(s, a)?.id, second.id)
  t.advance(600)
  assert.equal(s.dropped.length, 0)
  assert.equal(s.corpses.length, 2)
  assert.equal(crownFor(s, t.b)?.by, 'b')
})

test('a live foe takes precedence and the player can return to the first body', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { s, a } = t
  const bear = spawnEnemy(s, 'bear', spot)
  strike(s, bear, bear.hp, spot, 0, true)
  t.step()
  assert(!crownFor(s, a))
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: spot.z + 0.3 })
  t.by('a', bear)
  a.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'click')
  t.advance(swings.axe.recover)
  assert.equal(wolf.hp, wolf.maxHp - swings.axe.damage)
  assert.equal(s.dropped.length, 0)
  wolf.x += 12
  t.ok('a', 'click')
  t.advance(swings.axe.contact)
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['bearMeat', 'bone'],
  )
})

test('a wolfskin and then a landed crow replace the hat without using hands or belt', () => {
  const t = new Trial()
  const { s, a, b } = t
  const wolf = spawnEnemy(s, 'wolf', spot)
  strike(s, wolf, wolf.hp, b)
  t.by('a', wolf)
  a.hand = { kind: 'sword', id: ++s.serial }
  a.pack = a.pack.map(() => ({ kind: 'axe', id: ++s.serial }))
  const gear = structuredClone([a.hand, a.pack])
  t.ok('a', 'click')
  t.advance(swings.sword.contact)
  t.advance(tune.flight)
  const hat = s.dropped.find((d) => d.item.kind === 'wolfHat')!
  t.by('a', hat, 0, 1)
  assert.equal(target(a, s)?.drop, hat)
  t.ok('a', 'e')
  assert(!s.dropped.includes(hat))
  assert.equal(crownFor(s, a)?.kind, 'wolfHat')
  assert.deepEqual([a.hand, a.pack], gear)
  assert(!crownFor(s, b))
  const bird = perched(0)
  const pos = crowPosition(bird, s.now)
  const fall = crowFall(s, bird, { x: pos.x, z: pos.z + 6 })
  s.corpses.push(fall)
  t.by('a', fall, 0, 1.3)
  t.advance(fall.duration - 1)
  assert.notEqual(target(a, s)?.kind, 'crow')
  t.advance(2)
  assert.equal(target(a, s)?.crow, fall)
  t.ok('a', 'e')
  assert.equal(crownFor(s, a)?.kind, 'crowHat')
  assert.equal(s.corpses.length, 0)
  assert.deepEqual([a.hand, a.pack], gear)
  t.next()
  assert.equal(crownFor(t.s, t.a)?.kind, 'crowHat')
  const bear = spawnEnemy(t.s, 'bear', spot)
  strike(t.s, bear, bear.hp, t.a)
  assert.equal(crownFor(t.s, t.a), t.s.crowns[bear.id])
})

test('the workbench spends one bone per knife in hand, belt, helper and shelf order', () => {
  const t = new Trial()
  const { a, b, s } = t
  const bone = () => ({ kind: 'bone' as const, id: ++s.serial })
  const [hand, belt, shared, shelf, privateBone] = Array.from({ length: 5 }, bone)
  a.hand = hand
  a.pack[0] = belt
  b.hand = shared
  b.pack[0] = privateBone
  s.shelf.push(shelf)
  const choice = 'boneKnife'
  t.by('a', kitchen)
  assert.equal(t.send('a', 'craft', { choice }), 'Choose a design')
  t.by('a', bench)
  const stock = { ...s.stock }
  assert.equal(t.send('a', 'craft', { choice, qty: 4 }), 'Need 1 bone')
  t.by('b', bench, 0.9)
  assert.equal(t.send('a', 'craft', { choice, qty: 6 }), 'Need 2 bones')
  const ids = [hand, belt, shared, shelf].map((item) => item.id)
  assert.deepEqual(benchSupplies(s, a).bones, ids)
  t.ok('a', 'craft', { choice, qty: 4 })
  assert.deepEqual(
    [a.hand, ...s.dropped.map((d) => d.item)],
    ids.map((id) => ({ kind: choice, id })),
  )
  assert(!a.pack[0] && !b.hand && !s.shelf.length)
  assert.equal(b.pack[0], privateBone)
  assert.deepEqual(s.stock, stock)
  assert.equal(t.send('a', 'craft', { choice }), 'Need 1 bone')
})
