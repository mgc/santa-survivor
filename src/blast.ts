import * as T from 'three'
import { blastRadius, flightEnd } from './game/damage.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { live, type World } from './game/world.ts'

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
    marks.visible = live(s) && p.hp > 0 && p.hand?.kind === 'grenade'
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
