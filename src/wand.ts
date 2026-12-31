import * as T from 'three'
import { glow } from './models.ts'
import { deck, mill } from './game/yard.ts'

// Share the facets and material between wands. Each instrument keeps its
// own moving halo and a single draw call for the stream of sparks.
const star = new T.Shape()
star.moveTo(0, 1)
for (let i = 1; i <= 8; ++i) {
  const r = i % 2 ? 0.235 : 1
  star.lineTo(r * Math.sin((i * Math.PI) / 4), r * Math.cos((i * Math.PI) / 4))
}
const glint = new T.ShapeGeometry(star)
const light = new T.MeshBasicMaterial({
  transparent: true,
  blending: T.AdditiveBlending,
  side: T.DoubleSide,
  depthWrite: false,
  toneMapped: false,
})
light.forceSinglePass = true

export function wandLight(parent: T.Object3D) {
  const group = new T.Group()
  parent.add(group)
  group.position.y = 0.658
  const aura = glow(group, 0, 0, 0, 1.4, 0x55fff0, 1.28)
  for (const side of [-1, 1]) glow(group, 0, 0, side * 0.11, 0.8, 0xffd059, 1.65)
  const bits = new T.InstancedMesh(glint, light, 23)
  bits.frustumCulled = false
  bits.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(bits)
  const target = new T.Vector3()
  const pose = new T.Object3D()
  for (let i = 0; i < bits.count; i++)
    bits.setColorAt(i, new T.Color(i % 3 ? 0xffe883 : 0x4bfff3).multiplyScalar(2.6))
  function animate(now: number) {
    const t = now * 0.001
    aura.scale.setScalar(1.58 + Math.cos(t * 14.8) * 0.16)
    // Express the fixed tank in wrist coordinates so the arc still lands
    // on the machine when the elf casts from the side.
    group.worldToLocal(target.set(mill.x, deck.h + 2.268, mill.z - 1.08))
    for (let i = 0; i < bits.count; i++) {
      const f = (t * (1.34 + (i % 4) * 0.16) + i * 0.618) % 1
      const pulse = Math.sin(f * Math.PI)
      const a = i * 2.4 + f * 4.4
      const r = 0.17 + 0.39 * pulse
      pose.position.set(Math.sin(a) * r, Math.cos(a) * r, 0.19 * Math.cos(i))
      if (i >= 9) {
        pose.position.multiplyScalar(pulse).addScaledVector(target, f)
        pose.position.y += 0.48 * pulse
      }
      pose.rotation.set(0.3, Math.cos(a) * 0.71, a)
      pose.scale.setScalar(pulse * (i % 3 ? 0.072 : 0.112))
      pose.updateMatrix()
      bits.setMatrixAt(i, pose.matrix)
    }
    bits.instanceMatrix.needsUpdate = true
  }
  return Object.assign(group, { animate })
}
