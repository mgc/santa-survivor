import { angle, bearing, clamp, dist, gap, type Vec } from './geometry.ts'
import type { Control, Elf } from './player.ts'
import { tune } from './rules.ts'
import { limits, obstacles } from './yard.ts'

export function free(p: Vec, r: number) {
  return (
    p.x > limits.left + r &&
    p.x < limits.right - r &&
    p.z > limits.north + r &&
    p.z < limits.south - r &&
    obstacles.every((b) => gap(p, b) > r)
  )
}
export function resolve(p: Vec) {
  const r = tune.radius
  for (let pass = 0; pass < 2; pass++) {
    for (const b of obstacles) {
      let dx = p.x - b.x,
        dz = p.z - b.z
      if (Math.abs(dx) > b.w + r || Math.abs(dz) > b.d + r) continue
      if (!b.round) {
        dx -= clamp(dx, -b.w, b.w)
        dz -= clamp(dz, -b.d, b.d)
      }
      const d = Math.hypot(dx, dz),
        min = r + (b.round ? b.w : 0)
      if (d > 0 && d < min) {
        p.x += dx * (min / d - 1)
        p.z += dz * (min / d - 1)
      }
    }
    p.x = clamp(p.x, limits.left, limits.right)
    p.z = clamp(p.z, limits.north, limits.south)
  }
}
export function walk(p: Elf, u: Control, dt: number, other?: Vec) {
  p.yaw = u.yaw
  const len = Math.hypot(u.x, u.z),
    k = tune.speed / Math.max(1, len)
  const dx = u.x * k - p.vx,
    dz = u.z * k - p.vz
  const t = Math.min(1, ((len ? tune.acceleration : tune.brake) * dt) / (Math.hypot(dx, dz) || 1))
  p.vx += dx * t
  p.vz += dz * t
  p.x += p.vx * dt
  p.z += p.vz * dt
  if (len > 0.08) p.face = angle(u.x, u.z)
  if (other) {
    const d = dist(p, other)
    // Soft separation leaves enough give to slip past a teammate at the chute.
    if (d > 0 && d < 0.7) {
      const push = Math.min(1, dt * 13) * (0.7 / d - 1)
      p.x += (p.x - other.x) * push
      p.z += (p.z - other.z) * push
    }
  }
  resolve(p)
}
export function clear(a: Vec, b: Vec, ignore?: string) {
  const steps = Math.ceil(dist(a, b) / 0.12)
  for (let i = 1; i < steps; i++) {
    const q = { x: a.x + ((b.x - a.x) * i) / steps, z: a.z + ((b.z - a.z) * i) / steps }
    if (obstacles.some((o) => (!ignore || o.site !== ignore) && gap(q, o) < 0)) return false
  }
  return true
}
export function near(p: Elf, q: Vec, r: number, site?: string) {
  const a = bearing(p, q)
  return (
    dist(p, q) <= r &&
    (Math.cos(a - p.yaw) > -0.12 || Math.cos(a - p.face) > 0.05 || dist(p, q) < 0.89) &&
    clear(p, q, site)
  )
}
