import * as T from 'three'
import type { Crown } from './game/world.ts'
import { elevation } from './game/terrain.ts'
import type { Model, Models } from './models.ts'
import { trophy } from './trophy-art.ts'

const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
export const crownFlight = () => (reduced?.matches ? 0 : 790)

// The brim follows the animated head. Only during the transfer do we
// interpolate in world space, so the elf can turn and run under the crown.
export function crownMount(m: Models, head: T.Object3D, cap: Model) {
  const start = new T.Vector3()
  const hats: Partial<Record<'bear' | 'wolfHat' | 'crowHat', Model>> = {}
  let worn: Model = cap
  let incoming: Model | undefined
  return (award?: Crown, now = Infinity) => {
    // A second pickup can replace an award that is still in flight.
    if (incoming) incoming.visible = false
    incoming = undefined
    if (!award) {
      worn.visible = false
      cap.visible = true
      worn = cap
      return worn
    }
    const kind = !award.kind || award.kind === 'bearCrown' ? 'bear' : award.kind
    let crown = hats[kind]
    if (!crown) {
      crown = kind === 'bear' ? m.make('BearCrown', head, 0, 0, 0, 1, m.lit) : trophy(m, head, kind)
      crown.name =
        kind === 'bear' ? 'ElfCrown' : kind === 'wolfHat' ? 'WolfskinHat' : 'FancyCrowHat'
      crown.castShadow = true
      hats[kind] = crown
    }
    const flight = crownFlight()
    const age = flight ? now - award.at : Infinity
    const t = flight && worn !== crown ? T.MathUtils.clamp(age / flight, 0, 1) : 1
    const bounce = Math.sin(Math.PI * T.MathUtils.clamp((age - flight) / 180, 0, 1))
    // Keep the old headwear in place until the new piece reaches the hairline.
    if (t < 1) incoming = crown
    else if (worn !== crown) {
      worn.visible = false
      worn = crown
    }
    crown.visible = true
    const bear = kind === 'bear'
    crown.scale.setScalar(bear ? 1.419 - 0.264 * t : 1)
    crown.position.set(-0.006, (bear ? 1.48 : 1.517) + 0.051 * bounce, -0.008)
    crown.rotation.set(-0.046, -0.04, (kind === 'wolfHat' ? 0 : 0.091) + 0.087 * bounce)
    if (t === 1) return worn
    const { x, z, yaw } = award
    if (!award.kind)
      start.set(x + 1.29 * Math.sin(yaw), elevation(x, z) + 1.86, z - 1.29 * Math.cos(yaw))
    else start.set(x, elevation(x, z) + 0.25, z)
    head.localToWorld(crown.position).lerp(start, 1 - t)
    crown.position.y += (bear ? 5.6 : 3.7) * t * (1 - t)
    head.worldToLocal(crown.position)
    crown.rotation.y += 2 * Math.PI * t
    crown.rotation.z += 0.31 * Math.sin(Math.PI * (2 * t + 0.18)) * (1 - t)
    return worn
  }
}
