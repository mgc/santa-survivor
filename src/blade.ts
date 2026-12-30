import * as T from 'three'
import type { Melee } from './game/duel.ts'
import type { guardPose } from './defense.ts'

// Endpoints on the blade in the load's local coordinates (art/kit.py).
// Keep the last few actual poses, so a trail follows even a turning elf.
const edge: Record<Melee, [number, number]> = {
  axe: [0.54, -0.37],
  pickaxe: [0.34, -0.48],
  sword: [1.25, 0],
  cane: [1.04, 0],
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
  // A flat additive strip needs no ordering between its two sides.
  mat.forceSinglePass = true
  const ribbon = new T.Mesh(geometry, mat)
  root.add(ribbon)
  ribbon.frustumCulled = false
  ribbon.visible = false
  const point = new T.Vector3()
  let last = 0,
    samples = 0
  const sparks = contactSparks(root, load)
  function streak(
    kind: Melee | undefined,
    age: number,
    now: number,
    guard?: ReturnType<typeof guardPose>,
  ) {
    sparks(guard)
    if (guard) {
      kind = guard.kind
      age = guard.streak
    }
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
    mat.opacity = (guard ? 0.143 : 0.51) * (1 - T.MathUtils.smoothstep(age, 12, 125))
    ribbon.visible = samples > 1
  }
  return { streak, ribbon }
}

const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')

// Short, tapered glints open at the edge on confirmed contact. A parry
// throws a wider fan than a block. Use the same draw path as frostSteps.
function contactSparks(parent: T.Group, load: T.Group) {
  const rays = new T.InstancedMesh(
    new T.OctahedronGeometry(),
    new T.MeshBasicMaterial({ color: 0xffc243 }),
    16,
  )
  rays.visible = rays.frustumCulled = false
  parent.add(rays)
  const pose = new T.Object3D()
  const ray = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  return (guard?: ReturnType<typeof guardPose>) => {
    rays.visible = false
    if (!guard || guard.since >= 166 || reducedMotion?.matches) return
    const { kind, since, parry } = guard
    const [y, z] = edge[kind]
    const t = since / 166
    const size = parry ? 1.44 : 1.09
    const spread = (0.073 + 0.973 * Math.sqrt(t)) * size
    const width = (1 - t * t) * size
    rays.position
      .set(0, Math.min(0.319, y * 0.69), z * 0.3)
      .applyQuaternion(load.quaternion)
      .add(load.position)
    rays.material.color.setHex(parry ? 0xfff9cd : 0xffbe2c)
    rays.count = parry ? 16 : 11
    for (let i = 0; i < rays.count; i++) {
      const a = i * 2.4
      const length = 0.64 + 0.36 * Math.sin(2.25 * i)
      ray.set(Math.cos(a), Math.sin(a), 0.53 * Math.sin(i * 4.13)).normalize()
      pose.position.copy(ray).multiplyScalar(spread * length)
      pose.position.y -= 0.163 * t * t
      pose.quaternion.setFromUnitVectors(up, ray)
      pose.scale.set(0.041, 0.218 * length, 0.041).multiplyScalar(width)
      pose.updateMatrix()
      rays.setMatrixAt(i, pose.matrix)
    }
    rays.instanceMatrix.needsUpdate = true
    rays.visible = true
  }
}
