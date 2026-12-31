import type { Vec } from '../src/game/geometry.ts'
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
