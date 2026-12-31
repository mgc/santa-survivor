import { wispSites } from './wisps.ts'
import { cabinOffset, workshopOffset } from './outpost.ts'
import { indoors } from './interior.ts'
import { gap, type Vec, type Obstacle } from './geometry.ts'
import type { Ingredient } from './items.ts'
import { tune } from './rules.ts'
import { isMapSeed } from './map-seed.ts'
import { southGate } from './valley.ts'
import { landmarks } from './landmarks.ts'
import { bridge, elevation, pond, trailDistance, limits, valley, setTerrain } from './terrain.ts'
export {
  deck,
  pond,
  bridge,
  limits,
  west,
  east,
  lane,
  timber,
  split,
  holly,
  fen,
  fork,
  routes,
} from './terrain.ts'

// The mill position is its chute. Equipment is ordered from lane to fir.
export const mill = { x: 7.3 + workshopOffset, z: -6.6 },
  chest = { x: -1.7 + workshopOffset, z: -6.2 },
  bench = { x: 2.6 + workshopOffset, z: -7.2 },
  wrap = { x: 12.5 + workshopOffset, z: -7.2 },
  // The two cloths on the same table in art/mill.py.
  paperMat = { x: wrap.x - 0.357, z: wrap.z + 0.23 },
  bowMat = { x: wrap.x + 0.894, z: wrap.z + 0.23 },
  // Leave room for a full stack of presents between the porch and east gate.
  tree = { x: 19.6, z: -2.1 },
  wood = { x: -9, z: 9.5 },
  snowPile = { x: -20.35, z: -5.85 },
  berry = { x: 10, z: 10 },
  cabin = { x: -13.4 + cabinOffset, z: -7.8 }
// Keep the wider formation for later mornings and the siege. Starting
// shoulder to shoulder there puts the whole crew in reach of one swipe.
export const laterSpawn = [
  { x: 2.51, z: 16.46 },
  { x: -0.35, z: 15.46 },
  { x: 4.95, z: 15.46 },
  { x: -3.04, z: 16.09 },
  { x: 7.37, z: 16.1 },
  { x: 1.54, z: 18.48 },
  { x: -1.24, z: 18.64 },
  { x: 4.02, z: 18.64 },
  { x: -3.88, z: 18.32 },
  { x: 6.54, z: 18.32 },
] as const

// The lobby and opening shift share these footprints. Grow the line from
// the middle out, leaving an open lane towards the workshop for every elf.
export const spawn = laterSpawn.map((_, i) => {
  const slot = Math.ceil(i / 2)
  return { x: laterSpawn[0].x + (i % 2 ? slot : -slot), z: laterSpawn[0].z - slot * 0.47 }
})

export type Patch = Vec & {
  id: string
  item: Ingredient
  capacity: number
  starter?: boolean
  trunk?: Vec & { id: string } // overhanging branch on an existing tree
  iceMount?: { height: number; yaw: number }
  high?: number // number of supporting elves needed to pick by hand
  radius?: number
  tool?: 'axe' | 'pickaxe' | 'saw'
}
export const oreRadius = 1.05
const circle = (x: number, z: number, r: number, h: number, site?: string): Obstacle => ({
  x,
  z,
  w: r,
  d: r,
  h,
  site,
  round: true,
})
const box = (x: number, z: number, w: number, d: number, h: number, site?: string): Obstacle => ({
  x,
  z,
  w,
  d,
  h,
  site,
})
// The line between the two gateposts is part of the courtyard boundary.
const side = 23,
  north = -14.25,
  south = southGate.z
export function inSquare({ x, z }: Vec) {
  return Math.abs(x) <= side && z >= north && z <= south
}
const rearFence = box(0, south, side, 0.12, 1.3)
const southFences = [-1, 1].map((dir) =>
  box((dir * (side + southGate.halfSpan)) / 2, south, (side - southGate.halfSpan) / 2, 0.12, 1.3),
)
const walls = [
  box(-side, 15.2, 0.12, 11.6, 1.3),
  box(side, 15.4, 0.12, 11.4, 1.3),
  box(-side, -8.7, 0.12, 5.55, 1.3),
  box(side, -8.45, 0.12, 5.8, 1.3),
  box(-16.25, north, 6.75, 0.12, 1.3),
  box(9.75, north, 13.25, 0.12, 1.3),
]
export const porch = [-3.08, 4.73, 15.08].map((x) =>
  box(x + workshopOffset, -3.72, 0.29, 0.29, 4.45, 'post'),
)
export const worktop = box(bench.x, bench.z, 1.8, 0.87, 1.37, 'bench')
export const gateSpruce = { x: -24.24, z: -6.14 }
export type Stand = {
  model: 'BlueSpruce' | 'FlagFir' | 'BirchPair'
  width: number
  height: number
  angle: number
  tint: number
}
export function spruceHeight(x: number, z: number, scale: number, noise: number) {
  // The opening above the sled road keeps the hillside visible.
  const t = valley
    ? Math.min(1, Math.abs((x - 0.9) * valley.sun[2] - (z - 23.2) * valley.sun[0]) / 9)
    : z < -12
      ? Math.min(1, Math.max(0, (Math.abs(x - 0.9 - (z - 23.2) * 0.315) - 1.6) / 6.7))
      : 1
  return Math.min(scale * (0.919 + noise * 0.32), 1.01 + t * t * (3 - 2 * t))
}

// Both weapons aim at the same point inside the hanging cluster.
export const boughHeight = (high: number) => high * tune.liftHeight + 1.314
export const redwoodMultiplier = 4
const cell = (x: number, z: number) => Math.floor(x / 8) + 256 * Math.floor(z / 8)

const bins = new Map<number, Obstacle[]>()
function plant() {
  // Use one continuous side fence at a closed exit. Its collision and
  // visible rails are generated from the same obstacle.
  const closed = valley?.frame.closed
  const closedX = closed === 'west' ? -side : closed === 'east' ? side : undefined
  const fences = valley?.south ? [...southFences] : [rearFence]
  if (closedX !== undefined) {
    fences.push(box(closedX, (north + south) / 2, 0.12, (south - north) / 2, 1.3))
    fences.push(...walls.filter((wall) => wall.x !== closedX))
  } else fences.push(...walls)
  const plan = valley && landmarks(valley, chest)
  const boards = plan?.boards
  const cannonOrigin = plan?.cannon ?? { x: 42, z: -50.5, yaw: 2.47 }
  const quarryBarrels = plan?.barrels ?? [
    { x: -49.5, z: -79.5 },
    { x: -42.75, z: -73.5 },
  ]
  const patches: Patch[] = [
    { ...wood, id: 'wood', item: 'wood', starter: true, capacity: 60 },
    { ...berry, id: 'berry', item: 'berry', starter: true, capacity: 30 },
    { x: -9.8, z: -20, id: 'fallen0', item: 'wood', capacity: 4 },
    { x: -52.7, z: -18.2, id: 'fallen2', item: 'wood', capacity: 8 },
  ]
  function add(item: Ingredient, capacity: number, sites: number[][], tool?: Patch['tool']) {
    sites.forEach(([x, z], i) => {
      // The gate piles outfit the first woodcutter. Bigger loads need a trip.
      const near = Math.abs(x) < 33 && z > -31
      const count = near && !tool ? (item === 'berry' ? 5 : 4) : capacity
      patches.push({ x, z, item, id: item + i, capacity: count, tool })
    })
  }
  add('stick', 16, [
    [-4, -16],
    [-31.1, -6.6],
    [-48, -14.5],
    [-56, -24.8],
    [9, -74],
    [28.8, 0.2],
    [35, -19],
  ])
  add('stone', 10, [
    [-9, -16.5],
    [-26, -3.4],
    [-45, -9.8],
    [-50, -37],
    [-36.7, -74.9],
    [48, -30.9],
  ])
  add('berry', 14, [
    [-23.1, -17.1],
    [-28.8, 1.7],
    [-45, -15.5],
    [-51.9, -15.3],
    [-47.2, -21.2],
    [-58.8, -31.3],
    [-12, -35.8],
    [34, -10.7],
  ])
  // The tree's trunk and its curved branch are part of the Holly Hollow landmark.
  patches.push({ x: -49, z: -26.5, item: 'cone', id: 'cone2', high: 1, capacity: 16 })
  // Fill these slots once the supporting birches have their permanent IDs.
  // The renderer uses patch order to orient the timber and copper models.
  const iceIndex = patches.length
  const oakYield = 16
  add(
    'wood',
    oakYield,
    [
      [-2.9, -30],
      [-23, -39],
      [-0.8, -55],
      [13.6, -65.2],
      [16.9, -72],
      [5, -83.6],
      [10, -84.1],
      [17.4, -83.5],
      [23, -81.6],
      [38.6, -65],
    ],
    'axe',
  )
  add(
    'ore',
    18,
    [
      [-45.3, -32.9],
      [-52, -41.1],
      [-49, -51.2],
      [-49, -57.8],
      [-46, -68.9],
      [-45.9, -81.6],
    ],
    'pickaxe',
  )
  if (plan)
    for (const p of patches) {
      if (!p.starter) Object.assign(p, plan.sites[p.id])
    }
  const oreVeins = patches.filter((p) => p.item === 'ore')
  patches.push(...wispSites)
  const flags =
    plan?.flags ??
    ([
      [-22.85, -3.26, 0],
      [22.9, 4.15, Math.PI],
      [-9.48, -26.2, 0],
      [-31.8, -13.85, 0],
      [-50.65, -23.7, 0],
      [-40, -71.2, 0],
      [-26.8, -77.1, Math.PI],
      [15.63, -75.2, Math.PI],
      [40.5, -68.6, 0],
      [49.9, -39, Math.PI],
      [35.1, -11.7, Math.PI],
    ] as const)
  const cliffs =
    plan?.cliffs ??
    ([
      [-60, -39, 6.6, 2.3, 5.8],
      [-43.5, -47.4, 3.85, 1.85, 4.4],
      [-56, -58.7, 5.9, 2.15, 4.9],
      [-41.5, -68, 3.2, 1.62, 4.8],
      [-60.4, -73.8, 3.7, 8.4, 7.4],
      [-50, -86, 8.1, 2.7, 5.6],
      [-32.4, -88, 8, 2.8, 4.6],
      [-36.1, -52, 2.3, 3.5, 6.6],
    ] as const)
  const crane = plan?.crane ?? { x: -37, z: -83 }
  const arch = plan?.arch ?? { x: 12, z: -70, halfSpan: 3.46 }
  const runes =
    plan?.runes ??
    ([
      [50.6, -56.45, 1.67, 0.43],
      [55, -58.4, 2.32, 0.06],
      [59.4, -56.5, 1.77, -0.45],
    ] as const)
  const obstacles: Obstacle[] = [
    ...fences,
    box(cabin.x, cabin.z, 4, 3.73, 7.4, 'cabin'),
    box(-11.9 + cabinOffset, -3.37, 1.45, 0.84, 0.89, 'cabin'),
    box(6 + workshopOffset, -11.27, 9.5, 0.23, 5.4),
    box(-3.29 + workshopOffset, -9.63, 0.21, 1.65, 4.6),
    box(15.29 + workshopOffset, -9.63, 0.21, 1.65, 4.6),
    box(chest.x, chest.z, 1.025, 0.66, 1.36, 'chest'),
    worktop,
    box(mill.x, mill.z - 1.92, 1.86, 1.21, 3.87, 'mill'),
    box(mill.x, mill.z - 0.11, 0.73, 0.74, 0.98, 'mill'),
    box(wrap.x, wrap.z, 1.86, 0.92, 1.42, 'wrap'),
    ...porch,
    circle(tree.x, tree.z, 1.44, 9, 'tree'),
    circle(snowPile.x, snowPile.z, 0.79, 1.06, 'snowballs'),
    ...flags.map(([x, z]) => circle(x, z, 0.19, 3.2, 'post')),
    ...cliffs.map(([x, z, w, d, h]) => box(x, z, w, d, h)),
    ...runes.map(([x, z, r]) => circle(x, z, r * 0.92, r * 2.55)),
    // Keep both masonry railings solid from the deck and the ice.
    box(bridge.x, bridge.z - 2.46, bridge.w, 0.27, 0.93),
    box(bridge.x, bridge.z + 2.46, bridge.w, 0.27, 0.93),
    box(crane.x, crane.z, 1.74, 1.45, 5.7),
    circle(arch.x - arch.halfSpan, arch.z, 0.91, 10, 'arch'),
    circle(arch.x + arch.halfSpan, arch.z, 0.91, 10, 'arch'),
  ]
  for (const p of patches) {
    if (p.item === 'wood')
      obstacles.push(circle(p.x, p.z, p.starter ? 0.89 : 0.68, p.tool ? 8 : 1.38, p.id))
    if (p.item === 'berry') obstacles.push(circle(p.x, p.z, 0.63, 1.42, p.id))
    if (p.item === 'ore') obstacles.push(circle(p.x, p.z, oreRadius, 1.62, p.id))
  }

  // Every near tree is also an obstacle. Leave room for a two-rider sled along
  // every marked route and a turnaround apron beside each harvesting spot.
  // Small trees use the same spatial index as collisions. Only damaged
  // trees need an entry in the room's supply counts.
  const stickTrees = new Map<string, Patch>()
  function smallTree(x: number, z: number, radius: number, height: number) {
    const id = 'forest' + stickTrees.size
    const patch: Patch = { x, z, id, radius, item: 'stick', tool: 'axe', capacity: 4 }
    stickTrees.set(id, patch)
    obstacles.push(circle(x, z, radius, height, id))
    return patch
  }
  const forest: (Patch & { size: number; angle: number })[] = []
  function fir(x: number, z: number, size: number) {
    forest.push({ ...smallTree(x, z, 0.39 * size, 8 * size), size, angle: roll() * Math.PI * 2 })
  }
  // Keep these trail clearings open even after thinning the piles.
  const clearings = [
    ...patches,
    ...(valley
      ? []
      : [
          // Preserve the old ice clearings in the seeded forest. Rerolling a
          // single spruce would shift every subsequent tree and its saved ID.
          [-30, -15.5],
          [-43, -13.6],
          [-57, -42.8],
          [-34, -81.5],
          [42, -53.8],
          [56, -32.8],
          [-2.9, -27],
          [-9.2, -23],
          [-3.9, -20],
          [-26, 2.1],
          [25.1, -2.8],
          [-4, -24.5],
          [-43, -7.3],
          [-21, -45.9],
          [2.7, -77],
          [17.8, -79.5],
        ].map(([x, z]) => ({ x, z }))),
  ]
  let seed = 192013 ^ (valley?.seed ?? 0)
  function roll() {
    return (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  // The banks shade the snow and keep the forest clear of the channel.
  // Elves can walk down them, so only the rails are solid obstacles.
  const creekBanks = [-1, 1].map((side) => box(bridge.x, bridge.z + side * 9.65, 4.64, 7.36, 0.93))
  if (plan && valley) {
    // Place real trees for perches and cone branches before filling in
    // the forest. Their positions and IDs no longer depend on a lucky roll.
    for (const p of plan.roosts) fir(p.x, p.z, 1.13 + 0.25 * roll())
    for (const p of Object.values(plan.pines)) fir(p.x, p.z, 1.24 + roll() * 0.21)
    for (let i = 0; i < 3050; i++) {
      const x = limits.left + roll() * (limits.right - limits.left)
      const z = limits.north + roll() * (limits.south - limits.north)
      if (
        (Math.abs(x) < 26 && z > -17 && z < 30) ||
        valley.river.bank(x, z) < 3.26 ||
        (x - pond.x) ** 2 + (z - pond.z) ** 2 < 12 ** 2 ||
        trailDistance(x, z) < 4.39
      )
        continue
      const mask = Math.sin(0.19 * x + valley.snow.phase) + Math.cos(0.117 * z - 0.145 * x)
      if (
        valley.meadows.some((m) => {
          const dx = x - m.x,
            dz = z - m.z,
            c = Math.cos(m.yaw),
            s = Math.sin(m.yaw)
          return ((dx * c + dz * s) / m.rx) ** 2 + ((dz * c - dx * s) / m.rz) ** 2 < 1 + 0.16 * mask
        })
      )
        continue
      if (plan.reserved.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (p.r + 1.72) ** 2)) continue
      const tilt = Math.max(
        Math.abs(elevation(x + 0.62, z) - elevation(x - 0.62, z)),
        Math.abs(elevation(x, z + 0.62) - elevation(x, z - 0.62)),
      )
      if (tilt > 1.07) continue
      const gapWidth = 3.38 + 0.39 * mask
      if (forest.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < (gapWidth + p.radius!) ** 2))
        continue
      fir(x, z, 0.72 + roll() * 0.77 - mask * 0.052)
    }
  } else
    for (let i = 0; i < 1680; i++) {
      const x = limits.left + roll() * (limits.right - limits.left),
        z = limits.north + roll() * (limits.south - limits.north)
      if (
        (Math.abs(x) < 26 && z > -16.5) ||
        (z > 7 && Math.abs(x) < 27) ||
        trailDistance(x, z) < 4.6
      )
        continue
      if (
        (x - pond.x) ** 2 + (z - pond.z) ** 2 < 133 ||
        (x + 49) ** 2 + (z + 20) ** 2 < 84 ||
        (x + 48) ** 2 + (z + 63) ** 2 < 495
      )
        continue
      if (clearings.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 12.25)) continue
      if (creekBanks.some((o) => gap({ x, z }, o) < 3.47)) continue
      if (obstacles.some((o) => gap({ x, z }, o) < 3.47)) continue
      const size = 0.8 + roll() * 0.79
      fir(x, z, size)
    }

  // Holly's bent fruit tree has a cone high above the adjacent path.
  // A second loose band of spruces frames the outpost from the upper slope.
  const orchard = plan?.orchard ?? { x: -47, z: -27 }
  const birches =
    plan?.birches ??
    ([
      [-43, -21],
      [-53.9, -10.2],
      [-48, -8],
      [-61, -23],
      [-59, -16],
      [-56, -18],
      [-47, -31.1],
      [-30, -20],
    ] as const)
  smallTree(orchard.x, orchard.z, 0.68, 6)
  const birchTrees = birches.map(([x, z]) => smallTree(x, z, 0.71, 7.1))
  if (!plan)
    for (let i = 0; i < 400; i++) {
      const x = roll() * 60 - 30,
        z = -15.8 - roll() * 28
      if (
        trailDistance(x, z) < 4.24 ||
        clearings.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 9.49)
      )
        continue
      if (creekBanks.some((o) => gap({ x, z }, o) < 2.28)) continue
      if (obstacles.some((o) => gap({ x, z }, o) < 2.28)) continue
      const size = 0.667 + roll() * 0.747
      fir(x, z, size)
    }

  // Three old firs just outside the side fences frame the entrances.
  for (const [x, z, size] of [
    [gateSpruce.x, gateSpruce.z, 1.663],
    [24.26, -7.33, 1.495],
    [24.28, 7.6, 1.281],
  ]) {
    fir(x, z, size)
  }

  // Trim sticks from the Christmas tree without removing the delivery point.
  stickTrees.set('tree', {
    ...tree,
    id: 'tree',
    radius: 1.44,
    item: 'stick',
    tool: 'axe',
    capacity: 4,
  })

  // Four clearings east of Timber Run. Add them after the seeded forest
  // so the surrounding spruces, their saved IDs and the boughs stay put.
  for (const [id, x, z] of [
    ['wood10', 26.5, -83.4],
    ['wood11', 31.3, -73.3],
    ['wood12', 39.3, -78.5],
    ['wood13', 44.9, -82.9],
  ] as const) {
    const position = plan?.sites[id] ?? { x, z }
    patches.push({ id, ...position, item: 'wood', capacity: oakYield, tool: 'axe' })
    obstacles.push(circle(position.x, position.z, 0.68, 8, id))
  }

  // The gate shouldn't supply an entire season. A six-elf crew that
  // skips Axe can still find enough twigs on the three high trails.
  // These sit in existing clearings without displacing the tree line.
  for (const [x, z] of [
    [-16, -44.5],
    [-28, -59],
    [5.5, -59],
  ]) {
    const id = 'stick' + patches.filter((p) => p.item === 'stick').length
    patches.push({ id, item: 'stick', capacity: 14, ...(plan?.sites[id] ?? { x, z }) })
  }

  // Attach the low trail boughs and the two higher ones above Wisp Fen to
  // existing spruces. The Fen boughs face uphill, away from the pond.
  for (const [id, x, z, tx, tz, high] of [
    ['switchback', -26.33, -53.35, -22.64, -52.56, 1],
    ['uphill', -4.37, -40.59, -7.81, -42.12, 1],
    ['fenWest', 46.85, -76.13, 48.11, -73.39, 2],
    ['fenEast', 60.22, -79.29, 62.47, -77.44, 2],
  ] as const) {
    const tree = plan?.pines[id] ?? { x: tx, z: tz }
    const trunk = forest.find((q) => Math.hypot(q.x - tree.x, q.z - tree.z) < 0.1)
    if (trunk)
      patches.push({
        ...(plan?.sites[id] ?? { x, z }),
        id,
        item: 'cone',
        high,
        capacity: high === 1 ? 16 : 4,
        trunk,
      })
  }

  // The Timber Run spruce has one bough for a pair and one for a stack of three.
  const ridgeTree = (v: Vec) => (v.x - 3.4) ** 2 + (v.z + 73) ** 2
  const coneSpruce = plan
    ? forest.find((p) => p.x === plan.pines.crown.x && p.z === plan.pines.crown.z)!
    : forest.reduce((a, b) => (ridgeTree(a) <= ridgeTree(b) ? a : b))
  patches.push({
    id: 'crown2',
    trunk: coneSpruce,
    item: 'cone',
    high: 1,
    capacity: 16,
    x: coneSpruce.x - 0.67,
    z: coneSpruce.z - 4.09,
  })
  patches.push({
    id: 'crown3',
    trunk: coneSpruce,
    item: 'cone',
    high: 2,
    capacity: 4,
    x: coneSpruce.x + 1.86,
    z: coneSpruce.z - 2.08,
  })

  // Keep the actual trunk sizes and rotations in the valley layout. A worker
  // needs the same length as the standing mesh without loading any artwork.
  const stands = new Map<string, Stand>()
  const smallTrees = new Map<string, Patch>()
  const supports = new Set(patches.map((p) => p.trunk))
  // Continue the original scenery random streams after the reachable trees.
  seed = 321 ^ (valley?.seed ?? 0)
  for (const f of forest) {
    const gate = f.x === gateSpruce.x && f.z === gateSpruce.z
    const post =
      (!plan || (!supports.has(f) && !plan.roosts.some((p) => p.x === f.x && p.z === f.z))) &&
      (gate || f.z < -20) &&
      flags.find(([x, z]) => (x - f.x) ** 2 + (z - f.z) ** 2 < 5.2 ** 2)
    if (post) {
      const sapling = Math.hypot(post[0] - f.x, post[1] - f.z) < 3
      const size = gate ? 1.17 : f.size
      stands.set(f.id, {
        model: 'FlagFir',
        width: sapling ? 0.919 : size,
        height: sapling ? 0.437 : size,
        angle: f.angle,
        tint: 1,
      })
    } else {
      stands.set(f.id, {
        model: 'BlueSpruce',
        width: f.size,
        height: spruceHeight(f.x, f.z, f.size, roll()),
        angle: f.angle,
        tint: 0.819 + roll() * 0.393,
      })
    }
    // Trimming sticks cannot remove a pinecone branch or the delivery tree.
    if (!supports.has(f)) smallTrees.set(f.id, stickTrees.get(f.id)!)
  }
  const distantTreeSeed = seed
  seed = 492
  for (const tree of birchTrees) {
    const size = 0.844 + roll() * 0.35
    stands.set(tree.id, {
      model: 'BirchPair',
      width: size,
      height: size,
      angle: roll() * 6,
      tint: 1,
    })
    smallTrees.set(tree.id, tree)
  }
  const riverSeed = seed

  // Midpoints and tangents of the existing lower and upper limbs of the
  // left stem in BirchPair (art/landmarks.py, k = 13 and 19). Apply the
  // same rotation and scale as the tree, including the slope underfoot.
  function birchIce(index: number, high = false) {
    const trunk = birchTrees[index]
    const { width, angle } = stands.get(trunk.id)!
    const [u, v, y, du, dv] = high
      ? [-1.488, -0.181, 3.843, -0.555, -0.067]
      : [-0.056, -1.467, 2.489, 0.27, -0.843]
    const x = trunk.x + width * (u * Math.cos(angle) + v * Math.sin(angle))
    const z = trunk.z + width * (v * Math.cos(angle) - u * Math.sin(angle))
    const height = elevation(trunk.x, trunk.z) + (y - 0.04) * width - elevation(x, z)
    const yaw = angle + Math.atan2(-dv, du)
    return {
      trunk,
      x,
      z,
      high: high ? 1 : undefined,
      iceMount: { height, yaw },
    }
  }

  // Project past the rock collision so there's room to walk underneath.
  function cliffIce(index: number, face: 'east' | 'south', along: number, high = false) {
    const [x, z, w, d] = cliffs[index]
    const east = face === 'east'
    return {
      x: x + (east ? w + 1.16 : along),
      z: z + (east ? along : d + 1.16),
      high: high ? 1 : undefined,
      iceMount: { height: 2.24 + (high ? tune.liftHeight : 0), yaw: east ? Math.PI / 2 : 0 },
    }
  }
  patches.splice(
    iceIndex,
    0,
    { ...birchIce(7), id: 'ice0', item: 'ice', capacity: 4 },
    { ...birchIce(2), id: 'ice1', item: 'ice', capacity: 12 },
    { ...cliffIce(1, 'south', -1.83), id: 'ice2', item: 'ice', capacity: 12 },
    { ...cliffIce(3, 'east', -0.36, true), id: 'ice3', item: 'ice', capacity: 12 },
    { ...cliffIce(7, 'east', 0.52), id: 'ice4', item: 'ice', capacity: 12 },
    { ...birchIce(3, true), id: 'ice5', item: 'ice', capacity: 12 },
  )

  const hangingTargets = patches
    .filter((p) => p.item === 'ice' || p.item === 'cone')
    .map((patch) => ({
      x: patch.x,
      z: patch.z,
      id: patch.id,
      height: patch.iceMount ? patch.iceMount.height - 0.46 : boughHeight(patch.high!) + 0.25,
      patch,
    }))
  const highIcicles = hangingTargets.filter((q) => q.patch.iceMount && q.patch.high)

  // Use existing clearings on the ridge above Wisp Fen. Append these after
  // the seeded stands and boughs so older valleys keep their tree IDs.
  const redwoods = [
    { id: 'redwood0', x: 59.75, z: -70.75, heightScale: 1.38 },
    { id: 'redwood1', x: 47.75, z: -80, heightScale: 1.49 },
    { id: 'redwood2', x: 55, z: -92.5, heightScale: 1.62 },
  ].map((tree, i) => ({
    ...tree,
    ...plan?.redwoods[i],
    item: 'wood' as const,
    capacity: oakYield * redwoodMultiplier,
    tool: 'saw' as const,
    radius: 1.06,
  }))
  patches.push(...redwoods)
  for (const p of redwoods) obstacles.push(circle(p.x, p.z, p.radius, 14 * p.heightScale, p.id))

  // One prefiltered array per 8-metre cell. The bounding boxes extend six
  // metres past each cell, so a circle or short ray needs no extra allocation.
  bins.clear()
  for (const b of obstacles) {
    const x1 = Math.floor((b.x + b.w + 6) / 8),
      z1 = Math.floor((b.z + b.d + 6) / 8)
    for (let x = Math.floor((b.x - b.w - 6) / 8); x <= x1; x++)
      for (let z = Math.floor((b.z - b.d - 6) / 8); z <= z1; z++) {
        const key = x + z * 256
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key)!.push(b)
      }
  }

  return {
    patches,
    oreVeins,
    flags,
    cliffs,
    crane,
    arch,
    runes,
    obstacles,
    stickTrees,
    forest,
    creekBanks,
    orchard,
    birches,
    birchTrees,
    coneSpruce,
    stands,
    smallTrees,
    distantTreeSeed,
    riverSeed,
    hangingTargets,
    highIcicles,
    redwoods,
    boards,
    cannonOrigin,
    quarryBarrels,
    fences,
  }
}
export let {
  patches,
  oreVeins,
  flags,
  cliffs,
  crane,
  arch,
  runes,
  obstacles,
  stickTrees,
  forest,
  creekBanks,
  orchard,
  birches,
  birchTrees,
  coneSpruce,
  stands,
  smallTrees,
  distantTreeSeed,
  riverSeed,
  hangingTargets,
  highIcicles,
  redwoods,
  boards,
  cannonOrigin,
  quarryBarrels,
  fences,
} = plant()
export type HangingTarget = (typeof hangingTargets)[number]

// Rebuild derived lookups in dependency order after a lobby change.
// Nothing from the old forest can remain indexed under the new tree IDs.
const listeners = new Set<() => void>()
export function onYard(change: () => void) {
  listeners.add(change)
  change()
}
export function selectValley(seed?: number) {
  if (seed === valley?.seed) return
  if (seed !== undefined && !isMapSeed(seed)) throw new RangeError('Invalid valley seed')
  setTerrain(seed)
  ;({
    patches,
    oreVeins,
    flags,
    cliffs,
    crane,
    arch,
    runes,
    obstacles,
    stickTrees,
    forest,
    creekBanks,
    orchard,
    birches,
    birchTrees,
    coneSpruce,
    stands,
    smallTrees,
    distantTreeSeed,
    riverSeed,
    hangingTargets,
    highIcicles,
    redwoods,
    boards,
    cannonOrigin,
    quarryBarrels,
    fences,
  } = plant())
  for (const change of listeners) change()
}
const empty: Obstacle[] = []
export function nearby(x: number, z: number, radius = 0): Obstacle[] {
  if (indoors({ x, z })) return empty
  return radius > 6 ? obstacles : (bins.get(cell(x, z)) ?? empty)
}
