import { clamp, dist, forward, type Vec } from './geometry.ts'
import { nearbyHole, startSlip, type Footing, type Velocity } from './ice.ts'
import type { Toy } from './items.ts'
import type { Elf } from './player.ts'
import { snowDepth } from './snowpack.ts'
import { elevation } from './terrain.ts'
import type { World } from './world.ts'
import { cannonOrigin as cannonSite, tree } from './yard.ts'

export type Mount = Vec & { yaw: number }
export type Shot = {
  id: number
  owner: string
  at: number
  yaw: number
  from: Vec & { y: number }
  pitch: number
  impact?: Vec & { y: number; at: number }
}
export type LoadMotion = Mount & {
  vx: number
  vz: number
  spin: number
  tension: number
  blocked: boolean
  // Elastic displacement from the handle station and the elf's velocity
  // in the snow plane, excluding rigid rotation with the bed.
  pulls: Record<string, Vec & Velocity & Footing>
}
export type Drop =
  | { cause: 'light' | 'heavy' | 'split' | 'set' }
  | ({ cause: 'ice'; first: string; feet: Record<string, Vec> } & Velocity)
export type Order = {
  id: number
  round: number
  at: number
  action: 'grab' | 'leave' | 'lower' | 'fire' | 'pack' | 'unpack'
  toy?: number
}
export type CarryRig<Request = Order> = {
  parked: Mount
  // Each time the support changes, ignore poses from the previous rig.
  revision: number
  grips: Record<string, { slot: number; at: number }>
  liftedAt: number | null
  landing: ({ at: number; crew: string[] } & Drop) | null
  slipped: boolean
  requests: Record<string, Request>
  motion: LoadMotion // ephemeral, omitted from the document
}
export type Cannon = CarryRig & { readyAt: number; shot: Shot | null }
export type BigPresent = CarryRig & {
  id: number
  toys: Toy[]
  // A valley find has no waypoint, even after being moved or repacked.
  unmarked?: true
}
export type SawDirection = 'sawLeft' | 'sawRight'
export type SawOrder = Omit<Order, 'action' | 'toy'> & {
  action: 'grab' | 'leave' | 'lower' | SawDirection
  revision: number
  site?: string
}
export type Saw = CarryRig<SawOrder> & {
  id: number
  waiting: { by: string; site: string; at: number; direction: SawDirection } | null
  stroke: {
    site: string
    at: number
    pairedAt: number
    count: number
    direction: SawDirection
    // While embedded in a redwood, lowering withdraws to the nearer edge.
    release?: Mount
  } | null
}
export type Load = Cannon | BigPresent | Saw
export const isSaw = (c: Load): c is Saw => 'stroke' in c
// Both two-elf loads use the facing middle stations.
export const presentSlots = [1, 4] as const
export const sawSlots = presentSlots
export const presentCapacity = 4
export const presentDepth = 0.85 // half the length along the travel axis

// Leave 10 cm beyond the normal parcels. Start on the Workbench side
// and skip the porch post and east fence. Each box faces the trunk.
const outerRadius = 2.55 + 0.1 + presentDepth
export const deliverySlots = [-70, -23, 24, 71, 155, 202].map((degrees) => {
  const angle = (degrees * Math.PI) / 180
  return {
    x: tree.x + outerRadius * Math.sin(angle),
    z: tree.z + outerRadius * Math.cos(angle),
    yaw: -angle,
  }
})

export function deliveredPresentIds(s: World) {
  const ids = new Set<number>()
  for (const toy of s.parked) if (toy.present) ids.add(toy.present)
  return ids
}

export function carried(s: World | undefined, id: string) {
  if (!s) return
  if (s.cannon?.grips[id]) return s.cannon
  for (const k in s.presents) if (s.presents[k].grips[id]) return s.presents[k]
  return carriedSaw(s, id)
}
export function carriedSaw(s: World, id: string) {
  for (const k in s.saws) if (s.saws[k].grips[id]) return s.saws[k]
}

export { cannonOrigin as cannonSite } from './yard.ts'
export const liftWindow = 1000
export const reloadMs = 60_000
export const halfWidth = 1.01
export const stationOffset = halfWidth + 0.65
export const halfLength = 1.85
export const muzzleLength = 2.02
export const boreHeight = 1.69
export const borePitch = 0.042
export const ropeSpacing = 1.22
export const resting = (at: Mount): LoadMotion => ({
  ...at,
  vx: 0,
  vz: 0,
  spin: 0,
  tension: 0,
  blocked: false,
  pulls: {},
})
export function newRig<Request = Order>(parked: Mount): CarryRig<Request> {
  return {
    parked: { ...parked },
    revision: 0,
    grips: {},
    liftedAt: null,
    landing: null,
    slipped: false,
    requests: {},
    motion: resting(parked),
  }
}
export function newCannon(parked: Mount = cannonSite): Cannon {
  return { ...newRig(parked), readyAt: 0, shot: null }
}
export function newSaw(id: number, parked: Mount): Saw {
  return { ...newRig<SawOrder>(parked), id, waiting: null, stroke: null }
}
export function attached(c: Load | null | undefined, id: string) {
  return !!c?.grips[id]
}
export function offset(m: Mount, across: number, ahead: number) {
  const f = forward(m.yaw)
  return { x: m.x - f.z * across + f.x * ahead, z: m.z + f.x * across + f.z * ahead }
}
export const ropeSide = (slot: number) => (slot < 3 ? -1 : 1)
export const ropeAlong = (slot: number) => (1 - (slot % 3)) * ropeSpacing
export const breech = (m: Mount) => offset(m, 0, -halfLength - 0.54)
export function station(m: Mount, slot: number, pull?: Vec) {
  const side = ropeSide(slot)
  let across = side * stationOffset
  let ahead = ropeAlong(slot)
  if (pull) {
    // Brace against the side rather than stepping into the wood.
    const f = forward(m.yaw)
    across += side * clamp(side * (pull.z * f.x - pull.x * f.z), -0.145, 0.28)
    ahead += clamp(pull.x * f.x + pull.z * f.z, -0.318, 0.318)
  }
  return offset(m, across, ahead)
}

// Fit a plane to the snow under the base. Both the muzzle and the
// visible barrel follow the slope, including on the descent from the fen.
export function bedding(m: Mount, cover = 0) {
  const ground = (x: number, z: number) => {
    const p = offset(m, x, z)
    return elevation(p.x, p.z) + snowDepth(p.x, p.z, cover)
  }
  const a = ground(0, 1.6),
    b = ground(0, -1.6)
  const l = ground(-0.94, 0),
    r = ground(0.94, 0)
  const y = (a + b + l + r) / 4
  // A narrow crest can fall between all four supports. Let the runners
  // press slightly into it while keeping the rest of the load above it.
  return {
    y: cover ? Math.max(y, ground(0, 0) - 0.08) : y,
    pitch: Math.atan2(a - b, 3.2),
    roll: Math.atan2(r - l, 1.88),
  }
}

export function cannonGap(p: Vec, m: Mount, length = halfLength) {
  const f = forward(m.yaw)
  const x = p.x - m.x,
    z = p.z - m.z
  return Math.max(Math.abs(x * f.z - z * f.x) - halfWidth, Math.abs(x * f.x + z * f.z) - length)
}

// Walk around the wood. The deck gun has enough room down either side
// to approach all three loops without having to climb over the base.
export function outsideCannon(p: Vec, m: Mount, radius: number, length = halfLength) {
  if (dist(p, m) > 2.13 + radius) return
  const f = forward(m.yaw)
  const dx = p.x - m.x,
    dz = p.z - m.z
  const x = -dx * f.z + dz * f.x,
    z = dx * f.x + dz * f.z
  const a = halfWidth + radius - Math.abs(x),
    b = length + radius - Math.abs(z)
  if (a <= 0 || b <= 0) return
  Object.assign(
    p,
    a < b
      ? offset(m, (Math.sign(x) || 1) * (halfWidth + radius), z)
      : offset(m, x, (Math.sign(z) || 1) * (length + radius)),
  )
}

export function outsideLoads(s: World, p: Vec, radius: number) {
  if (s.cannon) outsideCannon(p, s.cannon.motion, radius)
  for (const k in s.presents) outsideCannon(p, s.presents[k].motion, radius, presentDepth)
  if (!s.parked.length || dist(p, tree) > outerRadius + halfWidth + presentDepth + radius) return
  // Extra boxes stack on the same six footprints.
  const count = Math.min(deliveredPresentIds(s).size, deliverySlots.length)
  for (let i = 0; i < count; i++) outsideCannon(p, deliverySlots[i], radius, presentDepth)
}

export function loadInWay(s: World, p: Vec, radius: number, except?: Load) {
  if (s.cannon && s.cannon !== except && cannonGap(p, s.cannon.motion) < radius) return true
  for (const k in s.presents) {
    const box = s.presents[k]
    if (box !== except && cannonGap(p, box.motion, presentDepth) < radius) return true
  }
  return false
}

export function seatCrew(s: World) {
  if (s.cannon) seatLoad(s, s.cannon)
  for (const id in s.presents) seatLoad(s, s.presents[id])
  for (const id in s.saws) seatLoad(s, s.saws[id])
}
export function seatLoad(s: World, c: Load) {
  const m = c.motion
  const place = (id: string, slot: number) => {
    const p = s.players[id]
    if (!p?.connected || !p.hp || p.sled || p.on || (p.trap && p.trap.until > s.now)) return
    const pull = m.pulls[id]
    const at = station(m, slot, pull)
    p.x = at.x
    p.z = at.z
    p.y = p.vy = 0
    p.iceSteps = pull?.iceSteps ?? 0
    p.slip = null
    p.vx = (pull?.vx ?? m.vx) - m.spin * (at.z - m.z)
    p.vz = (pull?.vz ?? m.vz) + m.spin * (at.x - m.x)
    p.face = m.yaw - (ropeSide(slot) * Math.PI) / 2
  }
  for (const id in c.grips) place(id, c.grips[id].slot)
}

// Every seat starts the same fall at the last supported positions, even
// if the final moving frame was lost. Recovery belongs to each seat.
export function fallWithLoad(s: World, p: Elf, drop: Load['landing']) {
  if (drop?.cause !== 'ice' || !drop.feet[p.id]) return
  Object.assign(p, drop.feet[p.id], { vx: drop.vx, vz: drop.vz })
  startSlip(p, drop.at, p.id === drop.first && !nearbyHole(s, p))
}

export const liftHeight = 0.32
export function liftAmount(c: Load, now: number) {
  const up = c.liftedAt
  const first = Object.values(c.grips)[0]
  if (up !== null) {
    const t = clamp((now - up) / 330, 0, 1)
    return liftHeight * (1 - (1 - t) ** 3) + 0.04 * Math.sin(t * Math.PI)
  }
  if (first) return 0.078 * clamp((now - first.at) / 215, 0, 1)
  if (!c.landing) return 0
  const t = clamp((now - c.landing.at) / 155, 0, 1)
  return (c.landing.cause === 'light' ? 0.078 : liftHeight) * (1 - t * t)
}
