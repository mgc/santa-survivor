import { MathUtils } from 'three'
import { tune } from '../game/rules.ts'
import { elevation } from '../game/terrain.ts'
import type { Elf } from '../game/player.ts'

type Position = Pick<Elf, 'x' | 'y' | 'z'>
type Launch = Position & { duration: number; elapsed: number; up: boolean }
type Defense = Pick<Elf, 'guardAt' | 'dodgeAt'>
type Pose = Position & Defense & Pick<Elf, 'id' | 'on'> & { height: number; launch?: Launch }

// Both actions require planted feet. A new room timestamp ends the visual
// descent on the same frame, even if the landing and action arrived together.
export function defenseOnLanding(p: Elf, previous: Defense) {
  return (
    p.hp > 0 &&
    p.y === 0 &&
    p.vy === 0 &&
    !p.on &&
    !p.sled &&
    !p.horse &&
    Math.max(p.dodgeAt, p.guardAt) > Math.max(previous.dodgeAt, previous.guardAt)
  )
}

// The simulation changes support immediately. Render an assisted hop up to the
// palms or down to the new footprint without moving the interaction target.
export class Lifts {
  private poses: Pose[] = []
  update(crew: Elf[], dt: number, now = Infinity) {
    return crew.map((p) => {
      // The room already owns the landing. Show the short ballistic trip
      // on every screen without replaying the impulse in prediction.
      if (p.knock && now < p.knock.at + tune.knockTime) {
        const { from, to, at, cause } = p.knock
        const t = MathUtils.clamp((now - at) / tune.knockTime, 0, 1)
        const k = 1 - (1 - t) ** 2
        return {
          ...p,
          x: MathUtils.lerp(from.x, to.x, k),
          z: MathUtils.lerp(from.z, to.z, k),
          y: from.y * (1 - t) + (cause === 'fall' || cause === 'ram' ? 3.88 : 2.3) * t * (1 - t),
        }
      }
      const last = this.poses[p.i]
      if (!last || last.id !== p.id) {
        const { id, on, x, y, z, guardAt, dodgeAt } = p
        this.poses[p.i] = { id, on, x, y, z, guardAt, dodgeAt, height: y }
        return p
      }
      // An existing column can itself be lifted from below.
      if (last.on !== p.on || (p.on && Math.abs(p.y - last.height) > 1.3)) {
        const height = Math.abs(last.y - p.y)
        const duration = MathUtils.clamp(Math.sqrt((2 * height) / tune.gravity) + 0.055, 0.35, 0.88)
        last.launch = {
          x: last.x,
          y: elevation(last.x, last.z) + last.y,
          z: last.z,
          duration,
          elapsed: 0,
          up: !!p.on,
        }
      }
      if (last.launch && defenseOnLanding(p, last)) last.launch = undefined
      last.guardAt = p.guardAt
      last.dodgeAt = p.dodgeAt
      last.on = p.on
      last.height = p.y
      const j = last.launch
      if (!j || !p.hp || p.sled || p.horse || (j.elapsed += dt) >= j.duration) {
        last.launch = undefined
        last.x = p.x
        last.z = p.z
        last.y = p.y
        return p
      }
      // Clear the hat before crossing it. Step out early on the way down.
      const t = j.elapsed / j.duration
      const w = j.up ? MathUtils.smoothstep(t, 0.22, 1) : MathUtils.smoothstep(t, 0, 0.64)
      last.x = MathUtils.lerp(j.x, p.x, w)
      last.z = MathUtils.lerp(j.z, p.z, w)
      const end = elevation(p.x, p.z) + p.y
      const h =
        MathUtils.lerp(j.y, end, t) + 0.5 * tune.gravity * j.duration * j.duration * t * (1 - t)
      last.y = Math.max(0, h - elevation(last.x, last.z))
      return { ...p, x: last.x, z: last.z, y: last.y }
    })
  }
}
