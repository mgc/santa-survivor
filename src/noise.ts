import * as T from 'three'
import { random } from './random.ts'

// Bake a small seamless bank of billowy noise once. A second sample at a
// different scale supplies detail to the edges without tracing a volume.
function cloudMap() {
  const mix = T.MathUtils.lerp
  const size = 256
  const randomValue = random(9248)
  const field = new Float32Array(size * size)
  let weight = 0.52
  for (let cells = 4; cells <= size; cells *= 2) {
    const grid = Float32Array.from({ length: cells * cells }, () => randomValue() - 0.5)
    const blend = (t: number) => t * t * (3 - 2 * t)
    for (let y = 0; y < size; y++) {
      const v = (y * cells) / size
      const a = Math.floor(v)
      const b = ((a + 1) % cells) * cells
      const t = blend(v - a)
      for (let x = 0; x < size; x++) {
        const u = (x * cells) / size
        const i = Math.floor(u)
        const j = (i + 1) % cells
        const s = blend(u - i)
        const lo = mix(grid[a * cells + i], grid[a * cells + j], s)
        const hi = mix(grid[b + i], grid[b + j], s)
        field[x + y * size] += weight * mix(lo, hi, t)
      }
    }
    weight *= 0.637
  }
  const data = Uint8Array.from(field, (v) => Math.round(255 * T.MathUtils.clamp(v + 0.5, 0, 1)))
  const map = new T.DataTexture(data, size, size, T.RedFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// One read-only texture feeds both the sky and short-lived powder clouds.
export const turbulence = cloudMap()
