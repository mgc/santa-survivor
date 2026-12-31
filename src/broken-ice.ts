import * as T from 'three'
import { omitShadows } from './air.ts'
import { holeRadius, ice, type IceHole } from './game/ice.ts'

const radius = ice.holeRadius
const point = (a: number, r: number, y: number) =>
  new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)

// Overlap the round hole in the surface with angular shelves of ice.
// The lower, blue faces run down past the new waterline.
function fracture() {
  const vertices: number[] = [],
    colors: number[] = []
  function triangle(a: T.Vector3, b: T.Vector3, c: T.Vector3, tint: number, light: number) {
    const color = new T.Color(tint).multiplyScalar(light)
    for (const v of [a, b, c]) {
      vertices.push(v.x, v.y, v.z)
      colors.push(color.r, color.g, color.b)
    }
  }
  function seam(a: T.Vector3, b: T.Vector3, width: number, light: number) {
    const d = b.clone().sub(a).normalize()
    const side = new T.Vector3(d.z, 0, -d.x).multiplyScalar(width)
    triangle(a.clone().add(side), a.clone().sub(side), b, 0xbceafa, light)
  }
  const n = 21
  const rim = Array.from({ length: n }, (_, i) => {
    const a = ((i + 0.28 * Math.sin(i * 2.21)) * 2 * Math.PI) / n
    const r = radius - 0.112 + 0.079 * Math.sin(i * 4.91)
    return {
      inner: point(a, r, 0.014 + 0.033 * (1 + Math.sin(i * 2.13))),
      base: point(a, r - 0.017, -0.149),
      lip: point(a, radius + 0.086 + 0.045 * Math.cos(i * 3.82), 0.006),
    }
  })
  for (let i = 0; i < n; i++) {
    const a = rim[i],
      b = rim[(i + 1) % n]
    const light = 0.71 + 0.26 * Math.sin(i * 3.8)
    triangle(a.inner, b.inner, a.base, 0x77d7f9, light)
    triangle(a.base, b.base, b.inner, 0x4388b5, light)
    triangle(a.inner, b.inner, a.lip, 0xd6f5ff, light)
    triangle(a.lip, b.lip, b.inner, 0xb0d4ed, light)
    if (i % 2) continue
    const angle = Math.atan2(a.lip.z, a.lip.x)
    const bend = point(angle + 0.105 * Math.cos(i), 1.05 + 0.12 * Math.sin(i), 0.008)
    const tip = point(angle - 0.14 * Math.sin(i * 4), 1.66 + 0.46 * Math.cos(i * 1.4), 0.007)
    seam(a.lip, bend, 0.036, 0.79)
    seam(bend, tip, 0.015, 0.64)
    seam(bend, point(angle + 0.28, 1.34, 0.007), 0.01, 0.43)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return new T.Mesh(geometry, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
}

// All pieces use the room clock. A late observer sees the settled ice
// immediately, without replaying the splash or simulating debris.
export function brokenIce(
  scene: T.Scene,
  water: T.ShaderMaterial,
  opening: T.Vector4,
  height: number,
  warmup?: T.Group,
) {
  const group = new T.Group()
  const rim = fracture()
  const pool = new T.Mesh(new T.CircleGeometry(radius + 0.08, 32), water)
  pool.rotation.x = -Math.PI / 2
  pool.position.y = -0.083
  const chunks = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({ color: 0xc3efff, flatShading: true, roughness: 0.27 }),
    38 + 24,
  )
  chunks.material.onBeforeCompile = omitShadows
  // One opening covers every sheet. The spray needs the instanced
  // program even on Low, where the scene skips compileAsync.
  warmup?.add(rim.clone(), new T.InstancedMesh(chunks.geometry, chunks.material, 1))
  const piece = new T.Object3D()
  // Include the highest splash, even if a peer first sees settled chips.
  chunks.boundingSphere = new T.Sphere(new T.Vector3(), 2.25)
  group.add(pool, rim, chunks)
  group.visible = false
  scene.add(group)
  return (hole: IceHole | undefined, now: number, light: number) => {
    const age = hole ? Math.max(0, now - hole.openedAt) : 0
    const open = T.MathUtils.smoothstep(age, 0, 210)
    group.visible = open > 0.005
    if (!hole || !group.visible) {
      opening.z = 0
      return
    }
    const t = age * 0.001
    const splash = Math.max(0, now - hole.at) * 0.001
    const scale = (holeRadius(hole) / radius) * open
    opening.set(hole.x, hole.z, radius * scale, splash)
    group.position.set(hole.x, height, hole.z)
    group.scale.set(scale, 1, scale)
    rim.material.color.setRGB(0.26 + 0.74 * light, 0.42 + 0.58 * light, 0.66 + 0.34 * light)
    let count = 0
    // Ice chips settle once. Only the spray flies up on another plunge.
    const pieces = splash < 1.24 ? 38 : 10
    for (let i = 0; i < pieces; i++) {
      const chip = i < 10
      const a = 2.4 * i + 0.285
      const size = chip ? 0.105 + 0.039 * Math.cos(i * 4) : 0.028
      const speed = (chip ? 2.64 : 4.25) + 1.18 * Math.sin(i * 5.11)
      const flight = Math.max(0, (chip ? t : splash) - 0.117)
      const landed = (2 * speed) / 9.8
      if (!chip && flight > landed) continue
      const moving = Math.min(flight, landed)
      const rise = moving * (speed - 4.9 * moving)
      const floating = i < 3
      const r = floating
        ? 0.52 + 0.038 * Math.sin(t * 2 + i)
        : chip
          ? 0.48 + moving * (0.89 + 0.28 * Math.cos(i))
          : 0.36 + moving * 0.96
      const base = floating ? -0.073 + 0.014 * Math.sin(t * 4.2 + i) : size * 0.19
      piece.position.set(r * Math.cos(a), rise + base, r * Math.sin(a))
      piece.rotation.set(0.14 + 5.3 * rise, a + moving * 3.6, 0.24 * Math.sin(i) - 2.1 * rise)
      piece.scale.set(size, size * (chip ? 0.36 : 1.73), size * 0.72)
      piece.updateMatrix()
      chunks.setMatrixAt(count++, piece.matrix)
    }
    // Pale crystals creep in from the rim with each second of exposure.
    // Reuse the chip instances so this needs no extra shader or draw.
    if (hole.animal) {
      for (let i = 0; i < 24; i++) {
        const a = 2.4 * i
        const k = T.MathUtils.smoothstep(splash, 0.48 + i * 0.105, 1.42 + i * 0.105)
        if (!k) continue
        const r = 0.51 + 0.069 * Math.sin(7 * a)
        piece.position.set(r * Math.cos(a), -0.06, r * Math.sin(a))
        piece.rotation.set(0, -a, -0.49 + 0.24 * Math.cos(i), 'YXZ')
        piece.scale.set(0.09 * k, (0.21 + 0.13 * Math.sin(i * 3.72)) * k, 0.073 * k)
        piece.updateMatrix()
        chunks.setMatrixAt(count++, piece.matrix)
      }
    }
    chunks.count = count
    chunks.instanceMatrix.needsUpdate = true
  }
}
