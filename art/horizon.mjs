// Bake horizon occlusion in world space. Every snow tile reads this same
// lattice, so a wall casts the same soft shade from every camera angle.
import sharp from 'sharp'
import { snowHeight } from '../src/snow.ts'
import { obstacles } from '../src/game/yard.ts'
import { gap } from '../src/game/geometry.ts'

const n = 8 * 84 + 1
const cell = 144 / (n - 1)
const terrain = new Float32Array(n * n)
for (let j = 0; j < n; j++) {
  for (let i = 0; i < n; i++) terrain[i + j * n] = snowHeight(i * cell - 72, j * cell - 108)
}
const surface = terrain.slice()
// Leave out the harvestable forest, resources and player-built stations.
// The moving atlas handles feet and props at run time.
for (const o of obstacles) {
  if (o.h < 1.6 || (o.site && !['cabin', 'tree', 'post', 'arch'].includes(o.site))) continue
  const x0 = Math.max(0, Math.floor((o.x - o.w + 72) / cell))
  const z0 = Math.max(0, Math.floor((o.z - o.d + 108) / cell))
  const x1 = Math.min(n - 1, Math.ceil((o.x + o.w + 72) / cell))
  const z1 = Math.min(n - 1, Math.ceil((o.z + o.d + 108) / cell))
  for (let j = z0; j <= z1; j++)
    for (let i = x0; i <= x1; i++) {
      if (gap({ x: i * cell - 72, z: j * cell - 108 }, o) > 0) continue
      const k = i + j * n
      surface[k] = Math.max(surface[k], terrain[k] + o.h)
    }
}

const directions = 32
const obscured = new Float32Array(n * n)
// Scan the height field at increasing distances. The horizon angle above
// the local tangent plane determines the blocked cosine-weighted sector.
for (let a = 0; a < directions; a++) {
  const x = Math.cos((a * 2 * Math.PI) / directions),
    z = Math.sin((a * 2 * Math.PI) / directions)
  const steps = []
  for (const r of [1, 2, 3, 4, 5, 6, 7, 9, 11, 13, 16, 19, 23, 28, 34, 41, 50, 60, 72]) {
    const dx = Math.round(x * r),
      dz = Math.round(z * r)
    const d = Math.hypot(dx, dz) * cell
    const weight = 1 / (1 + 0.036 * d * d)
    steps.push({ dx, dz, step: dx + n * dz, inv: 1 / d, weight })
  }
  for (let j = 1; j < n - 1; j++)
    for (let i = 1; i < n - 1; i++) {
      const k = j * n + i
      const tangent =
        (x * (terrain[k + 1] - terrain[k - 1]) + z * (terrain[k + n] - terrain[k - n])) / (2 * cell)
      const y = terrain[k] + 0.024
      let occlusion = 0
      for (let b = 0; b < steps.length; b++) {
        const s = steps[b]
        if (i + s.dx < 0 || i + s.dx >= n || j + s.dz < 0 || j + s.dz >= n) break
        const slope = (surface[k + s.step] - y) * s.inv
        const diff = slope - tangent
        if (diff <= 0) continue
        const sector =
          1 + slope * tangent < 0
            ? 1
            : (diff * diff) / ((1 + slope * slope) * (1 + tangent * tangent))
        occlusion = Math.max(occlusion, s.weight * sector)
      }
      obscured[k] += occlusion / directions
    }
}
const data = Buffer.from(obscured.map((v) => Math.round(v * 255)))
await sharp(data, { raw: { width: n, height: n, channels: 1 } })
  .blur(1.21)
  .toColourspace('b-w')
  .webp({ lossless: true, effort: 6 })
  .toFile('public/horizon.webp')
