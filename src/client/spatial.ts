import { type Matrix4, Vector3 } from 'three'
import { clamp, type Vec } from '../game/geometry.ts'
import { indoors } from '../game/interior.ts'
import { settledSnow, squall, stormProgress } from '../game/snowpack.ts'
import { elevation } from '../game/terrain.ts'
import { live, type World } from '../game/world.ts'

// Keep the world point until playback so turning the camera also moves sounds
// already in progress. Some layered impacts have a narrower or offset image.
export function pan(at: Vec, width = 1, offset = 0, height = 0) {
  return { at, width, offset, height }
}
export type SoundPoint = ReturnType<typeof pan>

// Web Audio and Three.js both face -Z. The view matrix puts the source
// relative to the camera, including its height, tilt and shoulder offset.
const relative = new Vector3()
export function soundPosition(view: Matrix4, point: SoundPoint | undefined, hrtf: boolean) {
  if (!point) return { model: 'equalpower' as const, x: 0, y: 0, z: -1 }
  const { at, width, offset, height } = point
  relative.set(at.x, elevation(at.x, at.z) + height, at.z).applyMatrix4(view)
  const distance = relative.length()
  if (!hrtf || distance < 0.35) {
    // Ease toward centre as the source passes through the camera.
    const side = (0.73 * relative.x) / Math.max(3, distance)
    const angle = (clamp(side * width + offset, -1, 1) * Math.PI) / 2
    return { model: 'equalpower' as const, x: Math.sin(angle), y: 0, z: -Math.cos(angle) }
  }
  return {
    model: 'HRTF' as const,
    x: (width * relative.x) / distance + offset,
    y: relative.y / distance,
    z: relative.z / distance,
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

// Both peers use the shared shift clock, independent of graphics quality.
// Blowing snow shortens the range. Once the sky clears, distant voices
// carry again, but settled drifts muffle them more than falling snow.
export function voiceConditions(world: World, me: Vec | undefined) {
  const spatial = live(world)
  const outdoors = spatial && !!me && !indoors(me)
  const storm = outdoors ? squall(world) : 0
  const range = voiceRange + (35 - voiceRange) * storm
  // Keep the storm's acoustic effect at 40% of the overnight deposit,
  // independent of the height of the visual layer at the bell.
  const settled = outdoors ? settledSnow(world) : 0
  const snow = outdoors ? settled + 0.4 * (1 - settled) * stormProgress(world) : 0
  return { spatial, outdoors, storm, range, snow }
}
export type VoiceConditions = ReturnType<typeof voiceConditions>

export function voiceGain(metres: number, { storm, range } = { storm: 0, range: voiceRange }) {
  // Blend back to the early 10 m rolloff scale in a squall. Keep a faint
  // call at the edge of visibility before fading over the last 2 m.
  const far = clamp((metres - 25) / 35, 0, 1)
  const clear = 14 + 5 * far * far * (3 - 2 * far)
  const scale = clear + (10 - clear) * storm
  const fade = clamp((range - metres) / (4 - 2 * storm), 0, 1)
  return (fade * fade * (3 - 2 * fade)) / (1 + (Math.max(0, metres - 3) / scale) ** 1.5)
}
