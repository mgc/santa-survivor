import { workshopOffset } from './outpost.ts'
import { indoors } from './interior.ts'
import { clamp, type Vec } from './geometry.ts'
import { alongTrail, east, generateValley, lane, west, type Trails, type Valley } from './valley.ts'

export { east, lane, west }
const classic = { x: 0, z: -36, left: -70, right: 70, north: -100, south: 27 }
export const mapCenter = { x: classic.x, z: classic.z }
export const limits = {
  left: classic.left,
  right: classic.right,
  north: classic.north,
  south: classic.south,
}

// One heightfield shared by the renderer, camera, movement and runners.
// North is -Z. The crown and spruce arch both sit on the high ridge.
export const deck = {
  left: -3.5 + workshopOffset,
  right: 15.5 + workshopOffset,
  north: -11.5,
  south: -3.25,
  h: 0.15,
}
export let pond = { x: 55, z: -48, r: 5.85, h: 3.29 }
export let bridge = { x: -37, z: -10, w: 5, d: 2.7, h: 0.67 }
// The water mesh extends under the banks. Only the exposed channel
// between the stone sides and the snow is slippery.
export let creek = { x: bridge.x, z: bridge.z, w: 3.43, d: 13.05, h: bridge.h - 0.939 }
// Offsets from the bridge, width and height. Keep a channel through
// the middle and leave space for broken ice around the snow caps.
export const creekRocks = [
  [-2.51, -7.912, 0.846, 0.911],
  [-2.162, -8.991, 0.517, 0.476],
  [2.64, -11.23, 0.859, 0.751],
  [2.37, -10.337, 0.479, 0.497],
  [-2.52, 7.877, 0.831, 0.743],
  [2.63, 9.628, 0.956, 0.891],
  [2.108, 9.294, 0.422, 0.546],
  [-2.34, 12.442, 0.719, 0.842],
] as const
export let timber = { x: 12, z: -79 }
export let split = { x: -44, z: -77 }
export let holly = { x: -49, z: -19 }
export let fen = { x: pond.x, z: pond.z + 8 }
export let fork = { x: -6.5, z: -28 }

export let routes: Trails = {
  west: [
    west,
    { x: -27, z: -0.5 },
    { x: -30, z: -5.5 },
    { x: -31.5, z: -10 },
    { x: -42.5, z: -10 },
    { x: -47, z: -13 },
    holly,
    { x: -54, z: -23 },
    { x: -56, z: -28 },
    { x: -53, z: -33 },
    { x: -44, z: -37 },
    { x: -43, z: -41 },
    { x: -48, z: -44 },
    { x: -56, z: -46 },
    { x: -59, z: -49 },
    { x: -58, z: -52 },
    { x: -44, z: -56 },
    { x: -41, z: -60 },
    { x: -44, z: -63 },
    { x: -53, z: -67 },
    { x: -53, z: -71 },
    split,
  ],
  ridge: [
    split,
    { x: -38, z: -79 },
    { x: -30, z: -79 },
    { x: -24, z: -82 },
    { x: -20, z: -86 },
    { x: -13, z: -87 },
    { x: -4, z: -83 },
    { x: 2, z: -80 },
    timber,
  ],
  east: [
    timber,
    { x: 19, z: -77 },
    { x: 28, z: -80 },
    { x: 35, z: -78 },
    { x: 38, z: -72 },
    { x: 35, z: -63 },
    { x: 37, z: -58 },
    { x: 43, z: -56 },
    { x: 46, z: -52 },
    { x: 46, z: -46 },
    { x: 49, z: -42 },
    fen,
    { x: 59, z: -36 },
    { x: 58, z: -30 },
    { x: 51, z: -28 },
    { x: 44, z: -28 },
    { x: 39, z: -24 },
    { x: 38, z: -18 },
    { x: 31, z: -12 },
    { x: 28, z: -4 },
    { x: 26, z: 0.5 },
    east,
  ],
  split: [
    split,
    { x: -39, z: -74 },
    { x: -35, z: -70 },
    { x: -28, z: -67 },
    { x: -25, z: -63 },
    { x: -26, z: -58 },
    { x: -30, z: -52 },
    { x: -29, z: -47 },
    { x: -20, z: -43 },
    { x: -10, z: -38 },
    fork,
  ],
  timber: [
    timber,
    { x: 12, z: -72 },
    { x: 10, z: -67 },
    { x: 4, z: -63 },
    { x: 2, z: -59 },
    { x: 3, z: -54 },
    { x: 5, z: -50 },
    { x: 4, z: -46 },
    { x: -3.5, z: -38 },
    fork,
  ],
  lane: [fork, { x: -6.5, z: -17 }, lane, { x: -6.5, z: -2 }],
}

// Distance to a marked route. Used at world construction only.
const trailSegments = () =>
  Object.values(routes).flatMap((path) =>
    path.slice(1).map((b, i) => {
      const a = path[i],
        dx = b.x - a.x,
        dz = b.z - a.z
      return { x: a.x, z: a.z, dx, dz, k: 1 / (dx * dx + dz * dz) }
    }),
  )
let segments = trailSegments()
// Foliage, loot and snow make thousands of exact nearest-point queries.
// Cache the potentially closest segments once per visited 8-metre cell.
const neighbourhood = new Map<number, typeof segments>()
const original = { pond, bridge, creek, timber, split, holly, fen, fork, routes }
export let valley: Valley | undefined
// One active room per simulation worker, or per renderer. All consumers
// see the same live bindings, including a host inheriting an existing room.
const listeners = new Set<() => void>()
export function onTerrain(change: () => void) {
  listeners.add(change)
  change()
}
export function setTerrain(seed?: number) {
  valley = seed === undefined ? undefined : generateValley(seed)
  const { x, z, left, right, north, south } = valley?.frame ?? classic
  Object.assign(mapCenter, { x, z })
  Object.assign(limits, { left, right, north, south })
  const layout = valley
    ? { ...valley.nodes, ...valley.river, pond: valley.pond, routes: valley.routes }
    : original
  ;({ pond, bridge, creek, timber, split, holly, fen, fork, routes } = layout)
  segments = trailSegments()
  neighbourhood.clear()
  for (const change of listeners) change()
}
// A closed side moves that approach to the south gate. Both siege
// reinforcements and their HUD callouts use the same opening.
export function openFlank(side: 'east' | 'west') {
  return valley?.frame.closed === side ? 'south' : side
}

export function outsideGate(side: 'east' | 'west', metres = 0): Vec {
  if (!valley) {
    const gate = side === 'east' ? east : west
    return metres ? { x: gate.x + Math.sign(gate.x) * metres, z: gate.z } : gate
  }
  const exit = openFlank(side)
  const road = valley.links.find((l) => l.from === exit || l.to === exit)!
  return alongTrail(road.path, road.from === exit ? metres : road.length - metres)
}

function segmentDistanceSq(x: number, z: number, v: (typeof segments)[number]) {
  const u = x - v.x,
    w = z - v.z,
    t = clamp((u * v.dx + w * v.dz) * v.k, 0, 1)
  const dx = u - t * v.dx,
    dz = w - t * v.dz
  return dx * dx + dz * dz
}
function localSegments(x: number, z: number): typeof segments {
  if (Math.abs(x) > 128 || Math.abs(z) > 128) return segments
  const i = Math.floor(x / 8),
    j = Math.floor(z / 8)
  const key = i + 64 * j
  let local = neighbourhood.get(key)
  if (!local) {
    local = tileTrails(i * 8 + 4, j * 8 + 4, 8)
    neighbourhood.set(key, local)
  }
  return local
}
export function trailDistance(x: number, z: number, candidates = localSegments(x, z)): number {
  let best = Infinity
  for (const v of candidates) best = Math.min(best, segmentDistanceSq(x, z, v))
  return Math.sqrt(best)
}

// Distance to a segment changes by at most half the diagonal from centre
// to corner. A segment more than a diagonal behind the closest at the
// centre cannot be closest anywhere on this square.
export function tileTrails(x: number, z: number, side: number) {
  const limit = trailDistance(x, z, segments) + Math.SQRT2 * side
  return segments.filter((v) => segmentDistanceSq(x, z, v) <= limit * limit)
}
function smooth(from: number, to: number, t: number) {
  const f = clamp((t - from) / (to - from), 0, 1)
  return f * f * (3 - 2 * f)
}
export function onDeck(x: number, z: number) {
  return x > deck.left && x < deck.right && z > deck.north && z < deck.south
}
export function onBridge(x: number, z: number) {
  return Math.abs(x - bridge.x) < bridge.w && Math.abs(z - bridge.z) < bridge.d
}
export function bridgeRise(x: number) {
  const a = (x - bridge.x) / bridge.w
  return bridge.h + 1.27 * Math.max(0, 1 - a * a)
}
// Keep the submerged bed for the snow mesh. Feet, runners and the
// camera use the level sheet wherever it covers the bank.
export function nearPond(x: number, z: number) {
  return Math.abs(x - pond.x) < pond.r + 2 && Math.abs(z - pond.z) < pond.r + 2
}
export function surfaceHeight(x: number, z: number, h: number) {
  if (nearPond(x, z) && (!valley || (x - pond.x) ** 2 + (z - pond.z) ** 2 < (pond.r + 0.78) ** 2))
    return Math.max(pond.h, h)
  if (valley) {
    const r = valley.river
    if (
      Math.abs(x - creek.x) < 12 &&
      z >= r.north - 1.25 &&
      z <= r.south + 1.25 &&
      r.bank(x, z) < 1.25
    )
      return Math.max(r.level(z), h)
    return h
  }
  if (Math.abs(x - creek.x) < 5 && Math.abs(z - creek.z) < 16) return Math.max(creek.h, h)
  return h
}
export function elevation(x: number, z: number) {
  return surfaceHeight(x, z, groundElevation(x, z))
}

// Sample the firm bed one metre fore and aft along the direction of travel.
// A cross-slope traverse gets no boost from the bank to either side.
export function downhill(p: Vec, dir: Vec, gliding: boolean) {
  const back = elevation(p.x - dir.x, p.z - dir.z)
  const front = elevation(p.x + dir.x, p.z + dir.z)
  const slope = (back - front) / 2
  const slide = gliding && slope > 0.005 ? 1 : smooth(0.005, 0.025, slope)
  return { slope, slide }
}

export function groundElevation(x: number, z: number) {
  if (indoors({ x, z })) return 0
  const edge = Math.max(Math.abs(x) - 21, -z - 12, z - 22)
  if (edge <= 0) {
    const outside = Math.max(deck.left - x, x - deck.right, deck.north - z, z - deck.south)
    return deck.h * (1 - smooth(0, 0.35, outside))
  }
  if (valley) {
    const river = valley.river
    let y = valley.hills(x, z)
    if (Math.abs(x - bridge.x) < 12 && z > river.north - 2 && z < river.south + 2) {
      if (Math.abs(x - bridge.x) <= bridge.w && Math.abs(z - bridge.z) <= bridge.d)
        return bridgeRise(x)
      const shoreline = river.bank(x, z)
      if (shoreline < 1.6) {
        const bed = creek.h - 0.65
        y = bed + (y - bed) * smooth(-0.65, 1.6, shoreline)
      }
    }
    if (nearPond(x, z)) y -= 0.65 * smooth(6.46, 5.35, Math.hypot(x - pond.x, z - pond.z))
    return y
  }
  const ridge = smooth(13, 94, -z)
  const high = 14.8 + 4.9 * smooth(-15, -47, x) - 4 * smooth(28, 52, x)
  const roll =
    0.48 * Math.sin(0.177 * x + 0.086 * z) +
    0.375 * Math.cos(0.23 * z) +
    0.52 * Math.sin(0.13 * x - 0.117 * z)
  const rim = Math.min(19, Math.max(0, Math.abs(x) - 63, -z - 93, z - 21))
  let y =
    ridge * high +
    smooth(0, 15, edge) * (0.53 + roll) +
    ((rim * rim) / (rim + 8)) * (0.47 + 0.18 * Math.sin(0.245 * x + 0.091 * z))
  if (x < -25 && x > -49 && z < 8 && z > -30) {
    const dx = Math.abs(x - bridge.x),
      dz = Math.abs(z - bridge.z)
    y += (bridge.h - y) * smooth(12, 6, dx) * smooth(16, 6, dz)
    if (dx <= bridge.w && dz <= bridge.d) return bridgeRise(x)
    // Roll down from the trail into the water, keeping a submerged
    // shelf under the shallow southern end even as the ground rises.
    y -= Math.max(1.58, y - creek.h + 0.49) * smooth(5, 3, dx) * smooth(16, 13, dz)
  }
  if (x > 30 && z < -23 && z > -73) {
    const d = Math.sqrt((x - pond.x) ** 2 + (z - pond.z) ** 2)
    y += (pond.h + 0.14 - y) * smooth(24, 9, d)
    y -= 0.65 * smooth(6.46, 5.35, d)
  }
  return y
}
