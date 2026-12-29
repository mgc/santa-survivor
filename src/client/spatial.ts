import { clamp, dist, type Vec } from '../game/geometry.ts'
import { indoors } from '../game/interior.ts'
import { elevation } from '../game/terrain.ts'

// Listen at the elf's boots, with left/right relative to the camera. Blend
// toward centre at arm's length so a passing elf doesn't jump between ears.
export function stereo(me: Vec, source: Vec, right: readonly number[]) {
  return (
    (0.73 * ((source.x - me.x) * right[0] + (source.z - me.z) * right[2])) /
    Math.max(3, dist(me, source))
  )
}

// From the workbench the pond is 66 m away, the Timber Run summit 74 m.
// Include the rise of the ridge. An indoor wall isolates the two spaces.
export const voiceRange = 70
export function voiceDistance(me: Vec, source: Vec) {
  if (indoors(me) !== indoors(source)) return Infinity
  const rise = elevation(source.x, source.z) - elevation(me.x, me.z)
  return Math.hypot(source.x - me.x, source.z - me.z, rise)
}

export function voiceGain(metres: number) {
  // Full volume to 3 m, about -4 dB at 10 m, -23 dB at the Fen.
  // Fade out the last four metres so crossing the boundary stays quiet.
  const fade = clamp((voiceRange - metres) / 4, 0, 1)
  return (fade * fade * (3 - 2 * fade)) / (1 + (Math.max(0, metres - 3) / 10) ** 1.5)
}
