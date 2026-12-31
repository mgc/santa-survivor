import * as T from 'three'
import { sceneryTravel } from './scenery-lod.ts'

// The camera can orbit and the sun follows its target between list updates.
// Keep the eye list independent of the list that can shadow visible receivers.
export class SceneryView {
  readonly eye = new T.Vector3()
  private view = new T.Frustum()
  private projection = new T.Matrix4()
  private light = new T.Vector3()
  private rates = new Float64Array(6)
  private shadow: T.Frustum | null = null
  private reach = 0
  private turn = 0

  // Apply the same receiver test to individual scenery meshes, including
  // sun-only children of buildings. Keep custom box tests and leave other
  // cameras alone. A falling tree can change geometry as well as pose.
  filterCasters(scene: T.Object3D) {
    const sphere = new T.Sphere()
    scene.traverse((mesh) => {
      if (
        !(mesh instanceof T.Mesh) ||
        mesh instanceof T.InstancedMesh ||
        !mesh.castShadow ||
        !mesh.frustumCulled
      )
        return
      const test = mesh.intersectsFrustum
      mesh.intersectsFrustum = (frustum) => {
        if (!test.call(mesh, frustum)) return false
        if (frustum !== this.shadow) return true
        const g = mesh.geometry
        if (!g.boundingSphere) g.computeBoundingSphere()
        return this.casts(sphere.copy(g.boundingSphere!).applyMatrix4(mesh.matrixWorld))
      }
    })
  }

  refresh(camera: T.Camera, sun: T.DirectionalLight, turn: number) {
    // A lens change can coincide with a camera move before the next draw.
    camera.updateWorldMatrix(true, false)
    this.eye.copy(camera.position)
    this.turn = turn
    this.view.setFromProjectionMatrix(
      this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()
    sun.shadow.updateMatrices(sun)
    this.shadow = sun.castShadow ? sun.shadow.getFrustum() : null
    this.reach = sun.shadow.camera.far
    this.light.subVectors(sun.target.position, sun.position).normalize()
    for (let i = 0; i < 6; i++)
      this.rates[i] = this.view.planes[i].normal.dot(this.light) + turn
  }

  sees(sphere: T.Sphere, halfWidth?: number) {
    // For a narrow crown also allow for the camera turning past its tip.
    const reach = this.eye.distanceTo(sphere.center) + (halfWidth === undefined ? 0 : sphere.radius)
    const pad = sceneryTravel + this.turn * reach
    for (let i = 0; i < 6; i++) {
      // A vertical crown fits both a sphere and a narrower cylinder. Allow
      // the full height when the view tilts and the width on a level pan.
      const plane = this.view.planes[i]
      let radius = sphere.radius
      if (halfWidth !== undefined)
        radius = Math.min(radius, halfWidth + Math.abs(plane.normal.y) * radius)
      // Only the near plane changes when the chase camera passes the porch.
      if (plane.distanceToPoint(sphere.center) < -radius - pad - (i === 5 ? 1.12 : 0)) return false
    }
    return true
  }

  casts(sphere: T.Sphere) {
    if (!this.shadow) return true
    const guard = sphere.radius + sceneryTravel
    for (const plane of this.shadow.planes) {
      if (plane.distanceToPoint(sphere.center) < -guard) return false
    }
    // Sweep the sphere down the light ray. It can cast into the view only
    // if a common interval survives all six planes. Expand for PCF and
    // camera motion. The rotation allowance grows with distance along the
    // ray, hence the extra 'turn' in each precomputed rate.
    const radius = guard + 0.24 + this.turn * this.eye.distanceTo(sphere.center)
    let enter = 0,
      exit = this.reach
    for (let i = 0; i < 6; i++) {
      const d =
        this.view.planes[i].distanceToPoint(sphere.center) + radius + (i === 5 ? 1.12 : 0)
      const rate = this.rates[i]
      if (rate < 0) exit = Math.min(exit, -d / rate)
      else if (rate > 0) enter = Math.max(enter, -d / rate)
      else if (d < 0) return false
      if (enter > exit) return false
    }
    return true
  }
}

// A source matrix and its optional tint are immutable. Build separate
// orders for the eye and sun. When the prefix has not changed, a shorter
// or longer draw can reuse exactly the same bytes.
export function fixedInstances(mesh: T.InstancedMesh) {
  const order: T.Matrix4[] = []
  const matrices = mesh.instanceMatrix
  let colors = mesh.instanceColor
  let count = 0,
    changed = false

  // On ANGLE a partial bufferSubData can wait for the previous draw.
  // Give each size its own full upload, sharing the same CPU storage.
  // Round up to avoid a new buffer on each small camera movement.
  const sizes = new Map<
    number,
    {
      matrix: T.InstancedBufferAttribute
      color: T.InstancedBufferAttribute | null
    }
  >()
  function prefix(attr: T.InstancedBufferAttribute, n: number) {
    if (n >= attr.count) return attr
    return new T.InstancedBufferAttribute(
      attr.array.subarray(0, n * attr.itemSize),
      attr.itemSize,
    ).setUsage(T.DynamicDrawUsage)
  }
  function upload() {
    const size = Math.min(matrices.count, Math.max(8, 2 ** Math.ceil(Math.log2(count))))
    let batch = sizes.get(size)
    if (!batch) {
      batch = { matrix: prefix(matrices, size), color: colors && prefix(colors, size) }
      sizes.set(size, batch)
    }
    mesh.instanceMatrix = batch.matrix
    mesh.instanceColor = batch.color
    batch.matrix.needsUpdate = true
    if (batch.color) batch.color.needsUpdate = true
  }
  return {
    add(matrix: T.Matrix4, tint?: T.Color) {
      const i = count++
      if (order[i] === matrix) return
      order[i] = matrix
      matrix.toArray(matrices.array, 16 * i)
      if (tint) {
        if (colors) tint.toArray(colors.array, 3 * i)
        else {
          mesh.setColorAt(i, tint)
          colors = mesh.instanceColor
        }
      }
      changed = true
    },
    finish() {
      mesh.count = count
      mesh.visible = count > 0
      if (changed || count > mesh.instanceMatrix.count) upload()
      changed = false
      count = 0
    },
  }
}
