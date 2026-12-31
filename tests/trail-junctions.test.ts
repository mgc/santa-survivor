import assert from 'node:assert/strict'
import test from 'node:test'
import { bearing, diff, dist } from '../src/game/geometry.ts'
import { alongTrail, generateValley } from '../src/game/valley.ts'

const example = 3871873900

test('the junction above the square stays open without losing the Redwoods crossing', () => {
  const v = generateValley(example)
  const arms = v.links.filter((l) => l.from === 'fork' || l.to === 'fork')
  // Five trails used to converge here, two running alongside each
  // other for almost twenty metres beyond the clearing.
  assert(arms.length <= 3)
  assert(v.loops >= 2)
  assert(
    v.links.some((l) => l.from === 'grove' && l.to === 'fen' && l.path.includes(v.river.bridge)),
  )
  const headings = arms.map((l) =>
    bearing(v.nodes.fork, alongTrail(l.path, l.from === 'fork' ? 7.5 : l.length - 7.5)),
  )
  for (let i = 1; i < headings.length; i++)
    for (let j = 0; j < i; j++) assert(Math.abs(diff(headings[i], headings[j])) > Math.PI / 3)
})

test('signs point to distinct branches and trails separate outside the clearing', () => {
  // Include long parallel stretches and near-overlapping departures.
  for (const seed of [16, 94, 132, 191, 231, 616, 709, 1024, 1207, 1348, 1454, 1748, example]) {
    const { nodes, links } = generateValley(seed)
    const hint = 'seed ' + seed
    for (const [name, node] of Object.entries(nodes)) {
      if (!node) continue
      const arms = links.filter((l) => l.from === name || l.to === name)
      if (arms.length < 3) continue
      assert(arms.length <= 3, hint)
      const headings = arms.map((l) =>
        bearing(node, alongTrail(l.path, l.from === name ? 7.5 : l.length - 7.5)),
      )
      for (let i = 1; i < headings.length; i++)
        for (let j = 0; j < i; j++)
          assert(Math.abs(diff(headings[i], headings[j])) > (40 * Math.PI) / 180, hint)
    }

    // Measure at walking distances independently of the number of
    // vertices used to draw each curve.
    const samples = links.map((l) =>
      Array.from({ length: Math.floor(l.length) + 1 }, (_, d) => alongTrail(l.path, d)),
    )
    for (let i = 1; i < links.length; i++) {
      const a = links[i]
      for (let j = 0; j < i; j++) {
        const b = links[j]
        const name = [a.from, a.to].find((k) => k === b.from || k === b.to)
        const shared = name && nodes[name]
        const outside = (index: number) =>
          samples[index].filter((p) => !shared || dist(p, shared) > 12)
        const right = outside(j)
        for (const p of outside(i)) for (const q of right) assert(dist(p, q) > 6.2, hint)
      }
    }
  }
})
