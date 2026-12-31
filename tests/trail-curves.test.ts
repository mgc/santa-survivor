import assert from 'node:assert/strict'
import test from 'node:test'
import { bearing, diff, dist, type Vec } from '../src/game/geometry.ts'
import { onIce } from '../src/game/ice.ts'
import { free } from '../src/game/movement.ts'
import { trailDistance, valley } from '../src/game/terrain.ts'
import { alongTrail, length } from '../src/game/valley.ts'
import { selectValley } from '../src/game/yard.ts'

const turn = (a: Vec, b: Vec, c: Vec) =>
  (Math.abs(diff(bearing(a, b), bearing(b, c))) * 180) / Math.PI
const example = 3871873900

test('the west gate eases onto a woodland trail without a sudden change of direction', (t) => {
  t.after(() => selectValley())
  selectValley(example)
  const v = valley!
  const path = v.routes.west
  assert.equal(path[0], v.nodes.west)
  assert(v.links.some((l) => l.from === 'west' && l.path === path))
  assert.equal(path[1].z, v.nodes.west.z)
  assert(dist(path[0], path[1]) > 1.5)
  // This exit formerly changed direction 55 degrees at a single point.
  for (let i = 1; i < path.length - 1; i++) assert(turn(path[i - 1], path[i], path[i + 1]) < 16)
})

test('individual turns and through trails stay smooth over real walking distances', (t) => {
  t.after(() => selectValley())
  // Include near-reversals, close approaches to the pond and steep bank entries.
  for (const seed of [
    0,
    7,
    12,
    28,
    64,
    104,
    114,
    171,
    200,
    318,
    322,
    349,
    384,
    467,
    479,
    559,
    735,
    778,
    878,
    958,
    example,
  ]) {
    selectValley(seed)
    const { links, nodes, river, routes } = valley!
    const hint = 'seed ' + seed
    for (const road of links) {
      const path = road.path
      assert(Object.values(routes).includes(path))
      assert.equal(road.length, length(path))
      for (let i = 1; i < path.length - 1; i++) {
        assert(turn(path[i - 1], path[i], path[i + 1]) < 18, hint)
        if (path[i] === river.bridge) {
          for (const p of [path[i - 1], path[i + 1]]) {
            assert.equal(p.z, river.bridge.z)
            assert(dist(p, river.bridge) > river.bridge.w)
          }
        }
      }
      for (let d = 0; d < road.length; d += 0.5) {
        const p = alongTrail(path, d)
        assert(free(p, 1.35) && !onIce(p.x, p.z), hint)
        assert(trailDistance(p.x, p.z) < 1e-5, hint)
        if (d >= 2 && road.length - d >= 2)
          assert(turn(alongTrail(path, d - 2), p, alongTrail(path, d + 2)) < 60, hint)
      }
    }
    for (const p of Object.values(nodes)) {
      if (!p) continue
      const legs = links.filter((l) => l.path[0] === p || l.path.at(-1) === p)
      if (legs.length !== 2) continue
      for (const d of [1, 2]) {
        const [a, b] = legs.map((l) => alongTrail(l.path, l.path[0] === p ? d : l.length - d))
        assert(turn(a, p, b) < 28, hint)
      }
    }
  }
})
