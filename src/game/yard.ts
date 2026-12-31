import { wispSites } from './wisps.ts'
import { cabinOffset, workshopOffset } from './outpost.ts'
import { indoors } from './interior.ts'
import { dist, type Vec, type Obstacle } from './geometry.ts'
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
  model: 'BlueSpruce' | 'WhitePine' | 'FlagFir' | 'BirchPair'
  width: number
  height: number
  angle: number
  tint: number
}
export function spruceHeight(x: number, z: number, scale: number, noise: number) {
  // The opening above the sled road keeps the hillside visible.
  const t = Math.min(1, Math.abs((x - 0.9) * valley.sun[2] - (z - 23.2) * valley.sun[0]) / 9)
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
  const closed = valley.frame.closed
  const closedX = closed === 'west' ? -side : closed === 'east' ? side : undefined
  const fences = valley.south ? [...southFences] : [rearFence]
  if (closedX !== undefined) {
    fences.push(box(closedX, (north + south) / 2, 0.12, (south - north) / 2, 1.3))
    fences.push(...walls.filter((wall) => wall.x !== closedX))
  } else fences.push(...walls)
  const plan = landmarks(valley, chest)
  const {
    sites,
    boards,
    cannon: cannonOrigin,
    barrels: quarryBarrels,
    flags,
    cliffs,
    crane,
    arch,
    runes,
    orchard,
    birches,
  } = plan
  const patches: Patch[] = [
    { ...wood, id: 'wood', item: 'wood', starter: true, capacity: 60 },
    { ...berry, id: 'berry', item: 'berry', starter: true, capacity: 30 },
    { ...sites.fallen0, id: 'fallen0', item: 'wood', capacity: 4 },
    { ...sites.fallen2, id: 'fallen2', item: 'wood', capacity: 8 },
  ]
  // Quantities follow the site ID, independent of where a trail takes it.
  // Keep patch order stable for the timber and copper models.
  function add(item: Ingredient, capacities: number[], tool?: Patch['tool']) {
    capacities.forEach((capacity, index) => {
      const id = item + index
      patches.push({ ...sites[id], item, id, capacity, tool })
    })
  }
  add('stick', [4, 4, 16, 16, 16, 4, 16])
  add('stone', [4, 4, 10, 10, 10, 10])
  add('berry', [5, 5, 14, 14, 14, 14, 14, 14])
  const hollow: Patch = { ...orchard, item: 'cone', id: 'cone2', high: 1, capacity: 16 }
  patches.push(hollow)
  // Fill these slots once the supporting birches have their permanent IDs.
  const iceIndex = patches.length
  const oakYield = 16
  add('wood', Array(10).fill(oakYield), 'axe')
  add('ore', Array(6).fill(18), 'pickaxe')
  const oreVeins = patches.filter((p) => p.item === 'ore')
  patches.push(...wispSites)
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
    // Never reuse the three retired spruce IDs in a saved valley.
    const id = 'forest' + (stickTrees.size + 3)
    const patch: Patch = { x, z, id, radius, item: 'stick', tool: 'axe', capacity: 4 }
    stickTrees.set(id, patch)
    obstacles.push(circle(x, z, radius, height, id))
    return patch
  }
  const forest: (Patch & { size: number; angle: number })[] = []
  function fir(x: number, z: number, size: number) {
    forest.push({ ...smallTree(x, z, 0.39 * size, 8 * size), size, angle: roll() * Math.PI * 2 })
  }
  let seed = 192013 ^ valley.seed
  function roll() {
    return (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  // Preserve the three gaps and seeded spacing uphill of Timber Run.
  // Skipping a single exclusion would renumber the rest of the forest.
  const clearings = plan.clearings.map(({ x, z }) => {
    const radius = 0.39 * (1.13 + 0.25 * roll())
    roll() // former rotation
    return { x, z, radius }
  })
  for (const p of Object.values(plan.pines)) fir(p.x, p.z, 1.24 + roll() * 0.21)
  const firstWild = forest.length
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
    const crowded = (p: Vec & { radius?: number }) =>
      (x - p.x) ** 2 + (z - p.z) ** 2 < (gapWidth + p.radius!) ** 2
    if (clearings.some(crowded) || forest.some(crowded)) continue
    fir(x, z, 0.72 + roll() * 0.77 - mask * 0.052)
  }
  // Holly Hollow keeps its mistletoe on the old tree. The cones grow on
  // the nearest suitable pine with room for a separate hanging cluster.
  const candidates = forest
    .slice(firstWild)
    .filter((t) => dist(t, orchard) >= 6.5 && t.size >= 1)
    .sort((a, b) => dist(a, orchard) - dist(b, orchard))
  for (const trunk of candidates) {
    const site = plan.fruitSite(trunk, forest, 3.51)
    if (!site) continue
    Object.assign(hollow, site, { trunk })
    break
  }
  if (!hollow.trunk) throw new Error('Missing Hollow pine on seed ' + valley.seed)
  smallTree(orchard.x, orchard.z, 0.68, 6)
  const birchTrees = birches.map(([x, z]) => smallTree(x, z, 0.71, 7.1))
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

  // Append the extra oaks and stick piles after the forest to preserve
  // collision and supply order across saves.
  for (let i = 10; i < 14; i++) {
    const id = 'wood' + i
    const position = sites[id]
    patches.push({ id, ...position, item: 'wood', capacity: oakYield, tool: 'axe' })
    obstacles.push(circle(position.x, position.z, 0.68, 8, id))
  }
  for (const id of ['stick7', 'stick8', 'stick9']) {
    patches.push({ id, item: 'stick', capacity: 14, ...sites[id] })
  }

  // The first firs planted support these boughs.
  function supportTree(id: string) {
    const tree = plan.pines[id]
    return forest.find((q) => q.x === tree.x && q.z === tree.z)!
  }
  for (const [id, high] of [
    ['switchback', 1],
    ['uphill', 1],
    ['fenWest', 2],
    ['fenEast', 2],
  ] as const) {
    patches.push({
      ...sites[id],
      id,
      item: 'cone',
      high,
      capacity: high === 1 ? 16 : 4,
      trunk: supportTree(id),
    })
  }

  // One bough for a pair and one for a stack of three.
  const coneSpruce = supportTree('crown')
  patches.push({
    id: 'crown2',
    trunk: coneSpruce,
    item: 'cone',
    high: 1,
    capacity: 16,
    ...sites.crown2,
  })
  patches.push({
    id: 'crown3',
    trunk: coneSpruce,
    item: 'cone',
    high: 2,
    capacity: 4,
    ...sites.crown3,
  })

  // At most two low, single cones. A shot, hand pick or axe cut spends
  // the same finite supply, independently of the high cluster above.
  let low = 0
  for (const id of ['uphill', 'switchback', 'fenWest', 'fenEast', 'crown']) {
    const trunk = supportTree(id)
    const site = plan.fruitSite(trunk, forest, 3.21)
    if (!site) continue
    patches.push({ ...site, id: 'lowCone' + low++, trunk, high: 0, capacity: 1, item: 'cone' })
    if (low === 2) break
  }

  // Keep the actual trunk sizes and rotations in the valley layout. A worker
  // needs the same length as the standing mesh without loading any artwork.
  const stands = new Map<string, Stand>()
  const smallTrees = new Map<string, Patch>()
  const supports = new Set(patches.map((p) => p.trunk))
  // Continue the original scenery random streams after the reachable trees.
  seed = 321 ^ valley.seed
  for (let i = 0; i < clearings.length * 2; i++) roll() // former height and tint
  for (const f of forest) {
    const gate = f.x === gateSpruce.x && f.z === gateSpruce.z
    const post =
      !supports.has(f) &&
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
      // Consume the same two rolls for every full-sized tree so the
      // special pines don't change the surrounding forest.
      const height = spruceHeight(f.x, f.z, f.size, roll())
      const tint = 0.819 + roll() * 0.393
      stands.set(
        f.id,
        supports.has(f)
          ? { model: 'WhitePine', width: f.size / 1.32, height: 1, angle: f.angle, tint: 1 }
          : { model: 'BlueSpruce', width: f.size, height, angle: f.angle, tint },
      )
    }
    smallTrees.set(f.id, stickTrees.get(f.id)!)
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

  const redwoods = plan.redwoods.map((tree, i) => ({
    id: 'redwood' + i,
    ...tree,
    heightScale: [1.38, 1.49, 1.62][i],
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

// Rebuild derived lookups in dependency order when the campaign changes.
// Nothing from the old forest can remain indexed under the new tree IDs.
const listeners = new Set<() => void>()
export function onYard(change: () => void) {
  listeners.add(change)
  change()
}
export function selectValley(seed: number) {
  if (seed === valley.seed) return
  if (!isMapSeed(seed)) throw new RangeError('Invalid valley seed')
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
