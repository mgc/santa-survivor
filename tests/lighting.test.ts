import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { winterShadows } from '../src/air.ts'
import { groveDetail, needleDepth, timberDetail, treeDepth } from '../src/scenery-lod.ts'
import { compilePass, forInstances, prepareDraws, shadowSize } from '../src/scene-draw.ts'
import { carvedStone } from '../src/water-light.ts'
import { lampLight, lampHalos } from '../src/lamp-light.ts'

test('the warm light volume follows the porch lamps and leaves the mill chute unlit', () => {
  const texture = lampLight()
  const { data, width, height, depth } = texture.image
  assert.equal(texture.minFilter, T.LinearFilter)
  assert.equal(texture.magFilter, T.LinearFilter)
  assert(data instanceof Uint8Array)
  assert.equal(data.byteLength, 768 * 1024)
  assert.equal(data.length, 4 * width * height * depth)
  const sample = (z: number, x = 84, y = 12) => {
    // At x = 6.15, y = 3.45 the lantern is between z cells 29 and 30.
    // The blue channel packs the mean direction along z.
    const start = 4 * ((z * height + y) * width + x)
    return { direction: data[start + 2] / 127.5 - 1, energy: 5 * (data[start + 3] / 255) ** 2 }
  }
  assert(sample(27).direction > 0.5)
  assert(sample(32).direction < -0.5)
  assert(sample(29).energy > 2)
  assert(sample(29).energy > sample(32).energy)
  assert(sample(32).energy > 4 * sample(depth - 1).energy)
  // No amber source at the bottom of the mill, only spill from the porch.
  assert(sample(21, 88, 4).energy < 0.5)
  for (let i = 0; i < data.length; i += 4) {
    const d2 = (data[i] - 127.5) ** 2 + (data[i + 1] - 127.5) ** 2 + (data[i + 2] - 127.5) ** 2
    assert(
      d2 < (127.5 + Math.sqrt(3) * 0.5) ** 2,
      'packed mean vector with quantization margin',
    )
  }
})

test('all halo sources share one additive draw and follow the workshop cutaway', () => {
  const world = new T.Scene(),
    wall = new T.Plane(new T.Vector3(0.6, 0, 0.8), 1.2)
  const update = lampHalos(world, wall, { value: 1 })
  assert.equal(world.children.length, 1)
  const batch = world.children[0] as T.InstancedMesh<T.PlaneGeometry, T.ShaderMaterial>
  assert(batch.isInstancedMesh)
  assert.equal(batch.count, 48)
  assert(!batch.material.depthWrite && batch.material.depthTest)
  assert.equal(batch.material.blending, T.AdditiveBlending)
  const uniforms = batch.material.uniforms
  update(5, 0.8, true, false, false)
  assert.deepEqual(uniforms.power.value.toArray(), [1, 0, 0])
  wall.constant = -6
  update(6, 0.8, false, true, true)
  assert.deepEqual(uniforms.power.value.toArray(), [0, 0.8, 0.8])
  assert.deepEqual(uniforms.cut.value.toArray(), [0.6, 0, 0.8, -6])
})

test('subtexel PCF preserves a symmetric 3×3 kernel and skips backlit faces', () => {
  const shader = {
    fragmentShader: T.ShaderLib.lambert.fragmentShader,
  } as T.WebGLProgramParametersWithUniforms
  winterShadows(shader)
  assert.equal(shader.fragmentShader.match(/texture\(shadowMap, vec3\(/g)?.length, 4)
  assert(!shader.fragmentShader.includes('vogelDiskSample( 0, 5, phi )'))
  assert.match(
    shader.fragmentShader,
    /receiveShadow && dot\(geometryNormal,directLight.direction\)>0\./,
  )
  // Each axis can cross four texels. A basis of single lit texels
  // checks every possible 1D visibility signature by linearity.
  for (let i = 0; i <= 128; i++) {
    const f = i / 128
    const a = 2.5 - 1.5 * f,
      b = 1 + 1.5 * f
    for (let texel = -1; texel <= 2; texel++) {
      const linear = (u: number) => Math.max(0, 1 - Math.abs(texel - u))
      const direct = linear(f - 1) + 1.5 * linear(f) + linear(f + 1)
      const packed = a * linear(-(1 - f) / a) + b * linear(1 + f / b)
      assert(Math.abs(direct - packed) < 1e-12)
    }
    assert.equal((a + b) ** 2, 12.25)
  }
})

test('the sun and the crew see the same updated pose when a pooled actor returns', () => {
  const scene = new T.Scene()
  const parent = new T.Group()
  const shadow = new T.Mesh()
  shadow.layers.set(1)
  const ordinary = new T.Mesh()
  const custom = new T.Mesh()
  const foliage = new T.Mesh(undefined, new T.MeshLambertMaterial())
  foliage.material.alphaToCoverage = true
  const batch = new T.InstancedMesh(ordinary.geometry, ordinary.material, 3)
  const cutout = new T.Mesh(undefined, new T.MeshLambertMaterial())
  cutout.material.alphaMap = new T.Texture()
  parent.add(shadow)
  shadow.position.z = 2
  const deformed = new T.MeshDepthMaterial()
  custom.customDepthMaterial = deformed
  scene.add(parent, ordinary, custom, foliage, batch, cutout)
  const positions: number[] = []
  prepareDraws(scene, () => positions.push(shadow.matrixWorld.elements[12]))
  assert.strictEqual(shadow.customDepthMaterial, ordinary.customDepthMaterial)
  assert.strictEqual(deformed, custom.customDepthMaterial)
  assert(!deformed.colorWrite)
  assert(!ordinary.customDepthMaterial?.colorWrite)
  assert.notStrictEqual(ordinary.customDepthMaterial, batch.customDepthMaterial)
  assert.notStrictEqual(ordinary.customDepthMaterial, foliage.customDepthMaterial)
  assert.equal(cutout.customDepthMaterial, undefined)
  const frame = scene.onBeforeRender as () => void
  parent.position.x = 7
  parent.rotation.y = Math.PI / 2
  frame()
  parent.visible = false
  parent.position.x = 18
  frame()
  parent.visible = true
  frame()
  assert.deepEqual(positions, [9, 9, 20])
})

test('the stone and its reflection share the live tint and the same baked inscription', () => {
  const stone = new T.MeshLambertMaterial()
  stone.customProgramCacheKey = () => 'granite'
  const banks = new T.Texture()
  const tint = new T.Color(0xffcf88)
  const lit = carvedStone(stone, banks, tint, 2)
  const variant = forInstances(lit)
  assert.notStrictEqual(variant, lit)
  assert.equal(variant.customProgramCacheKey(), lit.customProgramCacheKey())
  const shader = {
    fragmentShader: T.ShaderLib.lambert.fragmentShader,
    uniforms: {},
  } as T.WebGLProgramParametersWithUniforms
  variant.onBeforeCompile(shader, {} as T.WebGLRenderer)
  assert.equal(shader.uniforms.symbolIndex.value, 2)
  assert.strictEqual(shader.uniforms.banks.value, banks)
  tint.setHex(0x7affdb)
  assert.strictEqual(shader.uniforms.inlay.value, tint)
  assert.equal((shader.fragmentShader.match(/stoneUV/g) ?? []).length, 2)
})

test('submission hints restart after a resize and preserve every rendered frame', () => {
  const scene = new T.Scene()
  prepareDraws(scene, () => {})
  let count = 0
  const canvas = { width: 1920, height: 1080 }
  // The mock deliberately has no finish, readPixels or blocking waits.
  const renderer = {
    domElement: canvas,
    getContext: () => ({ flush: () => count++ }),
  }
  const submit = scene.onAfterRender as (renderer: unknown) => void
  for (let i = 0; i < 120; i++) submit(renderer)
  assert.equal(count, 120)
  for (let i = 0; i < 40; i++) submit(renderer)
  assert.equal(count, 130)
  Object.assign(canvas, { width: 3840, height: 2160 })
  for (let i = 0; i < 160; i++) submit(renderer)
  assert.equal(count, 290)
  Object.assign(canvas, { width: 1280, height: 720 })
  submit(renderer)
  assert.equal(count, 291)
})

test('larger canvases recover extra sun detail within the original attachment budget', () => {
  for (const [width, height, size] of [
    [1280, 720, 3072],
    [1920, 1080, 3072],
    [2560, 1440, 3072],
    [3840, 2160, 3840],
    [2160, 3840, 3840],
    [5120, 1440, 3840],
  ]) {
    assert.equal(shadowSize({ width, height }, 16384), size)
    assert.equal(shadowSize({ width, height }, 2048), 2048)
    assert(size ** 2 * (4 + 1) <= 3072 ** 2 * (4 + 4))
  }
})

test('shadow warmup uses the offscreen cache key and restores the fog and target', () => {
  const eye = new T.Vector2()
  const scene = new T.Scene()
  const fog = (scene.fog = new T.FogExp2(0xffffff, 0.01))
  const camera = new T.Camera()
  const target = new T.WebGLRenderTarget(4, 4)
  const base = new T.WebGLRenderTarget(2, 2)
  let bound = base
  for (const band of [groveDetail, timberDetail]) {
    const tree = new T.Mesh(new T.BoxGeometry(), new T.MeshLambertMaterial())
    tree.customDepthMaterial = treeDepth(eye, band)
    scene.add(tree)
  }
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, alphaToCoverage: true })
  const yule = new T.Mesh(new T.BoxGeometry(), mat)
  yule.customDepthMaterial = needleDepth(new T.Texture())
  scene.add(yule)
  // The workshop tree has a different alpha mask from the eaves and
  // the gate. Prime the shared program once even when neither is visible.
  const gate = new T.Mesh(new T.BoxGeometry(), mat)
  const eaves = new T.Mesh(new T.BoxGeometry(), mat)
  gate.visible = eaves.visible = false
  scene.add(gate, eaves)
  const samples = prepareDraws(scene, () => {})
  assert.equal(gate.customDepthMaterial, eaves.customDepthMaterial)
  const programs = new Set<string>()
  for (const sample of samples.children) {
    assert(sample instanceof T.Mesh)
    const caster = sample.material
    assert(caster instanceof T.MeshDepthMaterial)
    assert.equal(caster.side, T.DoubleSide)
    assert.equal(caster.alphaTest, 0.5)
    assert(!caster.colorWrite)
    programs.add(caster.customProgramCacheKey())
  }
  assert.equal(samples.children.length, 3)
  assert.equal(programs.size, 3)
  const renderer = {
    getRenderTarget: () => bound,
    setRenderTarget: (value: T.WebGLRenderTarget) => (bound = value),
    compileAsync(objects: T.Object3D, eye: T.Camera, lights: T.Scene) {
      assert.strictEqual(objects, samples)
      assert.strictEqual(eye, camera)
      assert.strictEqual(lights, scene)
      assert.equal(lights.fog, null)
      assert.strictEqual(bound, target)
      throw new Error('test failure during compilation')
    },
  } as unknown as T.WebGLRenderer
  assert.throws(() => compilePass(renderer, target, samples, camera, scene), /test failure/)
  assert.strictEqual(bound, base)
  assert.strictEqual(scene.fog, fog)
})
