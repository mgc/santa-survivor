// A grid sampled in the same order in every pose gives us compatible shape keys.
// Author in face space (+Z towards the viewer), then place in the game's -Z frame.
import * as T from 'three'

const { PI, cos, sin } = Math
const radius = 0.242
export const chin = 1.245
export const center = 1.448
export const forward = 0.042
const V = T.Vector3
type Pigment = string | T.Color
type Dye = Pigment | ((u: number, v: number, x: number, y: number, z: number) => Pigment)
const colors = new Map<string, T.Color>()
export function paint(hex: Pigment, light = 1) {
  if (typeof hex !== 'string') return hex.clone().multiplyScalar(light)
  if (!colors.has(hex)) colors.set(hex, new T.Color('#' + hex))
  return colors.get(hex)!.clone().multiplyScalar(light)
}

export class Clay {
  readonly light: boolean
  readonly morph: boolean
  constructor(light = false, morph = false) {
    this.light = light
    this.morph = morph
  }
  positions: number[] = []
  pigments: number[] = []
  indices: number[] = []

  grid(
    cols: number,
    rows: number,
    sample: (u: number, v: number) => number[],
    dye: Dye,
    { wrap = false, reverse = false } = {},
  ) {
    if (this.light) {
      cols = Math.max(5, Math.round(cols * 0.57))
      rows = Math.max(2, Math.round(rows * 0.57))
    }
    const width = cols + (wrap ? 0 : 1)
    const start = this.positions.length / 3
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i < width; i++) {
        const u = i / cols,
          v = j / rows
        const [x, y, z] = sample(u, v)
        this.positions.push(
          -x * radius,
          center + (y + 0.187 * Math.max(0, -y - 0.517)) * radius,
          -forward - z * radius,
        )
        // Every pose uses the base color. Only positions and normals
        // are needed to construct a relative morph target.
        if (!this.morph) {
          const color = typeof dye === 'function' ? dye(u, v, x, y, z) : dye
          const { r, g, b } = paint(color)
          this.pigments.push(r, g, b)
        }
        if (j === rows || i === cols) continue
        const a = start + j * width + i,
          b = start + j * width + ((i + 1) % width)
        if (reverse) this.indices.push(a, a + width, b, b, a + width, b + width)
        else this.indices.push(a, b, a + width, b, b + width, a + width)
      }
    }
  }

  oval([x, y, z]: number[], [w, h, d]: number[], dye: Dye, cols = 12, rows = 8) {
    this.grid(
      cols,
      rows,
      (u, v) => {
        const a = 2 * PI * u,
          lat = (v - 0.5) * (PI - 0.001)
        return [x + w * sin(a) * cos(lat), y + h * sin(lat), z + d * cos(a) * cos(lat)]
      },
      dye,
      { wrap: true },
    )
  }

  strand(path: number[][], dye: Dye, steps = 9, sides = 8, ref = [0, 0, 1]) {
    const curve = new T.CatmullRomCurve3(
      path.map(([x, y, z]) => new V(x, y, z)),
      false,
      'catmullrom',
      0.5,
    )
    const guide = new V(...ref)
    const rings = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps,
        k = t * (path.length - 1),
        l = Math.min(path.length - 2, Math.floor(k))
      const [, , , r0, b0 = r0] = path[l],
        [, , , r1, b1 = r1] = path[l + 1]
      const point = curve.getPoint(t),
        dir = curve.getTangent(t)
      const x = new V().crossVectors(dir, guide).normalize(),
        y = new V().crossVectors(dir, x)
      return {
        point,
        x: x.multiplyScalar(T.MathUtils.lerp(r0, r1, k - l)),
        y: y.multiplyScalar(T.MathUtils.lerp(b0, b1, k - l)),
      }
    })
    this.grid(
      sides,
      steps,
      (u, v) => {
        const { point, x, y } = rings[Math.round(v * steps)]
        return point
          .clone()
          .addScaledVector(x, cos(u * 2 * PI))
          .addScaledVector(y, sin(u * 2 * PI))
          .toArray()
      },
      dye,
      { wrap: true },
    )
  }

  mesh() {
    const g = new T.BufferGeometry()
    g.setIndex(this.indices)
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    if (!this.morph) g.setAttribute('color', new T.Float32BufferAttribute(this.pigments, 3))
    g.computeVertexNormals()
    return g
  }
}

export function shapes(
  sculpt: (pose: Record<string, number>, morph: boolean) => T.BufferGeometry,
  names: readonly string[],
) {
  const base = sculpt({}, false)
  base.morphTargetsRelative = true
  const attributes = ['position', 'normal'] as const
  for (const key of attributes) base.morphAttributes[key] = []
  for (const name of names) {
    const target = sculpt({ [name]: 1 }, true)
    for (const key of attributes) {
      const attribute = target.getAttribute(key)
      const rest = base.getAttribute(key).array
      if (attribute.array.length !== rest.length) throw Error('Shape topology changed for ' + name)
      for (let i = 0; i < rest.length; i++) attribute.array[i] -= rest[i]
      attribute.name = name
      base.morphAttributes[key]!.push(attribute)
    }
  }
  return base
}
