import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Turn the ivory body around the grip. The labium and seven finger holes
// face +Z when the instrument is leaning against the bed.
export function recorderGeometry() {
  const parts: T.BufferGeometry[] = []
  const ivory = 0xffefc2,
    red = 0xcd2024,
    gold = 0xf9b536,
    dark = 0x301719
  function add(g: T.BufferGeometry, color: number) {
    const n = g.attributes.position.count
    const colors = new T.BufferAttribute(new Float32Array(n * 3), 3)
    const c = new T.Color(color)
    for (let i = 0; i < n; i++) colors.setXYZ(i, c.r, c.g, c.b)
    parts.push(g.setAttribute('color', colors))
  }
  function turn(color: number, ...profile: [number, number][]) {
    const g = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      20,
    )
    add(g, color)
    return g
  }
  turn(
    ivory,
    [0.054, -0.49],
    [0.096, -0.49],
    [0.099, -0.464],
    [0.069, -0.419],
    [0.057, -0.36],
    [0.061, 0.25],
    [0.076, 0.286],
    [0.076, 0.411],
  )
  turn(dark, [0.054, -0.49], [0.039, -0.44], [0, -0.438])
  for (const y of [-0.35, 0.266]) {
    turn(red, [0.056, y - 0.044], [0.077, y - 0.036], [0.081, y + 0.032], [0.069, y + 0.042])
    turn(gold, [0.077, y - 0.01], [0.084, y - 0.008], [0.084, y + 0.009], [0.077, y + 0.011])
  }
  const beak = turn(ivory, [0.076, 0.41], [0.071, 0.44], [0.048, 0.536], [0, 0.536])
  const pos = beak.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - 0.41) / 0.126
    pos.setZ(i, pos.getZ(i) * (1 - 0.66 * t) + 0.021 * t)
  }
  beak.computeVertexNormals()
  add(new T.BoxGeometry(0.068, 0.06, 0.01).translate(0, 0.36, 0.074), dark)
  for (const y of [0.167, 0.095, 0.023, -0.067, -0.135, -0.202, -0.268]) {
    const r = y < -0.2 ? 0.019 : 0.024
    add(new T.SphereGeometry(r, 12, 6).scale(1, 1, 0.42).translate(0, y, 0.056 + 0.007 * y), dark)
  }
  return mergeGeometries(parts)
}
