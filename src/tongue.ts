import * as T from 'three'
import type { Models } from './models.ts'

const links = 12
const lip = 3
const length = 0.108
const vectors = () => Array.from({ length: links + 1 }, () => new T.Vector3())

// The mouth stays in the hood's local frame. The free end carries
// momentum in world space, including when the monster turns in place.
export function tongueChain() {
  const local = vectors()
  const points = vectors()
  const velocity = vectors()
  const rest = vectors()
  const origin = new T.Vector3()
  const rotation = new T.Quaternion()
  const lastOrigin = new T.Vector3()
  const lastRotation = new T.Quaternion()
  const frame = new T.Vector3()
  const orientation = new T.Quaternion()
  const inverse = new T.Quaternion()
  const direction = new T.Vector3()
  const pole = new T.Vector3()
  const goal = new T.Vector3()
  let previous = -Infinity
  let gape = 0

  // A short supported arch crosses the lower lip. Flexion falls off
  // towards a much softer tip. The last few links curl to one side.
  function mouth(open: number) {
    rest[0].set(0, -0.415 - 0.194 * open, -1.476 + 0.022 * open)
    for (let i = 1; i <= links; i++) {
      const u = (i - lip) / (links - lip)
      const pitch = Math.min(1.66, 0.036 + 0.218 * (i - 1) + 0.24 * open)
      const curl = 1.794 * T.MathUtils.smoothstep(u, 0.344, 1)
      direction.set(
        -Math.sin(curl),
        -Math.cos(curl) * Math.sin(pitch),
        -Math.cos(pitch) - 0.177 * curl,
      )
      rest[i].copy(rest[i - 1]).addScaledVector(direction.normalize(), length)
    }
    for (let i = 0; i <= lip; i++) local[i].copy(rest[i])
  }

  function solve(h: number, reset: boolean) {
    if (reset) {
      for (let i = lip + 1; i <= links; i++) local[i].copy(rest[i])
    } else {
      // Predict each position before imposing the length constraints.
      // Gravity acts in world space even when he tips his head back.
      const damping = Math.exp(-6.1 * h)
      for (let i = lip + 1; i <= links; i++) {
        const u = (i - lip) / (links - lip)
        const v = velocity[i]
        v.y -= 16 * h
        local[i]
          .copy(points[i])
          .addScaledVector(v, h * damping)
          .sub(frame)
          .applyQuaternion(inverse)
        local[i].lerp(rest[i], h * h * (42 + 237 * (1 - u) ** 2 + 67 * u ** 6))
      }
    }

    // FABRIK. Pull back from the moving target, then reach out from
    // the jaw. The last pass always starts at the pinned mouth.
    goal.copy(local[links])
    for (let pass = 0; pass < 3; pass++) {
      local[links].copy(goal)
      for (let i = links - 1; i > lip; i--) {
        direction.subVectors(local[i], local[i + 1]).normalize()
        local[i].copy(local[i + 1]).addScaledVector(direction, length)
      }
      for (let i = lip + 1; i <= links; i++) {
        const a = local[i - 1]
        pole.subVectors(a, local[i - 2]).normalize()
        direction.subVectors(local[i], a)
        if (direction.lengthSq() < 1e-9) direction.copy(pole)
        direction.normalize()
        const t = (i - lip) / (links - lip)
        // Spread any sharp bend over several links to avoid folding a
        // wide section back through itself. Keep the tip in front of the
        // beard and below the upper fangs, even during a sudden stop.
        const limit = 0.84 - 0.126 * t
        const cosine = pole.dot(direction)
        if (cosine < limit) {
          direction.addScaledVector(pole, -cosine)
          if (direction.lengthSq() < 1e-9) direction.copy(pole)
          direction
            .setLength(Math.sqrt(1 - limit * limit))
            .addScaledVector(pole, limit)
            .normalize()
        }
        // Project to a circle on the unit sphere instead of clamping
        // components and normalising through the contact surface again.
        const back = (-1.813 - a.z) / length
        if (direction.z > back) {
          const r = Math.sqrt(Math.max(0, 1 - back * back))
          const d = Math.hypot(direction.x, direction.y)
          if (d > 0.001) direction.set((direction.x * r) / d, (direction.y * r) / d, back)
          else direction.set(0, -r, back)
        }
        const ceiling = (-0.438 - a.y) / length
        if (direction.y > ceiling) {
          direction.y = ceiling
          direction.z = -Math.sqrt(
            Math.max(0, 1 - ceiling * ceiling - direction.x * direction.x),
          )
        }
        local[i].copy(a).addScaledVector(direction, length)
      }
    }

    for (let i = lip + 1; i <= links; i++) {
      direction.copy(local[i]).applyQuaternion(orientation).add(frame)
      if (reset) velocity[i].set(0, 0, 0)
      else
        velocity[i]
          .subVectors(direction, points[i])
          .multiplyScalar(1 / h)
          .clampLength(0, 10)
      points[i].copy(direction)
    }
  }

  return {
    local,
    update(matrix: T.Matrix4, now: number, open: number, snap = false) {
      origin.setFromMatrixPosition(matrix)
      rotation.setFromRotationMatrix(matrix)
      const dt = (now - previous) * 0.001
      // Do not integrate a hidden or recycled rig across a long gap.
      const reset = snap || dt < 0 || dt > 0.16 || origin.distanceToSquared(lastOrigin) > 6.25
      if (!reset && dt === 0) return false
      const steps = reset ? 1 : Math.max(1, Math.ceil(dt * 120 - 0.001))
      for (let i = 1; i <= steps; i++) {
        const f = i / steps
        frame.lerpVectors(lastOrigin, origin, f)
        orientation.slerpQuaternions(lastRotation, rotation, f)
        inverse.copy(orientation).invert()
        mouth(gape + (open - gape) * f)
        solve(reset ? 0 : dt / steps, reset)
      }
      lastOrigin.copy(origin)
      lastRotation.copy(rotation)
      previous = now
      gape = open
      return true
    },
  }
}

// A single continuous ribbon of muscle with a dark central groove, round
// margins and a tapered tip. Parallel transport keeps the cross-section
// from rolling over when the tongue swings from one side to the other.
export function tongue(m: Models, head: T.Object3D) {
  const chain = tongueChain()
  const sides = 12,
    rings = links * 2 + 2
  const count = sides * rings
  const geo = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const normals = new T.BufferAttribute(new Float32Array(count * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const finish = new T.BufferAttribute(new Uint8Array(count * 4), 4, true)
  // Match the packed costume so the shared finish keeps its RGBA program.
  const color = new T.BufferAttribute(new Uint8Array(count * 4), 4, true)
  const index: number[] = []
  // All cross-sections share an orthonormal frame. Cache both the
  // profile and unit normals, including the slope at the tip.
  const shape = new Float32Array(count * 5)
  for (let j = 0; j < rings; j++) {
    const t = Math.max(0, (j - 1) / (rings - 2))
    const r = (0.171 - 0.094 * t) * Math.sqrt(1 - t ** 11)
    for (let k = 0; k < sides; k++) {
      const a = (k * 2 * Math.PI) / sides,
        c = Math.cos(a),
        s = Math.sin(a)
      const groove = k === 3
      const i = j * sides + k
      if (j < rings - 1) {
        const b = j * sides + ((k + 1) % sides)
        index.push(i, i + sides, b)
        if (j < rings - 2) index.push(b, i + sides, b + sides)
      }
      const nz = 0.087 + 0.34 * (j / (rings - 1)) ** 6
      const inv = 1 / Math.hypot(c, 1.7 * s, nz)
      shape.set(
        [c * r, s * r * (groove ? 0.325 : 0.49), c * inv, s * 1.7 * inv, nz * inv],
        i * 5,
      )
      const light =
        (0.075 + 0.925 * Math.min(1, t * 2.41)) * (groove ? 0.56 : 0.84 + 0.14 * Math.sin(a))
      color.setXYZW(
        i,
        (0.623 + 0.342 * t) * light,
        (0.029 + 0.072 * t) * light,
        (0.056 + 0.093 * t) * light,
        1,
      )
      finish.setXYZW(i, 0.086 + 0.914 * Math.min(1, t * 3), groove ? 0.41 : 0.19, 0, 0)
    }
  }
  geo.setIndex(index)
  geo.setAttribute('position', positions)
  geo.setAttribute('normal', normals)
  geo.setAttribute('color', color)
  geo.setAttribute('_surface', finish)
  geo.boundingSphere = new T.Sphere(new T.Vector3(0, -0.466, -1.481), 1.58)
  const mesh = new T.Mesh(geo, m.finished)
  mesh.name = 'YuleTongue'
  mesh.castShadow = mesh.receiveShadow = true
  head.add(mesh)
  const tangent = new T.Vector3(),
    across = new T.Vector3(),
    front = new T.Vector3(),
    q = new T.Vector3()
  const spine = Array.from({ length: rings }, () => new T.Vector3())
  const nodes = chain.local
  return (now: number, open: number, snap: boolean) => {
    head.updateWorldMatrix(true, false)
    if (!chain.update(head.matrixWorld, now, open, snap)) return
    spine[0].copy(nodes[0])
    spine[0].z += 0.211
    across.set(1, 0, 0)
    for (let i = 0; i <= links; i++) {
      spine[2 * i + 1].copy(nodes[i])
      if (i < links)
        spine[2 * i + 2]
          .addVectors(nodes[i], nodes[i + 1])
          .multiplyScalar(0.5625)
          .addScaledVector(nodes[Math.max(0, i - 1)], -0.0625)
          .addScaledVector(nodes[Math.min(links, i + 2)], -0.0625)
    }
    for (let j = 0; j < rings; j++) {
      tangent
        .subVectors(spine[Math.min(j + 1, rings - 1)], spine[Math.max(0, j - 1)])
        .normalize()
      across.addScaledVector(tangent, -across.dot(tangent)).normalize()
      front.crossVectors(across, tangent)
      for (let k = 0; k < sides; k++) {
        const i = j * sides + k
        const a = 5 * i
        q.copy(spine[j])
          .addScaledVector(across, shape[a])
          .addScaledVector(front, shape[a + 1])
        positions.setXYZ(i, q.x, q.y, q.z)
        q.copy(across)
          .multiplyScalar(shape[a + 2])
          .addScaledVector(front, shape[a + 3])
          .addScaledVector(tangent, shape[a + 4])
        normals.setXYZ(i, q.x, q.y, q.z)
      }
    }
    normals.needsUpdate = positions.needsUpdate = true
  }
}
