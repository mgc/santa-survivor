import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { coalFlight, spawnEnemy } from '../src/game/combat.ts'
import { elevation } from '../src/game/terrain.ts'
import { newWorld } from '../src/game/world.ts'

// Load the shipped limb vertices without WebGL. Only the shared glow
// texture needs a canvas when importing the models module.
async function loadBoss() {
  const canvas = {
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }
  Reflect.set(globalThis, 'document', { createElement: () => canvas })
  const { Models } = await import('../src/models.ts').finally(() =>
    Reflect.deleteProperty(globalThis, 'document'),
  )
  const m = new Models()
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const bytes = await readFile(new URL('../public/models/beasts.glb', import.meta.url))
  const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  scene.updateMatrixWorld()
  scene.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh) || !mesh.name.startsWith('Yule')) return
    const points = mesh.geometry.getAttribute('position')
    const vertices = Array.from({ length: points.count }, (_, i) =>
      new T.Vector3().fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld),
    )
    m.meshes.set(mesh.name, new T.BufferGeometry().setFromPoints(vertices))
  })
  return m
}

const models = await loadBoss()
const { visitor, coalRelease } = await import('../src/visitor.ts')

function encounter() {
  const s = newWorld()
  const boss = spawnEnemy(s, 'santa', { x: 1.1, z: 13 })
  const scene = new T.Scene(),
    hand = new T.Vector3()
  const render = visitor(scene, models, hand)
  function frame(time: number) {
    s.now = time
    models.shadows.begin(boss.x, boss.z)
    render(s, time, 1 / 60, { x: 0, z: 3 })
    scene.updateMatrixWorld()
    let rings = 0
    scene.traverseVisible((o) => {
      if (o instanceof T.Mesh && o.geometry instanceof T.RingGeometry) rings++
    })
    return rings
  }
  return { boss, scene, hand, frame }
}

test('The charging coal touches the claw and meets the same release point on a late client', () => {
  const release = 11320
  for (const yaw of [-2.85, -0.17, 0.5, 1.61]) {
    const { boss, scene, hand, frame } = encounter()
    boss.yaw = yaw
    boss.attack = 'coal'
    boss.attackAt = release + coalFlight
    boss.hitAt = release - 96
    const ground = elevation(boss.x, boss.z)
    assert.equal(frame(release - 275), 0)
    assert(hand.y > ground + 7)
    const arm = scene.getObjectsByProperty('name', 'YuleArm').find((o) => o.scale.x < 0)!
    const local = arm.worldToLocal(hand.clone())
    const p = models.geometry('YuleArm').getAttribute('position')
    const point = new T.Vector3()
    let nearest = Infinity
    for (let i = 0; i < p.count; i++)
      nearest = Math.min(nearest, point.fromBufferAttribute(p, i).distanceTo(local))
    assert(nearest < 0.23, 'the ball must meet the fingers of the throwing hand')
    assert.equal(frame(release), 0)
    const origin = coalRelease.clone().applyAxisAngle(new T.Vector3(0, 1, 0), -yaw)
    origin.add(new T.Vector3(boss.x, ground, boss.z))
    assert(hand.distanceTo(origin) < 1e-6)
    const late = encounter()
    Object.assign(late.boss, boss)
    late.frame(release)
    assert(late.hand.distanceTo(origin) < 1e-6)
    frame(release + 17)
    assert(Number.isNaN(hand.x))
  }
})

test('A stomp holds one sole high and plants it on impact even after the attack is cleared', () => {
  const { boss, scene, frame } = encounter()
  boss.attack = 'stomp'
  boss.attackAt = 9000
  assert.equal(frame(8730), 0)
  const soleHeights = () =>
    scene
      .getObjectsByProperty('name', 'YuleBoot')
      .map((o) => new T.Box3().setFromObject(o, true).min.y - elevation(boss.x, boss.z))
  assert(Math.max(...soleHeights()) > 1)
  assert(Math.abs(Math.min(...soleHeights())) < 0.1)
  delete boss.attack
  boss.attackAt = 0
  frame(9000)
  assert(soleHeights().every((h) => Math.abs(h) < 0.1))
  const head = scene.getObjectByName('YuleHood')!
  const height = () => head.getWorldPosition(new T.Vector3()).y
  frame(9080)
  const low = height()
  for (let t = 9200; t <= 9800; t += 100) frame(t)
  assert(height() > low + 0.35)
  boss.attack = 'swing'
  boss.attackAt = 11000
  assert.equal(frame(10000), 2)
})

test('An interrupted throw drops the socket immediately and relaxes without releasing', () => {
  const { boss, scene, hand, frame } = encounter()
  boss.attack = 'coal'
  boss.attackAt = 7600 + coalFlight
  frame(7300)
  const arm = scene.getObjectsByProperty('name', 'YuleArm').find((o) => o.scale.x < 0)!
  assert(arm.rotation.x > 2)
  boss.stunUntil = 8200
  boss.attackAt = 0
  delete boss.attack
  for (let t = 7310; t <= 7810; t += 20) {
    assert.equal(frame(t), 0)
    assert(Number.isNaN(hand.x))
  }
  assert(Math.abs(arm.rotation.x) < 0.3)
})
