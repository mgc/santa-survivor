import { gap } from './game/geometry.ts'
import { elevation, mapCenter } from './game/terrain.ts'
import { obstacles } from './game/yard.ts'
import { stride } from './snow-grid.ts'

// A reduced version of art/horizon.mjs. Sample the broad slopes on a
// quarter-resolution lattice. The contact atlas handles the fine detail
// around trunks, props and boots. No new texture or runtime shader pass.
export function valleyHorizon() {
  const step = 4
  const n = 1 + (stride - 1) / step
  const cell = 144 / (n - 1)
  const west = mapCenter.x - 72,
    north = mapCenter.z - 72
  const terrain = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) terrain[j * n + i] = elevation(west + i * cell, north + j * cell)

  const solid = terrain.slice()
  for (const o of obstacles) {
    if (o.h < 1.6 || (o.site && !['cabin', 'tree', 'post', 'arch'].includes(o.site))) continue
    const x0 = Math.max(0, Math.floor((o.x - o.w - west) / cell))
    const x1 = Math.min(n - 1, Math.ceil((o.x + o.w - west) / cell))
    const z0 = Math.max(0, Math.floor((o.z - o.d - north) / cell))
    const z1 = Math.min(n - 1, Math.ceil((o.z + o.d - north) / cell))
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        if (gap({ x: west + i * cell, z: north + j * cell }, o) > 0.1) continue
        const k = j * n + i
        solid[k] = Math.max(solid[k], terrain[k] + o.h)
      }
  }

  // Measure the portion of the sky above the local tangent blocked by
  // the highest horizon in each direction. Take shorter steps up close.
  const shade = new Float32Array(n * n)
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue
      const hop = dz * n + dx
      const metres = cell * Math.hypot(dx, dz)
      const rays = [1, 2, 3, 5, 8, 13].map((d) => ({
        d,
        offset: hop * d,
        inv: 1 / (metres * d),
        fade: 1 / (1 + 0.036 * (metres * d) ** 2),
      }))
      for (let j = 1; j < n - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const k = j * n + i
          const slope = (terrain[k + hop] - terrain[k - hop]) / (2 * metres)
          const y = terrain[k] + 0.024
          const limit = Math.min(
            dx < 0 ? i : dx > 0 ? n - 1 - i : n,
            dz < 0 ? j : dz > 0 ? n - 1 - j : n,
          )
          let blocked = 0
          for (const ray of rays) {
            if (ray.d > limit) break
            const rise = (solid[k + ray.offset] - y) * ray.inv
            if (rise <= slope) continue
            const sector =
              1 + rise * slope < 0
                ? 1
                : (rise - slope) ** 2 / ((1 + rise * rise) * (1 + slope * slope))
            blocked = Math.max(blocked, ray.fade * sector)
          }
          shade[k] += blocked / 8
        }
    }

  // Interpolate once onto the same vertex grid as the original bake.
  const data = new Uint8Array(stride * stride)
  for (let j = 0; j < stride - 1; j++) {
    const v = (j % step) / step
    for (let i = 0; i < stride - 1; i++) {
      const u = (i % step) / step
      const k = Math.floor(j / step) * n + Math.floor(i / step)
      const a = shade[k] * (1 - u) + shade[k + 1] * u
      const b = shade[k + n] * (1 - u) + shade[k + n + 1] * u
      data[j * stride + i] = Math.round(255 * (a * (1 - v) + b * v))
    }
  }
  return data
}
