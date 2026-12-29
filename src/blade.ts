import * as T from 'three'
import type { Melee } from './game/duel.ts'

// Endpoints on the blade in the load's local coordinates (art/kit.py).
// Keep the last few actual poses, so a trail follows even a turning elf.
const edge: Record<Melee, [number, number]> = {
  axe: [0.54, -0.37],
  pickaxe: [0.34, -0.48],
  sword: [1.25, 0],
  cane: [0.88, -0.23],
  boneKnife: [0.89, -0.14],
}
export function bladeTrail(root: T.Group, load: T.Group) {
  const n = 7
  const data = new T.BufferAttribute(new Float32Array(n * 6), 3)
  const colors = new T.BufferAttribute(new Float32Array(n * 6), 3)
  const geometry = new T.BufferGeometry()
  const indices: number[] = []
  for (let i = 0; i < n; i++) {
    const j = i * 2
    const amount = (1 - i / n) ** 2
    colors.setXYZ(j, amount * 0.8, amount * 0.95, amount)
    colors.setXYZ(j + 1, 0, 0, 0)
    if (i) indices.push(j - 2, j - 1, j, j, j - 1, j + 1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', data)
  geometry.setAttribute('color', colors)
  const mat = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const ribbon = new T.Mesh(geometry, mat)
  root.add(ribbon)
  ribbon.frustumCulled = false
  ribbon.visible = false
  const point = new T.Vector3()
  let last = 0,
    samples = 0
  return (kind: Melee | undefined, age: number, now: number) => {
    if (!kind || age < -104 || age > 125) {
      ribbon.visible = false
      samples = 0
      return
    }
    if (now - last > 70) samples = 0
    if (!samples || now - last > 10) {
      last = now
      data.array.copyWithin(6, 0, -6)
      const [y, z] = edge[kind]
      for (let j = 0; j < 2; j++) {
        point
          .set(0, y, z)
          .multiplyScalar(j ? 0.63 : 1)
          .applyQuaternion(load.quaternion)
          .add(load.position)
        data.setXYZ(j, point.x, point.y, point.z)
      }
      samples = Math.min(n, samples + 1)
      geometry.setDrawRange(0, (samples - 1) * 6)
      data.needsUpdate = true
    }
    mat.opacity = 0.51 * (1 - T.MathUtils.smoothstep(age, 12, 125))
    ribbon.visible = samples > 1
  }
}
