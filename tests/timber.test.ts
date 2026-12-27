import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { target, toolSite } from '../src/game/interaction.ts'
import { patches } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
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
      scene.updateMatrixWorld()
      scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        const a = o.geometry.getAttribute('position')
        const points = Array.from({ length: a.count }, (_, i) =>
          new T.Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld),
        )
        models.meshes.set(o.name, new T.BufferGeometry().setFromPoints(points))
      })
    }
    const scene = new T.Scene()
    return { models, scene, render: resources(scene, models) }
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}
const { models, scene, render } = await grove()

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
  for (const name of ['MarkedPine', 'MarkedPineMid']) {
    const { branch, width } = profile(name)
    assert(branch > 4.5 && branch < 6 && width < 0.7, name)
  }
  for (const name of ['FlagFir', 'BlueSpruce', 'BlueSpruceMid', 'BlueSpruceFar']) {
    assert(profile(name).branch < 2, name)
  }
  for (const name of ['BirchPair', 'BirchPairFar']) assert(profile(name).branch < 3, name)
})

test('every tall trunk offers the axe action and becomes a low stump after the last load', () => {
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
    while (t.s.patches[site.id]) {
      render(t.s, p, t.s.now)
      assert(tree.visible && !stump.visible)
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
    assert(!tree.visible && stump.visible)
    assert(new T.Box3().setFromObject(stump, true).max.y - stump.position.y < 0.72)
  }
})
