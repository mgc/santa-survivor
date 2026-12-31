import assert from 'node:assert/strict'
import test from 'node:test'
import type { Vec } from '../src/game/geometry.ts'
import { frameForSeed } from '../src/game/map-frame.ts'
import { generateValley } from '../src/game/valley.ts'

test('every gate layout fits with the square at each extreme of the map', () => {
  // Sample the four extreme offsets for each gate layout. A failed trail
  // search must keep that original frame on its next placement attempt.
  const seen = new Set<string>()
  for (let seed = 0; seed < 10000 && seen.size < 16; seed++) {
    const frame = frameForSeed(seed)
    const { x, z, left, right, north, south, closed } = frame
    const ends = closed === 'south' ? [-36, -20] : [-23, -13]
    if (Math.abs(x) !== 17 || !ends.includes(z)) continue
    const key = [x, z, closed].join()
    if (seen.has(key)) continue
    seen.add(key)
    const v = generateValley(seed)
    const hint = 'seed ' + seed
    assert.deepEqual(v.frame, frame, hint)
    const margin = (p: Vec) => Math.min(p.x - left, right - p.x, p.z - north, south - p.z)
    // Include both the marked shore and the far bank's rune stones.
    const { holly, fen, grove, split, timber, meadow } = v.nodes
    for (const p of [holly, fen, grove, split, timber, v.pond]) assert(margin(p) >= 13, hint)
    for (const p of v.pools) assert(margin(p) > p.rx + 2, hint)
    for (const link of v.links) for (const p of link.path) assert(margin(p) > 4, hint)
    const { bridge, creek } = v.river
    for (const dir of [-1, 1])
      assert(margin({ x: bridge.x, z: bridge.z + dir * creek.d }) > 4, hint)
    if (closed === 'south') assert(!meadow && !v.south, hint)
    else {
      assert(meadow && v.south, hint)
      assert(meadow.z > south - 13 && meadow.z > v.south.z + 7, hint)
    }
  }
  assert.equal(seen.size, 16)
})
