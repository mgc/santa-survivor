import * as T from 'three'
import { pelletCount, pellets, type Spread } from './game/shotgun.ts'
import type { Flash, World } from './game/world.ts'
import { plumeLayer } from './plume.ts'

// The first frame of a newly received shot must include the muzzle flash,
// even if a remote player's packet took longer than the pellet flight.
function volley(s: World, f: Flash, shot: Spread, now: number) {
  const origin = new T.Vector3().copy(shot.muzzle)
  const paths = pellets(s, f.from, shot, f.id, f.at).map(({ to, stopped, speed }) => {
    const direction = new T.Vector3().copy(to).sub(origin)
    const length = direction.length()
    return { direction: direction.normalize(), length, to, speed, stopped }
  })
  return { origin, paths, now, shot }
}

export function shotgunEffects(scene: T.Scene) {
  const group = new T.Group()
  scene.add(group)
  const clock = { value: 0 }
  const smoke = plumeLayer(group, clock, 128)
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
    pelletCount * 8,
  )
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  sparks.frustumCulled = false
  group.add(sparks)
  const part = new T.Object3D(),
    tint = new T.Color(),
    front = new T.Vector3(0, 0, 1)
  const active: ReturnType<typeof volley>[] = []
  return {
    fire(s: World, f: Flash, now: number) {
      if (f.spread) active.push(volley(s, f, f.spread, now))
    },
    reset() {
      active.length = 0
      group.visible = false
    },
    update(now: number) {
      clock.value = (now % 100000) * 0.001
      sparks.count = 0
      let n = 0
      for (let i = active.length - 1; i >= 0; i--) {
        const v = active[i]
        const t = (now - v.now) * 0.001
        if (t < 0 || t >= 0.48) {
          active.splice(i, 1)
          continue
        }
        const { origin, paths, shot } = v
        // Hot gas at the barrel tips cools into a small, rising puff.
        for (let j = 0; j < 4 && n < smoke.origins.count; j++) {
          const d = (0.1 + j * 0.135) * (1 + t * 4)
          smoke.origins.setXYZW(
            n,
            origin.x + Math.sin(shot.yaw + 0.16 * Math.sin(j * 4)) * d,
            origin.y + d * Math.sin(shot.angle) + t * (0.48 + j * 0.2),
            origin.z - Math.cos(shot.yaw + 0.16 * Math.sin(j * 4)) * d,
            0.23 + 0.085 * j + 0.85 * t,
          )
          const hot = Math.max(0, 1 - 9 * t)
          smoke.colors.setXYZW(
            n++,
            j * 2.31,
            hot * 1.53,
            0.86 * hot + 0.23 * (1 - t / 0.48),
            0.44 * (1 - hot),
          )
        }
        for (const [j, path] of paths.entries()) {
          const { direction, length, stopped, to, speed } = path
          const distance = speed * t
          const age = t - length / speed
          if (stopped && age >= 0 && age < 0.19 && j % 3 === 0 && n < smoke.origins.count) {
            smoke.origins.setXYZW(n, to.x, to.y + age, to.z, 0.08 + age * 1.4)
            smoke.colors.setXYZW(n++, j, 0, 0.66 * (1 - age / 0.19), 1)
          }
          if (age >= 0 || sparks.count >= sparks.instanceMatrix.count) continue
          const fade = Math.min(1, (length - distance) / 1.7)
          const radius = (0.026 + (j % 4) * 0.006) * fade
          const half = Math.min(distance * 0.5, 0.13 + (j % 5) * 0.052)
          part.position.copy(origin).addScaledVector(direction, distance - half)
          part.quaternion.setFromUnitVectors(front, direction)
          part.scale.set(radius, radius, half)
          part.updateMatrix()
          sparks.setMatrixAt(sparks.count, part.matrix)
          sparks.setColorAt(
            sparks.count++,
            tint.setHex(j % 3 ? 0xffb037 : 0xffefbc).multiplyScalar(fade),
          )
        }
      }
      smoke.show(n)
      group.visible = !!active.length
      sparks.visible = !!sparks.count
      if (sparks.count) sparks.instanceMatrix.needsUpdate = sparks.instanceColor!.needsUpdate = true
    },
  }
}
