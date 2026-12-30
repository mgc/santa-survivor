import { bridge, creek, pond } from './terrain.ts'
import { angle, type Vec } from './geometry.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'

// The frozen puddles leave a snow lane between the two starter piles.
// North is -Z. The ground mesh samples the same contour as the simulation.
function patch(x: number, z: number, rx: number, rz: number, yaw: number) {
  return { x, z, rx, rz, cos: Math.cos(yaw), sin: Math.sin(yaw) }
}
export const icePatches = [
  patch(-14.75, 18.15, 5.28, 3.33, -0.28),
  patch(12.35, 5.75, 5.39, 2.11, -0.145),
]

// The puddles and the snow tiles are split at the centre of the yard.
// Include the irregular rim and its snowbank when selecting tiles.
export function nearIce(x: number, z: number, halfSize = 0) {
  const p = icePatches[x < 0 ? 0 : 1]
  return Math.abs(x - p.x) < 9 + halfSize && Math.abs(z - p.z) < 7 + halfSize
}

// Approximate signed distance in metres near the rim. Negative is ice.
export function iceEdge(x: number, z: number) {
  if (!nearIce(x, z)) return Infinity
  const p = icePatches[x < 0 ? 0 : 1]
  const dx = x - p.x,
    dz = z - p.z
  const u = (dx * p.cos + dz * p.sin) / p.rx
  const v = (dz * p.cos - dx * p.sin) / p.rz
  return (
    (Math.sqrt(u * u + v * v) - 1) * p.rz +
    0.29 * Math.sin(1.11 * x + 0.68 * z) +
    0.19 * Math.cos(1.76 * z - 0.82 * x) +
    0.09 * Math.sin(3.2 * x - 2.83 * z)
  )
}
export const onPond = (x: number, z: number) => (x - pond.x) ** 2 + (z - pond.z) ** 2 <= pond.r ** 2
export const onIce = (x: number, z: number) => !!weakIce(x, z) || iceEdge(x, z) <= 0

// The rim only breaks once. Each plunge has its own time and occupant.
export type IceHole = Vec & { openedAt: number; at: number; victim: string }
export const sheets = ['fen', 'hollowNorth', 'hollowSouth'] as const
export type Sheet = (typeof sheets)[number]
export type IceHoles = Partial<Record<Sheet, IceHole>>

export function weakIce(x: number, z: number): Sheet | undefined {
  if (onPond(x, z)) return 'fen'
  const dz = z - creek.z
  if (Math.abs(x - creek.x) <= creek.w && Math.abs(dz) > bridge.d && Math.abs(dz) <= creek.d)
    return dz < 0 ? 'hollowNorth' : 'hollowSouth'
}

// Actors can approach from dry ground. The bridge separates the two
// stretches of creek, and the fen is on the other side of the valley.
export function nearbyHole(s: World, p: Vec) {
  return s.iceHoles[p.x > 0 ? 'fen' : p.z < bridge.z ? 'hollowNorth' : 'hollowSouth']
}

export function occupiedHole(s: { iceHoles: IceHoles }, id: string) {
  for (const sheet of sheets) {
    const hole = s.iceHoles[sheet]
    if (hole?.victim === id) return hole
  }
}
export function freezing(s: World, id: string) {
  return !!occupiedHole(s, id)
}
// Keep the exit with the rescued elf. Another player can fall in before
// a distant peer has even received the rescue.
export function icePose(s: { iceHoles: IceHoles }, p: Pick<Elf, 'id' | 'iceExit'>) {
  return occupiedHole(s, p.id) ?? p.iceExit
}

export const ice = {
  steps: 3,
  breakChance: 0.2,
  carefulChance: 0.05,
  carefulSpeed: 2, // m/s at footfall
  holeRadius: 0.77,
  fractureTime: 120,
  plungeTime: 790,
  landing: 230,
  fallTime: 520,
  riseTime: 310,
  // Acceleration limits in m/s². A runner or blade can still push off
  // from rest, but reversing a full-speed slide takes much longer.
  grip: 4.8,
  drag: 0.85,
  // On fragile ice the elf can dig in both heels. From normal running
  // speed the remaining glide is shorter than one stride.
  thinBrake: 18,
  coatDrag: 5.8,
  sledGrip: 4.1,
  // A seated driver enters at 2.5 m/s and should clear either patch.
  sledDrag: 0.14,
  horseGrip: 3.5,
  enemyGrip: 3.4,
  enemyDrag: 1.45,
}

export function intactIce(s: World, p: Vec) {
  const sheet = weakIce(p.x, p.z)
  return s.phase !== 'waiting' && !!sheet && !s.iceHoles[sheet]
}

// Each elf owns a separate sequence of rolls. A carried load keeps its
// rolls on the handles, which move together on the coordinator. Replaying
// movement in the client never advances the simulation's random state.
export type Footing = { iceSteps?: number; iceSeed?: number | null }
export function stepOnIce(
  s: World | undefined,
  at: Vec,
  feet: Footing,
  strides: number,
  pace: number,
  elf: Elf,
  start = s?.started ?? 0,
) {
  const before = feet.iceSteps ?? 0
  const shoes = elf.footwear?.kind === 'shoes'
  if (!s || !intactIce(s, at)) {
    feet.iceSteps = shoes ? 0 : before + strides
    return feet.iceSteps >= ice.steps ? 'slip' : undefined
  }
  feet.iceSteps = before + strides
  const risk = pace <= ice.carefulSpeed ? ice.carefulChance : ice.breakChance
  const chance = shoes ? risk / 2 : risk
  for (let n = Math.floor(before) + 1; n <= feet.iceSteps; n++) {
    const seed = feet.iceSeed ?? (start ^ Math.imul(elf.i + 1, 0x9e3779b9))
    feet.iceSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    if (feet.iceSeed / 4294967296 < chance) return 'break'
  }
}

export function inOpening(p: Elf, hole: IceHole) {
  return (
    p.hp > 0 &&
    !p.on &&
    !p.sled &&
    !p.y &&
    !p.vy &&
    (p.x - hole.x) ** 2 + (p.z - hole.z) ** 2 <= ice.holeRadius ** 2
  )
}

export type Velocity = { vx: number; vz: number }

export function startSlip(p: Elf, now: number, canBreak: boolean) {
  p.iceSteps = 0
  p.slip = { at: now }
  // Keep the first contact even if this seat coasts past the bank
  // before the coordinator receives the slip.
  if (canBreak && weakIce(p.x, p.z)) p.slip.water = { x: p.x, z: p.z }
  p.revive = null
  p.drawing = null
  p.face = angle(p.vx, p.vz)
  p.melee = null
  p.impactAt = p.guardItem = 0
}

// Limit the *vector* change. A diagonal input can't exert more force,
// and a sharp turn retains the sideways component of the old velocity.
export function accelerate(v: Velocity, x: number, z: number, limit: number, dt: number) {
  const dx = x - v.vx,
    dz = z - v.vz
  const t = Math.min(1, (limit * dt) / (Math.hypot(dx, dz) || 1))
  v.vx += dx * t
  v.vz += dz * t
}
