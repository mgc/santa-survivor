// Coordinates are metres. Y is up, the trail runs towards -Z. Times are milliseconds.
export const tune = {
  hz: 30,
  speed: 5.15,
  acceleration: 43,
  brake: 53,
  radius: 0.34,
  duration: 180000,
  job: 12000,
  quota: 6,
  recipe: [2, 1],
  capacity: 3,
  pickDelay: 95,
  replenish: 6800,
  patchSize: 6,
  inputTimeout: 430,
  slap: true as boolean,
  slapRange: 1.72,
  windup: 167,
  cooldown: 1200,
  flight: 430,
  duskStart: 60000,
  visitor: 30000,
  omen: 7200,
  reach: { wood: 2.15, berry: 2.15, mill: 2.35, tree: 3.55, car: 2.15 },
} as const
export type Vec = { x: number; z: number }
export type Item = 'wood' | 'berry'
export const mill = { x: -9, z: -6 },
  tree = { x: 7.6, z: -1.2 },
  wood = { x: -6, z: 20.6 },
  berry = { x: 12.3, z: 10.6 }
export const sites = { mill, tree, wood, berry }
export const limits = { left: -19, right: 17, north: -11.8, south: 26 }
export const spawn = [
  { x: 0, z: 23 },
  { x: 2.35, z: 22.6 },
]
export const lanterns = [
  [-12.3, 7.6],
  [12.35, 4.5],
  [-15.8, 14.5],
  [4.92, 11.37],
  [-5.08, 11.23],
  [15.2, 16.9],
  [-13.2, 23.8],
  [9.8, 23.4],
] as const
export const stones = [
  [-15.4, 3.7, 1.18],
  [13.9, -5.6, 1.05],
  [-14.7, 19, 1.38],
  [13.3, 21.5, 1.12],
  [-2.4, -9.7, 0.76],
  [4.1, -9.5, 0.93],
] as const
export type Obstacle = Vec & { w: number; d: number; h: number; round?: boolean; site?: string }
const circle = (x: number, z: number, r: number, h: number, site?: string): Obstacle => ({
  x,
  z,
  w: r,
  d: r,
  h,
  round: true,
  site,
})
// Boxes have half extents. A recessed wall leaves the mill bay open.
export const obstacles: Obstacle[] = [
  { x: -9, z: -11.8, w: 7.6, d: 2.65, h: 7.3 },
  { x: -14.55, z: -8.2, w: 2.05, d: 2.4, h: 5.2 },
  { x: -3.6, z: -8.2, w: 2.2, d: 2.4, h: 5.7 },
  { x: -9, z: -8, w: 2.42, d: 1.18, h: 3.5, site: 'mill' },
  { x: mill.x, z: -6.24, w: 0.72, d: 0.73, h: 0.85, site: 'mill' },
  circle(tree.x, tree.z, 1.63, 9, 'tree'),
  circle(wood.x, wood.z, 0.94, 1.36, 'wood'),
  circle(berry.x, berry.z, 0.82, 1.5, 'berry'),
  circle(-0.61, -5.25, 0.25, 3.56),
  circle(-17.39, -5.25, 0.25, 3.56),
  ...lanterns.map(([x, z]) => circle(x, z, 0.2, 1.65)),
  ...stones.map(([x, z, r]) => circle(x, z, r, 2.45 * r)),
]
export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
export const bearing = (a: Vec, b: Vec) => Math.atan2(b.x - a.x, a.z - b.z)
export const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
export const angle = (x: number, z: number) => Math.atan2(x, -z)
export const forward = (a: number) => ({ x: Math.sin(a), z: -Math.cos(a) })
export type Elf = Vec & {
  i: number
  vx: number
  vz: number
  yaw: number
  face: number
  bag: Item[]
  car: number
  ready: boolean
  ack: number
  useAt: number
  swingAt: number
  hitAt: number
  impactAt: number
  aim: number
}
export type FloorCar = Vec & { id: number; at: number; from: Vec }
export type Phase = 'waiting' | 'working' | 'won' | 'lost'
export type World = {
  players: Record<string, Elf>
  round: number
  phase: Phase
  now: number
  deadline: number
  ended: number
  patches: Record<Item, number[]>
  stock: [number, number]
  finish: number
  output: number
  total: number
  parked: number[]
  dropped: FloorCar[]
}
export type Control = Vec & { yaw: number }
export type Input = Control & { round: number; seq: number }
export type Action = { key: 'e' | 'f' | 'again'; round: number; seq: number; yaw: number }
export function newElf(i: number): Elf {
  return {
    ...spawn[i],
    i,
    vx: 0,
    vz: 0,
    yaw: 0,
    face: 0,
    bag: [],
    car: 0,
    ready: false,
    ack: 0,
    useAt: 0,
    swingAt: 0,
    hitAt: 0,
    impactAt: 0,
    aim: 0,
  }
}
export function newWorld(round = 0): World {
  return {
    round,
    players: {},
    phase: 'waiting',
    now: 0,
    deadline: 0,
    ended: 0,
    patches: { wood: [], berry: [] },
    stock: [0, 0],
    finish: 0,
    output: 0,
    total: 0,
    parked: [],
    dropped: [],
  }
}
// Signed distance from a horizontal point to each solid.
export function gap(p: Vec, b: Obstacle) {
  const dx = Math.abs(p.x - b.x),
    dz = Math.abs(p.z - b.z)
  if (b.round) return Math.hypot(dx, dz) - b.w
  const x = dx - b.w,
    z = dz - b.d
  return Math.min(Math.max(x, z), 0) + Math.hypot(Math.max(0, x), Math.max(0, z))
}
export function free(p: Vec, r: number) {
  return (
    p.x > limits.left + r &&
    p.x < limits.right - r &&
    p.z > limits.north + r &&
    p.z < limits.south - r &&
    obstacles.every((b) => gap(p, b) > r)
  )
}
export function resolve(p: Vec) {
  const r = tune.radius
  for (let pass = 0; pass < 2; pass++) {
    for (const b of obstacles) {
      let dx = p.x - b.x,
        dz = p.z - b.z
      if (Math.abs(dx) > b.w + r || Math.abs(dz) > b.d + r) continue
      if (!b.round) {
        dx -= clamp(dx, -b.w, b.w)
        dz -= clamp(dz, -b.d, b.d)
      }
      const d = Math.hypot(dx, dz),
        min = r + (b.round ? b.w : 0)
      if (d > 0 && d < min) {
        p.x += dx * (min / d - 1)
        p.z += dz * (min / d - 1)
      }
    }
    p.x = clamp(p.x, limits.left, limits.right)
    p.z = clamp(p.z, limits.north, limits.south)
  }
}
export function walk(p: Elf, u: Control, dt: number, other?: Vec) {
  p.yaw = u.yaw
  const len = Math.hypot(u.x, u.z),
    k = tune.speed / Math.max(1, len)
  const dx = u.x * k - p.vx,
    dz = u.z * k - p.vz
  const t = Math.min(1, ((len ? tune.acceleration : tune.brake) * dt) / (Math.hypot(dx, dz) || 1))
  p.vx += dx * t
  p.vz += dz * t
  p.x += p.vx * dt
  p.z += p.vz * dt
  if (len > 0.08) p.face = angle(u.x, u.z)
  if (other) {
    const d = dist(p, other)
    // Soft separation leaves enough give to slip past a teammate at the chute.
    if (d > 0 && d < 0.7) {
      const push = Math.min(1, dt * 13) * (0.7 / d - 1)
      p.x += (p.x - other.x) * push
      p.z += (p.z - other.z) * push
    }
  }
  resolve(p)
}
export function clear(a: Vec, b: Vec, ignore?: string) {
  const steps = Math.ceil(dist(a, b) / 0.12)
  for (let i = 1; i < steps; i++) {
    const q = { x: a.x + ((b.x - a.x) * i) / steps, z: a.z + ((b.z - a.z) * i) / steps }
    if (obstacles.some((o) => (!ignore || o.site !== ignore) && gap(q, o) < 0)) return false
  }
  return true
}
export function near(p: Elf, q: Vec, r: number, site?: string) {
  const a = bearing(p, q)
  return (
    dist(p, q) <= r &&
    (Math.cos(a - p.yaw) > -0.12 || Math.cos(a - p.face) > 0.05 || dist(p, q) < 0.89) &&
    clear(p, q, site)
  )
}
export type Target = {
  kind: keyof typeof sites | 'car'
  pos: Vec
  label: string
  id?: number
  blocked?: string
}
export function target(p: Elf, s: World): Target | undefined {
  if (s.phase !== 'working' || s.now >= s.deadline) return
  const empty = !p.car && !p.bag.length
  const car = s.dropped
    .filter((c) => s.now >= c.at + tune.flight && near(p, c, tune.reach.car))
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
  if (car && empty) return { kind: 'car', id: car.id, pos: car, label: 'Pick up car' }
  if (near(p, tree, tune.reach.tree, 'tree'))
    return {
      kind: 'tree',
      pos: tree,
      label: 'Deliver car',
      blocked: p.car ? undefined : 'Bring a red car',
    }
  if (near(p, mill, tune.reach.mill, 'mill')) {
    const blocked = p.car
      ? 'Take the car to the fir'
      : p.bag.length || s.output
        ? undefined
        : s.finish
          ? 'Still working'
          : 'Bring wood or berries'
    return { kind: 'mill', pos: mill, label: p.bag.length ? 'Unload all' : 'Take car', blocked }
  }
  if (car) return { kind: 'car', pos: car, label: 'Pick up car', blocked: 'Empty your hands first' }
  for (const kind of ['wood', 'berry'] as const) {
    const pos = sites[kind]
    if (!near(p, pos, tune.reach[kind], kind)) continue
    const blocked = p.car
      ? 'Deliver the car first'
      : p.bag.length >= tune.capacity
        ? 'Hands full · unload at mill'
        : s.patches[kind].length >= tune.patchSize
          ? 'Replenishing…'
          : undefined
    return { kind, pos, label: 'Take ' + kind, blocked }
  }
}
export function canSlap(p: Elf, q: Elf, now: number) {
  return tune.slap && now - p.swingAt >= tune.cooldown && near(p, q, tune.slapRange)
}
export function shortage(s: World) {
  return tune.recipe.map((n, i) => Math.max(0, n - s.stock[i]))
}
