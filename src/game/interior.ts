import { cabinOffset } from './outpost.ts'
import type { Obstacle, Vec } from './geometry.ts'

// The loft is a separate walkable island outside the valley. Positions travel
// with ordinary poses and drops, so two elves can use the same room without
// moving the rest of the party or duplicating anyone's inventory.
export const loftX = 160
export const loftScale = 0.69
export const indoors = (p: Vec) => Math.abs(p.x - loftX) < 10 && Math.abs(p.z) < 17
// Scale around each elf's boots. The camera and walking coordinates stay fixed.
export const cabinElfScale = 1.5
export const porchDoor = { x: -11.91 + cabinOffset, z: -3.9 }
export const porchBell = { x: -9.55 + cabinOffset, y: 2.69, z: -3.17 }
export const bellCooldown = 1600
export const porchReach = 3.28
export const doorstep = { x: porchDoor.x, z: -1.75 }
export const entry = { x: loftX, z: 5.95 / loftScale }
// Keep the sign at the fringe and let the elf walk past it, out of frame.
export const runnerEnd = { x: loftX, z: 6.59 / loftScale }
export const exitMat = { x: loftX, z: 10.32 / loftScale }
// The stage is in metres. Keep the bed positions, walkable aisle, camera
// and projected prompts on the same grid, facing the gable at negative Z.
export const gableZ = -5.478
// Two pairs on each side leave a wider cross aisle at the reading nook.
const rows = [-1.01, 0.956, 3.382, 5.348]
export const readingNookZ = (rows[1] + rows[2]) / 2
export const bedWidth = 1.396
export const bedLength = 2.58
// These two pieces flank the headboards. The right footprint includes
// the tiled hearth in front of the firebox (art/loft.py).
export const trunk = { x: -4.77, z: gableZ + 0.95 }
export const hearth = { x: 4.824, z: gableZ + 1.05 }
const sideHead = 5.616
const halfRoom = 5.776 / loftScale
export const floor = {
  left: loftX - halfRoom,
  right: loftX + halfRoom,
  north: -4.556 / loftScale,
  south: exitMat.z + 0.86,
}

// Seat numbers survive reconnects and profile changes. Alternate sides
// from the window so the first pair is also in the dream close-up.
export const beds = Array.from({ length: 10 }, (_, i) => {
  const side = i % 2 ? 1 : -1
  const end = i < 2
  const row = end ? -3.548 : rows[(i >> 1) - 1]
  const head = end ? 2.919 : sideHead
  const edge = end ? head - bedWidth / 2 : head - bedLength
  return {
    side,
    end,
    reach: (end ? 1.57 : 1.07) / loftScale,
    x: loftX + (side * edge) / loftScale,
    z: row / loftScale,
    pillowX: side * head,
    pillowZ: end ? gableZ + 0.433 : row,
    yaw: end ? 0 : (-side * Math.PI) / 2,
  }
})

// Same footprints for player prediction, walking, dropped items and sight
// lines. The foot of a bed is solid, the gaps between frames are open.
function box(x: number, z: number, w: number, d: number): Obstacle {
  return {
    x: loftX + x / loftScale,
    z: z / loftScale,
    w: (w * 0.5) / loftScale,
    d: (d * 0.5) / loftScale,
    h: 1.58 / loftScale,
  }
}
export const furniture = [
  ...beds.map(({ side, end, pillowX, pillowZ }) =>
    end
      ? box(pillowX, pillowZ + 1.2, bedWidth, bedLength + 0.34)
      : box(pillowX - side * 1.2, pillowZ, bedLength + 0.34, bedWidth),
  ),
  ...[-1, 1].map((side) => box(side * 1.582, gableZ + 0.727, 0.913, 0.772)),
  box(trunk.x, trunk.z, 2, 1.41),
  box(hearth.x, hearth.z, 1.752, 1.668),
]
export function atBed(p: Vec & { i: number }) {
  if (!indoors(p)) return false
  const b = beds[p.i]
  const across = (p.x - loftX) * b.side * loftScale
  if (Math.abs(p.z - b.z) >= b.reach) return false
  // Both sides of a mattress are usable. Leave the centre of the runner clear.
  return b.end ? across > 0.46 && across < 4.49 : across > 1.82
}
export function bedDirection(p: Vec & { i: number }) {
  if (atBed(p)) return
  const b = beds[p.i]
  const x = (p.x - loftX) * loftScale
  const z = p.z * loftScale
  // Come out of the alcove or the gap between two beds before
  // changing rows. Otherwise the hint can point into a solid frame.
  if (Math.abs(x) > 3.6 && z < -2.15) return 'S'
  if (Math.abs(x) > 2.67) return x < 0 ? 'D' : 'A'
  if (Math.abs(p.z - b.z) >= b.reach) return p.z > b.z ? 'W' : 'S'
  return b.side < 0 ? 'A' : 'D'
}
export function bedStep(i: number) {
  const { side, end, x, z } = beds[i]
  return { x: end ? loftX + side * 1.46 : x - (side * 0.55) / loftScale, z }
}
export const bedside = { x: loftX - 1.25 / loftScale, z: (gableZ + 0.727) / loftScale }
export const onExitMat = (p: Vec) => indoors(p) && p.z >= exitMat.z
