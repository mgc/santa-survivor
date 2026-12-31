import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, Battle } from '../src/game/combat.ts'
import { dist } from '../src/game/geometry.ts'
import { free } from '../src/game/movement.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { openFlank, valley } from '../src/game/terrain.ts'
import { openGates } from '../src/game/trail-network.ts'
import { newWorld } from '../src/game/world.ts'
import { inSquare, lane, laterSpawn, selectValley } from '../src/game/yard.ts'

test('Santa crosses the selected open gate and the two guards use other entrances', (t) => {
  t.after(() => selectValley())
  const visited = new Set()
  const closures = new Set()
  for (let seed = 0; seed < 12; seed++) {
    selectValley(seed)
    const v = valley!
    const gates = openGates(v)
    closures.add(v.frame.closed)
    assert.equal(gates.length, v.frame.closed ? 3 : 4)
    assert(!gates.some((g) => g === v.frame.closed))
    for (const side of ['east', 'west'] as const) assert(gates.includes(openFlank(side)))
    const at = (g: (typeof gates)[number]) =>
      g === 'lane' ? { x: lane.x, z: -14.25 } : v.nodes[g]!
    for (const [index, gate] of gates.entries()) {
      const s = newWorld()
      Object.assign(s, { phase: 'siege', dayCrew: 2, started: 10000, now: 10000, mapSeed: seed })
      const p = (s.players.a = newElf(0, 'a'))
      Object.assign(p, laterSpawn[0], { connected: true })
      arrive(s, () => (index + 0.5) / gates.length)
      const [santa, a, b] = s.enemies
      assert.equal(santa.kind, 'santa')
      assert(!inSquare(santa) && free(santa, 0.94, s))
      assert(Math.abs(dist(santa, at(gate)) - 4.35) < 0.01)
      for (const guard of [a, b]) assert(gates.some((g) => g !== gate && dist(guard, at(g)) < 0.1))
      assert(dist(a, b) > 10)
      const fight = new Battle()
      fight.waveAt = Infinity
      for (let k = 0; k < 6 * tune.hz && !inSquare(santa); k++) {
        s.now += 1000 / tune.hz
        fight.update(s)
      }
      assert(
        inSquare(santa) && dist(santa, at(gate)) < 1.6,
        'failed to enter at ' + gate + ' on ' + seed,
      )
      visited.add(gate)
    }
  }
  assert.deepEqual(visited, new Set(['west', 'east', 'south', 'lane']))
  assert.deepEqual(closures, new Set(['west', 'east', 'south', undefined]))
})

test('the Classic siege still enters via the north lane and does not consume a gate roll', () => {
  selectValley()
  const s = newWorld()
  arrive(s, () => assert.fail('Classic entrance should be fixed'))
  assert.equal(s.enemies[0].x, lane.x)
  assert.equal(s.enemies[0].z, -18.6)
})
