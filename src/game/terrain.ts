import { workshopOffset } from './outpost.ts'
import { indoors } from './interior.ts'
import { clamp, type Vec } from './geometry.ts'
import { alongTrail, east, generateValley, lane, west } from './valley.ts'

export { east, lane, west }
// Keep the terrain bindings available to layout tools before a room exists.
// A new campaign chooses its own seed and guests use the room's saved seed.
export let valley = generateValley(0)
export const mapCenter = { x: valley.frame.x, z: valley.frame.z }
export const limits = {
  left: valley.frame.left,
  right: valley.frame.right,
  north: valley.frame.north,
  south: valley.frame.south,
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
export let { pond, routes } = valley
export let { creek, bridge } = valley.river
export let { timber, split, holly, fen, fork } = valley.nodes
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
// One active room per simulation worker, or per renderer. All consumers
// see the same live bindings, including a host inheriting an existing room.
const listeners = new Set<() => void>()
export function onTerrain(change: () => void) {
  listeners.add(change)
  change()
}
export function setTerrain(seed: number) {
  valley = generateValley(seed)
  const { x, z, left, right, north, south } = valley.frame
  Object.assign(mapCenter, { x, z })
  Object.assign(limits, { left, right, north, south })
  ;({ pond, routes } = valley)
  ;({ creek, bridge } = valley.river)
  ;({ timber, split, holly, fen, fork } = valley.nodes)
  segments = trailSegments()
  neighbourhood.clear()
  for (const change of listeners) change()
}
// A closed side moves that approach to the south gate. Both siege
// reinforcements and their HUD callouts use the same opening.
export function openFlank(side: 'east' | 'west') {
  return valley.frame.closed === side ? 'south' : side
}

export function outsideGate(side: 'east' | 'west', metres = 0): Vec {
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
  if (nearPond(x, z) && (x - pond.x) ** 2 + (z - pond.z) ** 2 < (pond.r + 0.78) ** 2)
    return Math.max(pond.h, h)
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
