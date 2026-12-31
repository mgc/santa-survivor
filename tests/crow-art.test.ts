import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { crowPose, crowRoosts, crowDiveMs } from '../src/game/crows.ts'
import { fell } from '../src/game/timber.ts'
import { Flock } from '../src/game/crows.ts'
import { crowFall, restingHeight, roostTrees } from '../src/game/crow-flight.ts'
import { elevation, timber } from '../src/game/terrain.ts'
import { snowCover } from '../src/game/snowpack.ts'
import { newWorld, type Crow, type World } from '../src/game/world.ts'

// Load the actual pivots and vertices of the compressed grove in Node.
// The shared glow texture is the only resource requiring a canvas.
const canvas = {
  getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
}
Reflect.set(globalThis, 'document', { createElement: () => canvas })
const { Models } = await import('../src/models.ts').finally(() =>
  Reflect.deleteProperty(globalThis, 'document'),
)
const { crows } = await import('../src/crows.ts')
const { snowHeight } = await import('../src/snow.ts')
const m = new Models()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const bytes = await readFile(new URL('../public/models/grove.glb', import.meta.url))
const { scene: grove } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
grove.updateMatrixWorld()
grove.traverse((o) => {
  if (!(o instanceof T.Mesh) || !o.name.startsWith('Crow')) return
  const a = o.geometry.getAttribute('position')
  const points = Array.from({ length: a.count }, (_, i) =>
    new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld),
  )
  m.meshes.set(o.name, new T.BufferGeometry().setFromPoints(points))
})
const resting: Crow[] = crowRoosts.map((_, id) => ({
  id,
  mode: 'perch',
  epoch: 0,
  start: 0,
  end: 0,
}))

function inspect() {
  const scene = new T.Scene(),
    pose = crows(scene, m)
  const birds = scene.getObjectsByProperty('name', 'Crow')
  const intact = newWorld()
  const frame = (c: Crow[], at: number, bodies: World['corpses'] = [], s = intact) => {
    m.shadows.begin(timber.x, timber.z)
    pose({ ...s, crows: c, corpses: bodies }, at, timber)
    scene.updateMatrixWorld()
  }
  return { scene, birds, frame }
}

test('a shot bird falls from its current pose and comes to rest on the snow until dawn', () => {
  const { birds, frame } = inspect()
  const s = newWorld()
  s.now = 10000
  const cases: Crow[] = [
    resting[0],
    { ...resting[1], mode: 'circle', epoch: s.now - 840 },
    {
      ...resting[2],
      mode: 'dive',
      aim: timber,
      hitAt: s.now + 160,
      start: s.now - 1040,
      end: s.now + 1170,
    },
  ]
  for (const c of cases) {
    const body = crowFall(s, c, timber)
    const bird = birds[c.id]
    const survivors = resting.filter((b) => b.id !== c.id)
    frame([c], s.now)
    const start = bird.position.clone()
    const wing = bird.getObjectByName('CrowWing')!
    const pose = wing.matrixWorld.clone()
    frame(survivors, s.now, [body])
    assert(bird.position.equals(start))
    assert(wing.matrixWorld.equals(pose))
    frame(survivors, s.now + body.duration / 2, [body])
    assert(bird.visible && bird.position.y < start.y)
    frame(survivors, s.now + body.duration + 200, [body])
    const snow = snowHeight(body.x, body.z, snowCover(s))
    assert(Math.abs(new T.Box3().setFromObject(bird, true).min.y - snow) < 0.1)
    const landed = bird.matrixWorld.clone()
    frame(survivors, s.now + 20000, [body])
    assert(bird.visible && bird.matrixWorld.equals(landed))
    frame([], s.now + 21000)
    assert(!bird.visible)
  }
})

test('a roost follows its falling spruce, then crows perch on the stump', () => {
  const s = newWorld()
  const { scene, frame } = inspect()
  const p = roostTrees[0]
  const branch = scene.getObjectByName('CrowRoost0')!
  const origin = branch.position.clone()
  const bite = { at: 500, notch: 0 }
  const fall = fell(p, bite, ++s.serial, 1200)
  s.timber[p.id] = { ...bite, fall }
  s.patches[p.id] = 3
  frame([], fall.at, [], s)
  assert(branch.visible && branch.position.distanceTo(origin) < 0.001)
  frame([], fall.impact - 180, [], s)
  assert(branch.visible && branch.position.distanceTo(origin) > 1)
  frame([], fall.impact, [], s)
  assert(!branch.visible)
  delete s.timber[p.id]
  s.now = fall.end + 1
  s.patches[p.id] = 0
  const birds = new Flock(628).dawn(2, s)
  assert.equal(birds.length, 3)
  assert(birds[0].stump && !birds[1].stump)
  frame(birds, s.now, [], s)
  assert(!branch.visible)
  const pose = crowPose(birds[0], s.now)
  assert(pose.x === p.x && pose.z === p.z && Math.abs(pose.y - 0.97) < 0.001)
  frame([], 0, [], newWorld())
  assert(branch.visible && branch.position.distanceTo(origin) < 0.001)
})

test('Standing spruces support the empty perches, and idle crows keep their toes on the bark', () => {
  const { scene, birds, frame } = inspect()
  frame([], 0)
  assert.equal(birds.length, 3)
  assert(birds.every((b) => !b.visible))
  const branches = birds.map((_, i) => scene.getObjectByName('CrowRoost' + i)!)
  for (const [i, branch] of branches.entries()) {
    assert(branch.visible)
    const trunk = roostTrees[i]
    const coords = m.geometry(branch.name).getAttribute('position')
    const tip = new T.Vector3()
    let base = Infinity,
      top = -Infinity
    for (let j = 0; j < coords.count; j++) {
      tip.fromBufferAttribute(coords, j)
      if (Math.abs(tip.x) < 0.18 && Math.abs(tip.z) < 0.086) top = Math.max(top, tip.y)
      tip.applyMatrix4(branch.matrixWorld)
      base = Math.min(base, Math.hypot(tip.x - trunk.x, tip.z - trunk.z))
    }
    assert(base < 0.215, 'branch starts inside the trunk')
    assert(Math.abs(top + 0.369) < 0.009, 'bare patch directly under the toes')
  }
  frame(resting, 1000)
  const feet = birds.map((b) => b.getObjectByName('CrowClaws')!)
  const grips = feet.map((f) => f.matrixWorld.clone())
  const span = birds.map((b) => new T.Box3().setFromObject(b, true).getSize(new T.Vector3()))
  frame(resting, 1793)
  for (const [i, f] of feet.entries()) {
    assert(f.matrixWorld.equals(grips[i]), 'a look around leaves the feet planted')
    assert(span[i].x < 1.1 && span[i].z < 1.5)
    const toes = m.geometry(f.name).getAttribute('position')
    const p = new T.Vector3()
    for (const side of [-1, 1]) {
      let front = 0,
        back = 0
      for (let j = 0; j < toes.count; j++) {
        p.fromBufferAttribute(toes, j).applyMatrix4(f.matrixWorld)
        branches[i].worldToLocal(p)
        if (p.x * side < 0 || p.y > -0.406) continue
        const distance = Math.hypot(p.z, p.y + 0.445)
        assert(Math.abs(distance - 0.076) < 0.026, 'toe hugs the cylindrical twig')
        if (p.z < 0) front++
        else back++
      }
      assert(front && back, 'each foot grips both sides of the branch')
    }
  }
})

test('A swoop follows the shared flight path, opens wings and jaw, and lifts snow once after contact', () => {
  const { scene, birds, frame } = inspect()
  const s = newWorld()
  const hitAt = 9500
  const crow: Crow = {
    ...resting[1],
    mode: 'dive',
    epoch: 5100,
    start: hitAt - crowDiveMs,
    end: hitAt + 1010,
    hitAt,
    aim: { x: timber.x, z: timber.z + 1 },
    mark: { x: timber.x + 0.8, z: timber.z + 0.7 },
    lockedAt: hitAt - 460,
  }
  const bird = birds[crow.id],
    jaw = bird.getObjectByName('CrowJaw')!
  const mist = scene.children.filter((o) => o instanceof T.Points)
  assert.equal(mist.length, 1)
  for (let t = crow.start; t < crow.end; t += 29) {
    frame([crow], t)
    const p = crowPose(crow, t, s)
    const at = new T.Vector3(p.x, elevation(p.x, p.z) + p.y, p.z)
    assert(bird.position.distanceTo(at) < 1e-6)
    if (t < hitAt) assert(!mist[0].visible)
  }
  frame([crow], hitAt + 80)
  assert(jaw.rotation.x < -0.55)
  const tips = new T.Box3()
  for (const fan of bird.getObjectsByProperty('name', 'CrowFan')) {
    const p = m.geometry(fan.name).getAttribute('position')
    for (let j = 0; j < p.count; j++) {
      const v = new T.Vector3().fromBufferAttribute(p, j)
      tips.expandByPoint(bird.worldToLocal(fan.localToWorld(v)))
    }
  }
  assert(tips.max.x - tips.min.x > 1.95, 'primaries unfold')
  assert(mist[0].visible)
  const position = mist[0].geometry.getAttribute('position')
  const particles = position.array.slice()
  frame([{ ...crow }], hitAt + 80)
  assert.deepEqual(position.array, particles)
  frame([crow], hitAt + 640)
  assert(!mist[0].visible)
  frame([], hitAt + 700)
  assert(birds.every((b) => !b.visible))
})

test('a low pass, downdraft and grounded bird stay visible above a deep drift', () => {
  const { scene, birds, frame } = inspect()
  const s = newWorld()
  s.day = 2
  s.lastStormDay = 1
  s.now = 10000
  const aim = { x: 14.5, z: -50 }
  const c: Crow = {
    ...resting[0],
    mode: 'dive',
    orbit: { ...aim, player: 'a' },
    aim,
    hitAt: s.now,
    start: s.now - crowDiveMs,
    end: s.now + 1010,
  }
  const bird = birds[c.id]
  frame([c], s.now, [], s)
  const start = bird.position.clone()
  const bank = snowHeight(aim.x, aim.z, 1)
  assert(start.y > bank + restingHeight)
  frame([c], s.now + 80, [], s)
  const mist = scene.children.find((o) => o instanceof T.Points)!
  assert(mist.visible && mist.position.y > bank)
  const fall = crowFall(s, c, timber)
  frame([], s.now, [fall], s)
  assert(bird.position.equals(start))
  frame([], s.now + 2000, [fall], s)
  const landing = snowHeight(fall.x, fall.z, 1)
  assert(Math.abs(bird.position.y - landing - restingHeight) < 1e-6)
})
