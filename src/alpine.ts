import { MathUtils } from 'three'
import { elevation } from './game/terrain.ts'

// Plateau heights and the spreads of their rocky shoulders. The gap
// above the sled lane frames the low winter sun from the courtyard.
const summits = [
  [-111, -121, 24, 32, 36],
  [-83, -145, 27, 36, 39],
  [-49, -166, 12, 32, 42],
  [-12, -164, 16, 38, 42],
  [38, -172, 21, 47, 40],
  [87, -138, 18, 37, 39],
  [118, -88, 16, 39, 36],
  [123, -42, 21, 34, 42],
  [129, -11, 25, 33, 37],
  [116, 35, 15, 38, 36],
  [75, 70, 19, 32, 41],
  [23, 92, 21, 42, 43],
  [-17, 96, 13, 39, 42],
  [-70, 86, 21, 43, 52],
  [-118, 43, 23, 36, 39],
  [-120, 7, 19, 42, 43],
  [-124, -34, 17, 39, 47],
  [-135, -71, 17, 42, 42],
  [-144, -92, 28, 32, 42],
]
export function alpine(x: number, z: number) {
  const d = Math.max(Math.abs(x), Math.abs(z + 36))
  const base = elevation(x, z)
  if (d <= 72) return base
  // Offset the spines from their bases and let neighbouring ridges
  // overlap. A little wind-carved detail breaks up the snow line.
  const u = x + 3.82 * Math.sin(0.124 * z + 0.046 * x)
  const v = z + 3.55 * Math.sin(0.133 * x - 0.068 * z)
  let summit = 0
  for (const [cx, cz, h, w, l] of summits) {
    const a = (u - cx) / w,
      b = (v - cz) / l
    const distance = 0.46 * Math.sqrt(a * a + b * b) + 0.54 * Math.max(Math.abs(a), Math.abs(b))
    summit = Math.max(summit, h * (1 - distance))
  }
  const folds = 2.58 * Math.sin(0.184 * x + 0.084 * z) + 1.72 * Math.cos(0.214 * z - 0.156 * x)
  const rock =
    Math.abs(Math.sin(x * 0.36 - z * 0.193 + Math.sin(0.17 * x + z * 0.099))) +
    0.49 * Math.cos(0.664 * x + 0.169 * z)
  return (
    base +
    MathUtils.smoothstep(d, 72, 102) * (summit + folds + (rock - 0.574) * (0.496 + summit * 0.089))
  )
}
