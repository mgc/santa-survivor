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

// Two high kicks, a side step and a hop back to centre. Lead with the
// opposite boot on the second half. Time comes from the first accepted
// cast, so tapping and holding enter on the same downbeat on both screens.
const beatMs = 450
export const dancePeriod = 8 * beatMs
const planted = {
  foot: 0,
  knee: 0,
  kick: 0,
  step: 0,
  lift: 0,
  hop: 0,
  shift: 0,
  lean: 0,
  turn: 0,
  bounce: 0,
  open: 0,
  reach: 0,
}

export function wandDance(age: number, strength: number, stride = 1) {
  if (strength < 0.001) return planted
  const smooth = MathUtils.smoothstep
  const beat = (Math.max(0, age) % dancePeriod) / beatMs
  const side = beat < 4 ? -1 : 1
  const bar = beat % 4
  const phase = bar % 1
  const foot = bar >= 1 && bar < 2 ? -side : side
  const legs = strength * stride
  const pulse = Math.sin(Math.PI * phase) ** 2

  // Lead with the knee. Snap the boot forward at the top, fold back
  // under the knee, then transfer weight before the next kick.
  const knee = bar < 2 ? smooth(phase, 0, 0.27) * (1 - smooth(phase, 0.61, 0.97)) : 0
  const kick = bar < 2 ? smooth(phase, 0.16, 0.44) * (1 - smooth(phase, 0.56, 0.81)) : 0
  const lift = smooth(bar, 2, 2.35) * (1 - smooth(bar, 2.41, 2.76))
  const plant = smooth(bar, 2.39, 2.94) * (1 - smooth(bar, 3.13, 3.78))
  const step = smooth(bar, 2.08, 2.69) * (1 - smooth(bar, 3.21, 3.78))
  // Bring the wide foot back while both feet are off the ground.
  const air = ((bar - 3.21) * beatMs) / 1000
  const hop = legs * 0.5 * tune.gravity * Math.max(0, air * (0.26 - air))
  const up = smooth(bar, 3, 3.32) * (1 - smooth(bar, 3.65, 4))
  const weight = -foot * (knee + 0.7 * lift) + side * plant
  return {
    foot,
    knee: legs * knee,
    kick: legs * kick,
    step: legs * step,
    lift: legs * lift,
    hop,
    shift: legs * (0.106 * weight + 0.077 * side * plant),
    lean: strength * 0.195 * weight,
    turn: strength * foot * (0.32 * knee - 0.27 * lift),
    bounce: hop - strength * 0.112 * (1 - pulse),
    open: strength * (knee - 0.66 * kick + lift),
    reach: strength * (0.66 * kick + up),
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
