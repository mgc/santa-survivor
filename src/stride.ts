import { MathUtils } from 'three'
import { ice } from './game/ice.ts'
import { angelDuration } from './game/snow-angel.ts'
import { tune } from './game/rules.ts'
import type { Elf } from './game/player.ts'

export { stepLength } from './game/rules.ts'

// Angles in the snow plane, measured from the shoulders out and the hips down.
// The track brush uses the same limits as the wrists and heels.
export const angelArc = { low: 0.75, high: -1.08, leg: 0.81 }

export function angelPose(age: number) {
  const remaining = angelDuration - age
  const back = MathUtils.smoothstep(Math.min(age, remaining), 0, 390)
  const pressed = MathUtils.smoothstep(age, 380, 940)
  const sweep = pressed * MathUtils.smoothstep(remaining, 380, 940)
  return {
    back,
    roll: Math.PI * back,
    arm: MathUtils.lerp(angelArc.low, angelArc.high, sweep),
    leg: angelArc.leg * sweep,
    pressed,
  }
}

// Kick the heels out, land on the seat, then prop the shoulders up.
// A late packet can go directly to the resting pose. The push to stand
// starts only when the simulation accepts movement again.
export function slipPose(p: Partial<Elf>, now: number) {
  const slip = p.slip
  const smooth = MathUtils.smoothstep
  if (!slip && p.knock?.cause === 'fall') {
    const t = now - p.knock.at
    if (t >= 0 && t < tune.knockTime + 280) {
      const rise = smooth(t - tune.knockTime, 0, 280)
      const down = smooth(t, 0, 300) * (1 - rise)
      const kick = smooth(t, 0, 140) * (1 - smooth(t, 231, 480))
      const push = Math.sin(Math.PI * rise)
      const brace = 1 - smooth(t, 132, 392)
      return { down, kick, push, brace, tilt: 0.85 * down + 0.42 * kick - 0.54 * push }
    }
  }
  const age = slip ? now - slip.at : 0
  const rise = slip?.riseAt === undefined ? 0 : smooth(now - slip.riseAt, 0, ice.riseTime)
  const down = smooth(age, 0, ice.landing) * (1 - rise)
  const kick = smooth(age, 0, 136) * (1 - smooth(age, 155, 425))
  const push = Math.sin(Math.PI * rise)
  const brace = slip ? 1 - smooth(age, 0, 186) : smooth(p.iceSteps ?? 0, 0.38, ice.steps)
  const tilt = 0.83 * down + 0.46 * kick - 0.65 * push
  return { down, kick, push, brace, tilt }
}

// The hips move over the planted foot before the opposite boot lifts.
// A full loop has two steps, one dip per landing and a counter-turn.
const planted = { sway: 0, twist: 0, bounce: 0, left: 0, right: 0 }
export const dancePeriod = 960

export function wandDance(age: number, strength: number) {
  if (strength < 0.001) return planted
  const beat = ((age % dancePeriod) / dancePeriod) * 2 * Math.PI
  const weight = Math.sin(beat)
  return {
    sway: strength * weight,
    twist: strength * Math.cos(beat),
    bounce: strength * (0.092 * weight * weight - 0.082),
    left: strength * MathUtils.smoothstep(weight, 0.15, 1),
    right: strength * MathUtils.smoothstep(-weight, 0.15, 1),
  }
}

export function bootPose(stride: number, advance: number, length: number, run: number) {
  const cycle = 2 * Math.PI
  const f = (stride / cycle) % 1
  // As speed increases the aerial phase grows instead of stretching the
  // shin beyond reach. A planted boot travels backwards one metre per
  // metre of forward motion until it lifts.
  const span = Math.min(0.409, 0.49 * length) * Math.min(1, run * 2.4)
  const stance = span / length
  const lift = Math.max(0, (f - stance) / (1 - stance))
  const air = Math.pow(Math.sin(lift * Math.PI), 1.43) * run
  const z = f < stance ? 2 * length * f - span : span * Math.cos(lift * Math.PI)
  const landed = run > 0.08 && f * cycle < advance
  return { z, air, landed }
}
