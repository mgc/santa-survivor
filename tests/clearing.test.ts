import test from 'node:test'
import assert from 'node:assert/strict'
import { guidance } from '../src/client/guide.ts'
import { spawnEnemy, squareThreats } from '../src/game/combat.ts'
import { perched } from '../src/game/crows.ts'
import { strike } from '../src/game/damage.ts'
import { target } from '../src/game/interaction.ts'
import { bedStep } from '../src/game/interior.ts'
import { stage } from '../src/game/orders.ts'
import { tune } from '../src/game/rules.ts'
import { live } from '../src/game/world.ts'
import { bench, inSquare, mill, tree, wrap } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

test('the square ends at the gates and ignores defeated enemies and distant roosts', () => {
  for (const [x, z] of [
    [23, 0],
    [-23, 0],
    [-6.5, -14.25],
    [0, 26.8],
  ]) {
    assert(inSquare({ x, z }))
    assert(!inSquare({ x: x * 1.001, z: z * 1.001 }))
  }
  const t = new Trial()
  const { s } = t
  spawnEnemy(s, 'wolf', { x: 0, z: 6 }).hp = 0
  spawnEnemy(s, 'bear', { x: -35, z: -36 })
  s.crows = [perched(0)]
  assert.deepEqual(squareThreats(s), [])
  t.bell()
  assert.equal(s.phase, 'tally')
})

test('the bed cannot skip a threat, including a request that races a wolf at the gate', () => {
  const t = new Trial()
  const { a, s } = t
  t.by('b', bedStep(1), 0, 0)
  t.ok('b', 'e')
  t.by('a', bedStep(0), 0, 0)
  const wolf = spawnEnemy(s, 'wolf', { x: 22, z: 1 })
  assert.equal(target(a, s)?.blocked, 'Clear the square first')
  assert.equal(t.send('a', 'e'), 'Clear the square first')
  s.bedtime = true
  t.advance(250)
  assert.equal(s.phase, 'working')
  assert(!s.bedtime)
  wolf.x = 24
  assert(!target(a, s)?.blocked)
  t.ok('a', 'e')
  assert.equal(s.phase, 'tally')
  assert(s.bedtime)
})

test('the bell freezes production and deliveries while combat, movement and rescues stay live', () => {
  const t = new Trial()
  const { a, b, s } = t
  s.stock.wood = 4
  s.stock.stick = 2
  s.stock.stone = 1
  s.now = s.deadline - 2000
  s.dusk = true
  t.by('a', mill)
  t.ok('a', 'queue', { choice: 'car' })
  t.by('b', wrap)
  b.hand = { id: ++s.serial, kind: 'car' }
  t.ok('b', 'wrap', { choice: 'basic' })
  t.by('b', tree)
  const gift = { id: ++s.serial, kind: 'car', wrap: 'basic' } as const
  b.hand = gift
  const millTime = s.mill.running!.finish - s.deadline
  const foldTime = s.fold!.finish - s.deadline
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 8 })
  wolf.stunUntil = s.now + 60000
  wolf.hp = 10
  const bear = spawnEnemy(s, 'bear', { x: 12, z: 10 })
  bear.stunUntil = s.now + 60000
  const { round } = s
  t.bell()
  assert(live(s))
  assert.equal(s.round, round)
  assert.equal(s.phase, 'clearing')
  assert.equal(guidance(s, a, [b], undefined, true)?.icon, 'threat')
  assert.equal(target(a, s)?.blocked, 'The mill is closed')
  assert.equal(target(b, s)?.blocked, 'Collection is closed')
  assert.equal(t.send('a', 'queue', { choice: 'car' }), 'Collection is closed')
  assert.equal(stage(s, gift), false)
  t.by('a', wrap)
  assert.equal(target(a, s)?.blocked, 'Wrapping is closed')
  t.advance(20_000)
  assert.equal(s.tally, null)
  assert.equal(s.made, 0)
  assert.equal(s.fold?.toy.wrap, undefined)
  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'axe' })
  assert.equal(a.hand?.kind, 'axe')
  t.by('b', a, 1, 0)
  b.hp = 0
  t.holdE('a')
  assert.equal(b.hp, 50)
  const z = a.z
  t.game.input('a', { round, seq: ++t.sequence, yaw: 0, x: 0, z: 1 }, s.now)
  t.step(4)
  assert(a.z > z)
  t.by('a', wolf, 0, 1.5)
  t.ok('a', 'click')
  t.advance(300)
  assert.equal(wolf.hp, 0)
  assert.equal(s.phase, 'clearing')
  assert.equal(squareThreats(s).length, 1)
  s.bedtime = true // A stale request arrived from a guest.
  bear.x = 24
  t.advance(10)
  assert.equal(s.phase, 'tally')
  assert(!s.bedtime)
  assert.equal(s.deadline - s.now, tune.tally)
  assert.equal(s.score, 1)
  assert.equal(s.parked.length, 0)
  t.reveal()
  t.unanimous()
  assert.equal(s.day, 2)
  assert.equal(s.mill.running!.finish - s.now, millTime)
  assert.equal(s.fold!.finish - s.now, foldTime)
  t.advance(millTime)
  assert.equal(s.made, 1)
})

test('a crew wiped out defending the square loses before the shipment is scored', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { a, s } = t
  a.hp = 1
  s.made = 6
  s.score = s.bank = 10
  const wolf = spawnEnemy(s, 'wolf', { x: a.x, z: a.z - 1.5 }, 0)
  t.bell()
  t.step()
  assert(wolf.attackAt > s.now)
  t.game.step(wolf.attackAt)
  assert.equal(s.phase, 'defeat')
  assert.equal(s.defeated![0].hp, 0)
  assert.equal(s.tally, null)
  assert.equal(s.bank, 10)
  assert.equal(s.score, 10)
})

test('a lured crow can delay collection until it flies out again', () => {
  const t = new Trial()
  const { s } = t
  s.crows = [{ ...perched(0), mode: 'circle', orbit: { x: 0, z: 6, player: 'a' } }]
  t.bell()
  assert.equal(s.phase, 'clearing')
  assert.equal(squareThreats(s)[0].kind, 'crow')
  t.step(100)
  assert.equal(s.phase, 'tally')
})

test('replicas preserve unscored parcels and settle the final shipment once after the fight', () => {
  for (const complete of [true, false]) {
    const t = new Trial()
    const { a, s } = t
    s.day = 5
    s.orders = [{ day: 5, kind: 'robot', qty: complete ? 1 : 2, done: 0 }]
    s.made = 1
    const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 8 })
    const peers = replica(t.game)
    assert(stage(s, { kind: 'robot', id: ++s.serial, wrap: 'ribbon' }))
    t.bell()
    for (const view of [s, peers.sync(), peers.join()]) {
      assert.equal(view.phase, 'clearing')
      assert.equal(view.parked.length, 1)
      assert.equal(view.delivered, 1)
      assert.equal(view.orders[0].done, 1)
      assert.equal(view.score, 0)
    }
    strike(s, wolf, wolf.hp, a)
    t.advance(1)
    for (const view of [s, peers.sync(), peers.join()]) {
      assert.equal(view.phase, 'tally')
      assert.equal(view.tally?.earned, 3)
      assert.equal(view.deadline - view.started, tune.lastTally)
      assert.equal(view.score, 3)
      assert.equal(view.delivered, 1)
    }
    t.reveal()
    assert.equal(s.phase, complete ? 'vacation' : 'siege')
    assert.equal(s.score, 3)
  }
})
