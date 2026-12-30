import { dist, type Vec } from './geometry.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import type { Barrel, Sled, World } from './world.ts'

// Each driver tests the ground actually covered in a tick. Resolve hits
// once all the riders have reached their new positions, before ejecting
// anyone or moving loose powder.
export class Impacts {
  barrels = new Set<Barrel>()
  hits = new Map<Elf, Vec>()
  crashes: Sled[] = []

  sweep(
    s: World,
    from: Vec,
    to: Vec,
    radius: number,
    crew: string[],
    fullSpeed: boolean,
    powder = true,
  ) {
    const dx = to.x - from.x
    const dz = to.z - from.z
    const travel = dx * dx + dz * dz
    if (travel < (tune.ramSpeed / tune.hz) ** 2) return false
    const touches = (q: Vec, r: number) => {
      // A retreat from overlap or an object behind a wall is safe.
      const t = Math.min(1, ((q.x - from.x) * dx + (q.z - from.z) * dz) / travel)
      if (t <= 0) return false
      const nearest = { x: from.x + dx * t, z: from.z + dz * t }
      return dist(nearest, q) <= radius + r && clear(nearest, q, undefined, s)
    }
    if (fullSpeed) {
      for (const p of Object.values(s.players)) {
        if (!p.connected || !p.hp || p.on || p.y > 1.1 || crew.includes(p.id)) continue
        if (!touches(p, tune.radius) || this.hits.has(p)) continue
        // Throw the struck elf away from the line of travel so the
        // driver can see the fall and a teammate can reach the landing.
        const side = dx * (p.z - from.z) > dz * (p.x - from.x) ? 1.25 : -1.25
        const length = Math.sqrt(travel)
        this.hits.set(p, {
          x: (dx * 2.3 - dz * side) / length,
          z: (dz * 2.3 + dx * side) / length,
        })
      }
    }
    let hit = false
    if (powder) {
      for (const b of s.barrels) {
        if (b.carrier && crew.includes(b.carrier)) continue
        if (!touches(b, 0.4)) continue
        this.barrels.add(b)
        hit = true
      }
    }
    return hit
  }
}
