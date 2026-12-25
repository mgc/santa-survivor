// Coordinates are metres. Y is up and the trail runs towards -Z.
export type Vec = { x: number; z: number }
export type Obstacle = Vec & { w: number; d: number; h: number; round?: boolean; site?: string }

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z)
export const bearing = (a: Vec, b: Vec) => Math.atan2(b.x - a.x, a.z - b.z)
export const diff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
export const angle = (x: number, z: number) => Math.atan2(x, -z)
export const forward = (a: number) => ({ x: Math.sin(a), z: -Math.cos(a) })

// Signed distance from a horizontal point to each solid.
export function gap(p: Vec, b: Obstacle) {
  const dx = Math.abs(p.x - b.x),
    dz = Math.abs(p.z - b.z)
  if (b.round) return Math.hypot(dx, dz) - b.w
  const x = dx - b.w,
    z = dz - b.d
  return Math.min(Math.max(x, z), 0) + Math.hypot(Math.max(0, x), Math.max(0, z))
}
