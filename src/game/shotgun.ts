import { clamp, dist, forward, type Vec } from './geometry.ts'
import { clear } from './movement.ts'
import { elevation } from './terrain.ts'
import { logRise } from './timber.ts'
import { saddleDrop } from './horse.ts'
import type { CrowTarget, Point } from './bow.ts'
import type { Elf } from './player.ts'
import type { Barrel, Enemy, World } from './world.ts'

export const shotgun = { range: 8.6, damage: 54, cooldown: 1640, arc: 0.46 }
export const rackDelay = 440
export const pelletCount = 42
export type Spread = { muzzle: Point; yaw: number; angle: number; hits: Point[] }

// Capture contacts before knockback or a falling crow moves them. The room
// resolves the whole cone once. Each client fills in the spray from its ID.
export function spread(s: World, p: Elf, targets: (Enemy | Elf | Barrel | CrowTarget)[]): Spread {
  const hits = targets.map((q) => {
    const h =
      'crow' in q
        ? q.height
        : 'kind' in q
          ? q.kind === 'wolf'
            ? 0.84
            : 1.05
          : 'explosive' in q
            ? 0.65
            : q.y + 1.04 - (q.horse ? saddleDrop : 0)
    return { x: q.x, y: elevation(q.x, q.z) + h, z: q.z }
  })
  const y = elevation(p.x, p.z) + p.y + (p.horse ? -saddleDrop : p.sled ? 0 : logRise(s, p)) + 1.1
  const first = hits[0]
  const angle = first ? Math.atan2(first.y - y, dist(p, first)) : 0
  const f = forward(p.yaw)
  // Grip and twin barrel tips on KitGun. Keep the origin in front of
  // nearby cover even when the end of the model pokes through it.
  const reach = Math.min(1.29 * Math.cos(angle), first ? dist(p, first) * 0.76 : Infinity)
  const muzzle = {
    x: p.x + f.x * reach - f.z * 0.32,
    y: y + reach * Math.tan(angle),
    z: p.z + f.z * reach + f.x * 0.32,
  }
  if (!clear(p, muzzle, undefined, s)) Object.assign(muzzle, { x: p.x, y, z: p.z })
  return { muzzle, yaw: p.yaw, angle, hits }
}

// A miss can still throw up snow or strike cover partway through the
// cone. Clip each path independently so the others can pass an edge.
function stop(s: World, a: Point, b: Point) {
  let lo = 0,
    hi = 1
  const at = (t: number) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  })
  if (!clear(a, b, undefined, s)) {
    for (let i = 0; i < 8; i++) {
      const mid = (lo + hi) / 2
      if (clear(a, at(mid), undefined, s)) lo = mid
      else hi = mid
    }
  }
  const steps = Math.ceil(dist(a, b) * hi * 3)
  for (let i = 1; i <= steps; i++) {
    const q = at((hi * i) / steps)
    const ground = elevation(q.x, q.z)
    if (q.y <= ground) return { ...q, y: ground }
  }
  return hi < 1 ? at(lo) : undefined
}

export function pellets(s: World, from: Vec, shot: Spread, seed: number) {
  const { muzzle, yaw, angle, hits } = shot
  const f = forward(yaw)
  const count = Math.max(pelletCount, hits.length)
  const reach = shotgun.range - dist(muzzle, from)
  // A sunflower disk gives each part of the cone some pellets even in
  // a single frame. Rotate it per shot without consuming gameplay RNG.
  const width = Math.tan(shotgun.arc)
  const pitch = Math.tan(clamp(angle, -1, 1))
  return Array.from({ length: count }, (_, i) => {
    const theta = 2.399963 * i + seed * 1.731
    const r = width * Math.sqrt(Math.max(0, i - hits.length) / (count - hits.length || 1))
    const side = Math.cos(theta) * r
    const ahead = reach / Math.hypot(1, side)
    const end = hits[i] ?? {
      x: muzzle.x + (f.x - side * f.z) * ahead,
      y: muzzle.y + (pitch + Math.sin(theta) * r * 0.68) * ahead,
      z: muzzle.z + (f.z + side * f.x) * ahead,
    }
    const impact = stop(s, muzzle, end)
    return { to: impact ?? end, stopped: !!impact, speed: 43 + 8 * Math.sin(theta * 5) }
  })
}
