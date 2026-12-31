import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { guidance } from '../src/client/guide.ts'
import { offset, presentCapacity, presentSlots, station } from '../src/game/cannon-body.ts'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import { onIce } from '../src/game/ice.ts'
import { target } from '../src/game/interaction.ts'
import { goods, toysOutsideMill, unmade } from '../src/game/orders.ts'
import type { Action } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { snowCover, snowDepth } from '../src/game/snowpack.ts'
import { trailDistance } from '../src/game/terrain.ts'
import { chest, inSquare, patches, selectValley } from '../src/game/yard.ts'
import { replica } from './replica.ts'

afterEach(() => selectValley(0))

function morning(seed: number, pair = false) {
  const game = new Shift(1234, seed)
  game.join('a', 10000)
  let seq = 0
  function press(id: string, key: Action['key']) {
    const s = game.s
    const action = { key, round: s.round, seq: ++seq, yaw: s.players[id].yaw }
    assert.equal(game.press(id, action, s.now), undefined)
  }
  assert.deepEqual(game.s.presents, {})
  if (pair) {
    game.join('b')
    press('a', 'ready')
    press('b', 'ready')
  } else press('a', 'solo')
  const s = game.s
  const [box] = Object.values(s.presents)
  return { game, s, box, press }
}

test('A hidden box is optional, unmarked and can be emptied by one elf without learning the design', () => {
  assert.equal(morning(0).box, undefined)
  const seed = Array.from({ length: 64 }, (_, i) => i).find((i) => morning(i).box)
  assert(seed !== undefined)
  const { game, s, box, press } = morning(seed)
  assert(box?.unmarked)
  assert(!s.owned.includes('bigPresent'))
  assert.equal(box.toys.length, presentCapacity)
  assert(box.toys.every((toy) => !toy.wrap && !toy.bow))
  assert.deepEqual(new Set(box.toys.map((toy) => toy.kind)), new Set(['car', 'train']))
  const ids = box.toys.map((toy) => toy.id)
  const serials = [...ids, box.id, s.bedsideRecorder, ...s.barrels.map((b) => b.id)]
  assert.equal(new Set(serials).size, serials.length)
  assert.equal(s.made, 0)
  assert.equal(s.delivered, 0)
  assert.equal(goods(s).length, 0)
  assert.equal(unmade(s).car, s.orders[0].qty)
  const p = s.players.a
  assert.notEqual(guidance(s, p, [], undefined, true)?.icon, 'bigPresent')
  const doc = replica(game)
  const foot = station(box.motion, 1)
  Object.assign(p, foot, { yaw: bearing(foot, box.motion) })
  press('a', 'snatch')
  assert.equal(p.hand?.id, ids.at(-1))
  assert.equal(doc.sync().presents[box.id].toys.length, presentCapacity - 1)
  press('a', 'e')
  assert.equal(p.hand, null)
  assert.deepEqual(doc.sync().presents[box.id].toys, box.toys)
  for (const id of [...ids].reverse()) {
    Object.assign(p, foot, { yaw: bearing(foot, box.motion) })
    press('a', 'snatch')
    assert.equal(s.players.a.hand?.id, id)
    Object.assign(p, { x: chest.x, z: chest.z + 1.65, yaw: 0 })
    press('a', 'store')
    doc.sync()
    const saved = doc.join()
    assert.deepEqual(
      toysOutsideMill(saved)
        .map((toy) => toy.id)
        .sort(),
      [...ids].sort(),
    )
  }
  game.advance(s.deadline)
  game.advance(s.deadline)
  press('a', 'ready')
  assert.equal(s.day, 2)
  assert.equal(Object.keys(s.presents).length, 1)
  assert.equal(s.presents[box.id].toys.length, 0)
  assert.deepEqual(morning(seed, true).box.parked, box.parked)
})

test('Occasional finds leave room to approach, lift and haul back to the trail', () => {
  let finds = 0
  for (let seed = 0; seed < 48; seed++) {
    const { s, game, box, press } = morning(seed, true)
    if (!box) continue
    finds++
    assert.equal(Object.keys(s.presents).length, 1)
    const at = box.parked
    const gap = trailDistance(at.x, at.z)
    assert(!inSquare(at) && gap >= 4 && gap <= 8)
    assert(patches.every((p) => dist(at, p) >= 3.5))
    assert(snowDepth(at.x, at.z, snowCover(s)) <= 0.65)
    for (const q of [at, offset(at, 0, 1.5), offset(at, 0, -1.5)]) assert(!onIce(q.x, q.z))
    for (const [i, id] of ['a', 'b'].entries()) {
      const foot = station(at, presentSlots[i])
      assert(!onIce(foot.x, foot.z))
      const p = s.players[id]
      Object.assign(p, foot, { yaw: bearing(foot, at) })
      assert.equal(target(p, s)?.present?.slot, presentSlots[i])
      press(id, 'e')
    }
    for (let i = 0; i < 110; i++) {
      const now = s.now + 1000 / tune.hz
      for (const id of ['a', 'b'])
        game.input(id, { round: s.round, seq: i + 10, ...forward(at.yaw), yaw: at.yaw }, now)
      game.step(now)
    }
    assert(box.liftedAt !== null && !box.motion.blocked)
    assert(dist(at, box.motion) > 1)
    assert(trailDistance(box.motion.x, box.motion.z) < gap)
  }
  assert(finds >= 6 && finds <= 20)
})
