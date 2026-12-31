import { splitMix } from '../random.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { elevation, trailDistance } from './terrain.ts'
import { entrances, openGates, signposts } from './trail-network.ts'
import { alongTrail, type Trail, type Valley } from './valley.ts'

type Reservation = Vec & { r: number }
type Cliff = [x: number, z: number, w: number, d: number, h: number]
const shifted = (p: Vec, x: number, z: number) => ({ x: p.x + x, z: p.z + z })
const coords = ({ x, z }: Vec): [number, number] => [x, z]

// Reserve the large footprints and the entrances before planting anything.
// A radius includes the space needed to reach the object from the ground.
export function landmarks(v: Valley, chest: Vec) {
  const { nodes, arch, side, pond, river, frame } = v
  const { timber, split, grove, holly, fen, fork } = nodes
  const roll = splitMix(v.seed ^ 0x76a9e08b)
  const occupied: Reservation[] = []
  const reserve = (p: Vec, r: number) => {
    occupied.push({ ...p, r })
    return p
  }
  const open = (p: Vec, r: number, verge: number) => {
    const { x, z } = p
    if (
      Math.abs(x - frame.x) + r > 68 ||
      z - r < frame.north + 2 ||
      z + r > frame.south - 2 ||
      (Math.abs(x) - r < 24 && z + r > -15.5 && z - r < 27.25)
    )
      return false
    if (river.bank(x, z) < r + 1.2 || (x - pond.x) ** 2 + (z - pond.z) ** 2 < (r + 7.9) ** 2)
      return false
    if (
      v.meadows.some(
        (m) => m.frozen && (x - m.x) ** 2 + (z - m.z) ** 2 < (m.frozen.rx + r + 1) ** 2,
      )
    )
      return false
    if (occupied.some((q) => (x - q.x) ** 2 + (z - q.z) ** 2 < (r + q.r) ** 2)) return false
    return trailDistance(x, z) >= verge
  }
  const runes: [number, number, number, number][] = [
    [pond.x - 4.4, pond.z - 8.45, 1.67, 0.43],
    [pond.x, pond.z - 10.4, 2.32, 0.06],
    [pond.x + 4.4, pond.z - 8.5, 1.77, -0.45],
  ]
  for (const [x, z, r] of runes) reserve({ x, z }, r + 0.7)
  for (const sign of [-1, 1]) reserve(shifted(arch, sign * arch.halfSpan, 0), 1.61)
  for (const q of [holly, fen, fork, timber, split, grove]) reserve(q, 2.75)
  if (nodes.meadow) reserve(nodes.meadow, 3.05)
  for (const [x, z] of [
    [-24.24, -6.14],
    [24.26, -7.33],
    [24.28, 7.6],
  ])
    reserve({ x, z }, 1.58)
  const stable = (p: Vec, r: number, max: number) => {
    const h = elevation(p.x, p.z)
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      if (Math.abs(elevation(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) - h) > max) return false
    }
    return true
  }
  const signs = signposts(v, chest, (p) => open(p, 0.69, 2.93) && stable(p, 0.4, 0.41))
  for (const [x, z] of signs.flags) reserve({ x, z }, 1.24)
  // Prefer the first suitable ring around the intended spot. Spiral
  // through the unused wedges when a new connection occupies a clearing.
  function place(center: Vec, r: number, verge: number, spread = 0, check?: (q: Vec) => boolean) {
    const a = roll() * Math.PI * 2
    for (let i = 0; i < 5000; i++) {
      const d = i ? spread + 0.84 * Math.sqrt(i) : 0
      const t = a + i * 2.399963
      const p = shifted(center, d * Math.cos(t), d * Math.sin(t))
      if (open(p, r, verge) && (!check || check(p))) return reserve(p, r)
    }
    throw new Error('No room near ' + center.x + ', ' + center.z + ' on seed ' + v.seed)
  }

  // Give the cannon a turnout on a randomly chosen trail. Reserve a
  // passage to the trail as well as the rope stations and the breech.
  function battery() {
    const next = splitMix(v.seed ^ 0x81ce075a)
    const roads = v.links.filter((l) => l.length > 22 && l.to !== 'lane')
    for (let i = 0; i < 360; i++) {
      const road = roads[Math.floor(next() * roads.length)]
      const d = 6 + next() * (road.length - 12)
      const turn = alongTrail(road.path, d)
      const q = alongTrail(road.path, d + 1.75)
      const r = 5.55 + next() * 4.3
      const angle = bearing(turn, q) + (next() < 0.5 ? 1 : -1) * (1.15 + next() * 0.78)
      const p = shifted(turn, r * Math.sin(angle), -r * Math.cos(angle))
      if (!open(p, 3.85, 4.55) || !stable(p, 2.25, 0.71)) continue
      const ramp = Array.from({ length: 4 }, (_, j) =>
        shifted(p, ((turn.x - p.x) * (j + 1)) / 4, ((turn.z - p.z) * (j + 1)) / 4),
      )
      if (
        ramp.some(
          (a, j) =>
            !open(a, 2.6, 0) ||
            Math.abs(elevation(a.x, a.z) - elevation((ramp[j - 1] ?? p).x, (ramp[j - 1] ?? p).z)) >
              0.68 * dist(a, ramp[j - 1] ?? p),
        )
      )
        continue
      reserve(p, 3.85)
      for (const a of ramp) reserve(a, 2.6)
      return { ...p, yaw: bearing(p, turn) }
    }
    const p = place(shifted(pond, side * 12.4, 4), 3.85, 4.85, 0, (q) => stable(q, 2.25, 0.71))
    return { ...p, yaw: bearing(p, fen) }
  }
  const cannon = battery()
  const barrels = [
    place(shifted(split, -5.5, -2.5), 1, 2.8),
    place(shifted(split, 1.25, 4.4), 1, 2.8),
  ]
  const crane = place(shifted(split, 6 + roll() * 2, -5.6), 2.8, 4.95, 0, (p) =>
    stable(p, 1.85, 0.54),
  )
  const cliffs: Cliff[] = []
  for (let i = 0; i < 8; i++) {
    const a = i * 2.4 + roll() * 0.6,
      r = 10 + i * 1.24
    const w = 2.5 + roll() * 1.66,
      d = 1.33 + roll() * 1.06
    const h = 3.8 + roll() * 3.3
    const center = shifted(split, Math.sin(a) * r, Math.cos(a) * r)
    const radius = Math.hypot(w, d) + 0.78
    const p = place(center, radius, radius + 1.69)
    cliffs.push([p.x, p.z, w, d, h])
  }

  // Keep these three clearings uphill of Timber Run. Existing maps rely on
  // the reservations and the random stream for all subsequent landmarks.
  const clearings = [-5.25, 0, 6.4].map((x) =>
    place(shifted(timber, x, -10.34 + roll()), 1.92, 4.36),
  )
  const redwoods = [
    [5.5, 7],
    [-7.9, -0.55],
    [0, -9.6],
  ].map(([x, z]) =>
    place(shifted(grove, x + roll() * 2 - 1, z + roll() * 2 - 1), 3.43, 5.8, 0, (p) =>
      stable(p, 1.15, 0.44),
    ),
  )
  const orchard = place(shifted(holly, 2, -8), 2.56, 4.3, 0, (p) => stable(p, 1.2, 0.55))
  const birches = Array.from({ length: 8 }, (_, i) => {
    const phi = i * 2.4,
      r = 8 + roll() * 4
    const center =
      i === 7
        ? shifted(river.bridge, -side * 6.8, -8)
        : shifted(holly, r * Math.sin(phi), r * Math.cos(phi))
    return coords(place(center, 2.44, 4.28, 0, (p) => stable(p, 0.71, 0.46)))
  })

  const sites: Record<string, Vec> = {}
  const pines: Record<string, Vec> = {}
  function bough(id: string, center: Vec, dx: number, dz: number) {
    const trunk = place(center, 1.92, 4.55, 0, (p) => {
      const q = shifted(p, dx, dz)
      return open(q, 1.18, 0.45) && Math.abs(elevation(q.x, q.z) - elevation(p.x, p.z)) < 1.1
    })
    pines[id] = trunk
    sites[id] = reserve(shifted(trunk, dx, dz), 1.18)
  }
  const midway = (path: Vec[]) => path[Math.floor(path.length * 0.5)]
  const quarry = v.links.find((l) => l.from === 'split' || l.to === 'split')!
  const quarryRoad = quarry.path
  bough('uphill', shifted(fork, 0, -11), 3.44, 1.53)
  bough('switchback', midway(quarryRoad), -3.69, -0.79)
  bough('fenWest', shifted(pond, -10, -14.4), -1.26, -2.74)
  bough('fenEast', shifted(pond, 10, -14.4), -2.25, -1.85)
  const crown = (pines.crown = place(
    shifted(timber, -8.6, 6.2),
    1.91,
    4.48,
    0,
    (p) => open(shifted(p, -0.67, -4.09), 1.18, 0.4) && open(shifted(p, 1.86, -2.08), 1.18, 0.4),
  ))
  sites.crown2 = reserve(shifted(crown, -0.67, -4.09), 1.18)
  sites.crown3 = reserve(shifted(crown, 1.86, -2.08), 1.18)

  // Draw clearings with replacement. Several can follow the same trail,
  // leaving another gate with nothing nearby. The north lane runs into
  // the yard, so measure from the fence rather than the end of the path.
  const forage = splitMix(v.seed ^ 0x12cf7d65)
  const pick = <T>(a: T[]) => a[Math.floor(forage() * a.length)]
  const gates = openGates(v)
  function clearing(road: Trail, metres: number) {
    const p = alongTrail(road.path, metres)
    const a = alongTrail(road.path, metres - 1)
    const b = alongTrail(road.path, metres + 1)
    return { p, yaw: bearing(a, b) }
  }
  const pockets = Array.from({ length: 3 }, () => {
    const gate = pick(gates)
    const road = v.links.find((l) => l.from === gate || l.to === gate)!
    const start = road.from === gate
    const lead = dist(entrances[gate], start ? road.path[0] : road.path.at(-1)!)
    const d = Math.min(road.length - 1, lead + 3 + forage() * 23)
    return clearing(road, start ? d : road.length - d)
  })
  const closed = frame.closed && entrances[frame.closed]
  function scatter(id: string, { p, yaw }: ReturnType<typeof clearing>, large = false) {
    const a = yaw + (forage() < 0.5 ? 1 : -1) * (1.08 + forage())
    const r = 3.3 + forage() * 3.5
    const edge = shifted(p, r * Math.sin(a), -r * Math.cos(a))
    sites[id] = place(
      edge,
      large ? 1.24 : 1.02,
      large ? 3.08 : 2.2,
      0,
      (q) => (!closed || dist(q, closed) > 14) && stable(q, 0.76, 0.45),
    )
  }
  scatter('fallen0', pick(pockets), true)
  sites.fallen2 = place(shifted(holly, 4.2, 1.3), 1.24, 3.08)
  for (const id of [0, 1]) {
    scatter('stick' + id, pockets[id])
    scatter('stone' + id, forage() < 0.48 ? pockets[id] : pick(pockets))
  }
  scatter('stick5', pockets[2])
  // This full ten-stone pile belongs on the road to Split Crown.
  const d = quarry.length * (0.12 + forage() * 0.36)
  scatter('stone5', clearing(quarry, quarry.from === 'split' ? d : quarry.length - d))
  scatter('berry0', pick(pockets), true)
  scatter('berry1', pick(pockets), true)

  // The rest of the harvest follows the local hardwoods and basalt.
  const loose = (id: string, p: Vec) => {
    sites[id] = place(p, 1.02, 2.2)
  }
  const bush = (id: string, p: Vec) => {
    sites[id] = place(p, 1.24, 3.08)
  }
  for (let i = 0; i < 4; i++)
    bush('berry' + (i + 2), shifted(holly, 5.3 * Math.sin(i * 1.55), 5.3 * Math.cos(i * 1.55)))
  bush('berry6', shifted(fork, -5, -7))
  const fenRoad = v.links.find((l) => l.from === 'fen' || l.to === 'fen')!.path
  bush('berry7', nodes.meadow ? shifted(nodes.meadow, 5.8, 2.6) : alongTrail(fenRoad, 14))
  for (const [i, p] of [
    [2, holly],
    [3, shifted(holly, 0, -7)],
    [4, timber],
    [6, nodes.meadow ?? midway(fenRoad)],
    [7, shifted(fork, 4, -10)],
    [8, midway(quarryRoad)],
    [9, midway(v.routes.timber)],
  ] as const)
    loose('stick' + i, p)
  for (const [i, p] of [
    [2, holly],
    [3, midway(quarryRoad)],
    [4, split],
  ] as const)
    loose('stone' + i, p)
  for (let i = 0; i < 6; i++) {
    const [x, z, w, d] = cliffs[i]
    sites['ore' + i] = place({ x: x + w * 0.73, z: z + d + 2.45 }, 1.91, 3.73)
  }
  for (let i = 0; i < 14; i++) {
    const a = roll() * 6.283,
      d = 7 + roll() * 9
    const center =
      [fork, midway(quarryRoad), midway(v.routes.timber), arch, nodes.meadow][i] ??
      shifted(timber, d * Math.cos(a), d * Math.sin(a))
    sites['wood' + i] = place(center, 2.14, 3.92)
  }
  // Fit the new branches to trees that are already in the seeded forest.
  // Reserving an extra trunk before planting would renumber old save files.
  function fruitSite(trunk: Vec, trees: Vec[], reach: number) {
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * i) / 8
      const q = shifted(trunk, -Math.cos(a) * reach, Math.sin(a) * reach)
      if (!open(q, 1.18, 0.45) || dist(q, orchard) < 5) continue
      if (Math.abs(elevation(q.x, q.z) - elevation(trunk.x, trunk.z)) > 0.75) continue
      if (trees.every((t) => t === trunk || dist(q, t) > 2.38)) return reserve(q, 1.18)
    }
  }
  return {
    ...signs,
    fruitSite,
    sites,
    orchard,
    birches,
    redwoods,
    cliffs,
    arch,
    crane,
    runes,
    pines,
    cannon,
    barrels,
    clearings,
    reserved: occupied,
  }
}
