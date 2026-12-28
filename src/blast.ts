import * as T from 'three'
import { blastRadius, flightEnd } from './game/damage.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { live, type Grenade, type World } from './game/world.ts'
import { clamp } from './game/geometry.ts'
import { glow, type Models } from './models.ts'

// Evaluate the same path for the grenade and its trailing embers. The
// horizontal velocity is constant and the height is a parabola between
// the release and landing elevations. No frame-by-frame integration.
function point(g: Grenade, at: number, out: T.Vector3) {
  const span = g.explodeAt - g.releaseAt
  const u = clamp((at - g.releaseAt) / span, 0, 1)
  const endY = elevation(g.x, g.z) + 0.14
  const lift = 25 * (span / 1000) ** 2 * u * (1 - u)
  out.set(
    g.from.x + (g.x - g.from.x) * u,
    g.from.y + (endY - g.from.y) * u + lift,
    g.from.z + (g.z - g.from.z) * u,
  )
}

export function grenades(scene: T.Scene, models: Models) {
  const shape = new T.OctahedronGeometry(1)
  const hot = new T.MeshBasicMaterial({ color: 0xffe28d })
  function projectile() {
    const root = new T.Group()
    const shell = new T.Group()
    root.add(shell)
    models.make('KitGrenade', shell, 0, -0.09, 0, 1.56)
    const fuse = new T.Mesh(shape, hot)
    fuse.position.set(0.11, 0.36, 0)
    fuse.scale.setScalar(0.078)
    shell.add(fuse)
    const flame = glow(shell, 0.11, 0.36, 0, 1.62, 0xff912b, 0.94)
    const trail = new T.InstancedMesh(shape, hot, 18)
    trail.frustumCulled = false
    trail.instanceMatrix.setUsage(T.DynamicDrawUsage)
    root.add(trail)
    scene.add(root)
    return { root, shell, flame, trail }
  }
  const pool: ReturnType<typeof projectile>[] = []
  const spark = new T.Object3D()
  const color = new T.Color()
  return (s: World, now: number) => {
    let n = 0
    if (live(s))
      for (const g of s.grenades) {
        if (now < g.releaseAt) continue
        const { root, shell, flame, trail } = (pool[n] ??= projectile())
        n++
        root.visible = true
        const age = (now - g.releaseAt) * 0.001
        point(g, now, shell.position)
        shell.rotation.set(-age * 13.9 - 0.3, age * 4.1, -0.22 - age * 4.8)
        flame.material.opacity = 0.8 + 0.2 * Math.sin(age * 75)
        const { x, z } = shell.position
        models.shadows.cast(x, z, 0.24, 0.24, 0.56)
        trail.count = 0
        for (let i = 0; i < 18; i++) {
          const t = ((i + age * 76) % 18) / 18
          const at = now - t * 276
          if (at < g.releaseAt) continue
          point(g, at, spark.position)
          spark.position.x += 0.16 * t * Math.sin(i * 8.2)
          spark.position.y += t * (0.18 * Math.cos(i * 11) - 0.22 * t)
          spark.scale.setScalar((0.068 + 0.025 * Math.sin(i * 5)) * (1 - t))
          spark.updateMatrix()
          trail.setMatrixAt(trail.count, spark.matrix)
          trail.setColorAt(trail.count++, color.setRGB(1.5, 1.32 - t, 0.8 - t * 0.72))
        }
        trail.instanceMatrix.needsUpdate = true
        if (trail.instanceColor) trail.instanceColor.needsUpdate = true
      }
    for (; n < pool.length; n++) pool[n].root.visible = false
  }
}

// A dashed outer ring distinguishes the throw preview from solid enemy
// wind-ups. Follow the ground so it stays readable on the uphill approaches.
export function blastPreview(scene: T.Scene) {
  const count = 36
  const geo = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(count * 4 * 3), 3).setUsage(
    T.DynamicDrawUsage,
  )
  const indices: number[] = []
  for (let i = 0; i < count; i++) {
    const j = i * 4
    indices.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
  }
  geo.setIndex(indices)
  geo.setAttribute('position', points)
  const amber = new T.MeshBasicMaterial({
    color: 0xffa430,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const marks = new T.Mesh(geo, amber)
  marks.frustumCulled = false
  const diamond = new T.Mesh(new T.RingGeometry(0.34, 0.54, 4), amber)
  diamond.rotation.x = -Math.PI / 2
  const dot = new T.Mesh(new T.CircleGeometry(0.125, 4), amber)
  diamond.add(dot)
  marks.add(diamond)
  scene.add(marks)
  return (s: World, p: Elf) => {
    marks.visible = live(s) && p.hp > 0 && !p.slip && p.hand?.kind === 'grenade'
    if (!marks.visible) return
    const end = flightEnd(s, p, 'grenade')
    diamond.position.set(end.x, elevation(end.x, end.z) + 0.12, end.z)
    for (let i = 0; i < count * 2; i++) {
      const angle = ((Math.floor(i / 2) + (i % 2) * 0.61) * 2 * Math.PI) / count
      const dx = Math.sin(angle),
        dz = Math.cos(angle)
      const x = end.x + blastRadius * dx,
        z = end.z + blastRadius * dz
      const h = elevation(x, z) + 0.115
      points.setXYZ(2 * i, x, h, z)
      points.setXYZ(2 * i + 1, x - 0.105 * dx, h, z - 0.105 * dz)
    }
    points.needsUpdate = true
  }
}
