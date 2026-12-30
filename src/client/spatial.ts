import { type Matrix4, Vector3 } from 'three'
import { clamp, type Vec } from '../game/geometry.ts'
import { saddleDrop } from '../game/horse.ts'
import type { Elf } from '../game/player.ts'
import { indoors } from '../game/interior.ts'
import { settledSnow, squall, stormProgress } from '../game/snowpack.ts'
import { elevation } from '../game/terrain.ts'
import { live, type World } from '../game/world.ts'

// Elf y is the height of the boots above the terrain, including jumps and lifts.
// Use a stable ear height so the walk cycle and animated head turns stay silent.
type Position = Vec & Partial<Pick<Elf, 'y' | 'horse'>> & { height?: number }
export const earHeight = 1.35
const earsAboveGround = (p: Position) => (p.y ?? 0) + earHeight - (p.horse ? saddleDrop : 0)
export const headY = (p: Position) => elevation(p.x, p.z) + earsAboveGround(p)

// Match the camera's axes, but pivot around the listener's head. Camera
// collision, zoom and shoulder offsets must never move sounds past the ears.
export function listenerView(out: Matrix4, me: Position, cameraWorld: Matrix4) {
  return out.copy(cameraWorld).setPosition(me.x, headY(me), me.z).invert()
}

// Use an event's explicit height when available. Unmarked sources play at
// ear level, with ground contacts explicitly placed at the surface.
const sourceHeight = (at: Position) => at.height ?? earsAboveGround(at)
export function soundDistance(me: Position, at: Position, height = sourceHeight(at)) {
  const rise = elevation(at.x, at.z) + height - headY(me)
  return Math.hypot(at.x - me.x, rise, at.z - me.z)
}

// Keep the world point until playback so turning the camera also moves sounds
// already in progress. Some layered impacts have a narrower or offset image.
export function pan(at: Position, width = 1, offset = 0, height = sourceHeight(at)) {
  return { at, width, offset, height }
}
export type SoundPoint = ReturnType<typeof pan>

// Web Audio and Three.js both face -Z.
const relative = new Vector3()
export function soundPosition(view: Matrix4, point: SoundPoint | undefined, hrtf: boolean) {
  if (!point) return { model: 'equalpower' as const, x: 0, y: 0, z: -1 }
  const { at, width, offset, height } = point
  relative.set(at.x, elevation(at.x, at.z) + height, at.z).applyMatrix4(view)
  const distance = relative.length()
  if (!hrtf || distance < 0.35) {
    // Ease toward centre as the source passes through the listener.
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
export function voiceDistance(me: Position, source: Position) {
  if (indoors(me) !== indoors(source)) return Infinity
  return soundDistance(me, source)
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
