import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { finishWarmup } from '../src/canvas.ts'
import { workshopOffset } from '../src/game/outpost.ts'
import { omitShadows, winterShadows } from '../src/air.ts'
import {
  branchDepth,
  groveDepth,
  groveDetail,
  needleDepth,
  timberDetail,
} from '../src/scenery-lod.ts'
import {
  compilePass,
  compileView,
  drawPixel,
  forInstances,
  prepareDraws,
  shadowSize,
} from '../src/scene-draw.ts'
import { carvedStone } from '../src/water-light.ts'
import { lampLight, lampHalos, lampReach, trailLamps, trailLight } from '../src/lamp-light.ts'
import { iceMirror, onMirror, reflectionGap } from '../src/ice-mirror.ts'
import { brokenIce } from '../src/broken-ice.ts'
import { trailShadow } from '../src/groundlight.ts'
import { iceEdge, icePatches } from '../src/game/ice.ts'
import { mapCenter } from '../src/game/terrain.ts'
import type { Models } from '../src/models.ts'
import { random } from '../src/random.ts'

test('every lookup cell touching a trail light identifies that lamp at its true height', () => {
  const map = trailLight()
  const { data, width, height } = map.image
  assert(data instanceof Float32Array)
  assert.equal(data.byteLength, 64 * 1024)
  assert.equal(map.magFilter, T.NearestFilter)
  assert.equal(map.minFilter, T.NearestFilter)
  const step = 144 / width
  for (const p of trailLamps) {
    let hits = 0
    for (let z = 0; z < height; z++) {
      for (let x = 0; x < width; x++) {
        // Exact distance to the nearest point of the square, including its corners.
        const dx = Math.max(0, Math.abs((x + 0.5) * step - 72 + mapCenter.x - p.x) - step / 2)
        const dz = Math.max(0, Math.abs((z + 0.5) * step - 72 + mapCenter.z - p.z) - step / 2)
        if (Math.hypot(dx, dz) > lampReach) continue
        const light = new T.Vector3().fromArray(data, 4 * (x + width * z))
        assert(light.distanceTo(p) < 0.00001)
        hits++
      }
    }
    assert(hits > 0)
  }
})

test('a lantern casts across the elf, spreading and softening the coat shadow', () => {
  const lamp = trailLamps[0]
  function project(dx: number, lift = 0) {
    const foot = lamp.clone().add(new T.Vector3(dx, lift - 2.3, 0))
    const strokes: number[][] = []
    trailShadow((...args) => strokes.push(args as number[]), foot, lift, 0.7)
    return strokes
  }
  const [foot, coat] = project(1)
  assert(foot[0] > lamp.x + 1 && coat[0] > foot[0])
  assert.equal(coat[1], lamp.z)
  assert(coat[3] > foot[3] && coat[4] < foot[4])
  assert(project(-1)[1][0] < lamp.x - 1)
  const jump = project(1, 0.8)[0]
  assert(jump[0] > foot[0] && jump[4] < foot[4])
  assert.equal(project(lampReach + 0.01).length, 0)
})

test('projections of a jumping or falling elf reach the ice even from outside the rim', () => {
  const rnd = random(409)
  for (const sheet of icePatches.slice(0, 2)) {
    const eye = new T.Vector3(sheet.x, 3, sheet.z + 6)
    assert(onMirror(eye, new T.Vector3(sheet.x, 0, sheet.z - sheet.rz - 1)))
    assert(!onMirror(eye, new T.Vector3(sheet.x + 24, 0, sheet.z + 14)))
    let hits = 0
    for (let i = 0; i < 5000; i++) {
      eye.set(sheet.x + 36 * rnd() - 18, 0.4 + 6 * rnd(), sheet.z + 36 * rnd() - 18)
      const feet = new T.Vector3(sheet.x + 22 * rnd() - 11, 2 * rnd(), sheet.z + 16 * rnd() - 8)
      const angle = rnd() * Math.PI * 2
      const part = feet
        .clone()
        .add(new T.Vector3(1.5 * Math.sin(angle), 2.84 * rnd(), 1.5 * Math.cos(angle)))
      const point = eye.clone().lerp(part, eye.y / (eye.y + part.y))
      if (iceEdge(point.x, point.z) > 0.1) continue
      assert(onMirror(eye, feet))
      hits++
    }
    assert(hits > 300)
  }
})

test('the reflection cutoff follows the long axis and the projected reach of a tall coat', () => {
  const rnd = random(61)
  for (const sheet of icePatches.slice(0, 2)) {
    const centre = new T.Vector3(sheet.x, 0, sheet.z)
    const axis = new T.Vector3(sheet.cos, 0, sheet.sin)
    const rim = (1 + 0.68 / sheet.rz) * sheet.rx
    for (const side of [-1, 1]) {
      for (const d of [1.49, 1.9, 2.33]) {
        const feet = centre.clone().addScaledVector(axis, side * (rim + d))
        const eye = feet.clone()
        eye.y = 3
        assert(Math.abs(reflectionGap(eye, feet, 11) - d) < 1e-6)
      }
    }
    let hits = 0
    for (let i = 0; i < 5000; i++) {
      const eye = new T.Vector3(
        sheet.x + 30 * rnd() - 15,
        0.5 + 5 * rnd(),
        sheet.z + 24 * rnd() - 12,
      )
      const feet = new T.Vector3(sheet.x + 32 * rnd() - 16, rnd(), sheet.z + 20 * rnd() - 10)
      const angle = rnd() * Math.PI * 2
      const part = feet
        .clone()
        .add(new T.Vector3(2.32 * Math.sin(angle), 11 * rnd(), 2.32 * Math.cos(angle)))
      const point = eye.clone().lerp(part, eye.y / (eye.y + part.y))
      if (iceEdge(point.x, point.z) > 0.1) continue
      assert(reflectionGap(eye, feet, 11) < 2.32)
      hits++
    }
    assert(hits > 150)
  }
})

test('the mirror skips hidden ice and restores the target and clear colour on failure', () => {
  const mirror = iceMirror({ wall: new T.Plane() } as Models)
  const camera = new T.PerspectiveCamera(55, 16 / 9, 0.1, 180)
  const screen = new T.WebGLRenderTarget(2, 2)
  let bound = screen,
    alpha = 0.4
  const colour = new T.Color(0xacedff)
  const renderer = {
    getClearColor: (out: T.Color) => out.copy(colour),
    getClearAlpha: () => alpha,
    setClearColor(c: T.ColorRepresentation, a: number) {
      colour.set(c)
      alpha = a
    },
    getRenderTarget: () => bound,
    setRenderTarget: (value: T.WebGLRenderTarget) => (bound = value),
    render() {
      assert.strictEqual(bound.texture, mirror.texture)
      assert.equal(alpha, 0)
      throw new Error('interrupted reflection')
    },
  } as unknown as T.WebGLRenderer
  camera.position.set(12, 3, 12)
  camera.lookAt(12, 3, 32)
  camera.updateMatrixWorld()
  mirror.render(renderer, camera)
  assert(!mirror.enabled.value)
  camera.lookAt(12, 0, 5)
  camera.updateMatrixWorld()
  assert.throws(() => mirror.render(renderer, camera), /interrupted reflection/)
  assert(mirror.enabled.value)
  assert.strictEqual(bound, screen)
  assert.equal(colour.getHex(), 0xacedff)
  assert.equal(alpha, 0.4)
})

test('the warm light volume follows the porch lamps and leaves the mill chute unlit', () => {
  const texture = lampLight()
  const { data, width, height, depth } = texture.image
  assert.equal(texture.minFilter, T.LinearFilter)
  assert.equal(texture.magFilter, T.LinearFilter)
  assert(data instanceof Uint8Array)
  assert.equal(data.byteLength, 768 * 1024)
  assert.equal(data.length, 4 * width * height * depth)
  // Project the porch lantern and mill chute into the 30 cm light cells.
  const column = (x: number) => Math.floor((x + workshopOffset + 19.2) / 0.3)
  const sample = (z: number, x = column(6.197), y = 12) => {
    // At y = 3.45 the lantern is between z cells 29 and 30.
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
  assert(sample(21, column(7.3), 4).energy < 0.5)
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
  // Five cabin fixtures, five workshop lanterns and four strands of nine bulbs.
  assert.equal(batch.count, 5 + 5 + 4 * 9)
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

test('finite point lights skip unlit surfaces before evaluating the BRDF', () => {
  const shader = {
    fragmentShader: T.ShaderLib.lambert.fragmentShader,
  } as T.WebGLProgramParametersWithUniforms
  winterShadows(shader)
  const source = shader.fragmentShader
  const gate = source.indexOf('if (pointLight.color != vec3(0.))')
  const range = source.indexOf('pointLight.distance <= 0. || dot(delta, delta)')
  assert(gate > 0 && range > gate)
  assert(source.indexOf('getPointLightInfo(') > range)
  assert.equal(source.match(/getPointLightInfo\(/g)?.length, 1)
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

test('shadow warmup includes one instanced cutaway for hidden cone batches', () => {
  const scene = new T.Scene()
  const geometry = new T.BoxGeometry()
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, alphaToCoverage: true })
  const gate = new T.Mesh(geometry, mat)
  const cones = new T.InstancedMesh(geometry, mat, 4)
  const other = new T.InstancedMesh(geometry, mat, 2)
  cones.visible = other.visible = false
  scene.add(gate, cones, other)
  const samples = prepareDraws(scene, () => {})
  const batches = samples.children.filter((o) => o instanceof T.InstancedMesh)
  assert.equal(batches.length, 1)
  const [batch] = batches
  assert.equal(batch.count, 1)
  assert(batch.material instanceof T.MeshDepthMaterial)
  assert.strictEqual(batch.material, cones.customDepthMaterial)
  assert.strictEqual(batch.material, other.customDepthMaterial)
  assert.notStrictEqual(batch.material, gate.customDepthMaterial)
  assert.equal(batch.material.alphaTest, 0.5)
  assert.equal(batch.material.side, T.DoubleSide)
  assert.equal(batch.material.colorWrite, false)
})

test('shadow warmup uses the offscreen cache key and restores the fog and target', () => {
  const eye = new T.Vector2()
  const scene = new T.Scene()
  const fog = (scene.fog = new T.FogExp2(0xffffff, 0.01))
  const camera = new T.Camera()
  const target = new T.WebGLRenderTarget(4, 4)
  const base = new T.WebGLRenderTarget(2, 2)
  let bound = base
  const foliage = { sceneryEye: eye, breeze: { value: new T.Vector2() }, needles: new T.Texture() }
  for (const band of [groveDetail, timberDetail]) {
    const tree = new T.Mesh(new T.BoxGeometry(), new T.MeshLambertMaterial())
    tree.customDepthMaterial = groveDepth(foliage, band)
    const spruce = new T.Mesh(tree.geometry, tree.material)
    spruce.customDepthMaterial = branchDepth(foliage, band)
    scene.add(tree, spruce)
  }
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide, alphaToCoverage: true })
  const yule = new T.Mesh(new T.BoxGeometry(), mat)
  yule.customDepthMaterial = needleDepth(foliage)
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
  assert.equal(samples.children.length, 4)
  assert.equal(programs.size, 4)
  const renderer = {
    extensions: { has: () => true },
    getRenderTarget: () => bound,
    setRenderTarget: (value: T.WebGLRenderTarget) => (bound = value),
    compile(objects: T.Object3D, eye: T.Camera, lights: T.Scene) {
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

test('colour warm-up includes hidden actors but leaves sun-only geometry for depth', () => {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera()
  const sun = new T.DirectionalLight()
  const actor = new T.Mesh()
  actor.visible = false
  const shadow = new T.Mesh()
  shadow.layers.set(1)
  const child = new T.Mesh()
  shadow.add(child)
  scene.add(actor, shadow, sun)
  const colour: T.Mesh[] = []
  const lights: T.Light[] = []
  const renderer = {
    compile(view: T.Object3D, eye: T.Camera, target: T.Scene) {
      assert.equal(eye, camera)
      assert.equal(target, scene)
      for (const root of [view, target])
        root.traverseVisible((o) => {
          if (o instanceof T.Light) lights.push(o)
        })
      view.traverse((o) => {
        if (o instanceof T.Mesh) colour.push(o)
      })
    },
  } as unknown as T.WebGLRenderer
  compileView(renderer, scene, camera)
  assert.deepEqual(colour, [actor, child])
  assert.deepEqual(lights, [sun])
  assert.equal(child.parent, shadow)
  assert(!actor.visible)
  colour.length = 0
  compileView(renderer, scene, camera, true)
  assert.deepEqual(colour, [child])
})

test('a warm-up fence that never signals still lets the yard open', async (t) => {
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const token = {}
  const calls: string[] = []
  const gl = {
    SYNC_GPU_COMMANDS_COMPLETE: 37143,
    TIMEOUT_EXPIRED: 37147,
    fenceSync(condition: number, flags: number) {
      assert.equal(condition, this.SYNC_GPU_COMMANDS_COMPLETE)
      assert.equal(flags, 0)
      return token
    },
    flush() {
      calls.push('flush')
    },
    clientWaitSync(handle: object, flags: number, timeout: number) {
      assert.equal(handle, token)
      assert.equal(flags, 0)
      assert.equal(timeout, 0)
      now += 2500
      calls.push('check')
      return this.TIMEOUT_EXPIRED
    },
    deleteSync(handle: object) {
      assert.equal(handle, token)
      calls.push('release')
    },
  }
  await finishWarmup({ getContext: () => gl } as unknown as T.WebGLRenderer)
  // Keep polling through 2.5 s of normal cold-driver latency, but
  // give up before the third check at 5 s even without animation frames.
  assert.deepEqual(calls, ['flush', 'check', 'check', 'release'])
})

test('software renderers can prepare the beach without parallel shader compilation', () => {
  const scene = new T.Scene()
  const camera = new T.Camera()
  const target = new T.WebGLRenderTarget(4, 4)
  let bound: T.WebGLRenderTarget | null = null
  let compiled = false
  const renderer = {
    extensions: {
      has(name: string) {
        assert.equal(name, 'KHR_parallel_shader_compile')
        return false
      },
    },
    getRenderTarget: () => bound,
    setRenderTarget: (next: T.WebGLRenderTarget | null) => (bound = next),
    compile(objects: T.Object3D, eye: T.Camera) {
      assert.equal(bound, target)
      assert.equal(objects, scene)
      assert.equal(eye, camera)
      compiled = true
    },
  } as unknown as T.WebGLRenderer
  const ready = compilePass(renderer, target, scene, camera)
  assert.equal(bound, null)
  assert.equal(ready, scene)
  assert(compiled)
})

test('loading covers the first fracture and instanced spray without opening the ice', () => {
  const scene = new T.Scene()
  const samples = new T.Group()
  const water = new T.ShaderMaterial()
  const opening = new T.Vector4()
  const update = brokenIce(scene, water, opening, 3, samples)
  const visible = (root: T.Object3D) => {
    const meshes: T.Mesh[] = []
    root.traverseVisible((o) => {
      if (o instanceof T.Mesh && o.material !== water) meshes.push(o)
    })
    return meshes
  }
  const warm = visible(samples)
  assert.equal(warm.length, 2)
  assert.equal(visible(scene).length, 0)
  assert.equal(opening.z, 0)

  update({ x: 55, z: -48, openedAt: 1000, at: 1000, victim: 'a' }, 1120, 0.5)
  const splash = visible(scene)
  assert.equal(splash.length, 2)
  assert(opening.z > 0)
  for (const mesh of splash) {
    const sample = warm.find((o) => o.material === mesh.material)
    assert(sample && sample !== mesh)
    assert.equal(sample.geometry, mesh.geometry)
    assert.equal(sample instanceof T.InstancedMesh, mesh instanceof T.InstancedMesh)
    if (sample instanceof T.InstancedMesh) {
      assert.equal(sample.count, 1)
      assert(!mesh.receiveShadow)
      assert.equal(sample.material.onBeforeCompile, omitShadows)
    }
  }
})

test('a failed beach warmup restores the active render target and scissor', () => {
  const base = new T.WebGLRenderTarget(8, 8)
  const scissor = new T.Vector4(2, 3, 4, 5)
  let bound: T.WebGLRenderTarget | null = base
  let enabled = false
  const renderer = {
    getRenderTarget: () => bound,
    setRenderTarget: (next: T.WebGLRenderTarget | null) => (bound = next),
    getScissor: (v: T.Vector4) => v.copy(scissor),
    setScissor(x: T.Vector4 | number, y: number, w: number, h: number) {
      if (typeof x === 'number') scissor.set(x, y, w, h)
      else scissor.copy(x)
    },
    getScissorTest: () => enabled,
    setScissorTest: (next: boolean) => (enabled = next),
    render() {
      assert.equal(bound, null)
      assert.deepEqual(scissor.toArray(), [0, 0, 1, 1])
      assert(enabled)
      throw new Error('test failure during warmup')
    },
  } as unknown as T.WebGLRenderer
  assert.throws(() => drawPixel(renderer, new T.Scene(), new T.Camera()), /test failure/)
  assert.equal(bound, base)
  assert.deepEqual(scissor.toArray(), [2, 3, 4, 5])
  assert(!enabled)
})
