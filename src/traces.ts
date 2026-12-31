import * as T from 'three'
import type { Models } from './models.ts'

const V = T.Vector3
const steps = 64
const sides = 9
const bindingRadius = 0.052
const tau = Math.PI * 2

// The three strands share one tube. Twist the ridges and their shading
// together, with short red leather bindings and brass bands at the ends.
function rope(models: Models) {
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array((steps + 1) * sides * 3), 3)
  const colors: number[] = []
  const index: number[] = []
  const ring: { x: number; y: number }[] = []
  for (let i = 0; i <= steps; i++) {
    const end = Math.min(i, steps - i)
    for (let j = 0; j < sides; j++) {
      const theta = (j * tau) / sides
      const twist = Math.cos(theta * 3 - i * 1.33)
      const radius = end < 5 ? bindingRadius : 0.039 + twist * 0.005
      ring.push({ x: radius * Math.cos(theta), y: radius * Math.sin(theta) })
      const paint = end === 1 || end === 4 ? 0xffc65c : end < 5 ? 0x8b2d1e : 0xf0be76
      const color = new T.Color(paint).multiplyScalar(end < 5 ? 1 : 0.76 + 0.24 * twist)
      colors.push(color.r, color.g, color.b)
      if (i === steps) continue
      const a = i * sides + j
      const b = i * sides + ((j + 1) % sides)
      index.push(a, b, a + sides, b, b + sides, a + sides)
    }
  }
  geo.setAttribute('position', pos.setUsage(T.DynamicDrawUsage))
  // Compile with the normals that computeVertexNormals updates on first use.
  geo.setAttribute('normal', pos.clone())
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(index)
  const mesh = new T.Mesh(geo, models.painted)
  mesh.receiveShadow = true
  const path = new T.CubicBezierCurve3()
  const points = Array.from({ length: steps + 1 }, () => new V())
  const tangent = new V(),
    right = new V(),
    up = new V()
  function bend() {
    for (let i = 0; i <= steps; i++) path.getPoint(i / steps, points[i])
    right.set(1, 0, 0)
    for (let i = 0; i <= steps; i++) {
      const point = points[i]
      tangent.subVectors(points[Math.min(i + 1, steps)], points[Math.max(i - 1, 0)]).normalize()
      up.crossVectors(tangent, right).normalize()
      right.crossVectors(up, tangent)
      for (let j = 0; j < sides; j++) {
        const k = i * sides + j
        const { x, y } = ring[k]
        pos.setXYZ(
          k,
          point.x + right.x * x + up.x * y,
          point.y + right.y * x + up.y * y,
          point.z + right.z * x + up.z * y,
        )
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
  // The curve lies inside the sphere of its four control points. Allow
  // for the thickest binding too. Even a parked horse breathes, so defer
  // the vertex work until a camera needs this pose, before buffer upload.
  const controls = [path.v0, path.v1, path.v2, path.v3]
  const bounds = new T.Sphere()
  geo.boundingSphere = bounds
  let dirty = false
  mesh.intersectsFrustum = (frustum) => {
    if (!frustum.intersectsObject(mesh)) return false
    if (dirty) {
      bend()
      dirty = false
    }
    return true
  }
  function prepare() {
    bounds.setFromPoints(controls)
    bounds.radius += bindingRadius
    dirty = true
  }
  return { mesh, path, prepare }
}

// Work in the animated saddle's frame. The front rail follows the sled's
// own pitch and bank, including the short display interpolation on guests.
export function traces(body: T.Group, models: Models) {
  const group = new T.Group()
  group.name = 'Sled harness'
  body.add(group)
  const ring = new T.TorusGeometry(0.081, 0.022, 7, 16)
  const brass = new T.MeshLambertMaterial({ color: 0xffbb4a })
  const pair = [-1, 1].map((side) => {
    const line = rope(models)
    const saddle = new T.Mesh(ring, brass)
    const rail = new T.Mesh(ring, brass)
    saddle.position.set(side * 0.493, 1.571, 0.774)
    saddle.rotation.y = side * 0.66
    line.path.v0.copy(saddle.position)
    group.add(saddle, line.mesh, rail)
    return { ...line, rail, side }
  })
  return (sled: T.Group | undefined, now: number, speed: number) => {
    group.visible = !!sled
    if (!sled) return
    for (const { path, rail, side, prepare } of pair) {
      const { v0: start, v1: hip, v2: low, v3: end } = path
      end.set(side * 0.55, 0.62, -1.045)
      body.worldToLocal(sled.localToWorld(end))
      rail.position.copy(end)
      rail.lookAt(body.localToWorld(low.copy(start)))
      const tension = T.MathUtils.smoothstep(start.distanceTo(end), 1.3, 2.48)
      const sag = 0.42 - 0.35 * tension + 0.003 * speed * Math.sin(0.014 * now + side)
      hip.lerpVectors(start, end, 0.31)
      hip.x = side * Math.max(0.73, side * hip.x + 0.09)
      hip.z = Math.max(1.21, hip.z)
      hip.y -= sag
      low.lerpVectors(start, end, 0.75)
      low.x += side * 0.055
      low.y -= sag
      prepare()
    }
  }
}
