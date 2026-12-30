import { SnowPressure } from './game/snow-pressure.ts'
import { forward, type Vec } from './game/geometry.ts'
import { snowDepth } from './game/snowpack.ts'

// The front wall starts at the boots. At half pressure it's 25 cm from
// the centre of the rig, and from 40 cm on the snow is still unbroken.
export const bootFront = 0.5

// Head and heels follow the same line as the fallen rig's slope samples.
// The defeat camera can reconstruct this cut even after a reconnect.
export function bodyPrint(p: Vec, face: number, cover: number) {
  const axis = forward(face)
  const x = p.x + 0.81 * axis.x
  const z = p.z + 0.81 * axis.z
  const dx = 1.48 * axis.x
  const dz = 1.48 * axis.z
  const depth = Math.max(
    snowDepth(p.x, p.z, cover),
    snowDepth(x, z, cover),
    snowDepth(x - dx, z - dz, cover),
  )
  return { x, z, dx, dz, depth, width: 1.69 + 0.664 * depth }
}

// The visual field also includes paws, slumping banks and fallen bodies.
// It lets props settle without reading the GPU's track texture back.
export class PackedSnow extends SnowPressure {
  value = 0

  // Local fraction remaining above the solid floor, including any snow
  // that has fallen since a traveller made the cut.
  remaining(x: number, z: number) {
    return this.value && Math.max(0, this.value - this.pressure(x, z))
  }
}
