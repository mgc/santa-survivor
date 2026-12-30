import assert from 'node:assert/strict'
import test from 'node:test'
import { Projection } from '../src/coop/state.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt, strike } from '../src/game/damage.ts'
import { requestHorse, settleHorse } from '../src/game/horse.ts'
import { tune } from '../src/game/rules.ts'
import { impact } from '../src/game/slap.ts'
import { emptyStats } from '../src/game/stats.ts'
import { tree, wood } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

test('count fresh resources once, keep deliveries across dawn and clear the ledger on replay', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', wood)
  t.ok('a', 'e')
  t.ok('a', 'e')
  assert.equal(s.stats.a.resources, 2)
  assert.equal(s.stats.a.wood, 0)
  t.by('a', { x: -13, z: 11 }, 0, 0)
  t.ok('a', 'x')
  t.advance(tune.flight)
  t.by('b', s.dropped[0], 0, 0)
  t.ok('b', 'e')
  assert.equal(b.hand?.kind, 'bundle')
  assert.equal(s.stats.b.resources, 0)
  a.hand = { kind: 'train', wrap: 'basic', id: ++s.serial }
  t.by('a', tree)
  t.ok('a', 'e')
  assert.equal(s.stats.a.presents, 1)
  t.next()
  assert.deepEqual(s.stats.a, { ...emptyStats(0), resources: 2, presents: 1 })
  assert.deepEqual(s.stats.b, emptyStats(1))
  hurt(s, a, 100)
  hurt(s, b, 100)
  t.step()
  assert.equal(s.phase, 'defeat')
  t.unanimous()
  assert.deepEqual(t.s.stats, {})
  t.unanimous()
  assert.deepEqual(t.s.stats, { a: emptyStats(0), b: emptyStats(1) })
})

test('a spent seat keeps its own stats even if its colour is taken by a new elf', () => {
  const t = new Trial()
  const { s } = t
  t.by('a', wood)
  t.ok('a', 'e')
  t.game.leave('a', s.now)
  const replacement = t.game.join('guest')
  assert.equal(replacement.i, 0)
  assert.deepEqual(s.stats.guest, emptyStats(0))
  assert.equal(s.stats.a.resources, 1)
})

test('slaps count at contact, including teammates and the first hit on an unlit barrel', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', { x: 0, z: 0 }, 0, 1.3)
  t.by('b', { x: 0, z: 0 }, 0, 0)
  t.ok('a', 'f')
  assert.equal(s.stats.a.slaps, 0)
  b.x = 4
  t.advance(tune.cooldown)
  assert.equal(s.stats.a.slaps, 0)
  b.x = 0
  t.ok('a', 'f')
  t.advance(tune.windup)
  assert.equal(s.stats.a.slaps, 1)
  assert.equal(s.stats.b.slaps, 0)
  const barrel = s.barrels[0]
  t.by('a', barrel)
  impact(a, barrel.id, s)
  impact(a, barrel.id, s)
  assert.equal(s.stats.a.slaps, 2)
})

test('horse rides count accepted mounts in either seat, including remounts but not seat changes', () => {
  const t = new Trial(3)
  t.next()
  t.next()
  const { a, b, s } = t
  const h = s.horse!
  t.by('a', h.motion)
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['berry'] }
  t.ok('a', 'e')
  assert.equal(s.stats.a.horseRides, 0)
  t.ok('a', 'e')
  t.by('b', h.motion, 0, -1.8)
  requestHorse(s, b, 'ride', false)
  assert.equal(s.stats.b.horseRides, 0)
  settleHorse(s)
  t.by('c', h.motion, -1.8, 0)
  requestHorse(s, s.players.c, 'ride', true)
  assert.equal(s.stats.c.horseRides, 0)
  t.ok('a', 'e')
  assert.equal(b.horse, 'front')
  assert.equal(s.stats.b.horseRides, 1)
  t.advance(tune.knockTime)
  t.by('a', h.motion)
  t.ok('a', 'e')
  assert.equal(s.stats.a.horseRides, 2)
})

test('only actual enemy HP lost counts, including mittens, delayed shots and the Santa floor', () => {
  const t = new Trial()
  const { a, b, s } = t
  const wolf = spawnEnemy(s, 'wolf', { x: 8, z: 8 })
  t.by('a', wolf, 0, 1.1)
  impact(a, wolf.id, s)
  assert(wolf.hp < wolf.maxHp)
  assert.equal(s.stats.a.damage, wolf.maxHp - wolf.hp)
  strike(s, wolf, 5, a, 0, true)
  const before = wolf.hp
  const arrow = { x: a.x, z: a.z, owner: b.id }
  strike(s, wolf, 999, arrow)
  strike(s, wolf, 999, arrow)
  assert.equal(s.stats.b.damage, before)
  assert.equal(s.stats.a.damage + s.stats.b.damage, wolf.maxHp - 5)
  assert.equal(s.stats.a.slaps, 1)
  assert.equal(s.stats.b.slaps, 0)
  const santa = spawnEnemy(s, 'santa', { x: 9, z: 8 })
  s.retreat = santa.hp - 7
  strike(s, santa, 999, b)
  assert.equal(s.stats.b.damage, before + 7)
  hurt(s, a, 5, b)
  assert.equal(s.stats.b.damage, before + 7)
})

test('one near death per knockout, one rescue per completed hold, then another after healing', () => {
  const t = new Trial()
  const { a, b, s } = t
  t.by('a', { x: 10, z: 7 }, 0, 0)
  t.by('b', a, -1, 0)
  hurt(s, b, 99)
  assert.equal(s.stats.b.nearDeaths, 0)
  hurt(s, b, 2)
  hurt(s, b, 2)
  t.ok('a', 'e')
  t.advance(tune.reviveHold + 5)
  assert.equal(s.stats.a.rescues, 0)
  t.holdE('a')
  assert.equal(s.stats.a.rescues, 1)
  assert.equal(s.stats.b.nearDeaths, 1)
  t.advance(2001)
  hurt(s, b, 50)
  assert.equal(s.stats.b.nearDeaths, 2)
})

test('ride tracks the path of both seats, excludes the pusher and settles only at dismount or bell', () => {
  const t = new Trial(3)
  const { s } = t
  s.sleds.push({
    id: ++s.serial,
    x: 0,
    z: 7,
    yaw: 0,
    vx: 0,
    vz: 0,
    pusher: '',
    riders: [],
    cargo: [],
  })
  const sled = s.sleds[0]
  for (const id of ['a', 'b', 'c']) {
    // The driver grabs the handles from a distance. Alignment adds no metres.
    t.by(id, sled, 0, id === 'c' ? 2 : 1.45)
    t.ok(id, id === 'c' ? 'push' : 'ride')
  }
  assert.notEqual(sled.z, 7)
  // Simulate the driver's poses on a different worker.
  t.game.localSeat = 'a'
  const projection = new Projection()
  projection.remember(t.game)
  sled.x += 3
  t.step()
  sled.z += 4
  t.step()
  assert.equal(projection.changes(t.game).length, 0)
  t.ok('a', 'ride')
  assert.equal(s.stats.a.ride, 7)
  assert.equal(s.stats.b.ride, 0)
  t.by('a', sled, 0, 1.45)
  t.ok('a', 'ride')
  sled.z += 1.55
  t.step()
  t.bell()
  assert.equal(s.stats.a.ride, 7)
  assert.equal(s.stats.b.ride, 8.6)
  assert.equal(s.stats.c.ride, 0)
})
