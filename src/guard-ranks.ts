import * as T from 'three'
import type { Models } from './models.ts'
import { forInstances } from './scene-draw.ts'

// A patrol shares four opaque meshes. Keep the eyes and contact disc on
// each rig, where their visibility and brightness can change independently.
// The same pool serves living guards, pinned bodies and guards still
// falling. Hard can field more live guards than the initial allocation.
export function guardRanks(scene: T.Scene, models: Models) {
  let capacity = 16
  const material = forInstances(models.finished)
  const mirror = new T.Matrix4().makeScale(-1, 1, 1)
  const reflected = new T.Matrix4()
  function group(name: string, count: number, left = false) {
    const batch = new T.InstancedMesh(models.geometry(name), material, count * capacity)
    batch.name = 'Marching' + name + (left ? 'Left' : '')
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.castShadow = batch.receiveShadow = true
    batch.visible = false
    if (left) {
      // WebGL determines winding once per draw. Put the reflection on
      // the batch and upload only positive-determinant instance matrices.
      batch.scale.x = -1
      batch.updateMatrixWorld()
    }
    scene.add(batch)
    return batch
  }
  const body = group('Guard', 1),
    feet = group('GuardBoot', 2),
    left = group('GuardArm', 1, true),
    right = group('GuardArm', 1)
  const batches = [body, feet, left, right]
  const guards: { root: T.Group; coat: T.Object3D; boots: T.Object3D[]; arms: T.Object3D[] }[] = []
  return {
    material,
    register(root: T.Group) {
      if (guards.length === capacity) {
        capacity *= 2
        for (const batch of batches) {
          // Release the old GPU buffer and VAOs. pose() rewrites every
          // live matrix before the next draw, including mirrored arms.
          batch.dispose()
          const array = new Float32Array(batch.instanceMatrix.array.length * 2)
          batch.instanceMatrix = new T.InstancedBufferAttribute(array, 16).setUsage(
            T.DynamicDrawUsage,
          )
        }
      }
      const coat = root.getObjectByName('Guard')!
      const boots = root.getObjectsByProperty('name', 'GuardBoot')
      const arms = root.getObjectsByProperty('name', 'GuardArm')
      for (const part of [coat, ...boots, ...arms]) part.layers.disable(0)
      guards.push({ root, coat, boots, arms })
    },
    pose() {
      if (!guards.length) return
      for (const batch of batches) batch.count = 0
      for (const { root, coat, boots, arms } of guards) {
        if (!root.visible) continue
        body.setMatrixAt(body.count++, coat.matrixWorld)
        for (const boot of boots) feet.setMatrixAt(feet.count++, boot.matrixWorld)
        for (const arm of arms) {
          if (arm.scale.x < 0)
            left.setMatrixAt(left.count++, reflected.multiplyMatrices(mirror, arm.matrixWorld))
          else right.setMatrixAt(right.count++, arm.matrixWorld)
        }
      }
      for (const batch of batches) {
        batch.visible = batch.count > 0
        if (!batch.visible) continue
        // These poses change on every frame. Replacing the entire small
        // buffer avoids a wait on the previous draw on some WebGL drivers.
        batch.instanceMatrix.needsUpdate = true
        batch.computeBoundingSphere()
      }
    },
  }
}
