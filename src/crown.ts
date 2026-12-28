import * as T from 'three'
import type { Crown } from './game/world.ts'
import { elevation } from './game/terrain.ts'
import type { Model, Models } from './models.ts'

const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
export const crownFlight = () => (reduced?.matches ? 0 : 790)

// The brim follows the animated head. Only during the transfer do we
// interpolate in world space, so the elf can turn and run under the crown.
export function crownMount(m: Models, head: T.Object3D, cap: Model) {
  const start = new T.Vector3()
  let crown: Model | undefined
  return (award?: Crown, now = Infinity) => {
    if (!award) {
      if (crown) crown.visible = false
      cap.visible = true
      return
    }
    if (!crown) {
      crown = m.make('BearCrown', head, 0, 0, 0, 1, m.lit)
      crown.name = 'ElfCrown'
      crown.castShadow = true
    }
    const flight = crownFlight()
    const age = flight ? now - award.at : Infinity
    const t = flight ? T.MathUtils.clamp(age / flight, 0, 1) : 1
    const bounce = Math.sin(Math.PI * T.MathUtils.clamp((age - flight) / 180, 0, 1))
    crown.visible = true
    // Keep the cap until the crown reaches the hairline, including at low frame rates.
    cap.visible = t < 1
    crown.scale.setScalar(1.419 - 0.264 * t)
    crown.position.set(-0.006, 1.48 + 0.051 * bounce, -0.008)
    crown.rotation.set(-0.046, -0.04, 0.091 + 0.087 * bounce)
    if (t === 1) return
    const { x, z, yaw } = award
    start.set(x + 1.29 * Math.sin(yaw), elevation(x, z) + 1.86, z - 1.29 * Math.cos(yaw))
    head.localToWorld(crown.position).lerp(start, 1 - t)
    crown.position.y += 5.6 * t * (1 - t)
    head.worldToLocal(crown.position)
    crown.rotation.y += 2 * Math.PI * t
    crown.rotation.z += 0.31 * Math.sin(Math.PI * (2 * t + 0.18)) * (1 - t)
  }
}
