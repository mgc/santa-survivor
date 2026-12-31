import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { fixedInstances, SceneryView } from '../src/scenery-view.ts'
import {
  sceneryTravel,
  groundRangeSquared,
  cardReachSquared,
  lowSpruce,
  spruceNear,
  spruceFar,
  spruceRanges,
  spruceReach,
  timberReach,
} from '../src/scenery-lod.ts'

function setup() {
  const camera = new T.PerspectiveCamera(55, 1, 0.055, 295)
  const sun = new T.DirectionalLight()
  sun.position.set(-52, 0, 0)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -30, right: 30, bottom: -23, top: 23, far: 129 })
  sun.shadow.camera.updateProjectionMatrix()
  const view = new SceneryView()
  view.refresh(camera, sun, 0.06)
  return { view, camera, sun }
}
const ball = (x: number, y: number, z: number) => new T.Sphere(new T.Vector3(x, y, z), 0.11)

test('scenery keeps tints and transforms together as cached draw buffers grow and shrink', () => {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), 23)
  const capacity = mesh.instanceMatrix
  const list = fixedInstances(mesh)
  const trees = Array.from({ length: 24 }, (_, i) => ({
    pose: new T.Matrix4().makeTranslation(i, i * 2, -i),
    tint: new T.Color(i / 32, 0, 1 - i / 32),
  }))
  const frame = (count: number, first = 0) => {
    const slots = trees.slice(0, count)
    if (count) slots[0] = trees[first]
    for (const tree of slots) list.add(tree.pose, tree.tint)
    list.finish()
    assert.equal(mesh.visible, !!count)
    assert.equal(mesh.count, count)
    assert(mesh.instanceMatrix.count >= count)
    assert.equal(mesh.instanceMatrix.count, mesh.instanceColor!.count)
    assert.strictEqual(mesh.instanceMatrix.array.buffer, capacity.array.buffer)
    assert.deepEqual(mesh.instanceMatrix.updateRanges, [])
    assert.deepEqual(mesh.instanceColor!.updateRanges, [])
    for (const [slot, tree] of slots.entries()) {
      const pose = new T.Matrix4()
      const tint = new T.Color()
      mesh.getMatrixAt(slot, pose)
      mesh.getColorAt(slot, tint)
      assert(tree.pose.equals(pose))
      assert(tree.tint.equals(tint))
    }
  }
  frame(3)
  const small = mesh.instanceMatrix
  const colors = mesh.instanceColor!
  assert.equal(small.count, 8)
  frame(8)
  assert.strictEqual(mesh.instanceMatrix, small)
  const versions = [small.version, colors.version]
  frame(8)
  frame(1)
  frame(0)
  frame(8)
  assert.deepEqual([small.version, colors.version], versions)
  frame(9)
  const medium = mesh.instanceMatrix
  assert.equal(medium.count, 16)
  frame(16)
  assert.strictEqual(mesh.instanceMatrix, medium)
  frame(17)
  frame(23)
  assert.strictEqual(mesh.instanceMatrix, capacity)
  const tints = mesh.instanceColor!
  assert.strictEqual(tints.array.buffer, colors.array.buffer)
  const full = [capacity.version, tints.version]
  frame(1, 23)
  assert.strictEqual(mesh.instanceMatrix, small)
  assert(small.version > versions[0] && colors.version > versions[1])
  // All the matrices still match the CPU array, but the larger GPU
  // buffer has not seen the new first tree. Switching must upload it.
  frame(23, 23)
  assert.strictEqual(mesh.instanceMatrix, capacity)
  assert.strictEqual(mesh.instanceColor, tints)
  assert(capacity.version > full[0] && tints.version > full[1])
})

test('a hidden tree can throw a shadow across the camera, but only down-sun', () => {
  const { view } = setup()
  const left = ball(-17, 0, -9)
  const right = ball(17, 0, -9)
  assert(!view.sees(left) && !view.sees(right))
  assert(view.casts(left))
  assert(!view.casts(right))
  assert(!view.casts(ball(0, 0, -90)), 'outside the light frustum')
  assert(view.sees(ball(0, 0, -90)), 'visible beyond the shadow map')
})

test('a tall crown can miss a side plane while its tip still reaches a tilted view', () => {
  const { view, camera, sun } = setup()
  const crown = new T.Sphere(new T.Vector3(15, 0, -20), 6)
  assert(view.sees(crown))
  assert(!view.sees(crown, 1))
  camera.rotation.x = 0.31
  camera.rotation.z = 0.45
  view.refresh(camera, sun, 0.03)
  for (const side of [-1, 1]) {
    const tip = new T.Vector3(side, 0.93, 0.996).unproject(camera)
    crown.center.copy(tip)
    crown.center.y -= 5.8
    assert(view.sees(crown, 1))
  }
})

test('the sun drops individual casters only when the entire shadow misses the view', () => {
  const { view, sun } = setup()
  const scene = new T.Scene()
  const mesh = new T.Mesh(new T.BoxGeometry(0.3, 0.3, 0.3))
  mesh.castShadow = true
  const base = mesh.intersectsFrustum
  let visible = true
  mesh.intersectsFrustum = (f) => visible && base.call(mesh, f)
  scene.add(mesh)
  view.filterCasters(scene)
  const rays = sun.shadow.getFrustum()
  mesh.position.set(17, 0, -9)
  mesh.updateMatrixWorld()
  assert(!mesh.intersectsFrustum(rays))
  assert(mesh.intersectsFrustum(rays.clone()), 'another camera still sees this object')
  mesh.position.x = -17
  mesh.updateMatrixWorld()
  assert(mesh.intersectsFrustum(rays))
  visible = false
  assert(!mesh.intersectsFrustum(rays), 'preserve the original box test')
})

test('sphere sweep includes edge receivers during simultaneous orbit, zoom and travel', () => {
  const { view, camera, sun } = setup()
  camera.near = 1.167
  camera.updateProjectionMatrix()
  for (const side of [-1, 1]) {
    view.refresh(camera, sun, 0.06)
    const next = camera.clone()
    next.position.x = side * (sceneryTravel - 0.001)
    next.rotateY(-side * 0.0599)
    next.near = 0.055
    next.updateProjectionMatrix()
    next.updateMatrixWorld()
    for (const depth of [-1, 0, 0.98, 0.994]) {
      for (const y of [-1, 1]) {
        const edge = new T.Vector3(side, y, depth).unproject(next)
        assert(view.sees(new T.Sphere(edge, 0.01)))
        for (const offset of [0, 1, 5, 20, 27]) {
          const caster = edge.clone()
          caster.x -= offset
          assert(view.casts(new T.Sphere(caster, 0.01)))
        }
      }
    }
  }
})

test('both tree programs cover the cut during cached travel, without duplicating the full fade', () => {
  for (let i = -1024; i < 1024; i++) {
    const x = i * 0.171,
      z = 153 * Math.sin(i)
    // The shader evaluates with single precision, the CPU with doubles.
    const f = Math.fround
    const scale = f(1 + f(0.05 * Math.sin(f(f(f(x) * f(2.37)) + f(f(z) * f(3.71))))))
    const ranges = spruceRanges(x, z)
    assert(Math.sqrt(ranges.nearEnd) > spruceNear[1] / scale + sceneryTravel)
    assert(Math.sqrt(cardReachSquared) > lowSpruce[1] / scale + sceneryTravel)
    assert(Math.sqrt(groundRangeSquared([43, 58], x, z)) > 58 / scale + sceneryTravel)
    assert(Math.sqrt(ranges.midEnd) > spruceFar[1] / scale + sceneryTravel)
    assert(Math.sqrt(ranges.midStart) < spruceNear[1] / scale - sceneryTravel)
    assert(Math.sqrt(ranges.midStart) > spruceNear[0] / scale)
    for (const density of [0.0113, 0.028, 0.039, 0.051]) {
      const edge = Math.min(spruceFar[1], 2.18 / density) / scale
      assert(spruceReach(density) > edge + sceneryTravel)
      assert(timberReach(density) > 2.18 / (density * scale))
    }
  }
  assert.equal(timberReach(0), Infinity)
  assert(timberReach(0.051) < 46)
  assert(spruceReach(0.051) < spruceReach(0) - 15)
})
