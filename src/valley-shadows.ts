import * as T from 'three'
import { mapCenter } from './game/terrain.ts'
import type { World } from './game/world.ts'

// Work in the sun's frame, not in an overhead photograph of the snow.
// A single depth also shadows a moving elf, a tall drift or a sloping road.
type Caster = {
  transform: T.Matrix4
  bounds: T.Box2
  standing: boolean
}
type Batch = { entries: Caster[]; mesh?: T.InstancedMesh }
const clipToUV = new T.Matrix4().makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5)

export class ValleyShadows {
  private scene = new T.Scene()
  private camera: T.OrthographicCamera
  private depth = new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false })
  private batches = new Map<T.BufferGeometry, Batch>()
  private trees: (Caster & { id: string })[] = []
  private full = new T.Box2(new T.Vector2(), new T.Vector2(1, 1))
  private dirty = this.full.clone()
  readonly target: T.WebGLRenderTarget
  readonly active = { value: false }
  readonly worldToMap = new T.Matrix4()
  readonly liveToMap = new T.Matrix4()

  constructor(sun: T.Vector3, limit: number) {
    // Project the 144 m snow grid and a margin for crowns. Low winter
    // sunlight compresses the vertical axis, so this can be rectangular.
    const u = new T.Vector3(0, 1, 0).cross(sun).normalize()
    const v = new T.Vector3().crossVectors(sun, u)
    const extent = (a: T.Vector3) => 76 * (Math.abs(a.x) + Math.abs(a.z)) + 24 * Math.abs(a.y)
    const w = extent(u),
      h = extent(v)
    const camera = (this.camera = new T.OrthographicCamera(-w, w, h, -h, 1, 321))
    const centre = new T.Vector3(mapCenter.x, 16, mapCenter.z)
    camera.position.copy(centre).addScaledVector(sun, 161)
    camera.lookAt(centre)
    camera.updateMatrixWorld()
    this.worldToMap
      .copy(clipToUV)
      .multiply(camera.projectionMatrix)
      .multiply(camera.matrixWorldInverse)
    const density = Math.min(25, limit / (2 * w), limit / (2 * h))
    const width = Math.floor(2 * w * density),
      height = Math.floor(2 * h * density)
    // At 16 bits a depth step spans 4.9 mm. The colour attachment is
    // never sampled. Keep just one byte for renderability on WebGL 2.
    const depth = new T.DepthTexture(width, height, T.UnsignedShortType)
    depth.compareFunction = T.LessEqualCompare
    depth.minFilter = depth.magFilter = T.LinearFilter
    this.target = new T.WebGLRenderTarget(width, height, {
      format: T.RedFormat,
      depthTexture: depth,
    })
    this.target.scissorTest = true
  }

  // Register the unthinned transforms before the eye lists start changing.
  add(geometry: T.BufferGeometry, transform: T.Matrix4, id?: string) {
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const projection = new T.Matrix4().multiplyMatrices(this.worldToMap, transform)
    const { min, max } = geometry.boundingBox!.clone().applyMatrix4(projection)
    const bounds = new T.Box2(new T.Vector2(min.x, min.y), new T.Vector2(max.x, max.y))
    if (min.z > 1 || max.z < 0 || !bounds.intersectsBox(this.full)) return
    let batch = this.batches.get(geometry)
    if (!batch) this.batches.set(geometry, (batch = { entries: [] }))
    const caster = { transform: transform.clone(), bounds, standing: true }
    batch.entries.push(caster)
    if (id) this.trees.push(Object.assign(caster, { id }))
  }

  // Buildings may have a separate index for their sun-facing shell.
  // Preserve that choice, including when a cutaway hides the visible roof.
  take(root: T.Object3D, id?: string) {
    root.updateWorldMatrix(true, true)
    root.traverse((o) => {
      if (!(o instanceof T.Mesh) || !o.castShadow) return
      this.add(o.geometry, o.matrixWorld, id)
      o.castShadow = false
    })
  }

  // On a cut only the projected rectangle of the old tree needs repair.
  // Redraw every overlapping caster there, including previously occluded
  // trees. All cutters in one frame share a clear and one depth pass.
  update(renderer: T.WebGLRenderer, sun: T.DirectionalLight, s: World, now: number) {
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()
    sun.shadow.updateMatrices(sun)
    this.liveToMap.copy(sun.shadow.matrix).invert().premultiply(this.worldToMap)
    for (const t of this.trees) {
      const { id } = t
      const fall = s.timber[id]?.fall
      const standing =
        s.phase === 'waiting' ||
        (s.patches[id] !== 0 && !(fall && (fall.settled || now >= fall.at)))
      if (t.standing === standing) continue
      t.standing = standing
      this.dirty.union(t.bounds)
    }
    if (this.dirty.isEmpty()) return
    this.draw(renderer)
  }

  prepare(renderer: T.WebGLRenderer) {
    if (!this.dirty.isEmpty()) this.draw(renderer)
  }
  private draw(renderer: T.WebGLRenderer) {
    const { width, height, scissor } = this.target
    const rect = this.dirty
    const x = Math.max(0, Math.floor(rect.min.x * width) - 2),
      y = Math.max(0, Math.floor(rect.min.y * height) - 2)
    const x1 = Math.min(width, Math.ceil(rect.max.x * width) + 2),
      y1 = Math.min(height, Math.ceil(rect.max.y * height) + 2)
    scissor.set(x, y, x1 - x, y1 - y)
    rect.min.set(x / width, y / height)
    rect.max.set(x1 / width, y1 / height)
    for (const [geometry, batch] of this.batches) {
      let mesh = batch.mesh
      if (!mesh) {
        mesh = batch.mesh = new T.InstancedMesh(geometry, this.depth, batch.entries.length)
        mesh.frustumCulled = false
        this.scene.add(mesh)
      }
      mesh.count = 0
      for (const c of batch.entries) {
        if (c.standing && rect.intersectsBox(c.bounds)) mesh.setMatrixAt(mesh.count++, c.transform)
      }
      mesh.visible = mesh.count !== 0
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true
    }
    const previous = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(this.target)
      renderer.render(this.scene, this.camera)
      rect.makeEmpty()
    } finally {
      renderer.setRenderTarget(previous)
    }
  }

  reset() {
    this.target.dispose()
    this.dirty.copy(this.full)
  }

  dispose() {
    this.reset()
    for (const batch of this.batches.values()) batch.mesh?.dispose()
    this.depth.dispose()
  }
}
