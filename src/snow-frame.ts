import * as T from 'three'
import { mapCenter } from './game/terrain.ts'

// The base snow, footprints, light and drift maps share a 144 m square.
// Store the centre with each scene so new maps can reuse shader programs.
export function snowFrame() {
  return { value: new T.Vector2(mapCenter.x, mapCenter.z) }
}

export const snowSpace = /* glsl */ `
  uniform vec2 mapCenter;
  vec2 snowUV(vec2 world) { return (world+(72.-mapCenter))/144.; }
  vec2 snowWorld(vec2 uv) { return uv*144.+(mapCenter-72.); }
  vec4 snowClip(vec2 world) { return vec4((world-mapCenter)/72.,0.,1.); }
`
