import * as T from 'three'
import { plumeLayer } from './plume.ts'

const smooth = T.MathUtils.smoothstep

// Short, uneven puffs just above the waterline. Each one expands
// away from the elf's mouth as their shoulders shiver.
export function coldBreath(parent: T.Group) {
  const clock = { value: 0 }
  const puffs = [0, 72, 147, 539, 609]
  const layer = plumeLayer(parent, clock, puffs.length)
  return (age: number) => {
    if (age < 610) {
      layer.mesh.visible = false
      return
    }
    clock.value = age * 0.001
    let n = 0
    for (let i = 0; i < puffs.length; i++) {
      const t = (((age - 610) % 1720) - puffs[i]) / 721
      if (t < 0 || t > 1) continue
      const opacity = smooth(t, 0, 0.13) * (1 - smooth(t, 0.21, 1))
      layer.origins.setXYZW(n, 0.091 * t, 1.35 + 0.261 * t * t, -0.39 - 0.47 * t, 0.073 + 0.236 * t)
      layer.colors.setXYZW(n++, i * 0.32, -0.15, 0.29 * opacity, 1)
    }
    layer.show(n)
  }
}

// Leave the vapour in the air where he exhaled it. The two jets come
// from the mask, so the breath separates as he turns to follow a player.
export function winterBreath(parent: T.Group, hood: T.Object3D) {
  const interval = 53,
    lifetime = 671
  const clock = { value: 0 }
  const wisps = Array.from({ length: Math.ceil(lifetime / interval) }, () => ({
    at: -Infinity,
    center: new T.Vector3(),
    spread: new T.Vector3(),
    wind: new T.Vector3(),
    strength: 0,
  }))
  const layer = plumeLayer(parent, clock, wisps.length * 2)
  layer.mesh.name = 'YuleBreath'
  const local = new T.Matrix4()
  const p = new T.Vector3()
  let last = -Infinity,
    cursor = 0
  return (now: number, strength: number, snap: boolean) => {
    if (snap) {
      last = -Infinity
      for (const w of wisps) w.at = -Infinity
    }
    const at = now - (now % interval)
    if (strength > 0.05 && at > last) {
      const w = wisps[cursor++ % wisps.length]
      w.at = last = at
      w.strength = strength
      w.center.set(0, -0.133, -1.811).applyMatrix4(hood.matrixWorld)
      w.wind
        .set(0, -0.46, -1)
        .transformDirection(hood.matrixWorld)
        .multiplyScalar(1.61 + 1.89 * strength)
      w.spread.set(1, 0, 0).transformDirection(hood.matrixWorld)
    }
    if (now - last > lifetime) {
      layer.mesh.visible = false
      return
    }
    local.copy(parent.matrixWorld).invert()
    clock.value = (now % 1e6) * 0.001
    let count = 0
    for (const w of wisps) {
      const u = (now - w.at) / lifetime
      if (u < 0 || u >= 1) continue
      const age = u * lifetime * 0.001
      const seed = (w.at % 2491) * 0.013
      const radius = 0.109 + u * (0.44 + 0.199 * w.strength)
      const fade = smooth(u, 0, 0.176) * (1 - smooth(u, 0.32, 1))
      for (let side = -1; side <= 1; side += 2) {
        p.copy(w.center)
          .addScaledVector(w.wind, age * (1 - 0.319 * u))
          .addScaledVector(w.spread, side * (0.166 + age * 0.67))
        p.x += 0.347 * u * u + 0.061 * u * Math.sin(seed)
        p.y += 0.38 * u * u + 0.143 * u * Math.cos(seed + side * 3.27)
        p.applyMatrix4(local)
        layer.origins.setXYZW(count, p.x, p.y, p.z, radius)
        layer.colors.setXYZW(count++, seed + side * 0.26, -0.14, 0.227 * w.strength * fade, 1)
      }
    }
    layer.show(count)
  }
}

// Sweep the four real claw tips through a short history. Grow the wake
// only on the outward stroke. Keep it within the moving rig so changing
// the camera or freezing the simulation leaves the slash in place.
export function clawWake(parent: T.Group, glove: T.Object3D, fingers: T.Vector4) {
  const n = 12,
    life = 72
  const digits = [0.061, 0, 0.049, 0.159].map((rise, i) => {
    const p = new T.Vector3(
      1.063 * (1.5 - i) * 0.182,
      -1.223 + rise,
      0.039 * Math.abs(i - 1.5) - 0.505 + 0.029 * Math.abs(i - 1),
    )
    const hand = smooth(-p.y, 0.51, 1.26)
    const fan = new T.Vector3(p.x * 0.496, -0.042, 0.093).multiplyScalar(hand)
    return { p, fan, path: Array.from({ length: n }, () => new T.Vector3()) }
  })
  const times = new Float64Array(n)
  const points = n * 3 * digits.length
  const geo = new T.BufferGeometry()
  const pos = new T.BufferAttribute(new Float32Array(points * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const tone = new T.BufferAttribute(new Uint8Array(points * 4), 4, true).setUsage(
    T.DynamicDrawUsage,
  )
  const faces: number[] = []
  for (let j = 0; j < digits.length; j++)
    for (let i = 1; i < n; i++) {
      const k = (n * j + i) * 3
      faces.push(k - 3, k - 2, k, k, k - 2, k + 1, k - 2, k - 1, k + 1, k + 1, k - 1, k + 2)
    }
  geo.setIndex(faces)
  geo.setAttribute('position', pos)
  geo.setAttribute('color', tone)
  geo.boundingSphere = new T.Sphere(new T.Vector3(0, 3, -1), 7)
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  material.forceSinglePass = true
  const wake = new T.Mesh(geo, material)
  wake.name = 'YuleClaws'
  parent.add(wake)
  const transform = new T.Matrix4()
  let start = 0,
    count = 0
  return (now: number, power: number, snap: boolean) => {
    if (snap || !power || now - times[start] > life) count = 0
    if (count && now === times[start]) return
    wake.visible = false
    if (!power) return
    // Leave at least ten samples in the buffer at high refresh rates.
    if (count < 2 || now - times[(start + 1) % n] >= (2 * life) / (n - 2)) {
      start = (start + n - 1) % n
      count = Math.min(n, count + 1)
    }
    times[start] = now
    glove.updateWorldMatrix(true, false)
    transform.copy(parent.matrixWorld).invert().multiply(glove.matrixWorld)
    for (let j = 0; j < digits.length; j++) {
      const { p, fan, path } = digits[j]
      path[start].copy(p).addScaledVector(fan, fingers.x).applyMatrix4(transform)
      for (let i = 0; i < n; i++) {
        const slot = (start + Math.min(count - 1, i)) % n
        const q = path[slot]
        const age = Math.min(1, (now - times[slot]) / life)
        const fade = power * (1 - age)
        const w = 0.061 * fade
        const k = (n * j + i) * 3
        pos.setXYZ(k, q.x, q.y - w, q.z)
        pos.setXYZ(k + 1, q.x, q.y, q.z)
        pos.setXYZ(k + 2, q.x, q.y + w, q.z)
        tone.setXYZW(k, 1, 0.074, 0.008, 0)
        tone.setXYZW(k + 1, 1, 0.51 - 0.45 * age, 0.105 - 0.102 * age, 0.623 * fade)
        tone.setXYZW(k + 2, 1, 0.036, 0.003, 0)
      }
    }
    wake.visible = count > 1
    tone.needsUpdate = pos.needsUpdate = true
  }
}
