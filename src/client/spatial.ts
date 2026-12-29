import { clamp, dist, type Vec } from '../game/geometry.ts'
import { indoors } from '../game/interior.ts'

// Listen at the elf's boots, with left/right relative to the camera. Blend
// toward centre at arm's length so a passing elf doesn't jump between ears.
export function stereo(me: Vec, source: Vec, right: readonly number[]) {
  return (0.73 * ((source.x - me.x) * right[0] + (source.z - me.z) * right[2])) / Math.max(3, dist(me, source))
}

export function voiceGain(me: Vec, source: Vec) {
  if (indoors(me) !== indoors(source)) return 0
  const t = clamp((dist(me, source) - 3) / 17, 0, 1)
  return 1 - t * t * (3 - 2 * t)
}
