import { splitMix } from '../random.ts'
import { clamp, dist, type Vec } from './geometry.ts'
import { frameForSeed, type MapFrame } from './map-frame.ts'
import { makeRelief } from './relief.ts'

// Only this layout seed travels with a room. Use separate streams so a new
// stone, tree or drift doesn't change the next pass through the mountains.
export const west = { x: -23, z: 0 }
export const east = { x: 23, z: 1 }
export const lane = { x: -6.5, z: -8 }
export const southGate = { x: 0, z: 26.8, halfSpan: 3.5 }
export type Place = 'holly' | 'fen' | 'timber' | 'split' | 'grove' | 'fork'
export type Junction = Place | 'west' | 'east' | 'lane' | 'south' | 'meadow'
export type Trail = { from: Junction; to: Junction; path: Vec[]; length: number }
export type PathName = 'west' | 'east' | 'ridge' | 'split' | 'timber' | 'lane'
export type Trails = Record<PathName, Vec[]>
export type Pool = Vec & { rx: number; rz: number; yaw: number }
export type Meadow = Pool & { frozen?: Pool }
type Roll = () => number
type RunGate = 'lane' | 'west' | 'east'
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const point = (x: number, z: number) => ({ x, z })
const near = (p: Vec, q: Vec) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2
export function length(path: Vec[]) {
  let d = 0
  for (let i = 1; i < path.length; i++) d += dist(path[i - 1], path[i])
  return d
}
export function alongTrail(path: Vec[], metres: number) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      d = dist(a, b)
    if (d > 0 && metres <= d) {
      const t = Math.max(0, metres / d)
      return point(mix(a.x, b.x, t), mix(a.z, b.z, t))
    }
    metres -= d
  }
  return path.at(-1)!
}

// The entire frozen channel lies on one plane. Beyond the bridge
// and the two breakable ice sheets it winds and narrows.
function watercourse(roll: Roll, side: number, inland: boolean, frame: MapFrame) {
  // A lower crossing needs a broad flank beyond the deck. On a narrow
  // flank put the stream inland, where it can start nearer the centre.
  const space = side < 0 ? -frame.left : frame.right
  const z = inland ? mix(frame.north + 19, -49, roll()) : 6 - roll() * 21
  const x =
    side *
    (inland ? mix(15, Math.min(space - 35, 34), roll()) : mix(36, Math.min(space - 34, 43), roll()))
  const north = Math.max(frame.north - 1, z - 25 - roll() * 18)
  const south = inland ? Math.min(-27, z + 24 + roll() * 16) : frame.south + 1
  // Choose the elevation once the surrounding land is known.
  const creek = { x, z, w: 3.43, d: 13.05, h: 0 }
  const bridge = { x, z, w: 5, d: 2.7, h: 0 }
  const bend = roll() * 6.28
  const freq = 0.141 + roll() * 0.09
  const offset = (z: number) => Math.max(0, Math.abs(z - bridge.z) - creek.d)
  const center = (z: number) => {
    z = clamp(z, north, south)
    const d = offset(z)
    return (
      bridge.x +
      smooth(clamp(d / 15, 0, 1)) *
        (3.8 * Math.sin(z * freq + bend) + 1.9 * Math.cos(0.101 * z - bend))
    )
  }
  const width = (z: number) => {
    const d = offset(z)
    const ripple = (0.8 * Math.cos(0.31 * z + bend) - 0.92) * smooth(clamp((d - 2) / 9, 0, 1))
    const fromEnd = inland ? Math.min(z - north, south - z) : z - north
    return (creek.w + ripple) * Math.sqrt(smooth(clamp(fromEnd / 5, 0, 1)))
  }
  const level = (_z: number) => creek.h
  const head = center(north),
    foot = center(south)
  const bank = (x: number, z: number) => {
    if (z < north) return Math.hypot(x - head, z - north)
    if (inland && z > south) return Math.hypot(x - foot, z - south)
    return Math.max(Math.abs(x - center(z)) - width(z), z - south)
  }
  // Use the closest bend when fitting a whole clearing. The bank
  // directly east or west can be much farther away.
  const clearance = (p: Vec) => {
    let gap = Infinity
    for (let z = north; z <= south; z += 2)
      gap = Math.min(gap, Math.hypot(p.x - center(z), p.z - z) - width(z))
    return gap
  }
  return { bridge, creek, north, south, center, width, level, bank, clearance }
}

type Landmark = Exclude<Place, 'fork' | 'timber'>
// Pick the order of the visits separately from the shape of the valley.
// Otherwise the easiest combination to fit wins most of the retries.
function itinerary(roll: Roll, frame: MapFrame, runGate: RunGate) {
  const outer = runGate !== 'lane'
  // Keep the stream off the downhill flank. A central run can put the
  // lower crossing on either side as long as its gate is open.
  const avoid = outer ? runGate : frame.closed
  const side = avoid === 'west' ? 1 : avoid === 'east' || roll() < 0.5 ? -1 : 1
  const across = side < 0 ? -frame.left : frame.right
  const inland =
    across < 71 || (outer && frame.closed === (side < 0 ? 'west' : 'east')) || roll() < 0.5
  let [low, opposite, upper]: Landmark[] = ['holly', 'grove', 'fen']
  const r = roll()
  if (r < 0.25) [upper, low] = [low, upper]
  else if (r < 0.5) [upper, opposite] = [opposite, upper]
  if (roll() < 0.5) [low, opposite] = [opposite, low]
  let inner: Landmark = 'split'
  // Sometimes the quarry perches on a lower bluff and the path over
  // the pass leads from the redwoods to the fen.
  if (inland && upper === 'fen' && roll() < 0.48) {
    low = 'holly'
    opposite = 'split'
    inner = 'grove'
  } else if (roll() < 0.44) [inner, upper] = [upper, inner]
  // Keep the mouth of the fen clear of the central lane on a side run.
  if (outer && opposite === 'fen') [opposite, low] = [low, opposite]
  return { side, inland, low, opposite, inner, upper, runGate }
}

function stations(roll: Roll, frame: MapFrame, plan: ReturnType<typeof itinerary>) {
  const { side, inland, low, opposite, inner, upper, runGate } = plan
  const outer = runGate !== 'lane'
  const river = watercourse(roll, side, inland, frame)
  const { bridge } = river
  const flank = (from: number, to: number) => side * mix(from, to, roll())
  const width = (dir: number) => (dir < 0 ? -frame.left : frame.right)
  const south = frame.closed === 'south' ? undefined : southGate
  // Extend the back trail towards a closed side gate, where it becomes
  // the main way into that valley. The lower river is always across town.
  const dir = outer && inland ? side : -side
  const meadow = south
    ? point(dir * mix(25, Math.min(47, width(dir) - 15), roll()), frame.south - 9.5 - 3 * roll())
    : undefined
  const positions = {} as Record<Landmark, Vec>
  // The mouth of the fen is on its near shore, with standing stones on
  // the back bank. Leave room for both when fitting the next landmark.
  const shore = (p: Vec) => point(p.x, p.z - 8.6)
  const placed: Vec[] = []
  function place(name: Landmark, candidate: () => Vec) {
    for (let i = 0; i < 20; i++) {
      let p = candidate()
      if (name === 'fen') p = point(Math.round(p.x), Math.round(p.z - 8.6) + 8.6)
      const footprint = name === 'fen' ? [p, shore(p)] : [p]
      if (name === 'fen') {
        const center = shore(p)
        // The rune stones ring the pond well beyond the shore. Keep a
        // real saddle between them and the nearest bend in the stream.
        if (river.clearance(center) < 16.5) continue
      }
      if (
        footprint.some(
          (q) =>
            q.z < frame.north + 13 ||
            q.x < frame.left + 13 ||
            q.x > frame.right - 13 ||
            river.bank(q.x, q.z) < 12 ||
            placed.some((o) => near(q, o) < 29 ** 2) ||
            (meadow && near(q, meadow) < 24 ** 2),
        )
      )
        continue
      positions[name] = p
      placed.push(...footprint)
      return true
    }
    return false
  }
  const bank = width(side) - 13.6,
    oppositeBank = width(-side) - 13.6
  function foothill(name: Landmark, sign: number) {
    const x = sign * mix(37, Math.min(width(sign) - 13.6, 63), roll())
    // Approach southern fen sites from the meadow. A direct side gate
    // approach would cut across the pond on the back of the clearing.
    const closed = frame.closed === (sign < 0 ? 'west' : 'east')
    const deep = south && (name !== 'fen' || closed) && roll() < 0.51
    const z = deep ? 3 + roll() * 23 : -8 - roll() * (sign === side ? 18 : 27)
    return point(x, z)
  }
  if (
    !place(low, () =>
      inland
        ? foothill(low, side)
        : point(
            flank(Math.abs(bridge.x) + (low === 'fen' ? 19.9 : 16.1), bank),
            bridge.z - 9 - 21 * roll(),
          ),
    )
  )
    return
  if (
    !place(opposite, () =>
      outer ? point(lane.x + (roll() - 0.5) * 14, -26 - roll() * 5) : foothill(opposite, -side),
    )
  )
    return

  // Reserve the downhill line early. Leave a straight 11 m launch
  // through the arch even when the fork sits on an outer slope.
  const middleRun = !outer && roll() < 0.5
  const timber = point(
    inland || outer
      ? middleRun
        ? flank(-11, 4)
        : flank(-oppositeBank, -31)
      : mix(frame.left + 14, frame.right - 14, roll()),
    mix(frame.north + 13.5, Math.min(-58, frame.north + 33), roll()),
  )
  const fork = outer
    ? point(flank(-Math.min(48, oppositeBank + 3), -38), -12 - roll() * 8)
    : point(-5 + timber.x * 0.12 + (roll() - 0.5) * 7, -24 - 7 * roll())
  if (
    placed.some((p) => near(timber, p) < 31 ** 2 || near(fork, p) < 22 ** 2) ||
    river.clearance(timber) < 21.5 ||
    river.clearance(point(timber.x, timber.z + 9)) < 17 ||
    near(timber, fork) < 36 ** 2
  )
    return
  placed.push(timber, fork)
  const edge = (name: Landmark) => frame.north + (name === 'fen' ? 22.1 : 13.5)
  const ridge = (name: Landmark) => mix(edge(name), -50, roll())
  if (
    !place(upper, () =>
      inland
        ? point(
            flank(Math.max(Math.abs(bridge.x) + (upper === 'fen' ? 20 : 16), bank - 17), bank),
            mix(Math.max(edge(upper), bridge.z - 16), Math.min(-46, bridge.z + 12), roll()),
          )
        : point(mix(frame.left + 14, frame.right - 14, roll()), ridge(upper)),
    )
  )
    return
  if (
    !place(inner, () =>
      point(
        inland
          ? middleRun
            ? flank(-oppositeBank, -30)
            : flank(-12, 4)
          : mix(frame.left + 14, frame.right - 14, roll()),
        ridge(inner),
      ),
    )
  )
    return
  const pond = {
    ...shore(positions.fen),
    r: 5.85,
    h: 0.74 + roll() * 1.85 + 11 * smooth(clamp((-positions.fen.z - 9) / 73, 0, 1)),
  }
  const arch = { x: timber.x, z: timber.z + 9, halfSpan: 3.46 }
  const nodes = { west, east, lane, fork, ...positions, timber, south, meadow }
  return { nodes, river, pond, arch, side, plan, frame }
}
type Stations = NonNullable<ReturnType<typeof stations>>

// Sample a smooth centreline with one broad detour and a second, shorter
// bend. End slopes align the downhill run with the spruce arch and the lane.
function curve(a: Vec, b: Vec, bend: number, wave: number, run = false) {
  const d = dist(a, b),
    n = Math.ceil(d / 2.35)
  // A diagonal run can span nearly the width of a mountain in a short
  // drop. Reserve more of the downhill distance for each turn so the
  // runners can change direction before crossing the slope.
  const ease = run ? clamp((Math.abs(b.x - a.x) / (b.z - a.z) - 0.65) * 0.75, 0, 1.1) : 0
  const nx = (a.z - b.z) / d,
    nz = (b.x - a.x) / d
  const path = [a]
  for (let i = 1; i < n; i++) {
    const t = i / n
    const w = bend * Math.sin(Math.PI * t) + wave * Math.sin(2 * Math.PI * t)
    path.push(
      run
        ? point(
            mix(a.x, b.x, smooth(t)) + w * Math.sin(Math.PI * t),
            mix(a.z, b.z, t + ease * (t - smooth(t))),
          )
        : point(mix(a.x, b.x, t) + nx * w, mix(a.z, b.z, t) + nz * w),
    )
  }
  path.push(b)
  return path
}
function crosses(a: Vec, b: Vec, c: Vec, d: Vec) {
  const side = (p: Vec, q: Vec, v: Vec) => (q.x - p.x) * (v.z - p.z) - (q.z - p.z) * (v.x - p.x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

function roads(s: Stations, roll: Roll, extras: number, requireJoined: boolean, reroute = false) {
  const { river, nodes, pond, side, arch, frame } = s
  const { fork, timber } = nodes
  const links: Trail[] = []
  const reach = 14
  const bounds: { left: number; right: number; north: number; south: number }[] = []
  const routes = {} as Trails
  if (frame.closed === 'east' || frame.closed === 'west') routes[frame.closed] = []
  // Track connections outside the square. Adding a short trail between
  // two already linked camps does not open up a new route home.
  const network = new Map<Junction, Junction>()
  const degree = new Map<Junction, number>()
  function root(k: Junction) {
    while (network.has(k)) k = network.get(k)!
    return k
  }
  function add(key: string, from: Junction, to: Junction, path: Vec[]) {
    // Expand each trail's bounds once. Most trial bends are too far
    // away to require comparisons with its individual segments.
    const box = { left: Infinity, right: -Infinity, north: Infinity, south: -Infinity }
    for (const { x, z } of path) {
      box.left = Math.min(box.left, x - reach)
      box.right = Math.max(box.right, x + reach)
      box.north = Math.min(box.north, z - reach)
      box.south = Math.max(box.south, z + reach)
    }
    bounds.push(box)
    links.push({ from, to, path, length: length(path) })
    Object.assign(routes, { [key]: path })
    for (const k of [from, to]) degree.set(k, (degree.get(k) ?? 0) + 1)
    const a = root(from),
      b = root(to)
    if (a !== b) network.set(a, b)
  }
  // Leave a straight lead at the open gates and both ends of the bridge
  // to allow a galloping horse and trailer through the narrow openings.
  const { low, opposite, inland, upper, inner, runGate } = s.plan
  const gate = side < 0 ? 'west' : 'east'
  const other = side > 0 ? 'west' : 'east'
  const { bridge } = river
  const entry = point(bridge.x - 7 * side, bridge.z)
  const exit = point(bridge.x + 7 * side, bridge.z)
  function approach(key: 'west' | 'east', destination: Landmark) {
    const g = nodes[key]
    const dir = Math.sign(g.x)
    const throat = point(dir * 29, g.z)
    const end = nodes[destination]
    // Keep curves outside the fence and turn back inland beyond the
    // evergreens which frame the exit.
    const outward = end.z < g.z ? dir : -dir
    const room = smooth(Math.min(1, dist(throat, end) / 30)) ** 2
    const path = curve(throat, end, outward * (roll() * 6 + 1) * room, (roll() - 0.5) * 3 * room)
    if (
      path.some(
        (p) =>
          river.bank(p.x, p.z) < 6 ||
          near(p, pond) < 8.4 ** 2 ||
          p.x < frame.left + 7 ||
          p.x > frame.right - 7,
      )
    )
      return false
    add(key, key, destination, [g, ...path])
    return true
  }
  if (runGate === 'lane' && frame.closed !== other && !approach(other, opposite)) return
  if (inland) {
    if (frame.closed !== gate && !approach(gate, low)) return
  } else {
    const g = nodes[gate]
    const lead = point(side * 27.5, g.z)
    const n = Math.ceil(dist(lead, entry) / 1.9)
    const crossing = Array.from({ length: n }, (_, i) => {
      const t = i / n
      return point(mix(lead.x, entry.x, t), mix(lead.z, entry.z, smooth(t)))
    })
    const end = nodes[low]
    const bend = Math.min(4, Math.abs(end.z - bridge.z) * 0.14)
    const far = curve(exit, end, bend * side, (roll() - 0.5) * 1.4)
    add(gate, gate, low, [g, ...crossing, entry, bridge, ...far])
  }
  const laneHead = point(lane.x, -18)
  const north = runGate === 'lane' ? 'fork' : opposite
  add('lane', north, 'lane', [
    ...curve(nodes[north], laneHead, 0, 0, true),
    point(lane.x, -15),
    lane,
    point(lane.x, -2),
  ])
  if (runGate !== 'lane') {
    // Elliptical runout with a south-facing entry and a straight finish.
    const g = nodes[runGate],
      lead = g.x + Math.sign(g.x) * 3.5
    const path = [fork]
    for (let i = 1; i <= 12; i++) {
      const a = (i * Math.PI) / 24
      path.push(point(mix(lead, fork.x, Math.cos(a)), mix(fork.z, g.z, Math.sin(a))))
    }
    add(runGate, 'fork', runGate, [...path, g])
  }

  // Price alternative bends in metres of detour, with hard exclusions
  // for water, landmark footprints and accidental crossings. A junction
  // can fan out for a few metres before the separate tracks must diverge.
  const full = (name: Junction) => reroute && (degree.get(name) ?? 0) >= 3
  const spacing = reroute ? 7.6 : 6.2
  const spread = reroute ? 0.8 : 0.52
  function score(
    path: Vec[],
    a: Place | 'meadow',
    b: Place,
    target: number,
    crossing = false,
    best = Infinity,
  ) {
    let cost = Math.abs(length(path) - target)
    if (cost >= best) return Infinity
    for (let i = 1; i < path.length; i++) {
      const p = path[i]
      if (
        p.x < frame.left + 7 ||
        p.x > frame.right - 7 ||
        p.z < frame.north + 7 ||
        p.z > frame.south - 6 ||
        (Math.abs(p.x) < 27.5 && p.z > -19 && p.z < 30.5) ||
        near(p, pond) < (a === 'fen' || b === 'fen' ? 8.4 : 17.5) ** 2 ||
        (p.z < pond.z - 3 && Math.abs(p.x - pond.x) < 9.5 && near(p, pond) < 16 ** 2)
      )
        return Infinity
      // Only the abutments need a narrow shelf. Give the approach room
      // to climb clear of the ice as it turns away from the bridge.
      const clearance = crossing
        ? mix(3.25, 6, clamp((Math.abs(p.z - bridge.z) - 2) / 6, 0, 1))
        : a === 'timber' && b === 'fork'
          ? 11.5
          : 8.7
      if (p !== bridge && river.bank(p.x, p.z) < clearance) return Infinity
      if (
        (a !== 'timber' || b !== 'fork') &&
        Math.abs(p.z - arch.z) < 4.5 &&
        Math.abs(p.x - arch.x) < 7.3
      )
        return Infinity
      if (Math.abs(p.z - arch.z) < 2.65 && Math.abs(Math.abs(p.x - arch.x) - arch.halfSpan) < 2.98)
        return Infinity
      for (const k of ['grove', 'timber', 'split', 'holly', 'fen', 'fork'] as const) {
        if (a !== k && b !== k && near(p, nodes[k]) < 14 ** 2) return Infinity
      }
      for (let k = 0; k < links.length; k++) {
        const box = bounds[k]
        if (p.x < box.left || p.x > box.right || p.z < box.north || p.z > box.south) continue
        const other = links[k]
        const shared =
          other.from === a || other.to === a ? a : other.from === b || other.to === b ? b : null
        const radius = shared ? Math.min(spacing, spread * dist(p, nodes[shared]!)) : spacing
        for (let j = 1; j < other.path.length; j++) {
          const q = other.path[j]
          const d2 = near(p, q)
          if (d2 > reach ** 2) continue
          if (crosses(path[i - 1], p, other.path[j - 1], q)) return Infinity
          if (d2 < radius * radius) {
            if (reroute || (radius > 3.8 && d2 < 3.7 ** 2)) return Infinity
            cost += 0.24 * (radius - dist(p, q))
            if (cost >= best) return Infinity
          }
        }
      }
    }
    return cost
  }
  function connect(a: Place | 'meadow', b: Place, run = false) {
    if (full(a) || full(b)) return
    const start = run ? point(arch.x, arch.z + 2) : nodes[a]!,
      end = nodes[b]
    const d = dist(start, end)
    const target = d * (1.02 + roll() * (run ? 0.14 : 0.32))
    let best = Infinity,
      route: Vec[] | undefined
    for (let i = 0; i < 22; i++) {
      const bend = i === 0 ? 0 : (roll() - 0.5) * Math.min(0.58 * d, 29)
      const wave = i === 0 ? 0 : (roll() - 0.5) * Math.min(0.3 * d, 15)
      let path: Vec[]
      const uphill = a === 'fen' ? end : b === 'fen' ? start : undefined
      if (uphill && uphill.z < pond.z && i % 2) {
        // The fen opens to the south. To reach the upper slope, test a
        // path following either shoreline clear of the standing stones.
        const dir = i % 4 === 1 ? 1 : -1
        const r = dir * (10.4 + (i % 11) * 0.42)
        const exit = point(pond.x + r, pond.z - 1.2)
        path = [
          nodes.fen,
          point(pond.x + r * 0.58, pond.z + 7.5),
          point(pond.x + r * 0.91, pond.z + 4),
          ...curve(exit, uphill, bend * 0.75, wave * 0.65),
        ]
        if (b === 'fen') path.reverse()
      } else path = curve(start, end, bend, wave, run)
      const cost = score(path, a, b, target, false, best)
      if (cost < best) {
        best = cost
        route = path
        if (best < 0.55) break
      }
    }
    if (route) return run ? [timber, point(arch.x, arch.z), ...route] : route
  }
  const sled = connect('timber', 'fork', true)
  if (!sled) return
  add('timber', 'timber', 'fork', sled)
  const places: Place[] = ['holly', 'fen', 'fork', 'split', 'timber', 'grove']
  const choices = places
    .flatMap((a, i) =>
      places.slice(i + 1).flatMap((b) => {
        const d = dist(nodes[a], nodes[b])
        if (d > 81 || (a === 'fork' && b === 'timber')) return []
        // The downhill trail and gate already use two arms at the fork.
        // Reserve its last arm for a flank with no other good connection.
        const reserve = reroute && (a === 'fork' || b === 'fork') ? 42 : 0
        return [{ a, b, price: d * (0.64 + roll() * 0.8) + reserve }]
      }),
    )
    .sort((a, b) => a.price - b.price)
  // Grow a spanning tree outwards from the gates. Reserve the far bank
  // of an upland stream until there is a trail over the bridge to it.
  const reached = new Set<Place>(['fork', 'timber', low, opposite])
  const used = new Set<(typeof choices)[number]>()
  while (reached.size < places.length - Number(inland)) {
    const edge = choices.find(
      (e) =>
        !used.has(e) &&
        reached.has(e.a) !== reached.has(e.b) &&
        (!inland || (e.a !== upper && e.b !== upper)),
    )
    if (!edge) return
    used.add(edge)
    const [a, b] = reached.has(edge.a) ? [edge.b, edge.a] : [edge.a, edge.b]
    const path = connect(a, b)
    if (!path) continue
    add(a === 'split' || opposite === 'split' ? 'split' : 'ridge', a, b, path)
    reached.add(a)
  }
  if (inland) {
    const end = nodes[upper]
    // At a high pass both halves grade independently into the level
    // abutments. Only this trail may enter the middle of the stream.
    let best = Infinity,
      cross: { path: Vec[]; from: Place } | undefined
    for (const from of [inner, 'fork', 'timber'] as const) {
      if (full(from)) continue
      const a = nodes[from]
      const direct = dist(a, entry)
      const target = direct * 1.08 + 14 + dist(exit, end)
      const penalty = from === inner ? 0 : inner === 'grove' && upper === 'fen' ? 48 : 9
      if (target + penalty >= best) continue
      for (let i = 0; i < 14; i++) {
        const bend = i === 0 ? 0 : (roll() - 0.5) * Math.min(22, direct * 0.57)
        const wave = i === 0 ? 0 : (roll() - 0.5) * Math.min(8, direct * 0.18)
        const approach = curve(a, entry, bend, wave)
        const far = curve(exit, end, (roll() - 0.5) * 5, (roll() - 0.5) * 2)
        const path = [...approach, bridge, ...far]
        const cost = score(path, from, upper, target, true) + target + penalty
        if (cost < best) {
          best = cost
          cross = { from, path }
        }
      }
    }
    if (!cross) return
    add(upper === 'split' ? 'split' : 'ridge', cross.from, upper, cross.path)
    const edge = choices.find(
      (e) => (e.a === upper && e.b === cross.from) || (e.b === upper && e.a === cross.from),
    )
    if (edge) used.add(edge)
  }
  // Sometimes that last bridge really is the only way across. Other
  // valleys have a second, longer path round the head of the stream.
  const secluded = inland && roll() < (upper === 'fen' ? 0.47 : 0.14)
  let loops = 0
  if (nodes.south && nodes.meadow) {
    // Turn well behind the south wall, using a full quarter arc and a
    // few metres of level ground to reach the meadow.
    const g = nodes.south,
      end = nodes.meadow
    const dir = Math.sign(end.x)
    const rx = dir * Math.min(Math.abs(end.x) - 5, (end.z - g.z) * 1.45)
    const path: Vec[] = [g]
    for (let i = 1; i <= 12; i++) {
      const a = (i * Math.PI) / 24
      path.push(point(rx * (1 - Math.cos(a)), mix(g.z, end.z, Math.sin(a))))
    }
    path.push(between(path.at(-1)!, end), end)
    add('south', 'south', 'meadow', path)
    // When the flank is walled, this trail replaces its missing entrance.
    const required = frame.closed === 'west' || frame.closed === 'east'
    if (required || extras) {
      const destination = dir === side ? low : runGate === 'lane' ? opposite : 'fork'
      const way = connect('meadow', destination)
      if (!way && (required || requireJoined)) return
      if (way) add(required ? 'back' : 'link' + loops++, 'meadow', destination, way)
    }
  }
  // First join separate valleys. Among equivalent links prefer an
  // onward trail from a dead end to another arm on a busy junction.
  while (loops < extras) {
    let next: (typeof choices)[number] | undefined
    let best = Infinity
    for (const edge of choices) {
      const { a, b, price } = edge
      if (used.has(edge) || (secluded && (a === upper || b === upper))) continue
      const score = price + (root(a) === root(b) ? 500 : 0) + 65 * (degree.get(a)! + degree.get(b)!)
      if (score < best) {
        best = score
        next = edge
      }
    }
    if (!next) break
    used.add(next)
    const { a, b } = next
    if (requireJoined && root(a) === root(b) && places.some((k) => root(k) !== root('lane'))) return
    const path = connect(a, b)
    if (path) add('link' + loops++, a, b, path)
  }
  const joined = [...degree.keys()].every((k) => root(k) === root('lane'))
  if (requireJoined && !joined) return
  return { links, routes, loops, joined }
}

// Sign arrows aim 7.5 m down each trail. A player arriving at a fork
// should see at most two ways forward, with clearly separated tracks.
function clearJunctions(s: Stations, links: Trail[]) {
  for (const name of Object.keys(s.nodes)) {
    const arms = links.filter((l) => l.from === name || l.to === name)
    if (arms.length < 3) continue
    if (arms.length > 3) return false
    const tips = arms.map((l) => alongTrail(l.path, l.from === name ? 7.5 : l.length - 7.5))
    for (let i = 1; i < tips.length; i++)
      for (let j = 0; j < i; j++) if (near(tips[i], tips[j]) < 5.4 ** 2) return false
  }
  // Leave a strip of untouched snow between the two-metre shoulders
  // outside a shared clearing. Close parallel tracks read as a second fork.
  for (let i = 1; i < links.length; i++) {
    const a = links[i]
    for (let j = 0; j < i; j++) {
      const b = links[j]
      const shared =
        a.from === b.from || a.from === b.to
          ? s.nodes[a.from]
          : a.to === b.from || a.to === b.to
            ? s.nodes[a.to]
            : undefined
      for (const p of a.path) {
        if (shared && near(p, shared) < 10 ** 2) continue
        for (const q of b.path) {
          if (near(p, q) >= 6.65 ** 2) continue
          if (!shared || near(q, shared) >= 10 ** 2) return false
        }
      }
    }
  }
  return true
}

// The two ice patches in the square move between clear pockets. Preserve
// a dry entrance, dry starter piles and the whole ten-player formation.
function puddles(roll: Roll) {
  return [-1, 1].map((side) => {
    const upper = roll() < 0.5
    const x = side * (12.8 + 2.8 * roll())
    const z = upper ? 4.1 + roll() * 1.55 : 15.1 + 4.5 * roll()
    return {
      x,
      z,
      rx: 3.05 + roll() * 1.68,
      rz: 1.67 + roll() * (upper ? 0.6 : 1.26),
      yaw: (roll() - 0.5) * (upper ? 0.54 : 0.95),
    }
  })
}
function clearings(s: Stations, links: Trail[], roll: Roll) {
  const meadows: Meadow[] = []
  const trails = links.flatMap((l) => l.path)
  const count = 2 + Math.floor(roll() * 3)
  for (let i = 0; i < 240 && meadows.length < count; i++) {
    const p = point(s.frame.x + roll() * 114 - 57, s.frame.z - 51 + roll() * 108)
    if (
      (Math.abs(p.x) < 36 && p.z > -28 && p.z < 37) ||
      s.river.bank(p.x, p.z) < 12 ||
      near(p, s.pond) < 18 ** 2 ||
      meadows.some((m) => near(p, m) < 24 ** 2) ||
      Object.values(s.nodes).some((n) => n && near(n, p) < 17 ** 2) ||
      trails.some((v) => near(p, v) < 12 ** 2)
    )
      continue
    const yaw = roll() * Math.PI
    const frozen =
      !meadows.length || roll() < 0.46
        ? { ...p, yaw, rx: 3.65 + roll() * 1.55, rz: 2 + roll() * 1.26 }
        : undefined
    meadows.push({ ...p, yaw, rx: 12 + roll() * 5, rz: 8 + roll() * 4, frozen })
  }
  if (s.nodes.meadow) meadows.push({ ...s.nodes.meadow, yaw: 0, rx: 15, rz: 10 })
  return meadows
}
const between = (a: Vec, b: Vec, t = 0.5) => point(mix(a.x, b.x, t), mix(a.z, b.z, t))

// Check the angle between two directions without computing their headings.
function tight(a: Vec, p: Vec, b: Vec, cosine: number) {
  const dx = p.x - a.x,
    dz = p.z - a.z,
    ex = b.x - p.x,
    ez = b.z - p.z
  return dx * ex + dz * ez < cosine * Math.sqrt((dx * dx + dz * dz) * (ex * ex + ez * ez))
}

// Split a quadratic when its control edges turn by more than about 13°.
// The 10 cm cutoff keeps a very short control edge from adding tiny
// segments to the trail-distance index used by the snow and forest.
function appendArc(out: Vec[], p: Vec, q: Vec, r: Vec) {
  if (tight(p, q, r, 0.976) && near(p, r) > 0.1 ** 2) {
    const u = between(p, q),
      v = between(q, r),
      m = between(u, v)
    appendArc(out, p, u, m)
    appendArc(out, m, v, r)
  } else out.push(r)
}

// Round only after selecting the network, when we can tell a through
// trail from a fork and share tangents between the two arms of a bend.
function softenTrails(s: Stations, links: Trail[]) {
  const { bridge } = s.river
  const runout = (p: Vec) => p === s.nodes.timber || p === s.nodes.fork
  const handles = new Map<Vec, Map<Trail, Vec>>()
  for (const node of Object.values(s.nodes)) {
    if (!node) continue
    const roads = links.filter((l) => l.path[0] === node || l.path.at(-1) === node)
    if (roads.length !== 2) continue
    // Both arms of a through trail leave the clearing on one tangent.
    // Use a few metres of each arm to avoid amplifying a tiny end segment.
    const [a, b] = roads.map((l) => alongTrail(l.path, l.path[0] === node ? 8 : l.length - 8))
    // A shorter runout leaves room for the ski arch and north gate.
    const scale = (runout(node) ? 5.4 : 6.25) / Math.max(1, dist(a, b))
    const dx = (a.x - b.x) * scale,
      dz = (a.z - b.z) * scale
    // Shorten just the pond-facing handle to keep the turn on dry land.
    const arm = (sign: number) => {
      const reach = node === s.nodes.fen && dz * sign < -3.1 ? -3.1 / dz : sign
      return point(node.x + dx * reach, node.z + dz * reach)
    }
    handles.set(
      node,
      new Map([
        [roads[0], arm(1)],
        [roads[1], arm(-1)],
      ]),
    )
  }
  for (const road of links) {
    const path = road.path
    const at = path.indexOf(bridge)
    const gate = road.from === 'west' || road.from === 'east'
    const out: Vec[] = []
    function round(raw: Vec[]) {
      const a = raw[0],
        b = raw.at(-1)!
      const start = handles.get(a)?.get(road),
        end = handles.get(b)?.get(road)
      const knots = [a]
      if (start) knots.push(start)
      for (const p of raw.slice(1, -1)) {
        // A junction close to a gate or bridge can have a short arm.
        // Keep the control point leading onto the straight section.
        const fixed =
          (at > 0 && p.z === bridge.z) ||
          (gate && p === raw[1]) ||
          (road.to === 'lane' && p.z >= -18)
        if (
          !fixed &&
          ((start && near(a, p) < (runout(a) ? 8 : 9) ** 2) ||
            (end && near(b, p) < (runout(b) ? 8 : 9) ** 2))
        )
          continue
        knots.push(p)
      }
      if (end) knots.push(end)
      knots.push(b)
      // A clearing's handles are farther apart than the normal trail
      // samples. Ease the return onto the track over the next two knots.
      for (let i = 2; i < knots.length - 2; i++) {
        if ((i === 2 && start) || (i === knots.length - 3 && end) || road.to === 'lane')
          knots[i] = between(knots[i], between(knots[i - 1], knots[i + 1]), 0.26)
        // Lead a steep bank approach into the bridge before the final
        // turn. Leave any node or fork attached to the bank untouched.
        if (
          at > 0 &&
          !gate &&
          ((i === 2 && a.z === bridge.z) || (i === knots.length - 3 && b.z === bridge.z))
        ) {
          const p = knots[i],
            dx = p.x - bridge.x
          const push = clamp(10 - Math.abs(dx), 0, 2.2)
          knots[i] = point(p.x + Math.sign(dx) * push, p.z)
        }
      }
      // Adjacent quadratic arcs share a tangent at the edge midpoint.
      out.push(a)
      if (knots.length === 2) out.push(b)
      for (let i = 1; i < knots.length - 1; i++) {
        const q = knots[i],
          r = knots[i + 1]
        appendArc(out, out.at(-1)!, q, i === knots.length - 2 ? r : between(q, r))
      }
    }
    const lead = gate ? point(path[0].x + Math.sign(path[0].x) * 1.65, path[0].z) : path[0]
    if (gate) out.push(path[0])
    if (at < 0) {
      if (gate) {
        const throat = path[1]
        round([lead, throat, ...path.slice(2).filter((p) => near(p, throat) > 5 ** 2)])
      } else round(path)
    } else {
      // The bridge deck and the short runouts beside the rails stay level
      // and straight, even with a sharp bend on either bank.
      const bank = (side: number) => point(bridge.x + side * 5.35, bridge.z)
      const approach = (side: number) => point(bridge.x + side * 8.25, bridge.z)
      const side = s.side
      const entry = bank(-side),
        exit = bank(side)
      if (gate) {
        const t = Math.min(0.5, 0.24 + 0.024 * Math.abs(lead.z - bridge.z))
        round([
          lead,
          point(mix(lead.x, entry.x, t), lead.z),
          point(mix(entry.x, lead.x, t), bridge.z),
          entry,
        ])
      } else
        round([
          ...path.slice(0, at - 1).filter((p) => near(p, path[at - 1]) > 5 ** 2),
          approach(-side),
          entry,
        ])
      out.push(bridge)
      round([
        exit,
        approach(side),
        ...path.slice(at + 2).filter((p) => near(p, path[at + 1]) > 5 ** 2),
      ])
    }
    // A series of individually smooth turns may still be compressed
    // into a few steps. Check the final line on a 4 m span before
    // committing a route. Leave a dry verge at the fen, too.
    let travel = 0
    for (let i = 1; i < out.length; i++) {
      const p = out[i],
        a = out[i - 1],
        b = out[i + 1]
      travel += dist(a, p)
      if (near(p, s.pond) < 6.8 ** 2) return false
      if (b && tight(a, p, b, 0.955)) return false
      if (
        b &&
        near(a, b) < 2.8 ** 2 &&
        tight(alongTrail(out, travel - 2), p, alongTrail(out, travel + 2), 0.58)
      )
        return false
    }
    // The Atlas, gameplay and terrain share this same array.
    path.splice(0, path.length, ...out)
    road.length = travel
  }
  for (const [node, arms] of handles) {
    const [a, b] = [...arms.keys()].map((l) =>
      alongTrail(l.path, l.path[0] === node ? 2 : l.length - 2),
    )
    if (tight(a, node, b, 0.9)) return false
  }
  return true
}

export function generateValley(seed: number) {
  const frame = frameForSeed(seed)
  const roll = splitMix(seed)
  const draw = roll()
  // Joining N independent entrance trails takes at least N - 1 links.
  // Keep a few quiet valleys with fewer connections from the outset.
  const joinAll = 2 + Number(frame.four)
  const extras = draw < 0.018 ? 0 : draw < 0.075 ? 1 : draw < 0.44 ? joinAll : draw < 0.67 ? 3 : 4
  const order = splitMix(seed ^ 0x4769704)
  const runGate: RunGate =
    order() < 0.61
      ? 'lane'
      : frame.closed === 'west'
        ? 'east'
        : frame.closed === 'east' || order() < 0.5
          ? 'west'
          : 'east'
  let plan = itinerary(order, frame, runGate)
  let keepJoined = false
  for (let attempt = 0; attempt < 256; attempt++) {
    if (attempt && attempt % 5 === 0) plan = itinerary(order, frame, runGate)
    const s = stations(roll, frame, plan)
    if (!s) continue
    const { nodes, river, arch, pond, side } = s
    // Give two itineraries a chance to connect all the gates before
    // accepting more secluded trails in a tight layout.
    const requireJoined = (extras >= joinAll && attempt < 10) || (keepJoined && attempt < 30)
    let graph = roads(s, roll, extras, requireJoined)
    if (!graph || !softenTrails(s, graph.links)) continue
    if (!clearJunctions(s, graph.links)) {
      // Preserve the valley and any gate-to-gate network it already
      // supports. Retry just the trails, on a separate random stream,
      // before giving up a good set of clearings and a bridge.
      const repair = splitMix(seed ^ 0x3ea76b ^ attempt)
      keepJoined = graph.joined
      graph = undefined
      for (let i = 0; i < 12; i++) {
        const candidate = roads(s, repair, extras, keepJoined, true)
        if (!candidate || !softenTrails(s, candidate.links) || !clearJunctions(s, candidate.links))
          continue
        graph = candidate
        break
      }
      if (!graph) continue
    }
    const meadows = clearings(s, graph.links, splitMix(seed ^ 0x7a71be5))
    const pools = [...puddles(splitMix(seed ^ 0x23a6b3)), ...meadows.flatMap((m) => m.frozen ?? [])]
    const climate = splitMix(seed ^ 0x52357bed)
    const azimuth = (climate() - 0.5) * (climate() < 0.52 ? 2.65 : 2 * Math.PI)
    const sun = [Math.sin(azimuth), 0.295 + climate() * 0.19, -Math.cos(azimuth)] as const
    const snow = {
      cover: Math.pow(climate(), 1.45) * 0.82,
      wind: (climate() - 0.5) * 1.7,
      phase: climate() * 6.28,
      swell: 0.77 + 0.47 * climate(),
    }
    const hills = makeRelief(seed, nodes, graph.links, meadows, pond, river, frame)
    return {
      seed,
      frame,
      runGate,
      links: graph.links,
      routes: graph.routes,
      loops: graph.loops,
      nodes,
      south: nodes.south,
      arch,
      pond,
      river,
      side,
      meadows,
      pools,
      hills,
      sun,
      snow,
    }
  }
  throw new Error('Could not connect valley ' + seed)
}
export type Valley = ReturnType<typeof generateValley>
export type River = ReturnType<typeof watercourse>
export type Nodes = Stations['nodes']
