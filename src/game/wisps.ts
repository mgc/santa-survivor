import { stepLength, tune } from './rules.ts'
import { onTerrain, pond } from './terrain.ts'
import type { World } from './world.ts'
import type { Patch } from './yard.ts'

// Keep the ten supply IDs stable. Nine have their own stretch of the rim,
// the last roams the middle. Even at the outside of a drift it takes about
// two strides onto the ice to get within arm's reach.
const rim = 9
// The tick crossing the boundary doesn't count as a grounded ice stride.
const inset = 2 * stepLength(tune.speed) + tune.speed / tune.hz + tune.reach.wisp
const drift = 0.19
const radius = pond.r - inset - drift
export let wispSites: Patch[]
onTerrain(() => {
  wispSites = Array.from({ length: rim + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / rim
    const r = i === rim ? 0 : radius
    return {
      x: pond.x + r * Math.sin(a),
      z: pond.z + r * Math.cos(a),
      id: 'wisp' + i,
      item: 'wisp',
      capacity: 1,
    }
  })
})

// The shift start and clock are shared, including on a late join. Resolving
// the same path for rendering and E keeps motion out of the room document.
export function wispAt(s: World, site: Patch, now = s.now): Patch {
  const t = (now - s.started) / 1000
  const phase = (s.started % 10007) * 0.013 + site.x * 3.31 + site.z * 2.17
  const dx = site.x - pond.x,
    dz = site.z - pond.z
  let a, r
  if (!dx && !dz) {
    a = phase + t * 0.32 + 0.6 * Math.sin(phase + t * 0.54)
    r = 0.72 + 0.42 * Math.cos(phase + t * 0.49)
  } else {
    a = Math.atan2(dx, dz) + 0.14 * Math.sin(phase + t * 0.64) + 0.05 * Math.sin(t + 2 * phase)
    r = radius + drift * Math.cos(phase * 1.7 + t * 0.81)
  }
  return { ...site, x: pond.x + r * Math.sin(a), z: pond.z + r * Math.cos(a) }
}
