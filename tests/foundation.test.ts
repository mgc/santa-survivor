import test from 'node:test'
import assert from 'node:assert/strict'
import { Prediction } from '../src/client/prediction.ts'
import { queue, finishJobs } from '../src/game/machine.ts'
import { newElf } from '../src/game/player.ts'
import { recipes } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld } from '../src/game/world.ts'
import { spawn } from '../src/game/yard.ts'
import { Frames, receive } from '../src/wire.ts'

test('rooms have independent finite stock, queues, serials and output hoppers', () => {
  const first = newWorld()
  const second = newWorld()
  first.phase = 'working'
  first.deadline = tune.duration
  first.stock.wood = 4
  first.patches.wood = 3
  queue(first, 'car', 2)
  assert.equal(first.stock.wood, 2)
  assert.equal(first.mill.queue.length, 1)
  finishJobs(first, recipes.car.duration)
  assert.equal(first.stock.wood, 0)
  assert.equal(first.mill.output.length, 1)
  assert.notEqual(first.mill.running?.id, first.mill.output[0].id)
  assert.equal(spawn.length, 6)
  assert.deepEqual(second, newWorld())
})
test('local prediction replays pending movement only, smooths five peers and forgets leavers', () => {
  const s = newWorld()
  s.phase = 'working'
  s.deadline = tune.duration
  for (let i = 0; i < 6; i++) s.players[String(i)] = newElf(i)
  const me = s.players['0'],
    other = s.players['1']
  const prediction = new Prediction(me)
  const input = { x: 1, z: 0, yaw: 0, seq: 1, round: 0 }
  prediction.sent(input)
  prediction.sent({ ...input, seq: 2 })
  me.ack = 1
  prediction.reconcile(me, s)
  assert.equal(prediction.local.vx, tune.acceleration / tune.hz)
  assert.equal(prediction.remotes.size, 5)
  assert.equal(me.x, spawn[0].x)
  me.ack = 2
  me.x = 4
  other.x += 1
  prediction.reconcile(me, s)
  assert.equal(prediction.local.vx, 0)
  assert.equal(prediction.local.x, 4)
  const [local, remote] = prediction.advance(input, 1 / 60)
  assert(local.x > me.x)
  assert(remote.x > spawn[1].x && remote.x < other.x)
  assert.equal(me.x, 4)
  assert.equal(other.x, spawn[1].x + 1)
  other.connected = false
  s.phase = 'tally'
  prediction.reconcile(me, s)
  const x = local.x
  assert.equal(prediction.advance(input, 1 / 60).length, 5)
  assert.equal(local.x, x)
})

test('wire patches reproduce exact snapshots after nested changes, nulls and roster edits', () => {
  const s = newWorld(),
    frames = new Frames()
  s.players.a = newElf(0, 'a')
  assert.equal(frames.next(s), null)
  const first = structuredClone(s)
  let view = first
  for (let i = 1; i < 200; i++) {
    s.now = i * 33
    s.players.a.x = i
    s.players.a.hand = i % 2 ? { kind: 'car', id: i, wrap: 'ribbon' } : null
    s.players.a.pack[2] = i % 3 ? null : { kind: 'saw', id: i }
    s.patches.wood = i
    s.stock.stick++
    if (i === 12) s.players.b = newElf(1, 'b')
    if (i === 20) delete s.players.b
    const delta = frames.next(s)
    view = delta ? receive(view, structuredClone(delta)) : structuredClone(s)
    assert.deepEqual(view, s)
  }
  assert.deepEqual(first.players.a, newElf(0, 'a'))
  assert.equal(first.stock.stick, 0)
})
