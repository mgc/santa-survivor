import { bearing, dist, forward } from './geometry.ts'
import { clear, free, near } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import type { World } from './world.ts'

export function canSlap(p: Elf, q: Elf, now: number) {
  return tune.slap && now - p.swingAt >= tune.cooldown && near(p, q, tune.slapRange)
}

export function landing(p: Elf, q: Elf, s: World) {
  // Try either side of the impact first, then spiral in from every direction.
  for (const r of [1.14, 0.85, 0.58, 0.32, 0.15]) {
    for (let i = 0; i < 32; i++) {
      const dir = forward(p.aim + 1.67 + i * 2.39996)
      const spot = { x: q.x + dir.x * r, z: q.z + dir.z * r }
      if (free(spot, 0.49) && clear(q, spot) && s.dropped.every((c) => dist(c, spot) > 0.67))
        return spot
    }
  }
  return { x: q.x, z: q.z }
}

export function swing(p: Elf, other: Elf | undefined, now: number) {
  if (!other || !canSlap(p, other, now)) return
  p.swingAt = now
  p.aim = bearing(p, other)
  p.face = p.aim
  p.impactAt = now + tune.windup
}

// Reach and occlusion are checked again at mitten contact.
export function impact(p: Elf, q: Elf | undefined, s: World) {
  p.impactAt = 0
  if (!q || dist(p, q) > tune.slapRange + 0.18 || !clear(p, q)) return
  q.hitAt = s.now
  if (!q.toy) return
  s.dropped.push({ ...landing(p, q, s), toy: q.toy, at: s.now, from: { x: q.x, z: q.z } })
  q.toy = null
}
