import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { grovePivot } from '../src/tree-wind.ts'
import { target, toolSite } from '../src/game/interaction.ts'
import {
  alongBole,
  boleRadius,
  cutHeight,
  redwoodStrokes,
  fell,
  ringsPerStick,
  timberSites,
  trunkSize,
  logLength,
  timberLead,
} from '../src/game/timber.ts'
import { forward } from '../src/game/geometry.ts'
import {
  birchTrees,
  forest,
  patches,
  redwoods,
  smallTrees,
  stands,
} from '../src/game/yard.ts'
import { snowDepth } from '../src/game/snowpack.ts'
import { elevation } from '../src/game/terrain.ts'
import { tune } from '../src/game/rules.ts'
import { sceneryTravel, solidFirst, spruceNear } from '../src/scenery-lod.ts'
import { Trial } from './simulation.ts'

// Use the shipped shapes and the actual resource renderer. Only the
// glow texture on nearby materials needs a canvas outside a browser.
async function grove() {
  const canvas = {
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }
  Reflect.set(globalThis, 'document', { createElement: () => canvas })
  try {
    const { Models } = await import('../src/models.ts')
    const { resources } = await import('../src/trails.ts')
    const models = new Models()
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    for (const file of ['landmarks', 'grove']) {
      const bytes = await readFile(new URL('../public/models/' + file + '.glb', import.meta.url))
      const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
      models.register(scene)
    }
    const scene = new T.Scene()
    return { models, scene, render: resources(scene, models) }
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}
const { models, scene, render } = await grove()

test('every icicle meets the shipped branch or rock and vanishes as its stock is picked', () => {
  const t = new Trial()
  const up = new T.Raycaster(new T.Vector3(), new T.Vector3(0, 1, 0), 0, 0.2)
  for (const site of patches.filter((p) => p.item === 'ice')) {
    const batch = models.icicleClusters.get(site.id)!
    assert.equal(batch.children.length, site.capacity)
    const support = new T.Mesh(
      models.geometry(site.trunk ? 'BirchPair' : 'IceLedge'),
      models.painted,
    )
    if (site.trunk) {
      const { x, z, id } = site.trunk
      const { width, angle } = stands.get(id)!
      support.position.set(x, elevation(x, z), z)
      support.rotation.y = angle
      support.scale.setScalar(width)
      support.updateMatrixWorld()
    } else support.matrixWorld.copy(batch.matrixWorld)
    for (const shard of batch.children) {
      const root = shard.getWorldPosition(up.ray.origin)
      root.y -= 0.1
      const surface = up.intersectObject(support)[0]
      assert(surface && surface.distance < 0.1, site.id)
      if (site.trunk) {
        const { a, b, c } = surface.face!
        const points = support.geometry.getAttribute('position')
        for (const vertex of [a, b, c])
          assert(points.getY(vertex) <= grovePivot, site.id + ' attached to a moving fork')
      }
      assert(new T.Box3().setFromObject(shard).min.y < surface.point.y - 0.15)
    }
    const p = t.by('a', site, 1.7, 0)
    t.s.patches[site.id] = 1
    render(t.s, p, t.s.now)
    assert.deepEqual(
      batch.children.filter((o) => o.visible),
      [batch.children[0]],
    )
    t.s.patches[site.id] = 0
    render(t.s, p, t.s.now)
    assert(!batch.visible)
  }
})

test('both split birch stems rest partly in a drift as their logs shorten', async () => {
  const { forestModels } = await import('../src/timber-view.ts')
  const site = birchTrees[3]
  const notch = { notch: 1.42, at: 0 }
  const fall = fell(site, notch, 4, 1000)
  const pose = { ...fall.rest }
  const view = forestModels(models)(site)
  const stems = view.group.getObjectsByProperty('name', 'TimberBole')
  assert.equal(stems.length, 2)
  function sample(cover: number, left: number) {
    models.powder.value = cover
    view.update({ ...notch, fall }, left, fall.end, 8)
    view.group.updateMatrixWorld(true)
    const mid = logLength(left * ringsPerStick) / 2
    return stems.map((stem) => {
      const { x, y, z } = new T.Vector3(0, mid, 0).applyMatrix4(stem.matrixWorld)
      if (cover) {
        const surface = elevation(x, z) + snowDepth(x, z, cover)
        assert(Math.abs(y - surface) < boleRadius(mid) * stem.scale.x)
      }
      return [x, y, z]
    })
  }
  try {
    const clear = sample(0, 3)
    for (const cover of [0.9, 1])
      for (const left of [3, 2, 1]) {
        const positions = sample(cover, left)
        assert.deepEqual(sample(cover, left), positions)
      }
    assert.deepEqual(sample(0, 3), clear)
    assert.deepEqual(fall.rest, pose)
  } finally {
    models.powder.value = 0
    view.remove()
  }
})

test('tall trees overlap in the blend band and survive the former 103 m cutoff until cut', () => {
  const t = new Trial()
  const site = patches.find((p) => p.tool === 'axe')!
  const atSite = (name: string) =>
    scene
      .getObjectsByProperty('name', name)
      .find((o) => o.position.x === site.x && o.position.z === site.z)!
  const near = atSite('MarkedPine')
  const far = scene.getObjectByName('MarkedPineMid') as T.InstancedMesh
  const matrix = new T.Matrix4()
  const all = new T.Frustum(
    ...Array.from({ length: 6 }, () => new T.Plane(new T.Vector3(1, 0, 0), 300)),
  )
  function farCopy() {
    far.intersectsFrustum(all)
    for (let i = 0; i < far.count; i++) {
      far.getMatrixAt(i, matrix)
      if (Math.hypot(matrix.elements[12] - site.x, matrix.elements[14] - site.z) < 1e-4)
        return matrix
    }
  }
  const pose = (distance: number) => ({ x: site.x, z: site.z + distance })
  Object.assign(t.a, pose(5))
  // The camera can swing around the player. LOD follows the eye while
  // the targeting and harvesting rules still follow the elf.
  render(t.s, t.a, t.s.now, pose(31))
  assert(near.visible && farCopy())
  near.updateMatrix()
  assert.deepEqual(near.matrix.elements.map(Math.fround), matrix.elements)
  assert(near instanceof T.Mesh && far instanceof T.InstancedMesh)
  assert.equal(near.geometry, far.geometry)
  assert(!near.castShadow && !far.castShadow)
  const caster = near.getObjectByName('MarkedPineShadow')!
  assert(caster.customDepthMaterial && caster.castShadow)
  Object.assign(t.a, pose(120))
  render(t.s, t.a, t.s.now)
  assert(!near.visible && farCopy())
  const previous = scene.fog
  try {
    scene.fog = new T.FogExp2(0xffffff, 0.051)
    render(t.s, t.a, t.s.now)
    assert(!farCopy(), 'the far shader has fully dissolved into the storm')
  } finally {
    scene.fog = previous
  }
  render(t.s, t.a, t.s.now)
  assert(farCopy())
  t.s.patches[site.id] = 0
  render(t.s, t.a, t.s.now)
  assert(!near.visible && !farCopy())
})

test('supply batches keep independent eye and sun lists through pickup and restocking', async () => {
  const { batchStock } = await import('../src/stock.ts')
  const yard = new T.Scene(),
    stock = new T.Group()
  const pile = new T.Group()
  stock.add(pile)
  pile.position.set(2, 0, -5)
  const pieces = [-4, 0, 4].map((x) => models.make('Log', pile, x, 0, 0))
  batchStock(yard, stock, models.view)
  const camera = new T.PerspectiveCamera(50, 1, 0.1, 100)
  const batch = yard.getObjectByName('Log') as T.InstancedMesh
  const shadow = yard.getObjectByName('Log:sun') as T.InstancedMesh
  assert.equal(yard.children.length, 2)
  assert(!batch.castShadow && batch.receiveShadow && shadow.castShadow)
  assert(!camera.layers.test(shadow.layers))
  const visible = (b: T.InstancedMesh, x: number) => {
    camera.position.x = x
    camera.updateMatrixWorld()
    const f = new T.Frustum().setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const seen = b.intersectsFrustum(f)
    assert.equal(seen, b.count > 0)
    return Array.from({ length: b.count }, (_, i) => {
      const m = new T.Matrix4()
      b.getMatrixAt(i, m)
      return m.elements[12]
    })
  }
  assert.deepEqual(visible(batch, 4), [2, 6])
  const version = batch.instanceMatrix.version
  assert.deepEqual(visible(shadow, 0), [-2, 2])
  assert.deepEqual(visible(batch, 4), [2, 6])
  assert.equal(batch.instanceMatrix.version, version)
  pieces[1].visible = false
  assert.deepEqual(visible(batch, 4), [6])
  assert.deepEqual(visible(shadow, 0), [-2])
  pile.visible = false
  assert.deepEqual(visible(shadow, 0), [])
  pieces[1].visible = pile.visible = true
  assert.deepEqual(visible(batch, 4), [2, 6])
  assert.deepEqual(visible(shadow, 0), [-2, 2])
})

test('the impostor has room for the whole spruce at every yaw, including mip padding', async () => {
  const { spruceAtlas } = await import('../src/spruce-atlas.ts')
  const { geometry } = spruceAtlas(models)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const points = models.geometry('BlueSpruce').getAttribute('position')
  const padding = 0.25
  for (let i = 0; i < points.count; i++) {
    const radius = Math.hypot(points.getX(i), points.getZ(i))
    assert(-radius > min.x + padding && radius < max.x - padding)
    assert(points.getY(i) > min.y + padding && points.getY(i) < max.y - padding)
  }
})

test('spruce batches overlap, keep the horizon resident and drop every copy on harvest', async () => {
  const { woodland } = await import('../src/land.ts')
  const { spruceAtlas } = await import('../src/spruce-atlas.ts')
  const yard = new T.Scene()
  const update = woodland(yard, models, spruceAtlas(models))
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.055, 295)
  const t = new Trial()
  const batch = (name: string) => yard.getObjectByName(name) as T.InstancedMesh
  const near = batch('SpruceNear'),
    mid = batch('SpruceMid'),
    cards = batch('SpruceImpostors')
  const shadows = batch('SpruceShadows')
  assert.equal(near.geometry, mid.geometry)
  assert(shadows.castShadow && !near.castShadow && !mid.castShadow)
  assert(shadows.geometry.getIndex()!.count < 0.35 * near.geometry.getIndex()!.count)
  const matrix = new T.Matrix4()
  const has = (mesh: T.InstancedMesh, tree: { x: number; z: number }) => {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      if (
        Math.abs(matrix.elements[12] - tree.x) < 0.001 &&
        Math.abs(matrix.elements[14] - tree.z) < 0.001
      )
        return true
    }
    return false
  }
  update(camera, t.s)
  const tree = forest.find((p) => !patches.some((q) => q.trunk === p) && has(cards, p))!
  const move = (d: number) => {
    camera.position.set(tree.x, 4, tree.z + d)
    camera.updateMatrixWorld()
    update(camera, t.s)
  }
  const version = cards.instanceMatrix.version
  // Both copies must be present at this particular tree's staggered cut.
  const cut = spruceNear[1] / (1 + 0.05 * Math.sin(2.37 * tree.x + 3.71 * tree.z))
  move(cut - 3)
  assert(has(near, tree) && !has(mid, tree))
  move(cut)
  assert(has(near, tree) && has(mid, tree) && has(shadows, tree))
  assert(shadows.castShadow && !shadows.layers.test(camera.layers))
  const nearVersion = near.instanceMatrix.version
  move(cut + sceneryTravel - 0.01)
  assert.equal(near.instanceMatrix.version, nearVersion)
  assert(has(near, tree) && has(mid, tree))
  // On a wide screen, the same patch can enter the picture even with
  // a stationary camera. The cached short list must follow the new lens.
  camera.position.set(tree.x - 43, 4, tree.z + 25)
  camera.aspect = 1
  camera.updateProjectionMatrix()
  update(camera, t.s)
  assert(!has(mid, tree))
  camera.aspect = 4.1
  camera.updateProjectionMatrix()
  update(camera, t.s)
  assert(has(mid, tree))
  move(53)
  assert(!has(near, tree) && has(mid, tree) && has(cards, tree))
  for (const d of [100, 126, 128, 150]) {
    move(d)
    assert(has(cards, tree))
  }
  assert.equal(cards.instanceMatrix.version, version)
  assert.equal(cards.geometry.index!.count, 6)
  move(18)
  const allCards = cards.count
  const regular = cards.material
  models.low = true
  update.setLow(true)
  update(camera, t.s)
  assert(!near.visible && !mid.visible && !shadows.visible)
  assert(has(cards, tree) && cards.count < allCards)
  assert.notStrictEqual(cards.material, regular)
  const coneSpruce = patches.find((p) => p.item === 'cone')!.trunk!
  const anchors = batch('ConeSpruce')
  assert.strictEqual(anchors.geometry, near.geometry)
  for (const p of patches) {
    if (p.item !== 'cone' || !p.trunk) continue
    const { x, z } = p.trunk
    camera.position.set(x, elevation(x, z) + 4, z + 9)
    update(camera, t.s)
    assert(anchors.visible && has(anchors, p.trunk), p.id)
    assert(!has(cards, p.trunk))
  }
  move(18)
  models.low = false
  update.setLow(false)
  update(camera, t.s)
  assert(has(cards, coneSpruce))
  assert(has(near, tree) && near.visible)
  assert.strictEqual(cards.material, regular)
  assert.equal(cards.count, allCards)
  const live = t.s.patches
  // No camera or count change accompanies the second chop. Switch
  // from instancing at the hit and retain only the stump after bucking.
  t.s.patches = { ...live, [tree.id]: 3 }
  const at = t.s.now + timberLead
  const bite = { notch: 0.42, at }
  t.s.timber[tree.id] = bite
  update(camera, t.s, at - 1)
  assert(has(near, tree))
  const falling = () => yard.getObjectByName('Felling-' + tree.id)
  assert(!falling())
  update(camera, t.s, at + 220)
  for (const batch of [near, mid, shadows, cards]) assert(!has(batch, tree))
  const notch = falling()!.getObjectByName('TimberNotch')!
  const trunk = falling()!.getObjectByName('TimberBole') as T.Mesh
  assert(notch.visible && !trunk.visible && !has(batch('ForestStumps'), tree))
  const f = fell(tree, bite, ++t.s.serial, at + 540)
  t.s.timber[tree.id].fall = f
  update(camera, t.s, f.at - 1)
  assert(notch.visible && !trunk.visible)
  update(camera, t.s, f.at + 660)
  assert(!notch.visible && trunk.visible && has(batch('ForestStumps'), tree))
  const cap = falling()!.getObjectByName('TimberCap')!
  let indices = Infinity
  for (const left of [3, 2, 1]) {
    t.s.patches[tree.id] = left
    update(camera, t.s, f.end)
    assert(cap.visible)
    assert(Math.abs(cap.position.y - logLength(left, trunkSize(tree.id))) < 1e-5)
    assert(trunk.geometry.index!.count < indices)
    indices = trunk.geometry.index!.count
  }
  delete t.s.timber[tree.id]
  t.s.patches = { ...live, [tree.id]: 0, [coneSpruce.id]: 0 }
  update(camera, t.s)
  for (const mesh of [near, mid, shadows, cards]) assert(!has(mesh, tree), mesh.name)
  assert(!falling())
  assert(!has(anchors, coneSpruce) && !has(cards, coneSpruce))
  assert(has(batch('ForestStumps'), tree))
  t.s.patches = live
  update(camera, t.s)
  assert(has(cards, tree) && has(near, tree) && !has(batch('ForestStumps'), tree))
})

test('a first axe hit keeps the exact planted geometry and tint, including Low spruce cards', async () => {
  const { woodland } = await import('../src/land.ts')
  const { spruceAtlas } = await import('../src/spruce-atlas.ts')
  const { ValleyShadows } = await import('../src/valley-shadows.ts')
  const yard = new T.Scene()
  const atlas = spruceAtlas(models)
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.055, 295)
  const shadows = new ValleyShadows(new T.Vector3(1, 2, 1).normalize(), 128)
  models.sunlight = shadows
  try {
    const update = woodland(yard, models, atlas)
    const { s } = new Trial()
    const at = s.now + timberLead
    const cards = yard.getObjectByName('SpruceImpostors') as T.InstancedMesh
    for (const name of ['SpruceNear', 'FlagFir']) {
      const species = name === 'SpruceNear' ? 'BlueSpruce' : 'FlagFir'
      const tree = [...smallTrees.values()]
        .filter((p) => stands.get(p.id)!.model === species)
        .sort((a, b) => stands.get(a.id)!.height - stands.get(b.id)!.height)[0]
      const batch = yard.getObjectByName(name) as T.InstancedMesh
      const matrix = new T.Matrix4()
      camera.position.set(tree.x, elevation(tree.x, tree.z) + 1.4, tree.z + 5)
      camera.updateMatrixWorld()
      update(camera, s, at - 1)
      let i = 0
      for (; i < batch.count; i++) {
        batch.getMatrixAt(i, matrix)
        if (Math.hypot(matrix.elements[12] - tree.x, matrix.elements[14] - tree.z) < 1e-4) break
      }
      assert(i < batch.count)
      const tint = new T.Color()
      if (batch.instanceColor) batch.getColorAt(i, tint)
      const bite = { notch: 0.76, at }
      s.timber[tree.id] = bite
      s.patches[tree.id] = tree.capacity - 1
      const f = fell(tree, bite, ++s.serial, at + 580)
      s.timber[tree.id].fall = f
      const active = () => yard.getObjectByName('Felling-' + tree.id)
      update(camera, s, at - 1)
      assert(!active())
      for (const [time, low] of [
        [at, false],
        [at + 105, false],
        [at + 210, true],
        [f.at - 1, false],
      ] as const) {
        models.low = low
        update.setLow(low)
        update(camera, s, time)
        const retained = active()!.getObjectByName('TimberNotch') as T.InstancedMesh
        assert(retained.visible && !retained.castShadow)
        assert.equal(retained.count, 1)
        const expected = low && species === 'BlueSpruce' ? cards : batch
        assert.equal(retained.geometry, expected.geometry)
        const copy = new T.Matrix4()
        retained.getMatrixAt(0, copy)
        assert.deepEqual(copy.elements, matrix.elements)
        if (batch.instanceColor) {
          const color = new T.Color()
          retained.getColorAt(0, color)
          assert.deepEqual(color, tint)
        }
        assert(!active()!.getObjectByName('TimberBole')!.visible)
      }
      update(camera, s, f.at)
      assert(!active()!.getObjectByName('TimberNotch')!.visible)
      assert(active()!.getObjectByName('TimberBole')!.castShadow)
      delete s.timber[tree.id]
      s.patches[tree.id] = tree.capacity
      update(camera, s, f.at + 10)
      assert(!active())
    }
  } finally {
    models.low = false
    models.sunlight = undefined
    shadows.dispose()
    atlas.dispose()
  }
})

test('the saw and axe retain standing bark, then separate the original roots and shaft at the hinge', () => {
  const { s, a } = new Trial()
  for (const site of [timberSites[0], ...redwoods]) {
    const saw = site.tool === 'saw'
    const here = (name: string) =>
      scene
        .getObjectsByProperty('name', name)
        .find((o) => o.position.x === site.x && o.position.z === site.z)! as T.Mesh
    const tree = here(saw ? 'FenRedwood' : 'MarkedPine')
    const stump = here('CutStump')
    const at = s.now + timberLead
    const bite = { notch: 2.17, at, strokes: saw ? 1 : undefined }
    s.timber[site.id] = bite
    Object.assign(a, { x: site.x, z: site.z + 4 })
    render(s, a, at - 1)
    const material = tree.material as T.Material
    const shape = tree.geometry
    tree.updateMatrixWorld()
    const pose = tree.matrixWorld.clone()
    render(s, a, at)
    const cut = saw ? tree : here('TimberNotch')
    assert(cut.visible && !stump.visible)
    cut.updateMatrixWorld()
    assert.deepEqual(cut.matrixWorld.elements, pose.elements)
    assert.equal(cut.geometry, shape)
    const paint = cut.material as T.Material
    assert(paint.customProgramCacheKey().startsWith(material.customProgramCacheKey()))
    const probe = { ...T.ShaderLib.lambert, uniforms: {} } as Parameters<
      T.Material['onBeforeCompile']
    >[0]
    const renderer = {
      getRenderTarget: () => null,
      getContext: () => ({ getContextAttributes: () => ({ antialias: true }) }),
    } as T.WebGLRenderer
    paint.onBeforeCompile(probe, renderer)
    assert.equal(probe.uniforms.eyeTarget, models.eyeTarget)
    assert.equal(probe.uniforms.freshPowder, models.powder)
    assert('treeBark' in probe.uniforms)
    if (saw) {
      const plane = probe.uniforms.sawPlane.value as T.Vector4
      const angle = tree.rotation.y + bite.notch
      assert.equal(plane.x, Math.sin(angle) * tree.scale.x)
      assert.equal(plane.y, -Math.cos(angle) * tree.scale.z)
      const first = plane.z
      bite.strokes = redwoodStrokes
      render(s, a, at + 500)
      assert(plane.z < first)
    } else {
      assert.deepEqual(
        probe.uniforms.blade.value,
        new T.Vector2(Math.sin(bite.notch), -Math.cos(bite.notch)),
      )
    }
    const fall = fell(site, bite, ++s.serial, at + 700)
    s.timber[site.id].fall = fall
    render(s, a, fall.at)
    scene.updateMatrixWorld()
    const log = scene
      .getObjectsByProperty('name', 'TimberBole')
      .find((o) => o.parent!.visible) as T.Mesh
    assert(!cut.visible && stump.visible && log.visible)
    for (const piece of [stump, log]) {
      piece.matrixWorld.elements.forEach((v, i) => assert(Math.abs(v - pose.elements[i]) < 1e-6))
      const source = shape.getAttribute('position')
      const pos = piece.geometry.getAttribute('position')
      const xyz = (a: typeof source, i: number) => [a.getX(i), a.getY(i), a.getZ(i)].join(',')
      const kept = new Set(Array.from({ length: pos.count }, (_, i) => xyz(pos, i)))
      for (let i = 0; i < source.count; i++) {
        const y = source.getY(i)
        if (y > 3.7 || y * tree.scale.y < cutHeight !== (piece === stump)) continue
        assert(kept.has(xyz(source, i)), site.id + ' lost a vertex at ' + y)
      }
    }
    delete s.timber[site.id]
    render(s, a, fall.end)
    assert(tree.visible && !stump.visible)
    assert.equal(tree.material, material)
  }
})

test('small landings keep the snow crunch and use one quieter, shorter thump', async () => {
  const { timberEffects } = await import('../src/timber-effects.ts')
  function landing(p: (typeof timberSites)[number]) {
    const { s } = new Trial()
    const events: { name: string; gain: number; rate: number; excerpt: number }[] = []
    const play = timberEffects(new T.Scene(), {
      play(name, gain, rate = 1, _pan, _delay, _offset, excerpt = 0) {
        events.push({ name, gain, rate, excerpt })
        return undefined
      },
    })
    const tree = { at: s.now, notch: 0 }
    const f = fell(p, tree, ++s.serial, s.now)
    s.timber[p.id] = { ...tree, fall: f }
    for (const now of [f.at, f.impact - 360, f.impact, f.impact + 50]) play(s, f.rest, now)
    for (const clip of ['strain', 'rush', 'crash', 'snow']) {
      assert.equal(events.filter((e) => e.name === 'timber-' + clip).length, 1)
    }
    const crash = events.find((e) => e.name === 'timber-crash')!
    const snow = events.find((e) => e.name === 'timber-snow')!
    return { crash, snow }
  }
  const tall = landing(timberSites[0])
  const small = landing(smallTrees.values().next().value!)
  assert(small.crash.gain > 0 && small.crash.gain < tall.crash.gain * 0.2)
  assert(small.crash.rate > tall.crash.rate && small.crash.excerpt > 0 && small.crash.excerpt < 1)
  assert(small.snow.gain > small.crash.gain && small.snow.gain < tall.snow.gain)
})

test('only timber pines have a tall straight trunk clear of side branches', () => {
  function profile(name: string) {
    const points = models.geometry(name).getAttribute('position')
    let branch = Infinity,
      width = 0
    for (let i = 0; i < points.count; i++) {
      const y = points.getY(i)
      const radius = Math.hypot(points.getX(i), points.getZ(i))
      if (y > 0.4 && radius > 1.25) branch = Math.min(branch, y)
      if (y > 1 && y < 4.5) width = Math.max(width, radius)
    }
    return { branch, width }
  }
  for (const name of ['MarkedPine', 'MarkedPineShadow']) {
    const { branch, width } = profile(name)
    assert(branch > 4.5 && branch < 6 && width < 0.7, name)
  }
  for (const name of ['FlagFir', 'FlagFirShadow', 'BlueSpruce', 'BlueSpruceShadow']) {
    assert(profile(name).branch < 2, name)
  }
  for (const name of ['BirchPair', 'BirchPairFar']) assert(profile(name).branch < 3, name)
})

test('each tall tree gains a wedge, splits over a stump, then yields the remaining log', () => {
  const sites = patches.filter((p) => p.tool === 'axe')
  const trees = scene.getObjectsByProperty('name', 'MarkedPine')
  const stumps = scene.getObjectsByProperty('name', 'CutStump')
  assert.equal(trees.length, sites.length)
  for (const site of sites) {
    const here = (o: T.Object3D) => o.position.x === site.x && o.position.z === site.z
    const tree = trees.find(here)!
    const stump = stumps.find(here)!
    const t = new Trial()
    const p = t.by('a', site)
    p.hand = { kind: 'axe', id: ++t.s.serial }
    assert.equal(t.s.patches[site.id], site.capacity)
    const notch = scene.getObjectsByProperty('name', 'TimberNotch').find(here)!
    const log = scene.getObjectsByProperty('name', 'TimberBole')[sites.indexOf(site)]
    render(t.s, p, t.s.now)
    assert(tree.visible && !notch.visible && !stump.visible)
    t.ok('a', 'click', { choice: site.id })
    t.advance(tune.chopDelay)
    render(t.s, p, t.s.now)
    assert(!tree.visible && notch.visible && !stump.visible)
    assert.equal(t.s.dropped.length, 1)
    assert.equal(target(p, t.s)?.cut?.id, site.id)
    t.by('a', site, 1.62, 0)
    t.ok('a', 'click', { choice: site.id })
    const fall = t.s.timber[site.id].fall!
    t.advance(fall.impact - t.s.now - 350)
    render(t.s, p, t.s.now)
    assert(!tree.visible && !notch.visible && stump.visible)
    assert(log.visible && log.parent!.visible && log.parent!.rotation.x < -0.5)
    assert.equal(t.s.patches[site.id], site.capacity - 1)
    assert.equal(toolSite(p, target(p, t.s)), undefined)
    t.advance(fall.end - t.s.now)
    const side = forward(fall.yaw - Math.PI / 2)
    t.by('a', alongBole(fall.rest, fall.yaw, 1.4), 1.62 * side.x, 1.62 * side.z)
    while (t.s.patches[site.id]) {
      render(t.s, p, t.s.now)
      assert(!tree.visible && stump.visible && log.parent!.visible)
      const q = target(p, t.s)
      assert.equal(toolSite(p, q), site.id)
      assert.equal(q?.blocked, undefined)
      const previous = t.s.patches[site.id]
      t.ok('a', 'click', { choice: site.id })
      assert.equal(t.s.patches[site.id], previous - 1)
      assert.equal(t.s.dropped.length, site.capacity - previous + 1)
      assert.equal(p.hand?.kind, 'axe')
      t.advance(tune.chopDelay)
    }
    render(t.s, p, t.s.now)
    assert(!tree.visible && stump.visible && !log.parent!.visible)
    assert(new T.Box3().setFromObject(stump, true).max.y - stump.position.y < 0.72)
  }
})

test('scenery compacts transforms and tint together and keeps separate sun uploads', async () => {
  const { Models, sunLayer } = await import('../src/models.ts')
  const m = new Models()
  const yard = new T.Scene()
  m.meshes.set('Scree', new T.BoxGeometry(0.3, 0.3, 0.3))
  const camera = new T.PerspectiveCamera(55, 1, 0.055, 295)
  m.sun.position.set(-52, 0, 0)
  m.sun.castShadow = true
  Object.assign(m.sun.shadow.camera, { left: -30, right: 30, bottom: -23, top: 23, far: 129 })
  m.sun.shadow.camera.updateProjectionMatrix()
  for (const x of [-17, 0, 17]) m.place('Scree', x, 0, -9, 1, 0, x === 0 ? 0xff0000 : 0x0000ff)
  m.flush(yard)
  const [eye, sun] = yard.children as T.InstancedMesh[]
  assert(eye.geometry === sun.geometry)
  assert(!eye.castShadow && sun.castShadow && sun.layers.isEnabled(sunLayer))
  m.thinScenery(camera, 0.06)
  assert.equal(eye.count, 1)
  assert.equal(sun.count, 2)
  const tint = new T.Color()
  eye.getColorAt(0, tint)
  assert.equal(tint.getHex(), 0xff0000)
  const buffers = [eye.instanceMatrix, eye.instanceColor!, sun.instanceMatrix]
  const versions = buffers.map((b) => b.version)
  for (const b of buffers) {
    assert(b.version > 0)
    assert.deepEqual(b.updateRanges, [])
  }
  camera.rotation.y = Math.PI
  m.thinScenery(camera, 0.06)
  assert(!eye.visible && !sun.visible)
  assert.deepEqual(
    buffers.map((b) => b.version),
    versions,
  )
  camera.position.x = 17
  camera.rotation.y = 0
  m.thinScenery(camera, 0.06)
  assert(eye.visible && sun.visible)
  eye.getColorAt(0, tint)
  assert.equal(tint.getHex(), 0x0000ff)
  for (const [i, b] of buffers.entries()) assert(b.version > versions[i])
})

test('spruces draw solid faces first and preserve every triangle and the original atlas order', () => {
  for (const name of ['BlueSpruce', 'FlagFir', 'Yule']) {
    const source = models.geometry(name)
    const original = source.index!.array.slice()
    const sorted = solidFirst(source)
    assert.deepEqual(source.index!.array, original)
    for (const [attribute, data] of Object.entries(source.attributes))
      assert.strictEqual(sorted.getAttribute(attribute), data)
    const uv = source.getAttribute('uv')
    const opaque: number[] = []
    const sprays: number[] = []
    for (let i = 0; i < original.length; i += 3) {
      const target = uv.getX(original[i]) ? sprays : opaque
      target.push(original[i], original[i + 1], original[i + 2])
    }
    assert(opaque.length && sprays.length)
    assert.deepEqual(Array.from(sorted.index!.array), [...opaque, ...sprays])
  }
})

test('the trunk, boughs and their shadows carry matching wind weights and culling margins', async () => {
  const { needleBounds } = await import('../src/scenery-lod.ts')
  const { windPadding } = await import('../src/tree-wind.ts')
  for (const name of ['BlueSpruce', 'FlagFir', 'MarkedPine', 'ArchSprays', 'Yule']) {
    const g = models.geometry(name)
    const uv = g.getAttribute('uv'),
      xyz = g.getAttribute('position')
    const bounds = needleBounds(g)
    const once = bounds.radius
    const faces = g.getIndex()!
    const part = (i: number) => (uv.getX(i) === 0 ? 0 : uv.getX(i) < 0.5 ? 1 : 2)
    const types = new Set<number>()
    for (let i = 0; i < faces.count; i += 3) {
      const type = part(faces.getX(i))
      types.add(type)
      assert.equal(part(faces.getX(i + 1)), type, name + ' spans needle tiles')
      assert.equal(part(faces.getX(i + 2)), type, name + ' spans needle tiles')
    }
    assert.equal(types.size, 3, name + ' needs solid wood and both sprays')
    if (name !== 'Yule') {
      const signatures = (geometry: T.BufferGeometry) => {
        const wind = geometry.getAttribute('_wind')
        const source = geometry.getAttribute('position')
        assert(wind.normalized && wind.array instanceof Uint8Array && wind.itemSize === 4)
        assert.equal(wind.count, source.count)
        const limbs = new Set<string>()
        let fixed = 0,
          flexible = 0,
          swaying = 0
        for (let i = 0; i < wind.count; i++) {
          const flex = wind.getZ(i)
          const trunk = wind.getW(i)
          if (trunk > 0.9) swaying++
          if (trunk + flex === 0) fixed++
          if (flex > 0.38) flexible++
          if (!flex) continue
          const x = 2 * wind.getX(i) - 1,
            z = 2 * wind.getY(i) - 1
          assert(Math.abs(Math.hypot(x, z) - 1) < 0.006, name + ' axis')
          limbs.add([x, z, trunk].join(','))
        }
        assert(flexible > 1 && limbs.size > 4, name + ' lacks moving limbs')
        if (name === 'ArchSprays') assert.equal(swaying, 0)
        else assert(fixed && swaying, name + ' needs a rooted trunk and a moving crown')
        return limbs
      }
      assert.deepEqual(signatures(g), signatures(models.geometry(name + 'Shadow')))
    }
    let tips = 0,
      bases = 0
    const p = new T.Vector3()
    for (let i = 0; i < uv.count; i++) {
      p.fromBufferAttribute(xyz, i)
      assert(p.distanceTo(bounds.center) + windPadding <= bounds.radius + 1e-6)
      if (!uv.getX(i)) continue
      if (uv.getY(i) < 0.5) {
        bases++
        continue
      }
      tips++
    }
    assert(tips > 0 && bases > 0 && tips + bases < xyz.count)
    assert.equal(needleBounds(g).radius, once)
  }
})
