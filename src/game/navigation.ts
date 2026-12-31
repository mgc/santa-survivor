import { dist, type Vec } from './geometry.ts'
import { clear, free } from './movement.ts'
import { limits } from './yard.ts'

// Lightweight A* for attackers that lose sight around the cabin, across
// a switchback or behind the stones. Terrain is static. Barricades are handled
// in combat, where a creature can choose to attack one rather than walk through.
type Node = Vec & { cost: number; rank: number; prev?: Node }
const key = (p: Vec) => p.x + 256 * p.z
const dirs = [
  [-1, 0],
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
]

function push(heap: Node[], q: Node) {
  let i = heap.length
  while (i) {
    const j = (i - 1) >> 1
    if (heap[j].rank <= q.rank) break
    heap[i] = heap[j]
    i = j
  }
  heap[i] = q
}
function pop(heap: Node[]) {
  const root = heap[0],
    last = heap.pop()!
  if (heap.length) {
    let i = 0
    while (i * 2 + 1 < heap.length) {
      let j = i * 2 + 1
      if (j + 1 < heap.length && heap[j + 1].rank < heap[j].rank) j++
      if (heap[j].rank >= last.rank) break
      heap[i] = heap[j]
      i = j
    }
    heap[i] = last
  }
  return root
}
type Avoid = (a: Vec, b: Vec, pad: number) => boolean
function nearest(q: Vec, r: number, avoid?: Avoid) {
  let best: Vec | undefined,
    k = Infinity
  for (let x = Math.round(q.x) - 2; x <= Math.round(q.x) + 2; x++)
    for (let z = Math.round(q.z) - 2; z <= Math.round(q.z) + 2; z++) {
      const v = { x, z },
        d = dist(q, v)
      if (
        d < k &&
        free(v, r) &&
        !avoid?.(q, v, 0.32) &&
        clear(q, v, undefined, undefined, undefined, 0.32)
      ) {
        best = v
        k = d
      }
    }
  return best
}
export function pathTo(a: Vec, b: Vec, r: number, avoid?: Avoid): Vec[] {
  const start = nearest(a, r, avoid),
    goal = nearest(b, r, avoid)
  if (!start || !goal) return []
  if (start.x === goal.x && start.z === goal.z) return [start]
  // A large attacker can fit in a gap between a tree and a fence while
  // every incoming step clips a corner. Rule out an isolated goal before
  // searching the whole valley. Use the same direction and radius as A*.
  const hasEntry = dirs.some(([dx, dz]) => {
    const from = { x: goal.x - dx, z: goal.z - dz }
    return free(from, r) && clear(from, goal, undefined, undefined, undefined, r)
  })
  if (!hasEntry) return []
  const open: Node[] = [{ ...start, cost: 0, rank: 0 }]
  const costs = new Map<number, number>([[key(start), 0]])
  while (open.length) {
    const here = pop(open)
    if (costs.get(key(here))! < here.cost) continue
    if (here.x === goal.x && here.z === goal.z) {
      const result: Vec[] = []
      for (let p: Node | undefined = here; p; p = p.prev) result.push({ x: p.x, z: p.z })
      return result.reverse()
    }
    for (const [dx, dz] of dirs) {
      const next = { x: here.x + dx, z: here.z + dz }
      if (
        next.x <= limits.left ||
        next.x >= limits.right ||
        next.z <= limits.north ||
        next.z >= limits.south
      )
        continue
      const id = key(next),
        cost = here.cost + Math.hypot(dx, dz)
      if (
        (costs.get(id) ?? Infinity) <= cost ||
        !free(next, r) ||
        avoid?.(here, next, r) ||
        !clear(here, next, undefined, undefined, undefined, r)
      )
        continue
      costs.set(id, cost)
      push(open, { ...next, cost, prev: here, rank: cost + dist(next, goal) })
    }
  }
  return []
}
type Path = { goal: Vec; at: number; nodes: Vec[] }
export class Pursuit {
  paths = new WeakMap<Vec, Path>()
  next(p: Vec, goal: Vec, r: number, now: number) {
    const safe = r * 0.96
    if (clear(p, goal, undefined, undefined, undefined, safe)) {
      this.paths.delete(p)
      return goal
    }
    let path = this.paths.get(p)
    if (!path || (now - path.at > 1750 && dist(path.goal, goal) > 2.7) || now - path.at > 4800) {
      path = { goal: { x: goal.x, z: goal.z }, nodes: pathTo(p, goal, r), at: now }
      this.paths.set(p, path)
    }
    const list = path.nodes
    while (list[0] && dist(p, list[0]) < 0.36) list.shift()
    for (let i = Math.min(list.length - 1, 8); i > 0; i--) {
      if (clear(p, list[i], undefined, undefined, undefined, safe)) {
        list.splice(0, i)
        break
      }
    }
    return list[0] ?? goal
  }
}
