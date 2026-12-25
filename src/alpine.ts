import { MathUtils } from 'three'
import { elevation } from './game/terrain.ts'

// Scenery outside the simulation. The two sharp western horns indicate
// the direction of Split Crown from both slopes of the valley.
const summits = [
  [-94, -119, 29, 12, 19],
  [-76, -128, 31, 12, 16],
  [-47, -149, 13, 38, 42],
  [-6, -168, 18, 27, 25],
  [48, -151, 23, 28, 36],
  [94, -135, 21, 31, 28],
  [116, -93, 21, 38, 24],
  [104, -50, 24, 22, 29],
  [127, -17, 29, 21, 32],
  [115, 39, 18, 38, 31],
  [78, 67, 19, 32, 29],
  [18, 85, 26, 42, 31],
  [-24, 97, 13, 32, 33],
  [-75, 86, 24, 38, 38],
  [-108, 36, 23, 22, 26],
  [-115, 1, 21, 39, 31],
  [-108, -33, 14, 23, 34],
  [-121, -68, 19, 32, 36],
  [-146, -99, 29, 23, 29],
]
export function alpine(x: number, z: number) {
  const d = Math.max(Math.abs(x), Math.abs(z + 36))
  const base = elevation(x, z)
  if (d <= 72) return base
  let summit = 0
  for (const [u, v, h, w, l] of summits) {
    const a = (x - u) / w,
      b = (z - v) / l
    const distance = 0.62 * Math.sqrt(a * a + b * b) + 0.38 * Math.max(Math.abs(a), Math.abs(b))
    summit = Math.max(summit, h * (1 - distance))
  }
  const ridge = 3.11 * Math.sin(0.191 * x + 0.083 * z) + 1.97 * Math.cos(0.316 * z - 0.133 * x)
  const cracks = 0.553 * Math.sin(x * 1.15 - z * 0.411) + 0.376 * Math.sin(x * 0.478 + z * 1.016)
  return (
    base + MathUtils.smoothstep(d, 72, 91) * (summit + ridge + cracks * (0.737 + summit * 0.137))
  )
}
