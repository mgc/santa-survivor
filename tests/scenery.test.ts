import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { SceneryView } from '../src/scenery-view.ts'
import { sceneryTravel, spruceNear, spruceFar, spruceRanges } from '../src/scenery-lod.ts'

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
    assert(Math.sqrt(ranges.midEnd) > spruceFar[1] / scale + sceneryTravel)
    assert(Math.sqrt(ranges.midStart) < spruceNear[1] / scale - sceneryTravel)
    assert(Math.sqrt(ranges.midStart) > spruceNear[0] / scale)
  }
})
