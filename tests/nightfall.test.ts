import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { replica } from './replica.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnEnemy, wildlife } from '../src/game/combat.ts'
import { blast, bodyRadius, shotTargets, strike } from '../src/game/damage.ts'
import { dist } from '../src/game/geometry.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld } from '../src/game/world.ts'
import { Trial, trialMap } from './simulation.ts'

// The mine and both trails have space for a second hunter on this map.
trialMap(0)

test('two extra wolves arrive only from day three, sometimes pairing on the same trail', () => {
  for (const dayCrew of [2, 3, 4, 5, 6]) {
    for (const day of [1, 2, 3, 4, 5]) {
      for (const first of [0.25, 0.75]) {
        let packs = 0
        for (let n = 0; n < 24; n++) {
          const s = newWorld()
          s.dayCrew = dayCrew
          s.day = day
          const sequence = [first, first, first, (n + 0.5) / 24]
          wildlife(s, () => sequence.shift()!)
          const wolves = s.enemies.filter((v) => v.kind === 'wolf')
          const usual =
            1 +
            Number(first >= (day >= 4 ? 0.8 : 0.4)) +
            Number(day >= 3 || dayCrew >= 4) +
            Number(dayCrew >= 5)
          assert.equal(wolves.length, usual + 2 * Number(day >= 3))
          let pairs = 0
          for (const w of wolves) {
            assert(free(w, bodyRadius('wolf'), s))
            for (const other of wolves) {
              if (w.id >= other.id || dist(w, other) > 7) continue
              assert(dist(w, other) > 3)
              assert(Math.abs(w.readyAt - other.readyAt) > 500)
              pairs++
            }
          }
          assert(pairs <= 1)
          packs += pairs
        }
        assert.equal(packs, day >= 3 ? 12 : 0)
      }
    }
  }
})

test('the same dead pack stays out of targeting and remains harvestable after the vote and a late join', () => {
  const t = new Trial()
  const { s } = t,
    at = { x: 0, z: 6 }
  t.by('a', at, 0, 6)
  const a = spawnEnemy(s, 'wolf', { x: -2, z: 6 })
  const b = spawnEnemy(s, 'bear', { x: 0, z: 6 })
  const c = spawnEnemy(s, 'wolf', { x: 2, z: 6 })
  const stream = new MotionStream()
  const remote = replica(t.game)
  const start = beforeStep(s)
  strike(s, c, 150, at, 2)
  blast(s, at)
  strike(s, b, 500, at)
  t.step()
  const diff = stream.frame(t.game, 'a', start)!
  assert.equal(diff.falls, undefined)
  const view = remote.sync()
  assert.deepEqual(
    view.corpses.map((q) => q.id),
    [a.id, b.id, c.id],
  )
  assert.deepEqual(
    view.corpses,
    s.corpses.toSorted((a, b) => a.id - b.id),
  )
  assert.deepEqual(s.enemies, [])
  assert.deepEqual(shotTargets(s, t.a, 'shotgun'), [])
  assert(free(a, bodyRadius('wolf'), s))
  t.step(45)
  assert.equal(s.flashes.length, 0)
  assert(!stream.frame(t.game, 'a', beforeStep(s))?.falls)
  const before = structuredClone(view.corpses)
  t.game.join('c', s.now)
  t.ids.push('c')
  assert.deepEqual(remote.join().corpses, before)
  t.bell()
  t.reveal()
  assert.equal(s.phase, 'snowflake')
  assert.deepEqual(remote.sync().corpses, before)
  t.unanimous()
  assert.equal(s.day, 2)
  assert.deepEqual(remote.sync().corpses, before)
  assert.deepEqual(remote.join().corpses, before)
  t.by('b', b)
  t.b.hand = { kind: 'axe', id: ++s.serial }
  t.ok('b', 'click')
  t.advance(1000)
  assert.deepEqual(s.dropped.map((d) => d.item.kind), ['bearMeat', 'bone'])
  assert.equal(s.dropped[0].item.id, b.id)
  const wolves = before.filter((body) => body.kind === 'wolf')
  assert.deepEqual(remote.sync().corpses, wolves)
  assert.deepEqual(remote.join().corpses, wolves)
  t.next()
  assert.deepEqual(remote.sync().corpses, wolves)
  assert.equal(s.dropped.length, 2)
})

test('the final night retains wildlife in the siege and records guards but never a retreating Santa', () => {
  const t = new Trial()
  for (let i = 1; i < 5; i++) t.next()
  const s = t.s
  const animal = spawnEnemy(s, 'wolf', { x: 0, z: 6 })
  strike(s, animal, 92, t.a)
  t.next()
  assert.equal(s.phase, 'siege')
  const [boss, guard] = s.enemies
  strike(s, guard, 100, t.b)
  strike(s, boss, boss.maxHp, t.a)
  t.step()
  assert.equal(s.phase, 'freedom')
  assert.deepEqual(
    s.corpses.map((c) => c.kind),
    ['wolf', 'minion'],
  )
  assert.equal(boss.hp, s.retreat)
  t.unanimous()
  assert.deepEqual(t.s.corpses, [])
})

test('harvesting during a siege does not resend guards or restore a delayed wolf fall', () => {
  const t = new Trial()
  t.siege()
  const { s } = t
  const out = new MotionStream()
  const guard = spawnEnemy(s, 'minion', { x: 1, z: 0 })
  const wolf = spawnEnemy(s, 'wolf', { x: 4, z: 6 })
  strike(s, guard, guard.hp, t.a)
  strike(s, wolf, wolf.hp, t.a)
  const before = beforeStep(s)
  const spent = s.corpses.pop()!
  const packet = out.frame(t.game, 'a', before)!
  assert.equal(packet.falls, undefined)
  new MotionStream().receive(t.game, { ...packet, falls: [spent] }, 'a')
  assert.deepEqual(
    s.corpses.map((v) => v.kind),
    ['minion'],
  )
})

test('an exceptionally long siege keeps a bounded list and only transmits each new fall', () => {
  const t = new Trial()
  t.siege()
  const s = t.s
  const out = new MotionStream(),
    incoming = new MotionStream()
  const remote = new Trial()
  remote.siege()
  const view = remote.s
  const wolf = spawnEnemy(s, 'wolf', { x: 4, z: 6 })
  strike(s, wolf, wolf.hp, t.a)
  view.corpses = structuredClone(s.corpses)
  for (let index = 0; index < tune.maxCorpses + 16; index++) {
    const before = beforeStep(s)
    const guard = spawnEnemy(s, 'minion', { x: 1, z: 0 })
    strike(s, guard, 99, t.a)
    s.enemies.pop()
    s.flashes = []
    const patch = out.frame(t.game, 'a', before)!
    assert.equal(patch.falls?.length, 1)
    incoming.receive(remote.game, structuredClone(patch), 'a')
  }
  assert.equal(view.corpses.length, tune.maxCorpses)
  assert.equal(view.corpses[0].id, wolf.id)
  assert.deepEqual(view.corpses, s.corpses)
})
