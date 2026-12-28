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

  sees(sphere: T.Sphere) {
    const radius =
      sphere.radius + sceneryTravel + this.turn * this.eye.distanceTo(sphere.center)
    for (let i = 0; i < 6; i++) {
      // Only the near plane changes when the chase camera passes the porch.
      if (this.view.planes[i].distanceToPoint(sphere.center) < -radius - (i === 5 ? 1.12 : 0))
        return false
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
