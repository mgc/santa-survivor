import { bridge, creek, pond, onTerrain, valley } from './terrain.ts'
import { angle, type Vec } from './geometry.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'

// The frozen puddles leave a snow lane between the two starter piles.
// North is -Z. The ground mesh samples the same contour as the simulation.
function patch(x: number, z: number, rx: number, rz: number, yaw: number) {
  return { x, z, rx, rz, cos: Math.cos(yaw), sin: Math.sin(yaw) }
}
export let icePatches: ReturnType<typeof patch>[]
onTerrain(() => {
  icePatches = valley.pools.map((p) => patch(p.x, p.z, p.rx, p.rz, p.yaw))
})

// Tile and point queries use the same conservative bounds. A rotated
// meadow pool can straddle both axes or touch four adjoining tiles.
export function nearIce(x: number, z: number, halfSize = 0) {
  for (const p of icePatches) {
    const r = p.rx + 2.7 + halfSize
    if (Math.abs(x - p.x) < r && Math.abs(z - p.z) < r) return true
  }
  return false
}

export function iceEdge(x: number, z: number) {
  let edge = Infinity
  for (const p of icePatches) {
    const dx = x - p.x,
      dz = z - p.z
    const r = p.rx + 2.7
    if (Math.abs(dx) > r || Math.abs(dz) > r) continue
    const u = (dx * p.cos + dz * p.sin) / p.rx
    const v = (dz * p.cos - dx * p.sin) / p.rz
    edge = Math.min(edge, (Math.sqrt(u * u + v * v) - 1) * p.rz)
  }
  if (edge === Infinity) return edge
  return (
    edge +
    0.29 * Math.sin(1.11 * x + 0.68 * z) +
    0.19 * Math.cos(1.76 * z - 0.82 * x) +
    0.09 * Math.sin(3.2 * x - 2.83 * z)
  )
}
export const onPond = (x: number, z: number) => (x - pond.x) ** 2 + (z - pond.z) ** 2 <= pond.r ** 2
export const onIce = (x: number, z: number) =>
  !!weakIce(x, z) ||
  iceEdge(x, z) <= 0 ||
  (Math.abs(x - creek.x) < 10 && Math.abs(z - bridge.z) > creek.d && valley.river.bank(x, z) <= 0)

// The rim only breaks once. Each plunge has its own time and occupant.
export type IceHole = Vec & {
  openedAt: number
  at: number
  victim: string
  radius?: number
  animal?: { id: number; yaw: number; chills: number }
}
export const holeRadius = (hole: IceHole) => hole.radius ?? ice.holeRadius
export function animalHole(s: Pick<World, 'iceHoles'>, id: number) {
  for (const sheet of sheets) {
    const hole = s.iceHoles[sheet]
    if (hole?.animal?.id === id) return hole
  }
}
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
// stretches of creek. The fen can be on either bank.
export function nearbyHole(s: World, p: Vec) {
  const marsh = (p.x - pond.x) ** 2 + (p.z - pond.z) ** 2 < (pond.r + 3) ** 2
  return s.iceHoles[marsh ? 'fen' : p.z < bridge.z ? 'hollowNorth' : 'hollowSouth']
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
  chillTime: 1000,
  lethalChills: 4,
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
  if (!s || !intactIce(s, at)) {
    feet.iceSteps = elf.footwear?.kind === 'shoes' ? 0 : before + strides
    return feet.iceSteps >= ice.steps ? 'slip' : undefined
  }
  feet.iceSteps = before + strides
  const risk = pace <= ice.carefulSpeed ? ice.carefulChance : ice.breakChance
  // Both pairs spread weight on thin ice. Only snowshoes grip solid ice.
  const chance = elf.footwear ? risk / 2 : risk
  if (breaksThrough(feet, before, chance, start, elf.i)) return 'break'
}

export function breaksThrough(
  feet: Footing,
  before: number,
  chance: number,
  start: number,
  id: number,
) {
  for (let n = Math.floor(before) + 1; n <= (feet.iceSteps ?? 0); n++) {
    const seed = feet.iceSeed ?? (start ^ Math.imul(id + 1, 0x9e3779b9))
    feet.iceSeed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    if (feet.iceSeed / 4294967296 < chance) return true
  }
}

export function inOpening(p: Elf, hole: IceHole) {
  return (
    p.hp > 0 &&
    !p.on &&
    !p.sled &&
    !p.y &&
    !p.vy &&
    !hole.animal &&
    (p.x - hole.x) ** 2 + (p.z - hole.z) ** 2 <= holeRadius(hole) ** 2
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
