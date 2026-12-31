import { dist, type Vec } from './geometry.ts'
import {
  alongTrail,
  lane,
  east,
  west,
  southGate,
  type Junction,
  type Trail,
  type Valley,
} from './valley.ts'

export type Board = [flag: number, name: number, yaw: number, lower?: number]
export type Flag = [x: number, z: number, yaw: number]
const names: Record<Junction, number> = {
  holly: 0,
  fen: 1,
  timber: 2,
  split: 3,
  west: 4,
  lane: 4,
  east: 4,
  fork: 6,
  grove: 5,
  meadow: 7,
  south: 8,
}
const gateOrder = ['west', 'east', 'lane', 'south'] as const
export function openGates(v: Valley) {
  return gateOrder.filter((name) => name !== v.frame.closed)
}
// The lane ends between the two buildings on the map. The actual
// fence line is further north. Positive distances face out of camp.
export const entrances = {
  lane: { x: lane.x, z: -14.25, dx: 0, dz: 1 },
  west: { ...west, dx: 1, dz: 0 },
  east: { ...east, dx: -1, dz: 0 },
  south: { x: southGate.x, z: southGate.z, dx: 0, dz: -1 },
}
export type Entrance = keyof typeof entrances
export function approach(gate: Entrance, metres: number) {
  const { x, z, dx, dz } = entrances[gate]
  return { x: x - dx * metres, z: z - dz * metres }
}

export function routesHome(v: Valley, chest: Vec) {
  // Relax in both directions: ridge trails can be a shortcut back through
  // a different gate. Include the walk from each gate to the shared chest.
  const cost = {} as Record<Junction, number>
  for (const name of openGates(v)) {
    const p = v.nodes[name]
    if (p) cost[name] = dist(chest, p) + 4
  }
  const back = new Map<Junction, Trail>()
  for (let i = 0; i < v.links.length; i++) {
    let changed = false
    for (const l of v.links) {
      const a = cost[l.from] ?? Infinity,
        b = cost[l.to] ?? Infinity
      if (a + l.length < b) {
        cost[l.to] = a + l.length
        back.set(l.to, l)
        changed = true
      } else if (b + l.length < a) {
        cost[l.from] = b + l.length
        back.set(l.from, l)
        changed = true
      }
    }
    if (!changed) break
  }
  const mapped = v.links.flatMap(({ from, to, path, length }) => {
    let travelled = 0
    return path.map((p, i) => {
      if (i) travelled += dist(path[i - 1], p)
      return { v: p, length: Math.min(cost[from] + travelled, cost[to] + length - travelled) }
    })
  })
  return { cost, back, mapped }
}

function heading(road: Trail, from: Junction) {
  const start = road.from === from
  const a = start ? road.path[0] : road.path.at(-1)!
  const b = alongTrail(road.path, start ? 7.5 : road.length - 7.5)
  // The painted tip is local +X. Three's positive rotation turns it toward -Z.
  return Math.atan2(a.z - b.z, b.x - a.x)
}

export function signposts(v: Valley, chest: Vec, clear: (p: Vec) => boolean) {
  const { back } = routesHome(v, chest)
  const gates = openGates(v)
  const southSide = v.nodes.meadow && v.nodes.meadow.x > 0 ? -1 : 1
  const exitsAt: Record<(typeof gates)[number], Flag> = {
    west: [-22.85, -3.26, 0],
    east: [22.9, 4.15, Math.PI],
    lane: [-9.88, -15.56, 0],
    south: [southSide * 3.92, 25.46, southSide > 0 ? Math.PI : 0],
  }
  const flags = gates.map((name) => exitsAt[name])
  const boards: Board[] = []
  // Place the footing off the snow track, favour the widest, flattest
  // opening between arms. Keep the lamp over the verge facing the trail.
  function post(p: Vec, radius: number) {
    let best: Flag | undefined,
      score = Infinity
    for (let i = 0; i < 99; i++) {
      const a = (2 * Math.PI * i) / 33,
        r = radius + 1.15 * Math.floor(i / 33)
      const x = p.x + Math.cos(a) * r,
        z = p.z + Math.sin(a) * r
      if (!clear({ x, z })) continue
      const yaw = x < p.x ? 0 : Math.PI
      const lamp = { x: x + 1.2 * Math.cos(yaw), z }
      if (
        flags.some(
          ([fx, fz, y], j) =>
            (fx + 1.2 * Math.cos(y) - lamp.x) ** 2 + (fz - lamp.z) ** 2 <
            (j < exits ? 14 : 26) ** 2,
        )
      )
        continue
      const penalty =
        r + 1.4 * Math.abs(v.hills(x, z) - v.hills(p.x, p.z)) - 0.6 * Math.abs(Math.cos(a))
      if (penalty < score) {
        best = [x, z, yaw]
        score = penalty
      }
    }
    if (!best) return
    return flags.push(best) - 1
  }
  const exits = flags.length
  const destinations = ['holly', 'fen', 'timber', 'split', 'grove', 'meadow'] as const
  const movements = (name: Junction) => v.links.filter((l) => l.from === name || l.to === name)
  const beyond = (l: Trail, name: Junction) => (l.from === name ? l.to : l.from)

  // Reverse the shortest paths home. A destination advertised at camp
  // keeps its name at the next real choice, even when two places share a path.
  const outward = new Map<Trail, Junction[]>()
  for (const place of destinations) {
    let name: Junction = place
    while (back.has(name)) {
      const l: Trail = back.get(name)!
      const list = outward.get(l) ?? []
      list.push(place)
      outward.set(l, list)
      name = beyond(l, name)
    }
  }
  function sign(i: number, name: Junction, roads: Trail[]) {
    const home = back.get(name)
    const used = new Set<number>()
    function aim(label: Junction, l: Trail) {
      const index =
        label === 'fork' ? ({ lane: 6, west: 9, east: 10 } as const)[v.runGate] : names[label]
      if (used.has(index) || used.size >= 5) return
      // Aim into the trail from the actual offset post. A board
      // parallel to the road is edge-on to an elf leaving the yard.
      const exit = i < exits ? approach(gates[i], 6.5) : undefined
      const [x, z] = flags[i]
      const yaw = exit ? Math.atan2(z - exit.z, exit.x - x) : heading(l, name)
      boards.push([i, index, yaw, used.size])
      used.add(index)
    }
    // Keep promises made at the gate when two destinations share a
    // stretch. Use the remaining boards to show local shortcuts.
    if (home) aim('lane', home)
    for (const l of roads) {
      if (l === home) continue
      for (const place of outward.get(l) ?? []) aim(place, l)
    }
    // Always label the actual exit, even when another gate is a shortcut.
    for (const l of roads) {
      const next = beyond(l, name)
      if (names[next] !== 4 && next !== 'fork' && next !== 'south') aim(next, l)
      else if (next === 'fork' && l !== home && !gates.some((gate) => gate === name)) aim(next, l)
    }
    // A second gate can offer a faster return while this one still leads
    // straight up to the spruce arch.
    if (!used.size && name === v.runGate) aim('timber', roads[0])
  }
  for (let i = 0; i < exits; i++) sign(i, gates[i], movements(gates[i]))
  // A bend, an arrival or a meeting of optional shortcuts never needs a
  // sign. Place a post only where a route advertised at camp branches.
  const forks = (['fork', ...destinations] as const)
    .map((name) => {
      const roads = movements(name)
      const promised = roads.reduce(
        (n, l) => n + (back.get(name) === l ? 0 : (outward.get(l)?.length ?? 0)),
        0,
      )
      return { name, roads, promised }
    })
    .filter(({ roads, promised }) => roads.length >= 3 && promised > 0)
    .sort((a, b) => b.promised - a.promised || b.roads.length - a.roads.length)
  for (const { name, roads } of forks) {
    if (flags.length >= exits + 3) break
    const p = v.nodes[name]!
    const i = post(p, 3.8) ?? post(p, 6)
    if (i !== undefined) sign(i, name, roads)
  }
  return { flags, boards }
}
