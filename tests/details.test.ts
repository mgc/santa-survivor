import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Model } from '../src/models.ts'
import { traces } from '../src/traces.ts'
import { winterWool } from '../src/cloth.ts'
import { snowLayer } from '../src/snow-layer.ts'
import { visibility } from '../src/visibility.ts'
import { queue, finishJobs, takeToy, emergenceMs } from '../src/game/machine.ts'
import { newElf, names } from '../src/game/player.ts'
import { gallop, newHorse } from '../src/game/horse.ts'
import type { HorseSlot } from '../src/game/mounts.ts'
import { crownFlight } from '../src/crown.ts'
import { snowballWindup } from '../src/game/damage.ts'
import { swings, windup } from '../src/game/duel.ts'
import { pond, tileTrails, trailDistance } from '../src/game/terrain.ts'
import { newWorld, type Sled } from '../src/game/world.ts'
import {
  bench,
  bowMat,
  deck,
  east,
  fences,
  mill,
  paperMat,
  porch,
  redwoods,
  snackbar,
  tableHeight,
  tree,
  wrap,
} from '../src/game/yard.ts'
import { papers, type Bundle, type Finish } from '../src/game/items.ts'
import { tune } from '../src/game/rules.ts'
import { newCannon, newSaw, sawSlots, seatLoad } from '../src/game/cannon-body.ts'
import { requestSaw, sawDelay } from '../src/game/saw.ts'
import { fireCannon } from '../src/game/cannon-fire.ts'
import { dancePeriod, stepLength } from '../src/stride.ts'
import { entry, doorstep, gableZ } from '../src/game/interior.ts'
import { defaults } from '../src/game/profile.ts'
import { duskDuration } from '../src/game/campaign.ts'
import { ice, icePatches } from '../src/game/ice.ts'

// Inspect geometry from the packaged models, so changes to the art or
// the dimensions of an attachment are covered alongside the animation.
const canvas = {
  getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
}
Reflect.set(globalThis, 'document', { createElement: () => canvas })
const { Models, sunLayer } = await import('../src/models.ts').finally(() =>
  Reflect.deleteProperty(globalThis, 'document'),
)
const { elf, crewLimbs } = await import('../src/elf.ts')
const { cabin } = await import('../src/cabin.ts')
const { goods } = await import('../src/goods.ts')
const { horseView } = await import('../src/horse-view.ts')
const { prepareDraws } = await import('../src/scene-draw.ts')
const { snowHeight } = await import('../src/snow.ts')
const { doorSwingMs, millTank } = await import('../src/mill-tank.ts')
const V = T.Vector3
const m = new Models()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const assets = [
  'cast',
  'heads',
  'kit',
  'mill',
  'grove',
  'outpost',
  'snacks',
  'cabin',
  'beasts',
  'landmarks',
  'horse',
]
for (const name of assets) {
  const bytes = await readFile(new URL('../public/models/' + name + '.glb', import.meta.url))
  const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
  m.register(scene)
}
test('optional packs share pending loads, retries and completed work across valleys', async (t) => {
  const first = new Models()
  const next = first.forValley()
  let now = 0
  t.mock.method(performance, 'now', () => now)
  t.mock.method(console, 'warn', () => {})
  const failed = t.mock.method(first, 'loadPack', async () => {
    throw new Error('offline')
  })
  const loaded = t.mock.method(next, 'loadPack', async () => {})
  assert.equal(first.request('shore'), false)
  assert.equal(next.request('shore'), false)
  assert.equal(failed.mock.callCount(), 1)
  await Promise.resolve()
  assert.equal(next.request('shore'), false)
  assert.equal(loaded.mock.callCount(), 0)
  now += 5000
  assert.equal(next.request('shore'), false)
  assert.equal(first.request('shore'), false)
  await Promise.resolve()
  assert.equal(first.request('shore'), true)
  assert.equal(next.request('shore'), true)
  assert.equal(failed.mock.callCount(), 1)
  assert.equal(loaded.mock.callCount(), 1)
})
test('canopies share shader code while each cutaway keeps its width and anchor', () => {
  const projected = (kind: Parameters<typeof m.canopy>[1]) => {
    const mat = m.canopy(m.painted, kind)
    const { vertexShader, fragmentShader } = T.ShaderLib.lambert
    const shader = {
      vertexShader,
      fragmentShader,
      uniforms: {},
    } as T.WebGLProgramParametersWithUniforms
    mat.onBeforeCompile(shader, {} as T.WebGLRenderer)
    const { aperture, eyeTarget } = shader.uniforms
    assert.strictEqual(eyeTarget, m.eyeTarget)
    assert.match(shader.fragmentShader, /mix\(aperture\.x,aperture\.y,f\)/)
    return {
      program: [mat.customProgramCacheKey(), shader.vertexShader, shader.fragmentShader],
      radius: aperture.value.toArray(),
    }
  }
  const roof = projected('roof')
  const fir = projected('fir')
  const leaves = projected('foliage')
  const bough = projected('bough')
  assert.deepEqual(roof.program, fir.program)
  assert.deepEqual(roof.program, leaves.program)
  assert.deepEqual(roof.radius, [1.55, 0.838])
  assert.deepEqual(fir.radius, [1.85, 0.56])
  assert.deepEqual(leaves.radius, [3.619, 1.339])
  assert.deepEqual(bough.radius, fir.radius)
  assert.notEqual(bough.program[0], fir.program[0])
  assert.match(bough.program[1], /attribute vec2 _tip/)
  assert.doesNotMatch(fir.program[1], /attribute vec2 _tip/)
})

test('the workshop uses solid oak until a cutaway crosses the deck', async () => {
  const { factory } = await import('../src/factory.ts')
  const { ChaseCamera } = await import('../src/camera.ts')
  const scene = new T.Scene()
  const update = factory(scene, m)
  const camera = new ChaseCamera(54, 1, 0.055, 295)
  const world = newWorld()
  const me = newElf(0)
  const material = (name: string) => {
    const obj = scene.getObjectByName(name)
    assert(obj instanceof T.Mesh && obj.material instanceof T.Material)
    return obj.material
  }
  const plane = m.wall.clone()
  const clipped = material('Deck')
  const roof = material('Eaves')
  const oak = material('TeamChest')
  assert.strictEqual(clipped.clippingPlanes?.[0], m.wall)
  assert.strictEqual(roof.clippingPlanes?.[0], m.wall)
  assert.equal(oak.clippingPlanes, null)
  try {
    for (const cutting of [false, true, false]) {
      if (cutting) m.wall.set(new V(0, 0, -1), me.z)
      else m.wall.copy(plane)
      update(world, 416, 1 / 60, camera, me)
      for (const name of ['Deck', 'ToolRack', 'MagicMill', 'MillDoor', 'Wheel', 'LongChute'])
        assert.strictEqual(material(name), cutting ? clipped : oak)
      assert.strictEqual(material('SleepingCabin'), oak)
      for (const name of ['TeamChest', 'Workbench', 'Wrapping', 'Snackbar'])
        assert.strictEqual(material(name), oak)
      assert.strictEqual(material('Eaves'), roof)
    }
  } finally {
    m.wall.copy(plane)
  }
})

test('the elf counters line up with the two live wrapping mats and the deck', async () => {
  const { factory } = await import('../src/factory.ts')
  const scene = new T.Scene()
  factory(scene, m)
  scene.updateMatrixWorld()
  assert(!m.meshes.has('Kitchen'))
  assert(snackbar.x > wrap.x && snackbar.x < deck.right)
  const height = (name: string, x: number, z: number) => {
    const mesh = scene.getObjectByName(name)!
    const ray = new T.Raycaster(new V(x, 2, z), new V(0, -1, 0))
    const hit = ray.intersectObject(mesh, false)[0]
    assert(hit, name + ' must be under the work point')
    return hit.point.y - deck.h
  }
  const surface = height('Wrapping', paperMat.x, paperMat.z)
  assert(Math.abs(surface - tableHeight) < 0.01)
  assert(Math.abs(height('RibbonSpools', bowMat.x, bowMat.z) - surface) < 0.01)
  assert(Math.abs(height('Workbench', bench.x + 0.23, bench.z + 0.25) - surface) < 0.01)
  assert(Math.abs(height('Snackbar', snackbar.x, snackbar.z + 0.46) - surface) < 0.03)
  assert(surface > 0.74 && surface < 0.86)
})

test('the snowball stack and the fir clear the outer sides of the outpost', async () => {
  const { factory } = await import('../src/factory.ts')
  const { yule } = await import('../src/yule.ts')
  const { snowballPile } = await import('../src/snowballs.ts')
  const scene = new T.Scene()
  factory(scene, m)
  yule(scene, m)
  const pile = snowballPile(scene)
  scene.updateMatrixWorld()
  const balls = pile.children.find((o) => o instanceof T.InstancedMesh)!
  const wall = new T.Box3().setFromObject(scene.getObjectByName('SleepingCabin')!)
  assert(new T.Box3().setFromObject(balls).max.x < wall.min.x)

  // The fir's bounding box includes the empty space between the branches.
  // Check each triangle against the end post in the fir's local coordinates.
  const fir = scene.getObjectByName('Yule')
  assert(fir instanceof T.Mesh)
  const { x, z, w, d, h } = porch.at(-1)!
  const post = new T.Box3(new V(x - w, 0, z - d), new V(x + w, h, z + d))
    .expandByScalar(0.03) // room for the wind to move the needles
    .applyMatrix4(fir.matrixWorld.clone().invert())
  const { attributes, index } = fir.geometry
  const face = new T.Triangle()
  for (let i = 0; i < index.count; i += 3) {
    face.setFromAttributeAndIndices(
      attributes.position,
      index.getX(i),
      index.getX(i + 1),
      index.getX(i + 2),
    )
    assert(!post.intersectsTriangle(face), 'branch inside workshop post')
  }
})

test('a full stack of presents leaves a walking path on both sides of the tree', (t) => {
  const scene = new T.Scene()
  const stock = goods(scene, m)
  const s = newWorld()
  const me = newElf(0)
  const fence = fences.find((f) => f.x > tree.x && f.z < tree.z)!
  // Only the printed gift tags need a canvas.
  Reflect.set(globalThis, 'document', {
    createElement: () => ({ getContext: () => ({ fillText() {} }) }),
  })
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'document')
  })

  // Each wrapping style can occupy any of the 45 visible slots.
  for (const wrap of Object.keys(papers) as Finish[]) {
    s.parked = Array.from({ length: 45 }, () => ({
      id: ++s.serial,
      kind: 'car',
      wrap,
      forDay: 5,
    }))
    // Tying changes the same serial's model, including when it is cached.
    for (const tied of [false, true]) {
      if (tied) for (const gift of s.parked) gift.bow = true
      m.shadows.begin(tree.x, tree.z)
      stock.begin()
      stock.update(s, me, s.now, 1 / 60, () => {})
      stock.finish()
      const key = 'car' + wrap + (tied ? '-bow' : '')
      const gifts = scene.getObjectsByProperty('name', key)
      assert.equal(gifts.length, 45)
      const bounds = new T.Box3()
      for (const gift of gifts) {
        assert.equal(!!gift.getObjectByName('GiftBow'), tied)
        assert.equal(!!gift.getObjectByName('GiftSash'), tied && wrap !== 'bag')
        bounds.expandByObject(gift, true)
      }
      assert(bounds.min.x - deck.right > 2 * tune.radius, key + ' beside the workshop')
      assert(fence.x - fence.w - bounds.max.x > 2 * tune.radius, key + ' beside the fence')
      assert(bounds.max.z + tune.radius < east.z, key + ' in front of the east gate')
    }
  }
})

test('ropes retain their anchors and use individual normal matrices under tension', async () => {
  const { cannonView } = await import('../src/cannon-view.ts')
  const scene = new T.Scene()
  const view = cannonView(scene, m, new T.PointLight())
  const slack = scene.getObjectByName('SlackRopes') as T.InstancedMesh
  const loops = scene.getObjectsByProperty('name', 'HempGrip')
  const s = newWorld()
  const c = newCannon()
  s.cannon = c
  const me = newElf(0)
  const eye = new V(0, 4, 6)
  assert.equal(loops.length, 6)
  for (const n of [0, 1, 3, 6, 0]) {
    c.grips = {}
    c.motion.pulls = {}
    for (let i = 0; i < n; i++) {
      const id = names[i]
      c.grips[id] = { slot: i, at: 50 }
      c.motion.pulls[id] = { x: 0.18, z: 0.22, vx: 0, vz: 0 }
    }
    view.update(s, me, 1000, 1 / 60, eye)
    assert.equal(slack.count, 6 - n)
    assert.equal(slack.visible, n !== 6)
    for (const [i, loop] of loops.entries()) {
      assert.equal(loop.layers.isEnabled(0), i < n)
      if (i < n) {
        const p = Object.assign(newElf(i), { id: names[i] })
        assert.equal(view.grip(s, p)?.loop, loop)
        assert(Math.abs(loop.matrix.elements[6]) > 0.01)
      } else {
        const actual = new T.Matrix4()
        slack.getMatrixAt(i - n, actual)
        loop.matrix.elements.forEach((x, k) => assert(Math.abs(x - actual.elements[k]) < 1e-6))
      }
    }
  }
})

test('missed taps nudge the blade and matched strokes reverse it with four mittens on the grips', async () => {
  const { sawView } = await import('../src/saw-view.ts')
  const scene = new T.Scene()
  const view = sawView(scene, m)
  const s = newWorld()
  const site = redwoods[0]
  s.now = 5000
  s.patches[site.id] = site.capacity
  const saw = newSaw(++s.serial, { x: site.x, z: site.z + 1.4, yaw: 0 })
  s.saws[saw.id] = saw
  saw.liftedAt = s.now - 500
  const crew = [newElf(0), newElf(1)]
  const rigs = crew.map((p) => {
    s.players[p.id] = p
    saw.grips[p.id] = { slot: sawSlots[p.i], at: saw.liftedAt! }
    return elf(scene, m, p.i)
  })
  seatLoad(s, saw)
  function frame(ms: number) {
    const now = s.now + ms
    m.shadows.begin(site.x, site.z)
    view.update(s, crew[0], now, 1 / 60)
    const shoulders = rigs.map((rig, i) => {
      const p = crew[i]
      const grip = view.grip(p)!
      assert(!grip.loop.children.some((child) => child instanceof T.Sprite && child.visible))
      rig.update(
        p,
        now,
        1 / 60,
        crew,
        null,
        null,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        0,
        undefined,
        undefined,
        null,
        grip,
      )
      for (const mitt of rig.root.getObjectsByProperty('name', 'Mitten')) {
        const palm = grip.loop.worldToLocal(mitt.localToWorld(new V(0, 0, -0.021)))
        assert(Math.abs(palm.y) < 0.15 && Math.hypot(palm.x, palm.z) < 0.085)
      }
      return rig.root.getObjectByName('Coat' + i)!.localToWorld(new V(0, 1.08, 0)).x
    })
    return { x: scene.getObjectByName('CrosscutSaw')!.position.x - site.x, shoulders }
  }
  let last = frame(0)
  assert.equal(last.x, 0)
  function expectNudge(side: number) {
    const distance = side * (frame(90).x - last.x)
    assert(distance > 0.02 && distance < 0.1)
    assert.equal(frame(320).x, last.x)
  }
  requestSaw(s, saw, crew[0], 'sawLeft', true)
  expectNudge(-1)
  s.now += 320
  requestSaw(s, saw, crew[1], 'sawRight', true)
  expectNudge(1)
  assert.equal(saw.stroke, null)
  assert.equal(s.timber[site.id], undefined)
  for (let n = 1; n <= 10; n++) {
    s.now += sawDelay
    const direction = n % 2 ? 'sawLeft' : 'sawRight'
    requestSaw(s, saw, crew[0], direction, true)
    assert.equal(frame(0).x, last.x)
    const start = frame(90).x
    s.now += 90
    requestSaw(s, saw, crew[1], direction, true)
    assert.equal(frame(0).x, start)
    const sign = n % 2 ? -1 : 1
    const mid = frame(250)
    const end = frame(520)
    assert(sign * end.x > 0.24 && sign * (mid.x - last.x) > 0 && sign * (end.x - mid.x) > 0)
    if (n > 1)
      for (const [i, x] of end.shoulders.entries()) assert(sign * (x - last.shoulders[i]) > 0.35)
    last = end
    if (n === 5) {
      // At the widest part of the trunk, an early reversal and a repeated
      // pull must both spring back without pushing the grip into the bark.
      s.now += 540
      for (const p of crew) requestSaw(s, saw, p, 'sawRight', true)
      expectNudge(1)
      s.now += 400
      for (const p of crew) requestSaw(s, saw, p, 'sawLeft', true)
      expectNudge(1)
      assert.equal(s.timber[site.id].strokes, n)
    }
  }
  assert(Math.abs(frame(1500).x) < 0.24)
})

test('the cannon borrows the attack light only during a flash and leaves Santa priority', async () => {
  const { assault } = await import('../src/coal.ts')
  const { cannonView } = await import('../src/cannon-view.ts')
  const scene = new T.Scene()
  const effects = assault(scene)
  const light = effects.spill
  const view = cannonView(scene, m, light)
  const s = newWorld()
  const c = newCannon()
  s.cannon = c
  const me = newElf(0)
  const camera = new T.PerspectiveCamera()
  s.now = 1000
  fireCannon(s, c, me.id)
  const draw = (t: number) => {
    effects.update(s, t, undefined, new V(), camera)
    view.update(s, me, t, 1 / 60, camera.position)
    return light.intensity
  }
  assert.equal(draw(990), 0)
  const peak = draw(1000)
  const at = light.position.clone()
  c.motion.x += 3
  const tail = draw(1140)
  assert(peak > tail && tail > 0)
  assert(light.position.equals(at))
  light.intensity = 4
  light.position.set(0, 7, 0)
  view.update(s, me, 1140, 1 / 60, camera.position)
  assert.equal(light.intensity, 4)
  assert(light.position.equals(new V(0, 7, 0)))
  assert.equal(draw(1360), 0)
  assert.equal(scene.children.filter((o) => o instanceof T.PointLight).length, 1)
})

test('the renderer can bind the padded normals directly without changing vertex count', () => {
  for (const [name, geo] of m.meshes) {
    const normal = geo.getAttribute('normal')
    assert(normal.normalized && normal.array instanceof Int16Array, name)
    assert.equal(normal.itemSize, 4, name)
    assert.equal(normal.count, geo.getAttribute('position').count, name)
    for (let i = 0; i < normal.count; i += 71) {
      const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))
      assert(Math.abs(1 - length) < 0.00004 || length === 0, name)
    }
  }
})

test('Every snow vertex, including both sides of a seam, finds the same nearest trail', () => {
  for (let cx = -63; cx <= 63; cx += 18)
    for (let cz = -99; cz <= 27; cz += 18) {
      const trails = tileTrails(cx, cz, 18)
      const tile = new T.PlaneGeometry(18, 18, 84, 84)
        .rotateX(-Math.PI / 2)
        .translate(cx, 0, cz)
      const p = tile.getAttribute('position')
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i)
        assert.equal(trailDistance(x, z, trails), trailDistance(x, z))
      }
    }
})

test('wooden plates follow the coat and replace the cape on every elf', () => {
  for (let i = 0; i < names.length; i++) {
    const rig = elf(new T.Scene(), m, i)
    const p = newElf(i)
    const armor = rig.root.getObjectByName('WoodArmor')!
    const cape = rig.garments[1].mesh
    for (const worn of [false, true, false]) {
      m.shadows.begin(p.x, p.z)
      p.armor = worn ? { id: 11, kind: 'armor' } : null
      rig.update(p, 3300, 1 / 60, [p])
      assert.equal(armor.visible, worn)
      assert.equal(cape.visible, !worn)
      assert.equal(rig.back, worn ? armor : cape)
      assert.equal(armor.parent, rig.coat.parent)
    }
  }
})

test('Equipped snowshoes follow both ankle pivots and reset removes them', () => {
  for (let i = 0; i < names.length; i++) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const shoes = rig.root.getObjectsByProperty('name', 'Snowshoe')
    assert.equal(shoes.length, 2)
    const frame = (shod: boolean) => {
      m.shadows.begin(p.x, p.z)
      p.footwear = shod ? { kind: 'shoes', id: 1 } : null
      rig.update(p, 3000, 1 / 60, [p])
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

test('ski bindings stay under the boots through a kick and poles stow when carrying an item', () => {
  const p = newElf(0)
  const plants: number[] = []
  const rig = elf(new T.Scene(), m, p.i, 'light', (_, side) => plants.push(side))
  const stamp = () => {}
  const skis = rig.root.getObjectsByProperty('name', 'Ski')
  const poles = rig.root.getObjectsByProperty('name', 'SkiPole')
  assert.equal(skis.length, 2)
  assert.equal(poles.length, 2)
  for (const name of ['Ski', 'SkiPole']) {
    const color = m.geometry(name).getAttribute('color')
    assert.equal(color.itemSize, m.geometry('Boot').getAttribute('color').itemSize)
    for (let i = 0; i < color.count; i++) assert.equal(color.getW(i), 1)
  }
  p.footwear = { kind: 'skis', id: 1 }
  Object.assign(p, { x: 0, z: 17, vz: -6, face: 0 })
  let maxHeel = 0
  for (let i = 0; i < 45; i++) {
    p.z -= 0.1
    m.shadows.begin(p.x, p.z)
    rig.update(p, 3000 + i * 1000 / 60, 1 / 60, [p], null, null, stamp)
    rig.root.updateMatrixWorld()
    for (const ski of skis) {
      const boot = ski.parent!
      assert(ski.visible && boot.name === 'Boot')
      const toe = new V(0, -0.1, -0.12)
      assert(ski.localToWorld(toe.clone()).distanceTo(boot.localToWorld(toe)) < 1e-5)
      const center = ski.getWorldPosition(new V())
      const axis = new V(0, 0, 1).transformDirection(ski.matrixWorld)
      const span = 0.68 / Math.hypot(axis.x, axis.z)
      const height = (d: number) => snowHeight(center.x + d * axis.x, center.z + d * axis.z)
      assert(Math.abs(2 * span * axis.y - (height(span) - height(-span))) < 0.001)
      maxHeel = Math.max(maxHeel, ski.rotation.x)
    }
    assert(poles.every((q) => q.visible))
  }
  assert(maxHeel > 0.22)
  assert.deepEqual(plants, [1, -1])
  p.skiGlide = true
  for (let i = 0; i < 40; i++) {
    p.z -= 0.2
    rig.update(p, 3800 + i * 1000 / 60, 1 / 60, [p], null, null, stamp)
  }
  assert.deepEqual(plants, [1, -1])
  p.hand = { kind: 'axe', id: 2 }
  rig.update(p, 4500, 1 / 60, [p])
  assert(skis.every((q) => q.visible) && poles.every((q) => !q.visible))
  rig.reset()
  assert([...skis, ...poles].every((q) => !q.visible))
})

test('the bear crown flies to each animated head, replaces its cap and resets on replay', () => {
  for (let i = 0; i < names.length; i++) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const cap = rig.garments[0].mesh
    const award = { x: p.x, z: p.z - 6, yaw: Math.PI, by: p.id, at: 3000 }
    function frame(age: number) {
      m.shadows.begin(p.x, p.z)
      rig.update(p, award.at + age, 1 / 60, [p])
      rig.wear(award, award.at + age)
      rig.root.updateMatrixWorld()
    }
    frame(0)
    const crown = rig.root.getObjectByName('ElfCrown') as T.Mesh
    assert(crown.visible && cap.visible)
    assert(crown.geometry === m.meshes.get('BearCrown'))
    assert(Math.abs(crown.getWorldPosition(new V()).z - award.z - 1.29) < 0.01)
    frame(crownFlight() / 2)
    assert(crown.getWorldPosition(new V()).y > 2.9)
    p.x += 3
    frame(crownFlight() + 180)
    assert(crown.visible && !cap.visible)
    const settled = crown.getWorldPosition(new V())
    assert(Math.abs(settled.x - p.x) < 0.16)
    assert.equal(rig.root.getObjectsByProperty('name', 'ElfCrown').length, 1)
    rig.reset()
    assert(!crown.visible && cap.visible)
  }
})

test('every elf switches hats at landing, shares the meshes and resets to the original cap', () => {
  for (let i = 0; i < names.length; i++) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const cap = rig.garments[0].mesh
    let previous = cap
    for (const [kind, name] of [
      ['wolfHat', 'WolfskinHat'],
      ['crowHat', 'FancyCrowHat'],
      [undefined, 'ElfCrown'],
      ['wolfHat', 'WolfskinHat'],
    ] as const) {
      const award = { kind, x: p.x, z: p.z - 1.6, yaw: 0, by: p.id, at: 3000 }
      rig.wear(award, award.at + crownFlight() / 2)
      assert.equal(rig.hat, previous)
      assert(previous.visible)
      rig.wear(award, award.at + crownFlight() + 180)
      assert(!previous.visible && !cap.visible)
      assert(rig.hat.visible)
      assert.equal(rig.hat.name, name)
      assert.equal(rig.root.getObjectsByProperty('name', name).length, 1)
      if (kind) {
        const geometry = rig.hat.geometry
        assert.equal(geometry, m.meshes.get('Trophy-' + kind))
        assert.equal(geometry.attributes.color.count, geometry.attributes.position.count)
        geometry.computeBoundingBox()
        const size = geometry.boundingBox!.getSize(new V())
        assert(size.x > 0.55 && size.x < 1.35)
        assert(size.y > 0.4 && size.y < 1.35)
      }
      previous = rig.hat
    }
    rig.reset()
    assert.equal(rig.hat, cap)
    assert(cap.visible && !previous.visible)
  }
})

test('wolf fur follows the head into the hand and the crafted hat onto the elf', () => {
  const scene = new T.Scene()
  const props = goods(scene, m)
  const p = newElf(0)
  const rig = elf(scene, m, 0)
  const s = newWorld()
  const spot = { x: 1, z: 9 }
  const head = { kind: 'wolfHead', id: ++s.serial } as const
  function fur(root: T.Object3D) {
    const layers = root.getObjectsByProperty('name', 'WolfskinFur')
    assert.equal(layers.length, 1)
    const mesh = layers[0]
    assert(mesh instanceof T.Mesh && mesh.geometry instanceof T.InstancedBufferGeometry)
    assert(mesh.receiveShadow && !mesh.castShadow && mesh.material.alphaToCoverage)
    return mesh
  }
  s.dropped.push({ ...spot, item: head, from: spot, at: 0 })
  props.floorItems(s, 1000, p)
  const original = fur(scene)
  props.inHand(head, rig.load)
  assert.equal(fur(rig.load), original)
  s.dropped[0].item = { kind: 'wolfHat', id: head.id }
  props.floorItems(s, 1100, p)
  const loose = fur(scene)
  assert.notEqual(loose.geometry, original.geometry)
  assert(!rig.load.getObjectByName('WolfskinFur'))

  const award = { ...spot, by: p.id, at: 1200, yaw: 0, kind: 'wolfHat' as const }
  rig.wear(award, award.at + crownFlight() / 2)
  scene.updateMatrixWorld()
  const worn = fur(rig.root)
  const flight = worn.matrixWorld.clone()
  assert.equal(worn.geometry, loose.geometry)
  assert.equal(worn.material, loose.material)
  rig.wear(award, award.at + crownFlight() + 200)
  scene.updateMatrixWorld()
  assert(!flight.equals(worn.matrixWorld))
  assert(worn.matrixWorld.equals(rig.hat.matrixWorld))

  const camera = new T.PerspectiveCamera()
  const countAt = (distance: number) => {
    camera.position.setFromMatrixPosition(worn.matrixWorld).z += distance
    camera.updateMatrixWorld()
    worn.onBeforeRender({} as T.WebGLRenderer, scene, camera, worn.geometry, worn.material, rig.root)
    return worn.geometry.instanceCount
  }
  const full = countAt(2)
  const far = countAt(12)
  assert(full > far && far > 0)
  assert.equal(countAt(16), 0)
  assert.equal(countAt(2), full)
  const view = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  try {
    m.low = true
    assert(!worn.intersectsFrustum(view))
  } finally {
    m.low = false
  }
  assert(worn.intersectsFrustum(view))
})

test('picking up another trophy in midair cancels the first flight', () => {
  const p = newElf(0)
  const rig = elf(new T.Scene(), m, 0)
  const cap = rig.hat
  const start = { x: p.x, z: p.z - 1.6, yaw: 0, by: p.id, at: 3000 }
  const next = { ...start, kind: 'crowHat' as const, at: start.at + 250 }
  rig.wear({ ...start, kind: 'wolfHat' }, next.at)
  const wolf = rig.root.getObjectByName('WolfskinHat')!
  assert(wolf.visible && cap.visible)
  rig.wear(next, next.at + 20)
  assert(!wolf.visible && cap.visible)
  rig.wear(next, next.at + crownFlight())
  assert.equal(rig.hat.name, 'FancyCrowHat')
  assert(!wolf.visible && !cap.visible && rig.hat.visible)
  rig.reset()
  assert.equal(rig.hat, cap)
  assert(cap.visible && !wolf.visible)
})

test('the same ten beds follow seat colours, occupancy, the valley clock and the dream', () => {
  const loft = cabin(m)
  const s = newWorld()
  const a = newElf(0, 'a'),
    b = newElf(1, 'b'),
    c = newElf(8, 'c')
  Object.assign(s, { players: { c, a, b }, phase: 'working', round: 1, deadline: 360000 })
  a.profile = { ...defaults[0], color: 1, face: 2 }
  b.profile = defaults[1]
  b.sleepRound = 1
  const parts = (name: string) =>
    loft.scene.getObjectsByProperty('geometry', m.geometry(name)) as T.Mesh<
      T.BufferGeometry,
      T.ShaderMaterial
    >[]
  const camera = new T.PerspectiveCamera()
  loft.enter(1, camera, s, 1000)
  const pegs = parts('Stocking').map((p) => p.material.uniforms)
  assert.equal(pegs.length, 10)
  assert.equal(pegs[0].cloth.value.getHex(), pegs[1].cloth.value.getHex())
  assert.notEqual(pegs[0].cloth.value.getHex(), pegs[2].cloth.value.getHex())
  assert.equal(pegs[2].cloth.value.getHex(), pegs[7].cloth.value.getHex())
  assert.equal(pegs[8].assigned.value, 1)
  assert.equal(pegs[9].assigned.value, 0)
  assert.equal(parts('DayQuilt').length, 9)
  assert.equal(parts('DreamQuilt')[0].material.uniforms.cloth, pegs[1].cloth)
  assert.equal(pegs[0].night.value, 0)
  loft.enter(2, camera, s, s.deadline - duskDuration(s.days, s))
  assert(pegs[0].night.value > 0 && pegs[0].night.value < 1)
  s.weather = 'snow'
  loft.enter(3, camera, s, s.deadline - 100)
  assert.equal(pegs[0].night.value, 1)
  assert.equal(pegs[0].snow.value, 1)
  assert.equal(pegs[0].ambient.value, 1)
  c.connected = false
  loft.update(4, s, 16 / 9)
  assert(pegs[0].ambient.value < 0.2)
  assert.equal(pegs[8].assigned.value, 0)
  assert.equal(parts('DreamQuilt').length, 2)
  assert.equal(parts('DayQuilt').length, 8)
  // Neither a custom head nor a baked head inherits the mattress stretch.
  for (const cap of parts('DreamCap')) {
    const scale = cap.getWorldScale(new V())
    assert(Math.abs(Math.abs(scale.x) - scale.y) < 1e-6)
    assert(Math.abs(scale.y - scale.z) < 1e-6)
  }
})

test('breathing lifts the quilt over the chest while the pillow and head stay still', () => {
  const loft = cabin(m)
  const s = newWorld()
  s.players.a = newElf(0, 'a')
  loft.update(1, s, 16 / 9)
  const quilt = loft.scene.getObjectByProperty('geometry', m.geometry('DreamQuilt')) as T.Mesh<
    T.BufferGeometry,
    T.ShaderMaterial
  >
  const { position, _surface } = quilt.geometry.attributes
  let chest = 0
  for (let i = 0; i < position.count; i++) {
    const weight = _surface.getW(i)
    const z = position.getZ(i)
    if (z < 0.4 || position.getY(i) < 0.75 || z > 2.15) assert.equal(weight, 0)
    if (z > 0.6 && z < 1.03 && weight > 0.9) chest++
  }
  assert(chest > 0)
  const head = loft.scene.getObjectByProperty('geometry', m.geometry('DreamHead0'))!
  const pose = head.getWorldPosition(new V())
  const lift = quilt.material.uniforms.lift
  assert(lift.value > 0)
  loft.update(3, s, 16 / 9)
  assert(lift.value < 0)
  assert.deepEqual(head.getWorldPosition(new V()), pose)
})

test('the shelf sits over the chest and stays below the tall dream planning panel', () => {
  const loft = cabin(m)
  const s = newWorld()
  const view = new T.PerspectiveCamera()
  loft.enter(0, view, s, 0)
  const shelf = loft.scene.getObjectByProperty('geometry', m.geometry('DreamShelf'))!
  const trunk = new T.Box3().setFromObject(loft.scene.getObjectByName('TeamChest')!)
  const ledge = new T.Box3().setFromObject(shelf)
  assert(ledge.min.x > trunk.min.x && ledge.max.x < trunk.max.x)
  assert(ledge.min.y > trunk.max.y)
  for (const aspect of [4 / 3, 16 / 9, 21 / 9, 32 / 9]) {
    loft.update(1, s, aspect)
    let visible = false
    loft.scene.traverseVisible((obj) => {
      if (obj === shelf) visible = true
    })
    assert(visible)
    assert(new T.Box3().setFromObject(shelf).equals(ledge))
    // With two recipe recommendations #planning fills the top half.
    const screen = ledge
      .clone()
      .applyMatrix4(
        new T.Matrix4().multiplyMatrices(
          loft.camera.projectionMatrix,
          loft.camera.matrixWorldInverse,
        ),
      )
    assert(screen.max.y < 0 && screen.max.x > -1)
  }
})

test('all six dream branches and their outer ribs land inside the leaded glass', () => {
  const loft = cabin(m)
  const s = newWorld()
  const gable = loft.scene.getObjectByProperty('geometry', m.geometry('DreamGable'))!.parent!
  const glass = new T.Plane(new V(0, 0, 1), -gableZ)
  const ray = new T.Raycaster()
  for (const [w, h] of [
    [1920, 810],
    [1280, 720],
    [1024, 768],
    [820, 1050],
    [640, 360],
    [390, 844],
  ]) {
    const small = w <= 690
    loft.update(1.5, s, w / h, small)
    // #branches in night.css and the outer vertices of the 800px filigree SVG.
    const span = small
      ? Math.min(w * 0.89, h * 0.62)
      : w / h <= 1.4
        ? w * 0.55
        : Math.min(w * 0.495, h * 0.87)
    for (let arm = 0; arm < 6; arm++) {
      for (const [x, y] of [
        [0, 324],
        [-118, 287],
        [118, 287],
      ]) {
        const tip = new T.Vector2(x, y).rotateAround(new T.Vector2(), (arm * Math.PI) / 3)
        tip.multiplyScalar(span / 400)
        tip.set(tip.x / w, tip.y / h + (small ? 0.26 : -0.038))
        ray.setFromCamera(tip, loft.camera)
        const p = gable.worldToLocal(ray.ray.intersectPlane(glass, new V())!)
        assert(
          Math.abs(p.x) < 2.11 && p.y > 0.43 && p.y < 4.63 - 0.617 * Math.abs(p.x),
          `${w}×${h} arm ${arm} outside the pane at ${p.x}, ${p.y}`,
        )
      }
    }
  }
})

test('each sleeper wears either the nightcap or their own crown, including after a replay', () => {
  const loft = cabin(m)
  const world = newWorld()
  // Reverse insertion order to check that the beds still follow seat order.
  world.players = { blue: newElf(1, 'blue'), red: newElf(0, 'red') }
  const caps = loft.scene.getObjectsByProperty('geometry', m.geometry('DreamCap'))
  assert.equal(caps.length, 10)
  for (const owners of [[], ['red'], ['blue'], ['red', 'blue'], []]) {
    world.crowns = {}
    for (const by of owners)
      world.crowns[world.players[by].i] = { by, at: 1200, x: 1, z: 2, yaw: 0 }
    loft.update(1.5, world, 16 / 9)
    assert.deepEqual(caps.map((cap) => cap.parent!.parent!.visible), caps.map((_, i) => i < 2))
    for (const [side, id] of ['red', 'blue'].entries()) {
      const cap = caps[side]
      const crown = cap.parent!.getObjectByName('ElfCrown')
      assert.equal(cap.visible, !owners.includes(id))
      assert.equal(!!crown?.visible, owners.includes(id))
      if (crown?.visible) {
        const pos = cap.parent!.worldToLocal(crown.getWorldPosition(new V()))
        assert(Math.abs(pos.x) < 0.08 && pos.y > 1.5 && pos.y < 1.6)
      }
    }
  }
})

test('an early snowball hit still lets the throwing hand finish its sweep', () => {
  const p = newElf(0)
  p.fireAt = 3000
  const release = p.fireAt + snowballWindup
  const close = elf(new T.Scene(), m, 0)
  const far = elf(new T.Scene(), m, 0)
  const frame = (rig: typeof close, age: number, inFlight: boolean) => {
    m.shadows.begin(p.x, p.z)
    rig.update(
      p,
      release + age,
      1 / 60,
      [p],
      age < 0 ? { kind: 'snowball', id: 42 } : null,
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      inFlight ? release : undefined,
    )
    return rig.root.getObjectsByProperty('name', 'Mitten')[1].position.clone()
  }
  for (const age of [-snowballWindup, -36, 0, 50, 90, 148, 230, 310]) {
    const hand = frame(close, age, age < 50)
    assert(hand.distanceTo(frame(far, age, true)) < 0.001, 'follow-through at ' + age)
    if (age === 90) assert(hand.z < -0.45)
  }
})

test('slipping kicks up both boots, then the elf plants the snowshoes to stand', () => {
  const { x, z } = icePatches[0]
  const p = { ...newElf(0), x, z, face: 0, yaw: 0, vz: -5 }
  const rig = elf(new T.Scene(), m, 0, 'original')
  const shoes = rig.root.getObjectsByProperty('name', 'Snowshoe')
  const bounds = (name: string) => new T.Box3().setFromObject(rig.root.getObjectByName(name)!, true)
  p.footwear = { kind: 'shoes', id: 1 }
  const stamp = () => assert.fail('a seated elf cannot stamp a footprint')
  const at = 8000
  function frame(age: number) {
    p.z -= 0.06
    m.shadows.begin(p.x, p.z)
    rig.update(p, at + age, 1 / 60, [p], null, null, stamp)
    rig.root.updateMatrixWorld()
  }
  frame(-1)
  const standing = bounds('Head0').max.y
  p.slip = { at }
  frame(160)
  for (const shoe of shoes) assert(new T.Box3().setFromObject(shoe, true).min.y > 0.15)
  frame(ice.fallTime)
  assert(bounds('Head0').max.y < standing - 0.5)
  assert(Math.abs(bounds('Coat0').min.y) < 0.035)
  assert(bounds('Cape0').min.y > -0.04)
  p.slip = { at, riseAt: at + ice.fallTime }
  for (let age = 0; age < ice.riseTime; age += 16) {
    frame(ice.fallTime + age)
    for (const shoe of shoes) assert(Math.abs(new T.Box3().setFromObject(shoe, true).min.y) < 0.04)
  }
  p.slip = null
  frame(ice.fallTime + ice.riseTime)
  assert(Math.abs(bounds('Head0').max.y - standing) < 0.05)
})

test('the defeat pose keeps a freezing elf at the waterline', () => {
  const p = { ...newElf(0), x: pond.x, z: pond.z, hitAt: 8000, hp: 0 }
  const hole = { x: p.x, z: p.z, at: p.hitAt, openedAt: p.hitAt, victim: p.id }
  const rig = elf(new T.Scene(), m, p.i)
  function depth(age: number, defeatAge?: number) {
    rig.update(
      p,
      p.hitAt + age,
      1 / 60,
      [p],
      null,
      null,
      undefined,
      undefined,
      defeatAge,
      undefined,
      undefined,
      false,
      0,
      undefined,
      undefined,
      hole,
    )
    return pond.h - rig.root.position.y
  }
  assert.equal(depth(0), 0)
  assert(depth(275) > 1.1)
  for (const seconds of [0, 1, 3]) {
    const submerged = depth(ice.plungeTime + seconds * 1000, seconds)
    assert(submerged > 0.85 && submerged < 1)
  }
})

test('Boot landings stamp snow before and after stepping over a log', () => {
  const speed = 5
  const p = { ...newElf(0), x: 0, z: 16, face: 0, yaw: 0, vz: -speed }
  const rig = elf(new T.Scene(), m, p.i)
  const prints: number[] = []
  const stamp = (x: number) => prints.push(Math.sign(x))
  const framesPerStep = 12
  const dt = stepLength(speed) / speed / framesPerStep
  let now = 3000
  function walk(steps: number, logLift = 0) {
    for (let i = 0; i < steps * framesPerStep; i++) {
      now += dt * 1000
      p.z += p.vz * dt
      m.shadows.begin(p.x, p.z)
      rig.update(
        p,
        now,
        dt,
        [p],
        null,
        null,
        stamp,
        undefined,
        undefined,
        undefined,
        undefined,
        false,
        logLift,
      )
    }
  }
  walk(2.25)
  assert.deepEqual(prints, [1, -1])
  walk(1, 0.5)
  assert.equal(prints.length, 2)
  walk(2)
  assert.deepEqual(prints, [1, -1, -1, 1])
})

test('the packed horse tail tapers to a single tip', () => {
  const weights = m.geometry('HorseTail').getAttribute('_surface')
  let tips = 0
  for (let i = 0; i < weights.count; i++) {
    const code = Math.round(weights.getW(i) * 255)
    assert(code >= 130 && code <= 190)
    if (code === 190) tips++
  }
  assert.equal(tips, 1)
})

function horseRig(slot: HorseSlot = 'horse') {
  const scene = new T.Scene()
  const rig = horseView(
    scene,
    m,
    () => {},
    () => {},
    slot,
  )
  const casters = prepareDraws(scene, () => {})
  const part = (name: string) => rig.root.getObjectByName(name) as Model
  const hair = part('HorseHair')
  const tail = part('HorseTail')
  const renderer = {
    getContext: () => ({ getContextAttributes: () => ({ antialias: true }) }),
  } as unknown as T.WebGLRenderer
  const uniforms = (material: T.Material) => {
    const { vertexShader, fragmentShader } = T.ShaderLib.lambert
    const shader = {
      vertexShader,
      fragmentShader,
      uniforms: {},
    } as T.WebGLProgramParametersWithUniforms
    material.onBeforeCompile(shader, renderer)
    return shader.uniforms
  }
  return { rig, part, hair, tail, uniforms, casters, coat: uniforms(hair.material) }
}

test('the dark bay has charcoal feathering on the original sculpt, preserving tack and blaze', () => {
  const chestnut = horseRig()
  const bay = horseRig('secondHorse')
  for (const name of ['HorseBell', 'HorseHoof'])
    assert.strictEqual(bay.part(name).geometry, m.geometry(name))
  const parts = ['Body', 'Head', 'Ear', 'Neck', 'Tail', 'Haunch', 'Shoulder', 'Sock', 'Hair']
  for (const part of parts) {
    const name = 'Horse' + part
    const original = chestnut.part(name).geometry
    const copy = bay.part(name).geometry
    const strands = part === 'Hair'
    if (!strands) assert.strictEqual(original, m.geometry(name))
    assert.strictEqual(copy.index, original.index)
    assert.strictEqual(copy.attributes.position, original.attributes.position)
    const attribute = strands ? 'root' : '_surface'
    const section = original.getAttribute(attribute)
    assert.strictEqual(copy.getAttribute(attribute), section)
    const color = original.getAttribute('color')
    const dark = copy.getAttribute('color')
    let changed = 0
    let feathers = 0
    for (let i = 0; i < color.count; i++) {
      const w = section.getW(i)
      const code = strands ? (w % 1) * 256 || 1 : Math.round(w * 255)
      assert.equal(dark.getW(i), color.getW(i))
      if (code >= 194) {
        feathers++
        assert(dark.getX(i) < 0.07 && dark.getY(i) < 0.06 && dark.getZ(i) < 0.08)
      }
      const head = strands ? Math.floor(w) === 2 : part === 'Head'
      if (!code || (head && code === 1 && color.getY(i) > 0.17)) {
        assert.equal(dark.getX(i), color.getX(i))
        assert.equal(dark.getY(i), color.getY(i))
        assert.equal(dark.getZ(i), color.getZ(i))
      } else {
        changed++
        assert(dark.getX(i) < color.getX(i) * (code === 1 ? 0.4 : 0.15))
      }
    }
    assert(changed > 0)
    if (part === 'Sock' || strands) assert(feathers > 1000)
  }
})

test('the pair keeps independent gaits and harnesses when switching detail or retiring a horse', () => {
  const a = horseRig()
  const b = horseRig('secondHorse')
  const camera = new T.PerspectiveCamera()
  camera.position.set(0, 2, 12)
  const s = newWorld()
  s.phase = 'working'
  s.day = 4
  s.horse = newHorse(1000)
  s.secondHorse = newHorse(1000)
  Object.assign(s.horse.motion, { x: -2, z: 8, yaw: 0, mode: 'graze' })
  Object.assign(s.secondHorse.motion, { x: 2, z: 8, yaw: 0, mode: 'ride', vz: -gallop })
  const frame = () => {
    m.shadows.begin(0, 8)
    for (const [mount, x] of [
      [a, -2],
      [b, 2],
    ] as const) {
      const sled = new T.Group()
      sled.position.set(x, 0, 11.8)
      mount.rig.update(s, 2000, 1 / 60, camera, sled)
      if (!mount.rig.root.visible) continue
      assert.equal(mount.rig.root.position.x, x)
      const rail = mount.part('Sled harness').children[2]
      const hitch = sled.localToWorld(new V(-0.55, 0.62, -1.045))
      assert(rail.getWorldPosition(new V()).distanceTo(hitch) < 1e-5)
    }
  }
  frame()
  assert.equal(a.coat.hairMotion.value.y, 1)
  assert.equal(b.coat.hairMotion.value.x, 1)
  assert.equal(b.coat.hairMotion.value.y, 0)
  assert.notStrictEqual(a.coat.joint.value[0], b.coat.joint.value[0])
  const original = a.tail.geometry.index!
  try {
    m.low = true
    a.tail.geometry.setIndex(original.clone())
    frame()
    assert.strictEqual(b.tail.geometry.index, a.tail.geometry.index)
    assert(!a.hair.visible && !b.hair.visible)
  } finally {
    a.tail.geometry.setIndex(original)
    m.low = false
  }
  frame()
  assert.strictEqual(b.tail.geometry.index, original)
  assert(a.hair.visible && b.hair.visible)
  delete s.secondHorse
  frame()
  assert(a.rig.root.visible && !b.rig.root.visible)
})

test('one horse coat follows every joint and shares the motion of the locks and shadow', () => {
  const { rig, part, hair, tail, uniforms, casters, coat } = horseRig()
  assert.equal(rig.root.getObjectsByProperty('name', 'HorseHair').length, 1)
  assert(hair.geometry instanceof T.InstancedBufferGeometry)
  assert(hair.receiveShadow && !hair.castShadow)
  const depth = tail.customDepthMaterial!
  const samples = casters.children.filter((o) => o instanceof T.Mesh && o.material === depth)
  assert.equal(samples.length, 1)
  assert.equal(depth.alphaTest, 0)
  for (const lock of [tail, part('HorseHead'), part('HorseNeck')]) {
    assert.strictEqual(lock.material, tail.material)
    assert.strictEqual(lock.customDepthMaterial, depth)
  }
  for (const material of [tail.material, depth]) {
    const u = uniforms(material)
    assert.strictEqual(u.hairMotion, coat.hairMotion)
    assert.strictEqual(u.hairFade, coat.hairFade)
    assert.strictEqual(u.breeze, m.breeze)
  }
  const roots = hair.geometry.getAttribute('root')
  const joints = new Set<number>()
  let brush = 0
  for (let i = 0; i < roots.count; i++) {
    const id = roots.getW(i)
    const joint = Math.floor(id)
    assert(coat.joint.value[joint] instanceof T.Matrix4)
    joints.add(joint)
    if (coat.joint.value[joint] !== tail.matrixWorld) continue
    const t = (id - joint) * 256
    assert(t >= 130 && t <= 190)
    brush++
  }
  assert.equal(joints.size, 14)
  assert(brush > 0 && roots.count < 20000)
})

test('the horse streams its mane at a gallop and settles it before switching to plain shading', () => {
  const { rig, part, hair, tail, coat } = horseRig()
  const depth = tail.customDepthMaterial
  const camera = new T.PerspectiveCamera()
  const s = newWorld()
  const h = (s.horse = newHorse(1000))
  s.phase = 'working'
  Object.assign(h.motion, { x: 0, z: 8, yaw: 0 })
  const frame = (distance: number) => {
    camera.position.set(0, 1.44, 8 + distance)
    m.shadows.begin(0, 8)
    rig.update(s, 2000, 1 / 60, camera)
  }
  frame(3)
  assert(hair.visible)
  assert.equal(coat.hairMotion.value.y, 1)
  Object.assign(h.motion, { mode: 'ride', vz: -gallop })
  s.round++
  frame(9)
  assert.equal(coat.hairMotion.value.x, 1)
  assert.equal(coat.hairMotion.value.y, 0)
  assert.equal(coat.hairFade.value, 1)
  frame(13)
  assert(coat.hairFade.value > 0 && coat.hairFade.value < 1)
  frame(14.99)
  assert(coat.hairFade.value < 0.001)
  frame(16)
  assert(!hair.visible)
  assert.strictEqual(tail.material, m.finished)
  assert.strictEqual(tail.customDepthMaterial, part('HorseBody').customDepthMaterial)
  m.low = true
  try {
    frame(3)
    assert(!hair.visible)
    assert.strictEqual(tail.material, m.finished)
  } finally {
    m.low = false
  }
  frame(3)
  assert(hair.visible)
  assert.strictEqual(tail.customDepthMaterial, depth)
  assert.equal(coat.hairFade.value, 1)
})

test('hidden tow ropes wait for the first camera that needs their latest shape', () => {
  const body = new T.Group()
  const sled = new T.Group()
  const hitch = traces(body, m)
  const harness = body.getObjectByName('Sled harness')!
  const ropes = harness.children.filter(
    (o): o is T.Mesh => o instanceof T.Mesh && o.geometry.type === 'BufferGeometry',
  )
  assert.equal(ropes.length, 2)
  const normals = ropes.map((rope) => rope.geometry.getAttribute('normal'))
  assert(normals.every(Boolean), 'compile the same lit ropes even before the first bend')
  const eye = new T.PerspectiveCamera(60, 1.6, 0.1, 30)
  eye.position.set(0, 2, 8)
  eye.lookAt(0, 0, 0)
  eye.updateMatrixWorld()
  const view = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
  )
  let version = 0
  const vertex = new V()
  for (const [frame, x] of [70, 0, -70, -70, 0].entries()) {
    const visible = x === 0
    body.position.x = x
    sled.position.set(x + frame * 0.32, 0.3, 3.4)
    sled.rotation.y = 0.24 * frame
    hitch(sled, 1200 + frame * 40, 12)
    body.updateMatrixWorld()
    if (visible) version++
    for (const rope of ropes) {
      const pos = rope.geometry.attributes.position as T.BufferAttribute
      assert.equal(rope.intersectsFrustum(view), visible)
      assert.equal(rope.intersectsFrustum(view), visible)
      assert.equal(pos.version, version)
      assert.equal(rope.geometry.getAttribute('normal'), normals[ropes.indexOf(rope)])
      if (!visible) continue
      const bounds = rope.geometry.boundingSphere!
      for (let i = 0; i < pos.count; i++)
        assert(bounds.containsPoint(vertex.fromBufferAttribute(pos, i)))
    }
  }
  hitch(undefined, 1500, 0)
  assert.equal(harness.visible, false)
})

test('a downhill pusher plants both boots without footsteps, then walks again on the flat', () => {
  const scene = new T.Scene()
  const rig = elf(scene, m, 0)
  const boots = rig.root.getObjectsByProperty('name', 'Boot')
  assert.equal(boots.length, 2)
  const props = goods(scene, m)
  const s = newWorld()
  s.phase = 'working'
  const p = newElf(0)
  const sled: Sled = {
    id: ++s.serial,
    x: 12,
    z: -79,
    yaw: Math.PI,
    vx: 0,
    vz: 11,
    gliding: true,
    riders: [],
    pusher: p.id,
    cargo: [],
  }
  s.sleds.push(sled)
  Object.assign(p, { sled: sled.id, pushing: true, vz: sled.vz })
  let prints = 0
  function frame(i: number) {
    const now = 3000 + (i * 1000) / 60
    sled.z += sled.vz / 60
    m.shadows.begin(sled.x, sled.z)
    props.begin()
    props.update(s, p, now, 1 / 60, () => {})
    rig.update(p, now, 1 / 60, [p], null, null, () => prints++, props.runner(sled.id))
    props.finish()
    scene.updateMatrixWorld()
  }
  for (let i = 0; i < 60; i++) {
    frame(i)
    if (i < 25) continue
    for (const boot of boots) {
      assert(Math.abs(Math.abs(boot.position.z) - 0.14) < 0.001)
      assert(boot.rotation.x < -0.05)
    }
  }
  assert.equal(prints, 0)
  Object.assign(sled, { x: 0, z: 9, vz: 6, gliding: false })
  // Settle the model after relocating the fixture to the workshop yard.
  props.runner(sled.id)!.position.set(0, 0, 9)
  p.vz = 6
  for (let i = 60; i < 120; i++) frame(i)
  assert(prints >= 4 && prints <= 7)
})

test('icicles share the hanging mesh and shader in hand, on the snow and on a sled', () => {
  const scene = new T.Scene()
  const props = goods(scene, m)
  const load = new T.Group()
  const s = newWorld()
  const p = newElf(0)
  const bundle: Bundle = { id: ++s.serial, kind: 'bundle', items: [] }
  const shards = (root: T.Object3D) => {
    const ice = root.getObjectsByProperty('name', 'Icicle')
    assert.equal(ice.length, bundle.items.length)
    for (const piece of ice) {
      assert(piece instanceof T.Mesh)
      assert.strictEqual(piece.geometry, m.geometry('Icicle'))
      assert.strictEqual(piece.material, m.icicle)
    }
    return ice
  }
  for (let i = 1; i <= 4; i++) {
    bundle.items.push('ice')
    props.inHand(bundle, load)
    for (const piece of shards(load)) {
      const bounds = new T.Box3().setFromObject(piece, true)
      assert(bounds.min.z < -0.4 && bounds.max.z > 0, 'tip extends past the mittens')
    }
  }
  const held = new T.Box3().setFromObject(load, true)
  const spot = { x: 1, z: 12 }
  s.dropped.push({ ...spot, item: bundle, from: spot, at: 0 })
  props.floorItems(s, 1000, p)
  scene.updateMatrixWorld()
  const onSnow = new T.Box3()
  for (const shard of shards(scene)) onSnow.expandByObject(shard, true)
  assert(Math.abs(onSnow.min.y - snowHeight(spot.x, spot.z)) < 0.025)
  s.dropped = []
  const sled: Sled = {
    ...spot,
    id: ++s.serial,
    yaw: 0,
    vx: 0,
    vz: 0,
    riders: [],
    pusher: '',
    cargo: [bundle],
  }
  s.sleds.push(sled)
  s.phase = 'working'
  props.update(s, p, 1000, 1 / 60, () => {})
  scene.updateMatrixWorld()
  assert.equal(load.children.length, 0)
  for (const piece of shards(props.runner(sled.id)!)) {
    const size = new T.Box3().setFromObject(piece, true).getSize(new V())
    assert(size.x < 0.332 && size.y < 0.206 && size.z < 0.32, 'fits one cargo cell')
  }
  sled.cargo = []
  props.inHand(bundle, load)
  load.updateMatrixWorld()
  shards(load)
  assert(new T.Box3().setFromObject(load, true).equals(held))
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
  p.footwear = { kind: 'shoes', id: ++s.serial }
  Object.assign(p, { sled: sled.id, pushing: true, vz: -4 })
  const frame = (now: number) => {
    m.shadows.begin(sled.x, sled.z)
    props.begin()
    props.update(s, p, now, 1 / 60, () => {})
    const root = props.runner(sled.id)!
    rig.update(p, now, 1 / 60, [p], null, null, undefined, root)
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
  assert(
    size.y > 0.56 && size.y < 0.71 && Math.abs(bounds.min.y - bed.position.y - 0.365) < 0.02,
  )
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

test('kicks keep the wand in hand, lift both mittens and return the boots to the floor', () => {
  const scene = new T.Scene()
  const rig = elf(scene, m, 0)
  const p = Object.assign(newElf(0), { x: mill.x, z: mill.z + 2 })
  p.hand = { kind: 'wand', id: 1 }
  const boots = rig.root.getObjectsByProperty('name', 'Boot')
  const [left, right] = rig.root.getObjectsByProperty('name', 'Mitten')
  const limbs = ['Thigh', 'Shin', 'Sleeve', 'Forearm'].flatMap((name) =>
    rig.root.getObjectsByProperty('name', name),
  )
  function frame(age: number, active = true) {
    const now = 6000 + dancePeriod + age
    p.activity = { kind: 'wand', at: now, started: 6000, item: 1, job: 3 }
    m.shadows.begin(p.x, p.z)
    rig.update(
      p,
      now,
      1 / 60,
      [p],
      p.hand,
      null,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false,
      0,
      undefined,
      undefined,
      null,
      undefined,
      undefined,
      undefined,
      active,
    )
  }
  let high = 0,
    wide = 0,
    hands = 0
  const peaks = [0, 0]
  for (let i = -36; i <= (dancePeriod * 60) / 1000; i++) {
    frame((i * 1000) / 60)
    if (i < 0) continue
    assert(right.position.distanceTo(rig.load.position) < 1e-5)
    assert(rig.load.position.y > 1.2)
    assert(limbs.every((segment) => segment.scale.y < 1.1))
    const [a, b] = boots.map((boot) => boot.position.y)
    peaks[0] = Math.max(peaks[0], a)
    peaks[1] = Math.max(peaks[1], b)
    high = Math.max(high, Math.min(a, b))
    wide = Math.max(wide, boots[1].position.x - boots[0].position.x)
    hands = Math.max(hands, Math.min(left.position.y, right.position.y))
    if (Math.max(a, b) > 0.4) assert(Math.min(a, b) < 0.13)
  }
  assert(peaks.every((y) => y > 0.75))
  assert(high > 0.23 && hands > 1.6 && wide > 0.51)
  for (let i = 1; i <= 30; i++) frame(dancePeriod + (i * 1000) / 60, false)
  assert(boots.every((boot) => boot.position.y < 0.12))
  assert(rig.load.position.y < 1)

  // The same high beat shortens near the cabinet. Skis stay flat.
  p.z = mill.z + 1.06
  const beat = dancePeriod / 8
  for (let i = 0; i <= 30; i++) frame(2 * dancePeriod + 0.5 * beat - ((30 - i) * 1000) / 60)
  assert(boots[0].position.y > 0.29 && boots[0].position.y < 0.35)
  p.z = mill.z + 2
  p.footwear = { kind: 'skis', id: 2 }
  for (let n = 1; n <= 4; n++) {
    frame(2 * dancePeriod + (0.5 + n) * beat)
    assert(boots.every((boot) => Math.abs(boot.position.y - 0.135) < 1e-5))
  }
})

function millView() {
  const s = newWorld()
  s.phase = 'working'
  s.deadline = 100000
  s.owned.push('mechanical', 'electronic')
  Object.assign(s.stock, { wood: 10, berry: 1, cone: 1, stick: 6, ore: 8, wisp: 2 })
  const base = m.make('MagicMill', new T.Scene())
  const update = millTank(base, m, m.painted)
  const frame = (dt = 1 / 60) => update(s, s.now, dt, 1)
  const tank = base.getObjectByName('AuroraTank')
  assert(tank instanceof T.Mesh && tank.material instanceof T.ShaderMaterial)
  return { s, frame, base, uniforms: tank.material.uniforms }
}

test('The tank reuses each toy, fades it in and drops it inside the brass rim before opening', () => {
  const { s, frame, base, uniforms } = millView()
  const toy = base.getObjectByName('AuroraToy')
  assert(toy instanceof T.Mesh && !toy.castShadow)
  const pivot = toy.parent!
  const tank = base.getObjectByName('AuroraTank')!
  assert.equal(pivot.parent, tank)
  const behind = base.getObjectByName('AuroraBackdrop')
  assert(tank instanceof T.Mesh && behind instanceof T.Mesh)
  assert.equal(behind.geometry, tank.geometry)
  assert.equal(behind.material.uniforms, uniforms)
  assert.equal(behind.material.side, T.BackSide)
  assert(!behind.material.transparent)
  const door = base.getObjectByName('MillDoor')!
  const advance = (ms: number) => {
    s.now += ms
    frame(ms / 1000)
    base.updateMatrixWorld()
  }
  frame()
  assert(!pivot.visible && !behind.visible)
  for (const [kind, model] of Object.entries({
    car: 'Roadster',
    train: 'Train',
    bird: 'Bird',
    robot: 'Robot',
    console: 'Console',
    walkieTalkie: 'WalkieTalkie',
  })) {
    assert.equal(queue(s, kind), undefined)
    const { finish } = s.mill.running!
    frame()
    assert.equal(toy.geometry, m.geometry(model))
    assert.equal(uniforms.preview.value, 0)
    advance(300)
    assert(uniforms.preview.value > 0 && uniforms.preview.value < 1)
    const angle = pivot.rotation.y
    advance(600)
    assert.equal(uniforms.preview.value, 1)
    assert(behind.visible)
    assert(pivot.visible && pivot.rotation.y > angle && pivot.rotation.y - angle < 1)
    // Check the widest possible turn, including the car's wheels.
    const size = toy.geometry.boundingBox!.getSize(new V())
    assert(Math.hypot(size.x, size.z) * pivot.scale.x < 2 * 0.79, kind)
    const box = new T.Box3().setFromObject(toy, true)
    assert(box.min.y > 1.595 && box.max.y < 2.91, kind)
    const opens = finish - emergenceMs - doorSwingMs
    advance(opens - 150 - s.now)
    assert(pivot.visible && pivot.position.y < -0.3)
    assert.equal(Math.abs(door.rotation.y), 0)
    advance(150)
    assert(!pivot.visible && !behind.visible)
    assert.equal(uniforms.preview.value, 0)
    advance(50)
    assert(Math.abs(door.rotation.y) > 0 && !pivot.visible)
    s.now = finish
    finishJobs(s, finish)
    s.mill.output.shift()
    frame()
  }
})

test('Extending the deadline mid-drop cannot pull a toy back up through the mill', () => {
  const { s, frame, base, uniforms } = millView()
  const pivot = base.getObjectByName('AuroraToy')!.parent!
  queue(s, 'console')
  queue(s, 'robot')
  const job = s.mill.running!
  frame()
  s.now = job.finish - emergenceMs - doorSwingMs - 160
  frame(1)
  const y = pivot.position.y
  job.finish += 375
  s.now += 50
  frame(0.05)
  assert(pivot.position.y < y)
  s.now += 200
  frame(0.2)
  assert(!pivot.visible)
  s.now = job.finish - emergenceMs
  takeToy(s, newElf(0))
  frame()
  assert(pivot.visible && uniforms.preview.value === 0)
  assert.equal(base.getObjectByName('AuroraToy')!.parent, pivot)
  s.phase = 'tally'
  frame()
  assert(!pivot.visible)
})

test('Both doors clear every toy and close after pickup or automatic delivery', () => {
  const { s, frame, base } = millView()
  const scene = new T.Scene()
  scene.add(base)
  base.position.set(mill.x, deck.h, mill.z)
  const props = goods(scene, m)
  const elf = newElf(0)
  const doors = base.getObjectsByProperty('name', 'MillDoor')
  assert.equal(doors.length, 2)
  const [left, right] = doors
  const at = (now: number) => {
    s.now = now
    frame()
    props.begin()
    props.update(s, elf, now, 1 / 60, () => {})
    props.finish()
    assert.equal(right.rotation.y, -left.rotation.y)
    return right.rotation.y
  }
  for (const kind of ['car', 'train', 'bird', 'robot', 'console', 'walkieTalkie']) {
    assert.equal(queue(s, kind), undefined)
    const { finish } = s.mill.running!
    const start = finish - emergenceMs
    at(start - doorSwingMs - 900)
    const image = base.getObjectByName('AuroraToy')!
    const forming = image.getWorldScale(new V())
    assert(Math.abs(forming.x - (kind === 'walkieTalkie' ? 0.78 : 0.93)) < 1e-6, kind)
    assert.equal(at(start - doorSwingMs), 0)
    const halfway = at(start - doorSwingMs / 2)
    assert(halfway > 0 && halfway < Math.PI / 2)
    for (const f of [0, 0.25, 0.5, 0.75, 0.99]) {
      assert.equal(at(start + f * emergenceMs), Math.PI / 2)
      const emerging = scene.getObjectByName(kind)!
      if (f === 0) assert(emerging.getWorldScale(new V()).distanceTo(forming) < 1e-6, kind)
      const toy = new T.Box3().setFromObject(emerging, true)
      for (const door of doors)
        assert(!toy.intersectsBox(new T.Box3().setFromObject(door, true)), kind)
      if (toy.min.z < mill.z - 0.485) assert(toy.max.y < deck.h + 1.293, kind)
    }
    s.now = finish
    finishJobs(s, finish)
    assert.equal(at(finish), Math.PI / 2)
    assert.equal(at(finish + doorSwingMs), 0)
    s.mill.output.shift()
  }
  queue(s, 'car', 2)
  assert.equal(at(s.mill.running!.finish - emergenceMs), Math.PI / 2)
  takeToy(s, elf)
  assert(s.mill.running && elf.hand?.kind === 'car')
  assert.equal(at(s.now), Math.PI / 2)
  assert.equal(at(s.now + doorSwingMs), 0)
})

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
    walkieTalkie: 3,
  })) {
    assert.equal(queue(s, kind), undefined)
    const job = s.mill.running
    assert(job, kind + ' should be running')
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

test('The aurora spins while idle and making toys, with three times the speed on Swift mill', () => {
  assert(!m.meshes.has('Furnace'))
  const { s, frame, base, uniforms } = millView()
  const light = base.children.find((child) => child instanceof T.PointLight)
  assert(light instanceof T.PointLight)
  assert.equal(light.position.y, base.getObjectByName('AuroraTank')!.position.y)
  function turns() {
    const initial = uniforms.spin.value
    for (let i = 0; i < 12; i++) frame()
    const tau = 2 * Math.PI
    return ((uniforms.spin.value - initial + tau) % tau) / tau
  }
  const idle = turns()
  assert(idle > 0.14 && idle < 0.2)
  const blue = light.color.clone()
  s.owned.push('swiftMill')
  assert(Math.abs(turns() - 3 * idle) < 1e-6)
  s.owned.pop()
  assert.equal(queue(s, 'car'), undefined)
  const working = turns()
  assert(working > 0.2 && working < 0.3)
  assert(!light.color.equals(blue))
  s.owned.push('swiftMill')
  assert(Math.abs(turns() - 3 * working) < 1e-6)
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
  assert(!base.getObjectByName('Booster')!.visible)
  s.owned.push('swiftMill')
  frame()
  assert(base.getObjectByName('Booster')!.visible)
  assert(!('swift' in uniforms), 'Swift Mill changes the clock, without a shader overlay')
  assert.equal(uniforms.recipe.value, 2)
  assert(uniforms.t.value - time > time)
  for (const [i, w] of wheels.entries())
    assert(Math.abs(w.rotation.z) > 2 * Math.abs(angles[i]))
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

test('plain portrait coats reuse the limb shader while outdoor frosted coats stay separate', () => {
  const plain = new Models()
  assert.equal(
    winterWool(plain).wool.customProgramCacheKey(),
    plain.painted.customProgramCacheKey(),
  )
  const yard = plain.forValley()
  yard.paint = new T.DataTexture(new Uint8Array(4), 1, 1)
  const a = winterWool(yard)
  const b = winterWool(yard)
  assert.notEqual(a.wool.customProgramCacheKey(), yard.wool.customProgramCacheKey())
  assert.equal(a.wool.customProgramCacheKey(), b.wool.customProgramCacheKey())
  assert.notEqual(a.frost, b.frost)
})

test('Elf heads keep smooth shading and shadows through the local frost pass', () => {
  for (const i of names.keys()) {
    const rig = elf(new T.Scene(), m, i)
    const head = rig.face!.head
    const mark = visibility(m, rig)
    assert.equal(head.material, m.smooth)
    assert(head.castShadow && head.receiveShadow)
    mark(true)
    assert(head.material.stencilWrite)
    assert.equal(head.material.onBeforeCompile, m.smooth.onBeforeCompile)
    mark(false)
    assert.equal(head.material, m.smooth)
  }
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
  for (const name of ['SleepingCabin', 'Yule', 'Eaves', 'Deck', 'Garland', 'MagicMill']) {
    const parent = m.make(name, scene)
    assert(parent.receiveShadow && !parent.castShadow)
    assert(eye.layers.test(parent.layers))
    const [caster] = parent.children
    assert(caster instanceof T.Mesh && caster.castShadow)
    assert(!eye.layers.test(caster.layers))
    assert(sun.layers.test(caster.layers))
    assert.equal(
      caster.geometry.getAttribute('position'),
      parent.geometry.getAttribute('position'),
    )
    assert.equal(caster.geometry.getAttribute('normal'), parent.geometry.getAttribute('normal'))
    if (name === 'Yule') {
      assert.equal(caster.geometry.getAttribute('uv'), parent.geometry.getAttribute('uv'))
      assert(caster.customDepthMaterial instanceof T.MeshDepthMaterial)
    }
    const faces = caster.geometry.getIndex().count / 3
    const total = parent.geometry.getIndex()!.count / 3
    // The windowless walls are mostly broad panels kept by the shadow bake.
    // Cap their actual cost independently of how much trim is on the deck.
    const limit = name === 'Deck' ? 10_100 : total * (name === 'MagicMill' ? 0.55 : 0.5)
    assert(faces > 0 && faces < total && faces < limit, name)
    parent.visible = false
    scene.traverseVisible((node) => assert.notEqual(node, caster))
  }
  const boot = m.make('Boot', scene)
  assert(boot.castShadow && eye.layers.test(boot.layers) && sun.layers.test(boot.layers))
})

test('instanced boots follow the planted feet and return to the local stencil during a fight', () => {
  const scene = new T.Scene()
  const players = [newElf(0), newElf(1)]
  const crew = players.map((p) => elf(scene, m, p.i))
  const mark = visibility(m, crew[0])
  const collect = crewLimbs(scene, m, crew)
  players[0].footwear = { kind: 'shoes', id: 1 }
  players[1].footwear = { kind: 'skis', id: 2 }
  for (const p of players) crew[p.i].update(p, 3012, 1 / 60, players)
  const boot = scene.getObjectByName('CrewBoot') as T.InstancedMesh
  const shoes = scene.getObjectByName('CrewSnowshoe') as T.InstancedMesh
  const local = crew[0].root.getObjectByName('Boot') as T.Mesh<T.BufferGeometry, T.Material>
  const matrix = new T.Matrix4()
  scene.updateMatrixWorld()
  collect()
  assert.equal(boot.count, 4)
  assert.equal(shoes.count, 2)
  assert.equal((scene.getObjectByName('CrewSki') as T.InstancedMesh).count, 2)
  assert.equal((scene.getObjectByName('CrewSkiPole') as T.InstancedMesh).count, 2)
  assert(!local.layers.isEnabled(0))
  boot.getMatrixAt(0, matrix)
  assert.deepEqual(matrix.elements, local.matrixWorld.elements.map(Math.fround))
  const mitts = crew[0].root.getObjectsByProperty('name', 'Mitten')
  for (const [i, side] of ['Left', 'Right'].entries()) {
    const mitt = scene.getObjectByName('Crew' + side + 'Mitten') as T.InstancedMesh
    assert.equal(mitt.count, 2)
    assert.equal(mitt.instanceMatrix.count, crew.length)
    assert.deepEqual(mitt.instanceMatrix.updateRanges, [])
    mitt.getMatrixAt(0, matrix)
    assert(matrix.determinant() > 0)
    matrix.premultiply(mitt.matrixWorld)
    assert.equal(Math.sign(matrix.determinant()), i ? 1 : -1)
    for (const [j, x] of matrix.elements.entries())
      assert(Math.abs(x - mitts[i].matrixWorld.elements[j]) < 1e-5)
  }
  mark(true)
  collect()
  assert(local.layers.isEnabled(0) && local.material.stencilWrite)
  assert(mitts.every((part) => part.layers.isEnabled(0)))
  assert.equal((scene.getObjectByName('CrewLeftMitten') as T.InstancedMesh).count, 1)
  assert.equal(boot.count, 2)
  assert(!shoes.visible)
  mark(false)
  crew[1].reset()
  collect()
  assert(!local.layers.isEnabled(0))
  assert.equal(boot.count, 2)
  assert(shoes.visible)
})

test('cutting away a delivery bough keeps each shoot and its snow together', () => {
  const g = m.geometry('Yule')
  const uv = g.getAttribute('uv')
  const tip = g.getAttribute('_tip')
  const faces = g.getIndex()!
  assert.equal(uv.count, tip.count)
  const anchors = new Map<string, number>()
  for (let i = 0; i < faces.count; i += 3) {
    const first = faces.getX(i)
    const x = tip.getX(first),
      z = tip.getY(first)
    for (const k of [1, 2]) {
      const p = faces.getX(i + k)
      assert.equal(tip.getX(p), x)
      assert.equal(tip.getY(p), z)
    }
    const r = 10 * Math.hypot(x - 0.5, z - 0.5)
    if (r < 0.1) {
      assert.equal(uv.getX(first), 0)
      continue
    }
    assert(r > 0.9 && r < 3.7)
    const name = x + ',' + z
    const mask = uv.getX(first) > 0 ? 1 : 2
    anchors.set(name, (anchors.get(name) ?? 0) | mask)
  }
  // The 77 boughs each have five supporting fingers plus hanging tips.
  // Every solid, snow-bearing finger also carries textured needles.
  const fingers = Array.from(anchors.values()).filter((v) => v & 2)
  assert.equal(fingers.length, 77 * 5)
  assert(fingers.every((v) => v === 3))
})

test('tree lighting follows the actual string and both nearest visible sources', async () => {
  const { garland } = await import('../src/tree-wire.ts')
  const bulbs = garland().bulbs
  assert.equal(bulbs.length, 195)
  const branches = m.geometry('Yule')
  const pos = branches.getAttribute('position')
  const lights = branches.getAttribute('_bulbs')
  assert(lights.normalized && lights.array instanceof Uint8Array)
  assert.equal(lights.count, pos.count)
  assert.equal(lights.itemSize, 4)
  const seen = new Set<number>()
  const vertex = new T.Vector3()
  let lit = 0,
    two = 0
  for (let i = 0; i < pos.count; i++) {
    vertex.fromBufferAttribute(pos, i)
    const first = Math.round(lights.getX(i) * 255)
    const second = Math.round(lights.getZ(i) * 255)
    assert(lights.getY(i) >= lights.getW(i))
    if (first) lit++
    if (second) {
      assert.notEqual(first, second)
      two++
    }
    for (const [id, strength] of [
      [first, lights.getY(i)],
      [second, lights.getW(i)],
    ]) {
      if (!id) {
        assert.equal(strength, 0)
        continue
      }
      assert(strength > 0 && id <= bulbs.length)
      assert(vertex.distanceTo(bulbs[id - 1]) <= 1.201)
      seen.add(id)
    }
  }
  assert.equal(seen.size, bulbs.length)
  assert(lit > 6000 && lit < pos.count * 0.2)
  assert(two > lit * 0.5)
})
test('the tree lights use one bulb draw and retain delivery and siege states', async () => {
  const { yule } = await import('../src/yule.ts')
  const { garland } = await import('../src/tree-wire.ts')
  const n = garland().bulbs.length
  const scene = new T.Scene()
  const update = yule(scene, m)
  const root = scene.children[0]
  const glints = root.children.find((o) => o instanceof T.Points)
  assert(glints instanceof T.Points)
  const bulbs = root.children.filter((o) => o instanceof T.InstancedMesh)
  assert.equal(bulbs.length, 1)
  assert.equal((bulbs[0] as T.InstancedMesh).count, n)
  const camera = new T.PerspectiveCamera()
  for (const ratio of [0, 0.25, 0.78, 1, 0]) {
    update(camera, ratio === 1, ratio, 10000, false)
    assert.equal(glints.geometry.drawRange.count, Math.round((0.158 + 0.842 * ratio) * n))
    assert.equal(glints.material.color.getHex(), 0xff901c)
  }
  update(camera, false, 0, 10000, true)
  assert.equal(glints.geometry.drawRange.count, n)
  assert.equal(glints.material.color.getHex(), 0xff3818)
})
test('cabin smoke and sparks share one static batch and follow the cabin cutaway', async () => {
  const { cabinSmoke } = await import('../src/chimneys.ts')
  const scene = new T.Scene()
  const draw = cabinSmoke(scene, m.daylight)
  assert.equal(scene.children.length, 1)
  const plume = scene.children[0]
  assert(plume instanceof T.Mesh && plume.geometry instanceof T.InstancedBufferGeometry)
  const positions = plume.geometry.getAttribute('position')
  assert(positions instanceof T.BufferAttribute)
  const version = positions.version
  assert.equal(plume.geometry.instanceCount, 24)
  draw(3, 0, true)
  const uniforms = plume.material.uniforms
  assert.equal(plume.visible, true)
  assert.equal(uniforms.gust.value, 0)
  assert.strictEqual(uniforms.daylight, m.daylight)
  draw(5, 0.47, true)
  assert.equal(uniforms.gust.value, 0.47)
  draw(7, 1, false)
  assert.equal(plume.visible, false)
  assert.equal(uniforms.gust.value, 1)
  assert.equal(uniforms.time.value, 7)
  assert.equal(positions.version, version)
  draw(10, 0, true)
  assert.equal(plume.visible, true)
})

test('the candy cane hooks round the grip and leads with its pointed end', () => {
  const scene = new T.Scene()
  const p = newElf(0)
  const rig = elf(scene, m, p.i)
  p.hand = { id: 42, kind: 'cane' }
  goods(scene, m).inHand(p.hand, rig.load)
  const cane = rig.load.getObjectByName('KitCane')!
  assert(cane instanceof T.Mesh)
  const vertices = cane.geometry.getAttribute('position')
  const points = Array.from({ length: vertices.count }, (_, i) =>
    new V().fromBufferAttribute(vertices, i),
  )
  const point = points.reduce((a, b) => (a.y > b.y ? a : b))
  assert(point.distanceTo(new V(0, 1.04, 0)) < 0.001)
  assert(points.some((v) => v.z < -0.28 && v.y < -0.12), 'crook curves below the mitten')
  assert(points.filter((v) => v.y > 1).every((v) => Math.hypot(v.x, v.z) < 0.021))

  const reach = (now: number) => {
    rig.update(p, now, 1 / 60, [p])
    rig.root.updateMatrixWorld()
    const end = rig.root.worldToLocal(cane.localToWorld(point.clone()))
    return rig.load.position.z - end.z
  }
  assert(reach(5000) > 0.55, 'tip faces forward at rest')
  p.guardAt = 5500
  p.guardItem = 42
  assert(reach(5630) > 0.7, 'tip stays forward during guard')
  p.fireAt = 7000
  p.melee = windup(p, 'cane', p.fireAt, p.yaw)
  assert(reach(p.fireAt + swings.cane.contact) > 0.8, 'tip leads the attack')
})

test('each food fits in the mitten and the correct mesh finishes the last bite', () => {
  const scene = new T.Scene()
  const rig = elf(scene, m, 0)
  const p = newElf(0)
  const bite = rig.load.getObjectByName('BerryPop')!
  assert(bite instanceof T.Mesh)
  for (const [index, [name, timer, ms]] of (
    [
      ['BerryPop', 'swiftUntil', 30_000],
      ['IceCream', 'quickUntil', 30_000],
      ['Hotdog', 'jumpUntil', 60_000],
      ['Bearrito', 'strongUntil', 60_000],
      ['HandJam', 'jamAt', 0],
      ['WispCocktail', 'cocktailUntil', 60_000],
    ] as const
  ).entries()) {
    const mesh = m.geometry(name)
    mesh.computeBoundingBox()
    assert(mesh.boundingBox!.min.y < 0 && mesh.boundingBox!.max.y > 0.65)
    const at = 5000 + index * 900
    p[timer] = at + ms
    rig.update(p, at + 140, 1 / 60, [p], null, null)
    assert(bite.visible)
    assert.equal(bite.geometry, mesh)
    assert(rig.load.position.y > 1)
    rig.update(p, at + 330, 1 / 60, [p], null, null)
    assert(!bite.visible)
  }
})

test('Hand Jam drips below the mitten, spreads on landing and returns to shape on pickup', () => {
  const scene = new T.Scene()
  const props = goods(scene, m)
  const load = new T.Group()
  const p = newElf(0)
  Object.assign(p, entry)
  const s = newWorld()
  const item = { id: ++s.serial, kind: 'handJam' as const }
  props.inHand(item, load)
  const glob = load.getObjectByName('HandJam')!
  assert(glob instanceof T.Mesh)
  assert.equal(glob.material, m.jam)
  const held = new T.Box3().setFromObject(glob, true)
  assert(held.min.y < -0.1 && held.max.y > 0.55)
  assert(held.getSize(new V()).x > 0.65)
  s.dropped.push({ ...entry, item, from: entry, at: 100 })
  props.floorItems(s, 2000, p)
  scene.updateMatrixWorld()
  const spread = new T.Box3().setFromObject(glob, true)
  assert(spread.getSize(new V()).x > 1.5 * held.getSize(new V()).x)
  assert(spread.getSize(new V()).y < held.getSize(new V()).y)
  assert(spread.min.y < 0 && spread.max.y > 0)
  props.inHand(item, load)
  load.updateMatrixWorld()
  assert(new T.Box3().setFromObject(glob, true).equals(held))
})

test('carried gear leaves the elf facing out on the steps until the player aims', () => {
  const rig = elf(new T.Scene(), m, 0)
  const p = newElf(0)
  Object.assign(p, doorstep, { useAt: 4000, useCue: 'door', face: Math.PI, aim: Math.PI })
  function settle(yaw: number) {
    p.yaw = yaw
    for (let frame = 0; frame < 30; frame++) {
      m.shadows.begin(p.x, p.z)
      rig.update(p, 5000 + frame * 16, 1 / 60, [p])
    }
    return -rig.root.rotation.y
  }
  for (const kind of ['bow', 'shotgun', 'snowball', 'barricade'] as const) {
    p.hand = { kind, id: 1 }
    assert(Math.cos(settle(0)) < -0.99, kind)
    assert(Math.sin(settle(Math.PI / 2)) > 0.99, kind)
  }
  p.hand = { kind: 'bow', id: 1 }
  p.drawing = { at: 5000, item: p.hand.id }
  assert(Math.cos(settle(0)) > 0.99)
})

test('every elf and held item grow 50% in the cabin and return to yard size on exit', () => {
  for (const i of names.keys()) {
    const p = newElf(i)
    const rig = elf(new T.Scene(), m, i)
    const coat = rig.root.getObjectByName('Coat' + i)!
    const snack = m.make('Hotdog', rig.load)
    for (const [spot, size] of [
      [doorstep, 1],
      [entry, 1.5],
      [doorstep, 1],
    ] as const) {
      Object.assign(p, spot)
      m.shadows.begin(p.x, p.z)
      rig.update(p, 5000, 1 / 60, [p], { kind: 'hotdog', id: 1 })
      rig.root.updateMatrixWorld()
      assert.equal(rig.root.position.x, p.x)
      assert.equal(rig.root.position.z, p.z)
      for (const mesh of [coat, snack]) {
        assert(mesh.getWorldScale(new V()).distanceTo(new V(size, size, size)) < 1e-6)
      }
    }
  }
})

test('Low reduces the shipped meshes without crossing live suit joints and restores High', async () => {
  const { visitor } = await import('../src/visitor.ts')
  const { lowGraphics } = await import('../src/low-graphics.ts')
  const { solidFirst } = await import('../src/scenery-lod.ts')
  const scene = new T.Scene()
  const mist = new T.FogExp2(0xddeeff)
  scene.fog = mist
  const models = new Models()
  models.meshes = new Map(m.meshes)
  const late = models.geometry('DreamLoft')
  const fullRoom = late.index!
  models.meshes.delete('DreamLoft')
  models.sun.castShadow = true
  visitor(scene, models)
  const suit = scene.getObjectByName('YuleSuit') as T.Mesh
  const original = suit.geometry.index!
  const panel = suit.geometry.getAttribute('panel')
  const indices = new Map(Array.from(models.meshes, ([k, g]) => [k, g.index]))
  const firs = ['FlagFir', 'Yule', 'BlueSpruce', 'MarkedPine', 'ArchSprays'].map((name) => {
    const source = models.geometry(name)
    const geometry = ['FlagFir', 'Yule', 'BlueSpruce'].includes(name) ? solidFirst(source) : source
    if (geometry !== source) {
      const mesh = new T.Mesh(geometry)
      mesh.name = name === 'BlueSpruce' ? 'ConeSpruce' : name
      scene.add(mesh)
    }
    return { name, geometry, full: geometry.index! }
  })
  const renderer = { shadowMap: { enabled: true } } as T.WebGLRenderer
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.055, 295)
  models.needles.anisotropy = 2
  const mode = await lowGraphics(renderer, scene, camera, models, {
    maps: {
      layer: snowLayer(),
      tracks: new T.Texture(),
      shade: new T.Texture(),
      frost: new T.CanvasTexture(canvas as unknown as HTMLCanvasElement),
    },
    setLow() {},
  })
  try {
    mode.select(true)
    models.meshes.set('DreamLoft', late)
    mode.includeNewModels()
    const reducedRoom = late.index!
    assert(reducedRoom.count < fullRoom.count)
    mode.includeNewModels()
    assert.strictEqual(late.index, reducedRoom)
    assert(!renderer.shadowMap.enabled && !models.sun.castShadow)
    assert(camera.far < 60)
    assert.strictEqual(scene.fog!.color, mist.color)
    assert.strictEqual(models.geometry('BlueSpruce').index, indices.get('BlueSpruce'))
    for (const support of ['BirchPair', 'IceLedge', 'FlagFir'])
      assert.strictEqual(models.geometry(support).index, indices.get(support))
    for (const { name, geometry, full } of firs) {
      const low = geometry.index!
      const uv = geometry.getAttribute('uv')
      assert(low.count < full.count / 2, name)
      const start = low.array.findIndex((id) => uv.getX(id) > 0)
      assert(start > full.count * 0.05, name + ' keeps its trunk and snow')
      assert.equal((low.count - start) % 6, 0, name)
      for (let i = start; i < low.count; i += 6) {
        const card = low.array.subarray(i, i + 6)
        assert.equal(new Set(card).size, 4, name + ' keeps whole needle cards')
        assert(
          card.every((id) => uv.getX(id) > 0),
          name,
        )
      }
    }
    assert.equal(models.needles.anisotropy, 2)
    assert(models.geometry('Eaves').index!.count < indices.get('Eaves')!.count / 5)
    // The dream close-up exposes any gaps above the window. Both flames
    // are drawn separately and need solid wax directly underneath them.
    const material = new T.MeshBasicMaterial({ side: T.DoubleSide })
    const solid = (name: string, x: number, y: number, z: number) => {
      const mesh = new T.Mesh(models.geometry(name), material)
      const ray = new T.Raycaster(new V(x, y, z + 0.2), new V(0, 0, -1), 0, 0.21)
      assert(ray.intersectObject(mesh).length, `${name} gap at ${x}, ${y}`)
    }
    for (let i = -20; i <= 20; i++) {
      const x = i / 10
      solid('DreamGable', x, 5 - 0.617 * Math.abs(x), gableZ)
    }
    solid('DreamGable', 0, 3.75, gableZ + 0.091)
    solid('DreamShelf', 0.55, 0.27, 0.358)
    solid('DreamLoft', 1.701, 0.98, gableZ + 0.727)
    const reduced = suit.geometry.index!
    assert(reduced.count > 0 && reduced.count < original.count / 3)
    const joints = new Set<number>()
    for (let i = 0; i < reduced.count; i += 3) {
      const joint = panel.getX(reduced.getX(i))
      assert.equal(panel.getX(reduced.getX(i + 1)), joint)
      assert.equal(panel.getX(reduced.getX(i + 2)), joint)
      joints.add(joint)
    }
    assert.equal(joints.size, 9)
    mode.select(false)
    mode.select(true)
    assert.strictEqual(suit.geometry.index, reduced)
  } finally {
    mode.select(false)
  }
  assert(renderer.shadowMap.enabled && models.sun.castShadow)
  assert.equal(camera.far, 295)
  assert.strictEqual(scene.fog, mist)
  assert.strictEqual(late.index, fullRoom)
  assert.strictEqual(suit.geometry.index, original)
  for (const { geometry, full } of firs) assert.strictEqual(geometry.index, full)
  for (const [key, index] of indices) assert.strictEqual(models.geometry(key).index, index)
})
