import { onIce } from '../src/game/ice.ts'
import { dist, type Vec } from '../src/game/geometry.ts'
import { crossesBox } from '../src/game/movement.ts'
import { bridge, creek } from '../src/game/terrain.ts'

// Couriers cross the bridge or go around the two stretches of thin ice.
export function crossesCreek(a: Vec, b: Vec, r: number) {
  const d = (creek.d - bridge.d) / 2
  for (const side of [-1, 1]) {
    const z = bridge.z + side * (bridge.d + d)
    if (crossesBox(a, b, { ...creek, z, d }, r)) return true
  }
  return false
}

// A slip drops the passenger. Walk stacks around the pond, pools
// and the stretches of river ice beyond the breakable sheet.
export function crossesIce(a: Vec, b: Vec, r: number) {
  if (crossesCreek(a, b, r)) return true
  const steps = Math.ceil(dist(a, b) / 0.75)
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    if (onIce(a.x + t * (b.x - a.x), a.z + t * (b.z - a.z))) return true
  }
  return false
}
