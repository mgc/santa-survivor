import * as T from 'three'
import { sunLayer, type Model } from './models.ts'
import { forInstances } from './scene-draw.ts'
import type { SceneryView } from './scenery-view.ts'

// Stationary supplies have fixed transforms. Only their availability and
// the camera change. Keep the original visibility flags off the scene graph
// and submit one compact list per model. The colour and shadow lists can
// disagree, e.g. a woodpile behind the camera can still shadow the snow.
export function batchStock(scene: T.Scene, stock: T.Group, view: SceneryView) {
  const groups = new Map<string, Model[]>()
  stock.updateMatrixWorld()
  stock.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const items = groups.get(mesh.name) ?? []
    items.push(mesh)
    groups.set(mesh.name, items)
  })
  for (const [name, items] of groups) {
    const first = items[0]
    const { geometry } = first
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    const bounds = items.map((o) =>
      geometry.boundingSphere!.clone().applyMatrix4(o.matrixWorld),
    )
    const material = forInstances(first.material)
    function batch(shadow: boolean) {
      const mesh = new T.InstancedMesh(geometry, material, items.length)
      mesh.name = shadow ? name + ':sun' : name
      mesh.castShadow = shadow
      mesh.receiveShadow = !shadow && first.receiveShadow
      if (shadow) {
        mesh.layers.set(sunLayer)
        mesh.customDepthMaterial = first.customDepthMaterial
      }
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      const order = new Int32Array(items.length).fill(-1)
      // Three calls this before uploading the instance buffer, separately
      // for each frustum. No list rebuild or upload on a steady view.
      mesh.intersectsFrustum = (frustum) => {
        let count = 0,
          changed = false
        for (let i = 0; i < items.length; i++) {
          const item = items[i]
          if (!item.visible || !item.parent!.visible || !frustum.intersectsSphere(bounds[i]))
            continue
          if (shadow && !view.casts(bounds[i])) continue
          if (order[count] !== i) {
            order[count] = i
            mesh.setMatrixAt(count, item.matrixWorld)
            changed = true
          }
          count++
        }
        if (changed) mesh.instanceMatrix.needsUpdate = true
        const resized = mesh.count !== count
        mesh.count = count
        if (count && (resized || changed)) mesh.computeBoundingSphere()
        return count > 0
      }
      scene.add(mesh)
    }
    batch(false)
    if (first.castShadow) batch(true)
  }
}
