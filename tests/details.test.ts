import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { visibility } from '../src/visibility.ts'
import { queue, finishJobs, takeToy, emergenceMs } from '../src/game/machine.ts'
import { newElf, names } from '../src/game/player.ts'
import { tileTrails, trailDistance } from '../src/game/terrain.ts'
import { newWorld, type Sled } from '../src/game/world.ts'

// Inspect geometry from the packaged models, so changes to the art or
// the dimensions of an attachment are covered alongside the animation.
const canvas = {
  getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
}
Reflect.set(globalThis, 'document', { createElement: () => canvas })
const { Models, sunLayer } = await import('../src/models.ts').finally(() =>
  Reflect.deleteProperty(globalThis, 'document'),
)
const { elf } = await import('../src/elf.ts')
const { goods } = await import('../src/goods.ts')
const { millTank } = await import('../src/mill-tank.ts')
const V = T.Vector3
const m = new Models()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
for (const name of ['cast', 'kit', 'mill', 'grove', 'outpost']) {
  const bytes = await readFile(new URL('../public/models/' + name + '.glb', import.meta.url))
  const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  m.register(scene)
}
test('Every snow vertex, including both sides of a seam, finds the same nearest trail', () => {
  for (let cx = -63; cx <= 63; cx += 18)
    for (let cz = -99; cz <= 27; cz += 18) {
      const trails = tileTrails(cx, cz, 18)
      const tile = new T.PlaneGeometry(18, 18, 84, 84).rotateX(-Math.PI / 2).translate(cx, 0, cz)
      const p = tile.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i)
        assert.equal(trailDistance(x, z, trails), trailDistance(x, z))
      }
    }
})

test('Each unlock puts a pair of snowshoes on the ankle pivots and reset removes them', () => {
  for (let i = 0; i < names.length; i++) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const shoes = rig.root.getObjectsByProperty('name', 'Snowshoe')
    assert.equal(shoes.length, 2)
    const frame = (shod: boolean) => {
      m.shadows.begin(p.x, p.z)
      rig.update(p, 3000, 1 / 60, [p], null, null, undefined, shod)
      rig.root.updateMatrixWorld()
    }
    frame(false)
    assert(shoes.every((q) => !q.visible))
    frame(true)
    for (const q of shoes) {
      assert(q.visible && q.parent?.name === 'Boot')
      const foot = new T.Box3().setFromObject(q, true)
      const size = foot.getSize(new V())
      assert(size.z > 0.74 && size.x > 0.29)
      assert(Math.abs(foot.min.y - p.y) < 0.105)
    }
    const planted = shoes[0].getWorldPosition(new V())
    p.vz = -5
    p.z -= 0.081
    frame(true)
    assert(shoes[0].getWorldPosition(new V()).distanceTo(planted) > 0.01)
    rig.reset()
    assert(shoes.every((q) => !q.visible))
    frame(false)
    assert(shoes.every((q) => !q.visible))
  }
})

test('Ore fills the bed in a mound, and both mittens follow the rail during turns', () => {
  const scene = new T.Scene(),
    rig = elf(scene, m, 0),
    props = goods(scene, m)
  const s = newWorld(),
    p = newElf(0)
  s.phase = 'working'
  const sled: Sled = {
    id: ++s.serial,
    x: 1,
    z: 12,
    yaw: 0,
    vx: 0,
    vz: -4,
    riders: [],
    pusher: p.id,
    cargo: [],
  }
  s.sleds.push(sled)
  for (let i = 0; i < 4; i++)
    sled.cargo.push({ id: ++s.serial, kind: 'bundle', items: ['ore', 'ore', 'ore', 'ore'] })
  Object.assign(p, { sled: sled.id, pushing: true, vz: -4 })
  const frame = (now: number) => {
    m.shadows.begin(sled.x, sled.z)
    props.begin()
    props.update(s, p, now, 1 / 60, () => {})
    const root = props.runner(sled.id)!
    rig.update(p, now, 1 / 60, [p], null, null, undefined, true, root)
    props.finish()
    scene.updateMatrixWorld()
    return root
  }
  const bed = frame(3000)
  const ore = bed.getObjectsByProperty('name', 'Copper')
  assert.equal(ore.length, 16)
  const bounds = new T.Box3()
  for (const chunk of ore) bounds.expandByObject(chunk, true)
  const size = bounds.getSize(new V())
  assert(size.x > 0.92 && size.x < 1.11 && size.z > 0.87 && size.z < 1.08)
  assert(size.y > 0.56 && size.y < 0.71 && Math.abs(bounds.min.y - bed.position.y - 0.365) < 0.02)
  const mitts = rig.root.getObjectsByProperty('name', 'Mitten')
  assert.equal(mitts.length, 2)
  for (let f = 0; f < 95; f++) {
    sled.yaw += 0.072
    sled.z -= 0.07
    frame(3000 + 16 * f)
    const local = (pt: T.Vector3) => bed.worldToLocal(pt)
    const feet = local(rig.root.getWorldPosition(new V()))
    assert(feet.z > 1.74 && Math.abs(feet.x) < 0.03)
    for (const mitt of mitts) {
      const grip = local(mitt.localToWorld(new V(0, 0, -0.021)))
      assert(grip.distanceTo(new V(0.277 * mitt.scale.x, 0.921, 1.16)) < 0.001)
    }
  }
  const grip = (i: number) => bed.worldToLocal(mitts[i].localToWorld(new V(0, 0, -0.021)))
  const handle = grip(0)
  p.swingAt = 4600
  p.aim = sled.yaw + Math.PI / 2
  frame(4767)
  assert(grip(0).distanceTo(handle) < 0.001)
  assert(grip(1).x > 0.7)
  frame(5040)
  assert(Math.abs(grip(1).x - 0.277) < 0.001)
  sled.pusher = ''
  sled.riders.push(p.id)
  p.pushing = false
  p.hand = { id: ++s.serial, kind: 'shotgun' }
  p.fireAt = 5100
  for (let t = 5100; t < 5400; t += 16) frame(t)
  assert(Math.cos(rig.root.rotation.y + p.aim) > 0.99)
  const shoulders = rig.root.getObjectsByProperty('name', 'Sleeve')
  assert(mitts.every((hand, i) => hand.position.distanceTo(shoulders[i].position) < 0.82))
  sled.unloadedAt = 5500
  sled.cargo = []
  frame(5500)
  assert.equal(bed.getObjectsByProperty('name', 'Copper').length, 0)
  assert.equal(scene.getObjectsByProperty('name', 'Copper').length, 16)
  frame(6500)
  assert.equal(scene.getObjectsByProperty('name', 'Copper').length, 0)
})

function millView() {
  const s = newWorld()
  s.phase = 'working'
  s.deadline = 100000
  s.owned.push('mechanical', 'electronic')
  Object.assign(s.stock, { wood: 10, berry: 1, cone: 1, stick: 2, ore: 4, wisp: 1 })
  const base = m.make('MagicMill', new T.Scene())
  const update = millTank(base, m, m.painted)
  const frame = () => update(s, s.now, 1 / 60, 1)
  const tank = base.getObjectByName('AuroraTank')
  assert(tank instanceof T.Mesh && tank.material instanceof T.ShaderMaterial)
  return { s, frame, base, uniforms: tank.material.uniforms }
}

test('The mill follows the active recipe, including all three wooden toys, and pauses at night', () => {
  for (const name of ['MillSaw', 'ArmSocket', 'ArmLink', 'ArmWrist', 'ArmPlunger', 'ArmClaw'])
    assert(!m.meshes.has(name))
  assert(m.meshes.has('KitSaw'))
  const { s, frame, base, uniforms } = millView()
  const wheel = base.getObjectByName('Wheel')!
  frame()
  assert.equal(uniforms.recipe.value, 0)
  assert.equal(wheel.rotation.z, 0)
  for (const [kind, effect] of Object.entries({
    car: 1,
    train: 1,
    bird: 1,
    robot: 2,
    console: 3,
  })) {
    assert.equal(queue(s, kind), undefined)
    const job = s.mill.running!
    s.now += job.duration / 2
    frame()
    assert.equal(uniforms.recipe.value, effect, kind)
    assert.equal(uniforms.progress.value, 0.5)
    const angle: number = wheel.rotation.z
    s.phase = 'tally'
    frame()
    assert.equal(uniforms.recipe.value, 0)
    assert.equal(wheel.rotation.z, angle)
    s.phase = 'working'
    s.now = job.finish
    finishJobs(s, s.now)
    s.mill.output.shift()
  }
})

test('Swift mill speeds up both wheels and the tank without replacing the recipe', () => {
  const { s, frame, base, uniforms } = millView()
  const wheels = base.getObjectsByProperty('name', 'Wheel')
  assert.equal(wheels.length, 2)
  assert.equal(queue(s, 'robot'), undefined)
  frame()
  const angles = wheels.map((w) => w.rotation.z)
  assert(angles[0] > 0 && angles[1] < 0)
  const time = uniforms.t.value
  assert(!uniforms.swift.value && !base.getObjectByName('Booster')!.visible)
  s.owned.push('swiftMill')
  frame()
  assert(uniforms.swift.value && base.getObjectByName('Booster')!.visible)
  assert.equal(uniforms.recipe.value, 2)
  assert(uniforms.t.value - time > time)
  for (const [i, w] of wheels.entries()) assert(Math.abs(w.rotation.z) > 2 * Math.abs(angles[i]))
})

test('A toy flashes once on completion, including direct handoff and the next queued start', () => {
  const { s, frame, uniforms } = millView()
  s.made = 4
  assert.equal(frame(), 0, 'late join')
  queue(s, 'car')
  queue(s, 'robot')
  s.now = s.mill.running!.finish - emergenceMs / 2
  const charge = frame()
  assert(charge > 0 && charge < 1, 'warms up during the slide')
  takeToy(s, newElf(0))
  assert.equal(s.mill.output.length, 0)
  assert.equal(frame(), 1)
  assert.equal(uniforms.recipe.value, 2)
  s.now += 1000
  assert.equal(frame(), 0)
  s.now = s.mill.running!.finish
  finishJobs(s, s.now)
  assert.equal(frame(), 1)
  assert.equal(uniforms.recipe.value, 0)
  s.now += 1000
  assert.equal(frame(), 0, 'waiting output does not keep flashing')
  s.round++
  s.made = 0
  assert.equal(frame(), 0)
})

test('Caps and capes animate independently in color, depth and frost without vertex uploads', () => {
  const poses = new Set<T.Vector4>()
  const keys = new Set<string>()
  for (const i of [0, 1]) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const mark = visibility(m, rig)
    const originals = rig.garments.map(({ mesh }) => mesh.material)
    const versions = rig.garments.map(({ mesh }) => {
      const position = mesh.geometry.getAttribute('position')
      assert(position instanceof T.BufferAttribute)
      return position.version
    })
    mark(true)
    for (const [index, { mesh, pose }] of rig.garments.entries()) {
      const frost = mesh.children[0]
      assert(frost instanceof T.Mesh && frost.visible)
      assert(mesh.customDepthMaterial)
      assert(mesh.material.stencilWrite)
      assert(!originals[index].stencilWrite)
      poses.add(pose)
      keys.add(originals[index].customProgramCacheKey())
      for (const mat of [
        originals[index],
        mesh.material,
        mesh.customDepthMaterial,
        frost.material,
      ]) {
        const shader = {
          uniforms: {},
          vertexShader: mat.vertexShader ?? '#include <begin_vertex>',
        } as T.WebGLProgramParametersWithUniforms
        mat.onBeforeCompile(shader, {} as T.WebGLRenderer)
        assert.equal(shader.uniforms.clothPose.value, pose)
        assert.equal(shader.uniforms.cap.value, index === 0)
        assert.match(shader.vertexShader, /transformed = bendCloth/)
      }
    }
    mark(false)
    const frame = (now: number) => {
      m.shadows.begin(p.x, p.z)
      rig.update(p, now, 1 / 60, [p])
    }
    frame(2000)
    p.vz = -4
    frame(2080)
    for (const [index, { mesh, pose }] of rig.garments.entries()) {
      assert.equal(mesh.material, originals[index])
      assert.equal(mesh.children[0].visible, false)
      assert.equal(mesh.geometry, m.geometry(mesh.name))
      assert(pose.y > 0)
      assert.equal(pose.z, 2.08)
      const position = mesh.geometry.getAttribute('position')
      assert(position instanceof T.BufferAttribute)
      assert.equal(position.version, versions[index])
    }
  }
  assert.equal(poses.size, 4)
  assert.equal(keys.size, 1)
  assert(!keys.has(m.wool.customProgramCacheKey()))
})

test('Only the sun sees the smaller index lists on fixed scenery', () => {
  const scene = new T.Scene()
  const eye = new T.PerspectiveCamera()
  const sun = new T.DirectionalLight().shadow.camera
  sun.layers.enable(sunLayer)
  for (const name of ['SleepingCabin', 'Yule', 'Eaves']) {
    const parent = m.make(name, scene)
    assert(parent.receiveShadow && !parent.castShadow)
    assert(eye.layers.test(parent.layers))
    const [caster] = parent.children
    assert(caster instanceof T.Mesh && caster.castShadow)
    assert(!eye.layers.test(caster.layers))
    assert(sun.layers.test(caster.layers))
    assert.equal(caster.geometry.getAttribute('position'), parent.geometry.getAttribute('position'))
    const faces = caster.geometry.getIndex().count
    assert(faces > 0 && faces < parent.geometry.getIndex()!.count / 2)
    parent.visible = false
    scene.traverseVisible((node) => assert.notEqual(node, caster))
  }
  const boot = m.make('Boot', scene)
  assert(boot.castShadow && eye.layers.test(boot.layers) && sun.layers.test(boot.layers))
})
