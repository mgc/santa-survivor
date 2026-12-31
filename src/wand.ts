import * as T from 'three'
import { glow } from './models.ts'

// One bright point on the end of the wood, with small round sparks only
// during a cast. Reuse one geometry and material across the whole crew.
const point = new T.SphereGeometry(1, 8, 6)
const light = new T.MeshBasicMaterial({
  color: 0xfff8d9,
  transparent: true,
  blending: T.AdditiveBlending,
  depthWrite: false,
  toneMapped: false,
})

export function wandLight(parent: T.Object3D) {
  const tip = new T.Group()
  tip.position.y = 0.621
  parent.add(tip)
  const halo = glow(tip, 0, 0, 0, 0.48, 0x64f5ff, 0.84)
  const sparks = new T.InstancedMesh(point, light, 7)
  sparks.frustumCulled = false
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  tip.add(sparks)
  const pose = new T.Matrix4()
  function animate(castAt: number) {
    const t = castAt / 1000
    const pulse = castAt ? 1 + 0.08 * Math.sin(t * 13) : 0.55
    halo.scale.setScalar(pulse * 0.94)
    halo.material.opacity = pulse * 1.35
    sparks.setMatrixAt(0, pose.makeScale(0.046 * pulse, 0.046 * pulse, 0.046 * pulse))
    sparks.count = castAt ? 7 : 1
    for (let i = 1; i < sparks.count; ++i) {
      const age = (t * 1.8 + i * 0.618) % 1
      const size = 0.014 * Math.sin(Math.PI * age)
      const angle = i * 2.4 + age * 0.65
      const radius = 0.05 + age * 0.17
      pose.makeScale(size, size, size)
      pose.setPosition(radius * Math.sin(angle), age * 0.29 - 0.055, radius * Math.cos(angle))
      sparks.setMatrixAt(i, pose)
    }
    sparks.instanceMatrix.needsUpdate = true
  }
  return Object.assign(tip, { animate })
}
