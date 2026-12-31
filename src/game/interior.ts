import { cabinOffset } from './outpost.ts'
import type { Vec } from './geometry.ts'

// The loft is a separate walkable island outside the valley. Positions travel
// with ordinary poses and drops, so two elves can use the same room without
// moving the rest of the party or duplicating anyone's inventory.
export const loftX = 160
export const loftScale = 0.69
export const indoors = (p: Vec) => Math.abs(p.x - loftX) < 10 && Math.abs(p.z) < 12
// Scale around each elf's boots. The camera and walking coordinates stay fixed.
export const cabinElfScale = 1.5
export const porchDoor = { x: -11.91 + cabinOffset, z: -3.9 }
export const porchBell = { x: -9.55 + cabinOffset, y: 2.69, z: -3.17 }
export const bellCooldown = 1600
export const porchReach = 3.28
// Face the open snow lane toward the workshop. Straight away from
// the stairs puts the camera against the wall and the elf on the ice.
export const yardYaw = Math.PI / 2
export const doorstep = { x: porchDoor.x, z: -1.75 }
// Interior poses are in camera-local metres. The stage and camera turn
// together to look east, from the red bed toward the stove wall.
export const kitchen = { x: loftX + 2.31, z: -0.84 }
export const bed = { x: loftX - 4.48, z: 0.25 }
export const bedside = { x: loftX - 2.56, z: 0.81 }
export const exitMat = { x: loftX + 1.48, z: 4.68 }
export const sideDoor = { x: loftX + 5.88, z: 2.5 }
export const entry = { x: kitchen.x, z: 3.46 }
// The stove, bed and counter share a straight, unobstructed aisle.
export const floor = { left: loftX - 6.13, right: loftX + 6.06, north: 0.18, south: 5.18 }

export const onExitMat = (p: Vec) =>
  indoors(p) && (p.z >= 4.02 || (p.x > loftX + 4.88 && p.z > 1.5))
export const atBed = (p: Vec) => indoors(p) && p.x < loftX - 2.68 && p.z <= 1.97
export const atCounter = (p: Vec) =>
  indoors(p) && p.x >= loftX - 0.8 && p.z <= 1.81 && !onExitMat(p)
