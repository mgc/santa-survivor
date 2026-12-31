import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { bearing, dist } from '../src/game/geometry.ts'
import { onIce } from '../src/game/ice.ts'
import { target } from '../src/game/interaction.ts'
import { free } from '../src/game/movement.ts'
import { stockYard } from '../src/game/planner.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { trailDistance, valley } from '../src/game/terrain.ts'
import { entrances, openGates } from '../src/game/trail-network.ts'
import { newWorld } from '../src/game/world.ts'
import { forest, patches, selectValley, spawn, stands } from '../src/game/yard.ts'

afterEach(() => selectValley(0))

const supplies = new Set([
  'fallen0',
  'stick0',
  'stick1',
  'stick5',
  'stone0',
  'stone1',
  'stone5',
  'berry0',
  'berry1',
])

test('moving supplies preserves the yard, site IDs and opening stock for every crew size', () => {
  function record(seed: number) {
    selectValley(seed)
    return {
      yard: patches.filter((q) => q.starter),
      stock: spawn.map((_, i) => {
        const s = newWorld()
        stockYard(s, i + 1)
        // Cone IDs follow the selected trees and vary with the seed.
        return Object.fromEntries(
          Object.entries(s.patches).filter(([id]) => !id.startsWith('cone-')),
        )
      }),
    }
  }
  const baseline = record(2)
  for (const seed of [0, 1, 3871873900, 2888529120, 0xffff_ffff]) {
    assert.deepEqual(record(seed), baseline)
  }
})

test('cone locations follow the seed and one small spruce in ten bears a single cone', () => {
  function survey(seed: number) {
    selectValley(seed)
    const eligible = forest.filter((q) => stands.get(q.id)?.model === 'BlueSpruce')
    const cones = patches.filter((q) => q.item === 'cone')
    assert.equal(cones.length, Math.round(eligible.length / 10))
    assert.equal(new Set(cones.map((q) => q.trunk!.id)).size, cones.length)
    for (const q of cones) {
      assert.equal(q.capacity, 1)
      assert.equal(stands.get(q.trunk!.id)?.model, 'BlueSpruce')
      assert(free(q, tune.radius))
    }
    return cones
  }
  const first = survey(1)
  for (const seed of [0, 2, 3, 4, 5, 6, 7, 8, 0xffff_ffff]) assert.notDeepEqual(survey(seed), first)
  assert.deepEqual(survey(1), first)
})

test('each open exit can offer axe materials or a longer search, with clear pickup spots', () => {
  const stocked = new Set<string>()
  const empty = new Set<string>()
  const locations = new Map(Array.from(supplies, (id) => [id, new Set<string>()]))
  let remoteStone = 0
  const samples = 96
  for (let seed = 0; seed < samples; seed++) {
    selectValley(seed)
    const v = valley
    const gates = openGates(v)
    const closed = v.frame.closed && entrances[v.frame.closed]
    const sites = patches.filter((q) => supplies.has(q.id))
    assert.equal(sites.length, supplies.size)
    for (const gate of gates) {
      const near = sites.filter((q) => dist(q, entrances[gate]) < 12)
      if (near.some((q) => q.item === 'stick') && near.some((q) => q.item === 'stone'))
        stocked.add(gate)
      if (!near.length) empty.add(gate)
    }
    const s = newWorld()
    const p = newElf(0)
    s.mapSeed = seed
    s.phase = 'working'
    s.deadline = tune.duration
    s.players[p.id] = p
    stockYard(s, 1)
    for (const q of sites) {
      const label = `seed ${seed}, ${q.id}`
      locations.get(q.id)!.add(`${q.x.toFixed(1)},${q.z.toFixed(1)}`)
      if (q.id === 'stone5' && gates.every((gate) => dist(q, entrances[gate]) > 16)) remoteStone++
      assert(!closed || dist(q, closed) > 14, label)
      assert(!onIce(q.x, q.z), label)
      assert(trailDistance(q.x, q.z) >= 2.2, label)
      let accessible = false
      for (let i = 0; i < 16; i++) {
        const angle = (i * Math.PI) / 8
        p.x = q.x + Math.cos(angle) * 1.65
        p.z = q.z + Math.sin(angle) * 1.65
        if (!free(p, tune.radius, s) || onIce(p.x, p.z)) continue
        p.yaw = bearing(p, q)
        const use = target(p, s)
        if (use?.patch?.id === q.id && !use.blocked) {
          accessible = true
          break
        }
      }
      assert(accessible, label)
    }
  }
  assert.deepEqual(stocked, new Set(Object.keys(entrances)))
  assert.deepEqual(empty, stocked)
  assert(remoteStone > samples / 2)
  for (const [id, seen] of locations) assert(seen.size > samples * 0.85, id)
})
