import test from 'node:test'
import assert from 'node:assert/strict'
import { Prediction } from '../src/client/prediction.ts'
import { finishJob, newMachine, shortage, takeOutput, unload } from '../src/game/machine.ts'
import { newElf } from '../src/game/player.ts'
import { roadster, type Recipe } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld } from '../src/game/world.ts'
import { bays, spawn } from '../src/game/yard.ts'

test('rounds own their inventories, machines and replenishment clocks', () => {
  const first = newWorld()
  const second = newWorld()
  first.players.a = newElf(0)
  first.players.a.bag.push('wood', 'berry')
  first.patches.wood.push(6800)
  unload(first.machines.mill, roadster, first.players.a.bag, 100)
  assert.deepEqual(first.players.a.bag, [])
  assert.deepEqual(first.machines.mill.stock, { wood: 1, berry: 1 })
  assert.deepEqual(second, newWorld())
  assert.equal(spawn.length, 2)
  assert.equal(bays.length, tune.quota)
})

test('two machines can consume different named ingredients and share one toy id sequence', () => {
  // A test recipe exercises the machine without adding content to the yard.
  const recipe: Recipe = { inputs: { berry: 2 }, duration: 3000, output: 'car' }
  const mill = newMachine()
  const other = newMachine()
  const clock = { now: 500, total: 0 }
  unload(mill, roadster, ['wood', 'wood', 'berry'], clock.now)
  unload(other, recipe, ['wood', 'berry'], clock.now)
  assert.equal(shortage(other, recipe, 'berry'), 1)
  assert.equal(other.finish, 0)
  unload(other, recipe, ['berry'], clock.now)
  assert.deepEqual(other.stock, { wood: 1, berry: 0 })
  assert.equal(other.finish, 3500)
  assert.equal(mill.finish, 12500)
  clock.now = 3500
  finishJob(mill, roadster, clock)
  finishJob(other, recipe, clock)
  assert.equal(mill.output, null)
  const toy = other.output
  assert.deepEqual(toy, { kind: 'car', id: 1 })
  clock.now = 12500
  finishJob(mill, roadster, clock)
  finishJob(other, recipe, clock)
  assert.equal(clock.total, 2)
  assert.equal(takeOutput(other, recipe, clock.now), toy)
  assert.equal(takeOutput(other, recipe, clock.now), null)
  assert.deepEqual(takeOutput(mill, roadster, clock.now), { kind: 'car', id: 2 })
})

test('player prediction replays only unacknowledged input and never moves a server pose', () => {
  const me = newElf(0)
  const other = newElf(1)
  const prediction = new Prediction(me)
  const input = { x: 1, z: 0, yaw: 0, seq: 1, round: 1 }
  prediction.sent(input)
  prediction.sent({ ...input, seq: 2 })
  me.ack = 1
  prediction.reconcile(me, other, true)
  const speed = tune.acceleration / tune.hz
  assert.equal(prediction.local.vx, speed)
  assert(Math.abs(prediction.local.x - (speed / tune.hz) * 0.28) < 1e-10)
  assert.equal(me.x, spawn[0].x)
  me.ack = 2
  me.x = 4
  other.x += 1
  prediction.reconcile(me, other, true)
  assert.equal(prediction.local.vx, 0)
  assert.equal(prediction.local.x, 4)
  const [local, remote] = prediction.advance(input, true, 1 / 60)
  assert(local.x > me.x)
  assert(remote.x > spawn[1].x && remote.x < other.x)
  assert.equal(me.x, 4)
  assert.equal(other.x, spawn[1].x + 1)
  prediction.reconcile(me, undefined, false)
  const x = local.x
  assert.equal(prediction.advance(input, false, 1 / 60).length, 1)
  assert.equal(local.x, x)
})
