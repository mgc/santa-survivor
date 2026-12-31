import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnEnemy } from '../src/game/combat.ts'
import { strike } from '../src/game/damage.ts'
import { dist } from '../src/game/geometry.ts'
import { animalHole, freezing, holeRadius, ice, icePatches } from '../src/game/ice.ts'
import { animalStep } from '../src/game/ice-rescue.ts'
import { target } from '../src/game/interaction.ts'
import { pond, creek } from '../src/game/terrain.ts'
import { iceSeeds } from './ice-seeds.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

for (const kind of ['wolf', 'bear'] as const) {
  test(kind + ' falls on a real stride and freezes even after its quarry leaves', () => {
    const t = new Trial()
    const { s } = t
    t.by('a', pond, 0, 1.25)
    const e = spawnEnemy(s, kind, { x: pond.x, z: pond.z - 7 }, 0)
    e.iceSeed = iceSeeds.third
    t.game.localSeat = 'a'
    const peer = replica(t.game)
    t.step(50)
    const hole = animalHole(s, e.id)
    assert(hole && holeRadius(hole) > ice.holeRadius)
    assert.equal(hole.victim, '')
    assert.equal(e.attackAt, 0)
    assert.equal(dist(e, hole), 0)
    assert.equal(e.hp, e.maxHp)
    t.by('a', { x: 0, z: 6 })
    for (const world of [peer.sync(), peer.join()]) {
      assert.equal(world.iceHoles.fen?.animal?.id, e.id)
      assert.equal(dist(world.enemies[0], hole), 0)
    }
    t.step(30)
    assert.equal(e.hp, e.maxHp * 0.75)
    assert.equal(peer.sync().enemies[0].hp, e.hp)
    t.step(95)
    for (const world of [peer.sync(), peer.join(), s]) {
      assert.equal(world.enemies.length, 0)
      assert.equal(world.corpses.length, 1)
      assert.equal(world.corpses[0].id, e.id)
      assert.equal(dist(world.corpses[0], hole), 0)
      assert.deepEqual(world.crowns, {})
      assert.equal(world.stats.a.damage, 0)
    }
    t.by('a', hole, 0, 1.85)
    t.a.hand = { id: ++s.serial, kind: 'axe' }
    assert.equal(target(t.a, s)?.kind, 'carcass')
    t.ok('a', 'click')
    t.step(31)
    assert.equal(s.corpses.length, 0)
    assert.equal(s.dropped.length, kind === 'bear' ? 2 : 3)
    assert(s.dropped.every((d) => dist(d, hole) > holeRadius(hole)))
    assert(!hole.animal)
    t.by('a', hole, 0, 0)
    t.step()
    assert(freezing(s, 'a'))
    t.game.localSeat = undefined
    t.by('b', hole, 0, 1.78)
    t.holdE('b')
    assert(t.a.hp && !hole.victim && dist(t.a, hole) > holeRadius(hole))
  })
}
test('open water interrupts a sliding strike and keeps the animal fixed even after a hit', () => {
  const t = new Trial()
  const { s } = t
  const at = { x: creek.x, z: creek.z - 6 }
  const wolf = spawnEnemy(s, 'wolf', at, 0)
  const hole = (s.iceHoles.hollowNorth = {
    ...at,
    openedAt: s.now - 1000,
    at: s.now - 1000,
    victim: '',
  })
  t.by('a', at, 0, 1.46)
  wolf.attackAt = s.now + 15
  wolf.attackPos = { x: t.a.x, z: t.a.z }
  wolf.slide = { vx: 0, vz: 3 }
  t.step()
  assert.equal(wolf.attackAt, 0)
  assert.equal(t.a.hp, 100)
  assert.equal(hole.at, s.now)
  assert.equal(animalHole(s, wolf.id), hole)
  strike(s, wolf, 70, t.a, 1)
  assert.equal(dist(wolf, hole), 0)
  t.step(32)
  assert.equal(s.corpses.length, 1)
  assert.equal(s.enemies.length, 0)
})

test('animals leave occupied rescues, solid ice, Santa and his guards alone', () => {
  const { s } = new Trial()
  const at = { x: creek.x, z: creek.z + 6 }
  s.iceHoles.hollowSouth = { ...at, victim: 'a', openedAt: s.now, at: s.now }
  for (const kind of ['bear', 'wolf', 'minion', 'santa'] as const) {
    const e = spawnEnemy(s, kind, at)
    e.iceSeed = iceSeeds.first
    Object.assign(e, at)
    animalStep(s, e, 1.5)
    assert(!animalHole(s, e.id))
    e.x = icePatches[0].x
    e.z = icePatches[0].z
    animalStep(s, e, 1.5)
    assert(!animalHole(s, e.id))
    if (kind === 'minion' || kind === 'santa') {
      Object.assign(e, pond)
      animalStep(s, e, 1.5)
      assert(!s.iceHoles.fen)
    }
  }
  assert(freezing(s, 'a'))
})
