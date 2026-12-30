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

// Keep the world point until playback so turning the camera also moves sounds
// already in progress. Some layered impacts have a narrower or offset image.
export function pan(at: Vec, width = 1, offset = 0) {
  return { at, width, offset }
}
export type SoundPoint = ReturnType<typeof pan>

// Web Audio faces -Z. Rotate the world about the elf, ignoring the overhead
// camera's pitch. A carried radio or other source at the listener stays centred.
export function soundPosition(
  me: Vec,
  point: SoundPoint | undefined,
  right: readonly number[],
  hrtf: boolean,
) {
  const { at, width, offset } = point ?? pan(me)
  const dx = at.x - me.x,
    dz = at.z - me.z
  const distance = Math.hypot(dx, dz)
  if (!hrtf || distance < 0.35) {
    // Equal-power panning uses azimuth in [-90, 90] for the old [-1, 1] pan.
    const angle = (clamp(stereo(me, at, right) * width + offset, -1, 1) * Math.PI) / 2
    return { model: 'equalpower' as const, x: Math.sin(angle), y: 0, z: -Math.cos(angle) }
  }
  return {
    model: 'HRTF' as const,
    x: (width * (dx * right[0] + dz * right[2])) / distance + offset,
    y: (elevation(at.x, at.z) - elevation(me.x, me.z)) / distance,
    z: (dz * right[0] - dx * right[2]) / distance,
  }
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
  // Leave conversations alone through 25 m. Ease the rolloff across the
  // valley so a call from the Fen reaches the bench about 16 dB down.
  const far = clamp((metres - 25) / 35, 0, 1)
  const scale = 14 + 5 * far * far * (3 - 2 * far)
  const fade = clamp((voiceRange - metres) / 4, 0, 1)
  return (fade * fade * (3 - 2 * fade)) / (1 + (Math.max(0, metres - 3) / scale) ** 1.5)
}
