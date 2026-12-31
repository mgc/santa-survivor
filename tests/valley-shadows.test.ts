import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { winterSun } from '../src/air.ts'
import { frameForSeed } from '../src/game/map-frame.ts'
import { mapCenter } from '../src/game/terrain.ts'
import { fell } from '../src/game/timber.ts'
import { newWorld } from '../src/game/world.ts'
import { forest, selectValley } from '../src/game/yard.ts'
import { ValleyShadows } from '../src/valley-shadows.ts'

function fixture() {
  const axis = new T.Vector3(0.91, 0.37, -0.44).normalize()
  const sun = new T.DirectionalLight()
  Object.assign(sun.shadow.camera, {
    left: -30,
    right: 30,
    top: 23,
    bottom: -23,
    near: 0.17,
    far: 129,
  })
  sun.shadow.camera.updateProjectionMatrix()
  const cache = new ValleyShadows(axis, 4096)
  const prior = new T.WebGLRenderTarget(1, 1)
  const draws: { area: number; count: number }[] = []
  let target = prior
  const renderer = {
    getRenderTarget: () => target,
    setRenderTarget: (t: T.WebGLRenderTarget) => {
      target = t
    },
    render: (s: T.Scene) => {
      assert.equal(target, cache.target)
      assert(target.scissorTest)
      const { z, w } = target.scissor
      let count = 0
      s.traverseVisible((o) => {
        if (o instanceof T.InstancedMesh) count += o.count
      })
      draws.push({ area: (z * w) / (target.width * target.height), count })
    },
  } as unknown as T.WebGLRenderer
  const world = newWorld()
  world.phase = 'working'
  const draw = (now: number, x = 0, z = 0) => {
    sun.target.position.set(x, 2, z)
    sun.position.copy(sun.target.position).addScaledVector(axis, 62)
    cache.update(renderer, sun, world, now)
    assert.equal(target, prior)
  }
  return { cache, world, draws, draw, sun }
}

test('camera motion leaves forest shadows fixed in the same light space as the live actors', () => {
  const { cache, sun, draw, draws } = fixture()
  assert(cache.target.width <= 4096 && cache.target.height <= 4096)
  for (const dx of [-72, 0, 72])
    for (const dz of [-72, 0, 72]) {
      const x = mapCenter.x + dx,
        z = mapCenter.z + dz
      draw(0, x, z)
      const p = new T.Vector3(x, 4, z)
      const live = p.clone().applyMatrix4(sun.shadow.matrix).applyMatrix4(cache.liveToMap)
      const fixed = p.applyMatrix4(cache.worldToMap)
      assert(live.distanceTo(fixed) < 1e-9)
      for (const coord of fixed.toArray()) assert(coord > 0 && coord < 1)
    }
  assert.deepEqual(draws, [{ area: 1, count: 0 }])
  cache.reset()
  draw(1)
  assert.equal(draws.length, 2)
  assert.equal(draws[1].area, 1)
  cache.dispose()
})

test('the shadow cache follows both extremes of the valley and covers the tallest crowns', (t) => {
  t.after(() => selectValley(0))
  for (const direction of [-1, 1]) {
    const seed = Array.from({ length: 1024 }, (_, i) => i).find((i) => {
      const { x, z } = frameForSeed(i)
      return x * direction >= 16 && z >= -15
    })
    assert(seed !== undefined)
    selectValley(seed)
    const cache = new ValleyShadows(winterSun().normalize(), 4096)
    const { x, z } = frameForSeed(seed)
    const centre = new T.Vector3(x, 16, z).applyMatrix4(cache.worldToMap)
    assert(centre.distanceTo(new T.Vector3(0.5, 0.5, 0.5)) < 1e-9)
    for (const dx of [-72, 72])
      for (const dz of [-72, 72])
        for (const y of [-8, 40]) {
          const corner = new T.Vector3(x + dx, y, z + dz).applyMatrix4(cache.worldToMap)
          for (const coord of corner.toArray()) assert(coord > 0 && coord < 1)
        }
    cache.dispose()
  }
})

test('the hinge invalidates overlapping casters together, even without a new patch snapshot', () => {
  const { cache, world: s, draw, draws } = fixture()
  const [a, b] = forest
  const crown = new T.BoxGeometry(4, 12, 4)
  const at = (x: number) => new T.Matrix4().makeTranslation(x, 6, -13)
  cache.add(crown, at(0), a.id)
  cache.add(crown, at(0.5), b.id)
  cache.add(crown, at(55))
  draw(0)
  const notch = { notch: 0.42, at: 1100 }
  const fall = fell(a, notch, 42, 1200)
  s.timber[a.id] = notch
  draw(notch.at)
  s.timber[a.id] = { ...notch, fall }
  draw(fall.at - 1)
  assert.deepEqual(draws, [{ area: 1, count: 3 }])
  draw(fall.at)
  assert(draws[1].area > 0 && draws[1].area < 0.02)
  assert.equal(draws[1].count, 1)
  draw(fall.impact)
  draw(fall.end)
  assert.equal(draws.length, 2)
  s.patches[a.id] = s.patches[b.id] = 0
  delete s.timber[a.id]
  draw(fall.end + 1)
  assert.equal(draws[2].count, 0)
  s.phase = 'waiting'
  draw(0)
  assert.equal(draws[3].count, 2)
  assert.equal(draws.length, 4)
  cache.dispose()
})

test('a cached building retains its original shadow when the camera cuts away its roof', () => {
  const { cache, draw, draws } = fixture()
  const building = new T.Group()
  const roof = new T.Mesh(new T.BoxGeometry(10, 2, 10))
  roof.position.y = 5
  roof.castShadow = true
  building.add(roof)
  cache.take(building)
  roof.visible = false
  assert(!roof.castShadow)
  draw(0)
  assert.deepEqual(draws, [{ area: 1, count: 1 }])
  roof.visible = true
  draw(1)
  assert.equal(draws.length, 1)
  cache.dispose()
})
