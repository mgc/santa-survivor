import * as T from 'three'
import { boleLength, boleRadius, cutHeight, logLength, timberPose } from './game/timber.ts'
import type { Timber } from './game/timber.ts'
import { elevation } from './game/terrain.ts'
import type { Patch } from './game/yard.ts'
import { Models, sunLayer } from './models.ts'
import { treeMaterial } from './scenery-lod.ts'

// Retain the packed, painted vertices. Only the index list changes. Upper
// boughs and the simplified shadow come directly from the standing pine.
function section(source: T.BufferGeometry, low: number, high: number) {
  const mesh = new T.BufferGeometry()
  for (const [key, data] of Object.entries(source.attributes)) mesh.setAttribute(key, data)
  const y = source.getAttribute('position')
  const index = source.index!
  const faces: number[] = []
  const within = (i: number) => y.getY(i) >= low && y.getY(i) <= high
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (within(a) && within(b) && within(c)) faces.push(a, b, c)
  }
  mesh.setIndex(faces)
  return mesh
}

export function timberModels(scene: T.Scene, m: Models) {
  const pine = treeMaterial(m.canopy(m.painted), undefined, undefined, m)
  const boughs = section(m.geometry('MarkedPine'), 4.3, Infinity)
  const shadow = section(m.geometry('MarkedPineShadow'), 4.3, Infinity)
  const bole = m.geometry('TimberBole')
  const lengths = new Map<number, T.BufferGeometry>()
  return (p: Patch, angle: number) => {
    const ground = elevation(p.x, p.z)
    const notch = m.make('TimberNotch', scene, p.x, ground, p.z)
    const fibres = m.make('TimberBreak', scene, p.x, ground + cutHeight, p.z)
    const pivot = new T.Group()
    scene.add(pivot)
    const trunk = m.make('TimberBole', pivot)
    const cap = m.make('TimberCap', pivot)
    const branches = new T.Group()
    branches.position.y = 5.9
    pivot.add(branches)
    const crown = new T.Mesh(boughs, pine)
    crown.name = 'FallingCrown'
    crown.position.y = -branches.position.y - cutHeight
    crown.scale.setScalar(1.13)
    crown.receiveShadow = true
    branches.add(crown)
    const caster = new T.Mesh(shadow, pine)
    caster.layers.set(sunLayer)
    caster.castShadow = true
    crown.add(caster)
    return (tree: Timber | undefined, remaining: number, range: number, now: number) => {
      const fall = tree?.fall
      const split = !!fall && (fall.settled || now >= fall.at)
      const bitten = !split && !!tree && now >= tree.at && range < 38
      notch.visible = bitten
      fibres.visible = split && range < 45
      pivot.visible = bitten || (split && !!remaining && range < (fall.settled ? 76 : 152))
      if (!pivot.visible) return split
      if (bitten) {
        notch.rotation.y = Math.PI - tree.notch
        pivot.position.set(p.x, ground + cutHeight, p.z)
        pivot.rotation.set(0, 0, 0)
        trunk.visible = cap.visible = false
        branches.visible = true
        branches.rotation.set(0, 0, 0)
        crown.rotation.y = angle
        branches.scale.setScalar(1)
        return false
      }
      if (!fall) return false
      const pose = timberPose(p, fall, now)
      pivot.position.set(pose.x, pose.y, pose.z)
      pivot.rotation.set(-pose.tilt, -fall.yaw, 0, 'YXZ')
      const since = fall.settled ? Infinity : now - fall.impact
      const length = since < 150 ? boleLength : logLength(remaining)
      if (length !== boleLength && !lengths.has(length))
        lengths.set(length, section(bole, -Infinity, length + 0.002))
      trunk.visible = true
      trunk.geometry = lengths.get(length) ?? bole
      cap.visible = length < boleLength
      if (cap.visible) {
        cap.position.y = length
        cap.scale.setScalar(boleRadius(length))
      }
      // Lower branches sink through the snow. Leave a broken fan above
      // the surface until the woodcutter works past the first living whorl.
      const smooth = T.MathUtils.smoothstep
      const foliage = smooth(logLength(remaining), 5.8, 10.2)
      branches.visible = foliage > 0 && range < 57
      if (branches.visible) {
        const brush = smooth(since, -190, 38)
        const breakUp = smooth(since, 30, 680)
        const bounce =
          since > 0 && !fall.settled ? Math.sin(since * 0.025) * Math.exp(-since * 0.006) : 0
        const strain = smooth(pose.tilt, 0, 1.5) * (1 - brush)
        branches.rotation.x = 0.065 * strain + 0.077 * bounce
        crown.rotation.y = angle + fall.yaw
        const shorten = (logLength(remaining) - 5.9) / 8.46
        branches.scale.set(
          (1 + 0.09 * brush - 0.39 * breakUp) * foliage,
          1 - breakUp * (1 - shorten),
          (1 - 0.39 * brush - 0.25 * breakUp + 0.132 * bounce) * foliage,
        )
      }
      return true
    }
  }
}
