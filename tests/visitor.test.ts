import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { attackSpec, coalFlight, lungeReach, spawnEnemy } from '../src/game/combat.ts'
import { strike } from '../src/game/damage.ts'
import { snowCover } from '../src/game/snowpack.ts'
import { icePatches } from '../src/game/ice.ts'
import { snowHeight } from '../src/snow.ts'
import { dist } from '../src/game/geometry.ts'
import { deck, elevation, lane } from '../src/game/terrain.ts'
import { cabin } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import { Trial } from './simulation.ts'
import { newElf } from '../src/game/player.ts'
import { type EnemyKind, newWorld } from '../src/game/world.ts'
import { threat } from '../src/client/signs.ts'

// Load the shipped limb vertices without WebGL. Only the shared glow
// texture needs a canvas when importing the models module.
async function loadVisitors() {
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
  m.register(scene)
  return m
}

const models = await loadVisitors()
const { visitor, coalRelease } = await import('../src/visitor.ts')

function encounter(kind: EnemyKind = 'santa') {
  const s = newWorld()
  const boss = spawnEnemy(s, kind, { x: 1.1, z: 13 })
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
  return { s, boss, scene, hand, frame }
}

test('the reflected suit uses the costume mesh and its live folds only while Santa is present', async () => {
  const m = await loadVisitors()
  const scene = new T.Scene()
  const update = visitor(scene, m)
  const s = newWorld()
  const { x, z, rz } = icePatches[1]
  const me = { x, z: z + 5 }
  const boss = spawnEnemy(s, 'santa', { x, z })
  const camera = new T.PerspectiveCamera(55, 16 / 9, 0.1, 180)
  camera.position.set(x, 3, z + 7)
  camera.lookAt(x, 0, z)
  camera.updateMatrixWorld()
  let pass: T.Scene | undefined
  const renderer = {
    getClearColor() {},
    getClearAlpha: () => 1,
    setClearColor() {},
    getRenderTarget: () => null,
    setRenderTarget() {},
    render(scene: T.Scene) {
      pass = scene
    },
  } as unknown as T.WebGLRenderer
  const suit = scene.getObjectByName('YuleSuit')
  assert(suit instanceof T.Mesh)
  const draw = (now: number) => {
    m.shadows.begin(me.x, me.z)
    update(s, now, 1 / 60, me)
    m.mirror.render(renderer, camera)
    assert(pass)
    const mesh = pass.children.find((o) => o instanceof T.Mesh && o.geometry === suit.geometry)
    assert(mesh instanceof T.Mesh)
    return mesh
  }
  const reflected = draw(1000)
  assert(reflected.visible)
  const { vertexShader, fragmentShader } = T.ShaderLib.lambert
  const shader = {
    vertexShader,
    fragmentShader,
    uniforms: {},
  } as T.WebGLProgramParametersWithUniforms
  suit.material.onBeforeCompile(shader, {} as T.WebGLRenderer)
  const u = reflected.material.uniforms
  assert.strictEqual(u.joint.value, shader.uniforms.joint.value)
  assert.strictEqual(u.folds.value, shader.uniforms.folds.value)
  assert.match(reflected.material.vertexShader, /fold\(position\)/)
  const first = u.joint.value[0].clone()
  boss.x += 1
  assert.strictEqual(draw(1017), reflected)
  assert(!first.equals(u.joint.value[0]))
  s.enemies = []
  assert(!draw(1034).visible)
  Object.assign(boss, { id: boss.id + 1, x: 53, z: 24 })
  s.enemies = [boss]
  assert(!draw(1051).visible)
  assert.equal(u.opacity.value, 0)
  Object.assign(boss, { x, z: z + rz + 2.6 })
  assert(draw(1068).visible)
  assert(u.opacity.value > 0 && u.opacity.value < 1)
  boss.z = z
  assert(draw(1085).visible)
  assert.equal(u.opacity.value, 1)
})

test('animals and guards telegraph with their bodies without marking the snow', () => {
  for (const kind of ['wolf', 'bear', 'minion'] as const) {
    const { s, boss: foe, scene, frame } = encounter(kind)
    const player = newElf(0)
    player.x = foe.x
    player.z = foe.z + 1.3
    foe.attackPos = { x: player.x, z: player.z }
    foe.attackAt = 10_000
    if (kind === 'minion') {
      assert.equal(frame(foe.attackAt - attackSpec(foe).windup), 0)
      const arm = scene.getObjectByName('GuardArm')!
      const rest = arm.rotation.x
      assert.equal(frame(foe.attackAt - 210), 0)
      const raised = arm.rotation.x
      assert(raised > rest + 1.5)
      assert.equal(threat(s, player), 'Minion · Dodge!')
      assert.equal(frame(foe.attackAt), 0)
      assert(arm.rotation.x < raised - 0.75)
      continue
    }
    const near = kind === 'wolf' ? 'Wolf nearby' : 'Bear nearby'
    for (const ms of [attackSpec(foe).windup, 370, 210]) {
      assert.equal(frame(foe.attackAt - ms), 0)
      assert.equal(threat(s, player), near)
    }
    const part = scene.getObjectByName(kind === 'wolf' ? 'WolfJaw' : 'BearMask')!
    const wind = part.rotation.x
    assert.equal(frame(foe.attackAt - 20), 0)
    foe.attackAt = 0
    assert.equal(frame(10_045), 0)
    assert.equal(threat(s, player), near)
    const snap = part.rotation.x
    assert(kind === 'wolf' ? snap - wind > 0.4 : wind - snap > 0.26)
  }
})

test('nearby wolves share the groom, keep separate joints and shed work at a distance', () => {
  const { s, boss: wolf, scene, frame } = encounter('wolf')
  const other = spawnEnemy(s, 'wolf', { x: 3, z: 7 })
  const camera = new T.PerspectiveCamera(54, 16 / 9, 0.055, 295)
  const gl = { getContextAttributes: () => ({ antialias: true }) }
  const renderer = { getContext: () => gl } as unknown as T.WebGLRenderer
  frame(5000)
  const coats = scene.getObjectsByProperty('name', 'WolfFur') as T.Mesh<
    T.InstancedBufferGeometry,
    T.MeshLambertMaterial
  >[]
  assert.equal(coats.length, 2)
  const [a, b] = coats
  assert.notStrictEqual(a.geometry, b.geometry)
  for (const attr of ['root', 'tuft', 'normal', 'color']) {
    const data = a.geometry.getAttribute(attr)
    assert(data instanceof T.InstancedBufferAttribute)
    assert.strictEqual(data, b.geometry.getAttribute(attr))
    assert.equal(data.itemSize, 4)
  }
  const shader = (coat: typeof a) => {
    const { vertexShader, fragmentShader } = T.ShaderLib.lambert
    const program = {
      vertexShader,
      fragmentShader,
      uniforms: {},
    } as T.WebGLProgramParametersWithUniforms
    coat.material.onBeforeCompile(program, renderer)
    return program.uniforms
  }
  const ua = shader(a),
    ub = shader(b)
  assert.strictEqual(ua.coat.value, ub.coat.value)
  assert.strictEqual(ua.breeze, models.breeze)
  assert(a.material.alphaToCoverage && !a.material.transparent && a.material.depthWrite)
  assert(a.receiveShadow && !a.castShadow)
  assert.notStrictEqual(ua.pose.value, ub.pose.value)
  assert.strictEqual(ua.joint.value[2], a.parent!.getObjectByName('WolfMask')!.matrixWorld)
  assert.strictEqual(ub.joint.value[2], b.parent!.getObjectByName('WolfMask')!.matrixWorld)
  assert.notStrictEqual(ua.joint.value[2], ub.joint.value[2])
  // Check the whole pose palette, including the mirrored ear and every paw.
  const roots = a.geometry.getAttribute('root')
  const n = a.geometry.getAttribute('normal'),
    comb = a.geometry.getAttribute('tuft')
  const dir = new T.Vector3(),
    normal = new T.Vector3()
  const joints = new Set<number>()
  for (let i = 0; i < roots.count; i++) {
    const joint = roots.getW(i)
    assert(ua.joint.value[joint] instanceof T.Matrix4)
    joints.add(joint)
    dir.fromBufferAttribute(comb, i)
    normal.fromBufferAttribute(n, i)
    assert(Math.abs(dir.length() - 1) < 0.001 && Math.abs(normal.length() - 1) < 0.02)
    assert(dir.dot(normal) > -0.021, 'a lock grows into the skin')
    assert(comb.getW(i) > 0 && comb.getW(i) < 1)
    if (joint === 2) assert(roots.getZ(i) > -0.596, 'fur on the nose')
  }
  assert.equal(joints.size, 18)
  const countAt = (distance: number) => {
    camera.position.set(wolf.x, 0.8, wolf.z + distance)
    camera.lookAt(wolf.x, 0.8, wolf.z)
    camera.updateMatrixWorld()
    models.sceneryEye.set(camera.position.x, camera.position.z)
    const matrix = new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    )
    if (!a.intersectsFrustum(new T.Frustum().setFromProjectionMatrix(matrix))) return 0
    a.onBeforeRender(renderer, scene, camera, a.geometry, a.material, new T.Group())
    return a.geometry.instanceCount
  }
  const close = countAt(2)
  assert.equal(a.geometry.drawRange.count, 12)
  assert.equal(ua.bend.value, 1)
  countAt(5)
  assert(ua.bend.value > 0 && ua.bend.value < 1)
  const mid = countAt(8)
  assert.equal(a.geometry.drawRange.count, 6)
  assert.equal(ua.bend.value, 0)
  const edge = countAt(13)
  assert.equal(close, roots.count)
  assert(close > 5000 && close < 20000)
  assert(close > mid && mid > edge && edge > 0)
  // Even the first card falls below the fragment cutoff before the
  // whole animal reaches the outer culling radius.
  assert.equal(countAt(14), 0)
  assert.equal(countAt(16), 0)
  models.low = true
  try {
    assert.equal(countAt(2), 0)
  } finally {
    models.low = false
  }
  assert.equal(countAt(2), close)
  wolf.attackAt = 6000
  frame(5833)
  assert(ua.pose.value.x > 0.75 && ub.pose.value.x === 0)
  const mask = ua.joint.value[2].clone()
  frame(5990)
  assert(!ua.joint.value[2].equals(mask), 'fur must follow the lunge')
  assert.equal(b.parent!.position.x, other.x)
  s.enemies = []
  frame(6000)
  assert(!a.parent!.visible && !b.parent!.visible)
})

test('the sweep ring and its timer stay inside both the mark and the reach of the claw', () => {
  const { boss, scene, frame } = encounter()
  boss.attack = 'swing'
  const spec = attackSpec(boss)
  const reach = spec.reach + lungeReach
  for (const dx of [-2.8, 2.8]) {
    boss.attackAt = dx < 0 ? 10000 : 12000
    boss.attackPos = { x: boss.x + dx, z: boss.z }
    for (const remaining of [450, 278, 25]) {
      assert.equal(frame(boss.attackAt - remaining), 2)
      let farthest = 0,
        widest = 0
      scene.traverseVisible((o) => {
        if (!(o instanceof T.Mesh && o.geometry instanceof T.RingGeometry)) return
        const positions = o.geometry.attributes.position
        const v = new T.Vector3()
        for (let i = 0; i < positions.count; i++) {
          v.fromBufferAttribute(positions, i).applyMatrix4(o.matrixWorld)
          farthest = Math.max(farthest, dist(v, boss))
          widest = Math.max(widest, dist(v, boss.attackPos))
          assert(Number.isFinite(v.y))
        }
      })
      assert(Math.abs(farthest - reach) < 1e-5)
      assert(Math.abs(widest - spec.radius) < 1e-5)
    }
  }
})

test('The curled fingers point inwards at rest. The thumbs lead, even on the mirrored glove.', () => {
  const { boss, scene, frame } = encounter()
  const palm = new T.Vector3()
  const thumb = new T.Vector3()
  for (const yaw of [0, Math.PI]) {
    boss.yaw = yaw
    for (let i = 0; i <= 42; i++) {
      const t = 21000 + yaw * 1000 + (i * 1000) / 60
      frame(t)
    }
    const gloves = scene.getObjectsByProperty('name', 'YuleGlove')
    assert.equal(gloves.length, 2)
    for (const glove of gloves) {
      const side = glove.parent!.scale.x
      const root = glove.parent!.parent!.parent!
      const local = root.matrixWorld.clone().invert().multiply(glove.matrixWorld)
      palm.set(0, 0, -1).transformDirection(local)
      thumb.set(1, 0, 0).transformDirection(local)
      assert(palm.x * side < -0.64, 'palm faces the body')
      assert(thumb.z < -0.52, 'thumb leads the knuckles')
    }
  }
})

test('A sweep reaches the mark on the damage frame and leaves the jaw and tongue moving', () => {
  const { boss, frame, scene } = encounter()
  boss.yaw = 0
  boss.attack = 'swing'
  boss.attackAt = 20_000
  boss.attackPos = { x: boss.x, z: boss.z - 3.2 }
  frame(19_450)
  const hood = scene.getObjectByName('YuleHood')!
  const jaw = scene.getObjectByName('YuleJaw')!
  const tongue = scene.getObjectByName('YuleTongue') as T.Mesh
  const claw = scene.getObjectsByProperty('name', 'YuleArm').find((o) => o.scale.x < 0)!
  const wake = scene.getObjectByName('YuleClaws')!
  assert.equal(tongue.parent, hood)
  assert.equal(jaw.parent, hood)
  assert(!wake.visible)
  const nodes = tongue.geometry.getAttribute('position')
  const tip = () => new T.Vector3().fromBufferAttribute(nodes, nodes.count - 1)
  const idle = tip()
  for (let i = 32; i >= 1; i--) frame(20_000 - (i * 1000) / 60)
  delete boss.attack
  boss.attackAt = 0
  assert.equal(frame(20_000), 0)
  const glove = claw.getObjectByName('YuleGlove')!
  const palm = glove.localToWorld(new T.Vector3(0, -0.881, -0.066))
  assert(dist(palm, boss.attackPos) < 0.23)
  assert(Math.abs(palm.y - elevation(boss.x, boss.z) - 1.4) < 0.21)
  assert(wake.visible)
  assert(jaw.rotation.x < -0.39)
  const strike = tip()
  assert(strike.distanceTo(idle) > 0.45)
  const normals = tongue.geometry.getAttribute('normal')
  const n = new T.Vector3()
  for (let i = 0; i < nodes.count; i++) {
    assert(tongue.geometry.boundingSphere!.containsPoint(n.fromBufferAttribute(nodes, i)))
    assert(Math.abs(n.fromBufferAttribute(normals, i).length() - 1) < 1e-5)
  }
  for (let i = 1; i <= 10; i++) frame(20_000 + (i * 1000) / 60)
  assert(!wake.visible)
  assert(tip().distanceTo(strike) > 0.69)
  assert.equal(tongue.geometry.getAttribute('position'), nodes, 'reuse the ribbon')
})

test('Walking plants at least one complete boot every frame without dragging the stance foot', () => {
  const { boss, scene, frame } = encounter()
  boss.yaw = 0
  frame(30_000)
  const feet = scene.getObjectsByProperty('name', 'YuleBoot')
  let longest = 0
  const worldStep = [0, 0],
    last = [0, 0]
  for (let i = 1; i <= 112; i++) {
    boss.z -= 2.72 / 60
    frame(30_000 + (i * 1000) / 60)
    let contact = false
    for (const [j, boot] of feet.entries()) {
      const p = boot.getWorldPosition(new T.Vector3())
      const ground = elevation(p.x, p.z - 0.27)
      const y = new T.Box3().setFromObject(boot, true).min.y - ground
      assert(y > -0.041, 'heel through the ground')
      if (y < 0.048) contact = true
      worldStep[j] = y < 0.027 && Math.abs(p.z - last[j]) < 0.004 ? worldStep[j] + 1 : 0
      longest = Math.max(longest, worldStep[j])
      last[j] = p.z
    }
    assert(contact, 'lost both contacts')
  }
  assert(longest >= 22, 'each stance should carry a full half-stride')
})

test('Santa clears both walls on the walk into the square before pursuing either side', () => {
  for (const x of [-14, 18]) {
    const t = new Trial()
    t.siege()
    const boss = t.s.enemies.find((e) => e.kind === 'santa')!
    t.s.enemies = [boss]
    t.by('a', { x, z: 8 }, 0, 0)
    t.by('b', { x, z: 17 }, 0, 0)
    const scene = new T.Scene()
    const draw = visitor(scene, models)
    const gloves = scene.getObjectsByProperty('name', 'YuleGlove')
    assert.equal(gloves.length, 2)
    const bounds = new T.Box3()
    for (let i = 0; i < 12 * tune.hz && boss.z < 2; i++) {
      t.step()
      models.shadows.begin(boss.x, boss.z)
      draw(t.s, t.s.now, 1 / tune.hz, t.a)
      scene.updateMatrixWorld()
      for (const glove of gloves) {
        bounds.setFromObject(glove, true)
        if (bounds.max.z < deck.north || bounds.min.z > deck.south) continue
        // Allow a brush with window trim, but no hand inside a building.
        assert(bounds.min.x > cabin.x + 4, 'hand through cabin wall')
        assert(bounds.max.x < deck.left, 'hand across workshop deck')
      }
    }
    assert(boss.z >= 2)
    assert((boss.x - lane.x) * Math.sign(x - lane.x) > 0.5)
  }
})

test('The charging coal touches the claw and meets the same release point on a late client', () => {
  const release = 11320
  for (const yaw of [-2.85, -0.17, 0.5, 1.61]) {
    const { boss, scene, hand, frame } = encounter()
    boss.yaw = yaw
    boss.attack = 'coal'
    boss.attackAt = release + coalFlight
    boss.hitAt = release - 96
    const ground = elevation(boss.x, boss.z)
    assert.equal(frame(release - 138), 0)
    assert(hand.y > ground + 7)
    const arm = scene.getObjectsByProperty('name', 'YuleArm').find((o) => o.scale.x < 0)!
    const glove = arm.getObjectByName('YuleGlove')!
    const local = glove.worldToLocal(hand.clone())
    const p = models.geometry('YuleGlove').getAttribute('position')
    const point = new T.Vector3()
    let nearest = Infinity
    for (let i = 0; i < p.count; i++)
      nearest = Math.min(nearest, point.fromBufferAttribute(p, i).distanceTo(local))
    assert(nearest < 0.23, 'the ball must meet the fingers of the throwing hand')
    assert.equal(frame(release), 0)
    const origin = coalRelease.clone().applyAxisAngle(new T.Vector3(0, 1, 0), -yaw)
    origin.add(new T.Vector3(boss.x, ground, boss.z))
    assert(hand.distanceTo(origin) < 1e-6)
    const palm = new T.Vector3(0, 0, -1).transformDirection(glove.matrixWorld)
    assert(palm.y > 0.9, 'the wrist turns palm up at the release')
    const late = encounter()
    Object.assign(late.boss, boss)
    late.frame(release)
    assert(late.hand.distanceTo(origin) < 1e-6)
    frame(release + 17)
    assert(Number.isNaN(hand.x))
  }
})

test('one light follows the burning coal, stays dark on cancellation and flashes only on impact', async () => {
  const { assault } = await import('../src/coal.ts')
  const { s, boss, scene, hand, frame } = encounter()
  const camera = new T.PerspectiveCamera()
  const effects = assault(scene)
  const lights = () => scene.children.filter((o) => o instanceof T.PointLight)
  assert.equal(lights().length, 1)
  const [light] = lights()
  const release = 12300
  s.phase = 'siege'
  boss.attack = 'coal'
  boss.attackAt = release + coalFlight
  boss.attackPos = { x: boss.x + 3, z: boss.z + 4 }
  function draw(time: number) {
    models.powder.value = snowCover(s, time)
    frame(time)
    effects.update(s, time, boss, hand, camera)
    assert(light.visible && lights()[0] === light)
  }
  effects.prepare(camera)
  effects.reset()
  assert.equal(light.intensity, 0)
  draw(release - 138)
  assert(light.intensity > 0 && light.color.r > light.color.b)
  assert(light.position.distanceTo(hand) < 1e-6)
  draw(release)
  assert(light.position.distanceTo(hand) < 1e-6)
  const origin = light.position.clone()
  draw(release + coalFlight / 2)
  assert(Number.isNaN(hand.x))
  assert(light.intensity > 0 && light.position.distanceTo(origin) > 1)
  boss.attackAt = 0
  draw(release + coalFlight)
  assert.equal(light.intensity, 0)
  for (const kind of ['stomp', 'coal'] as const) {
    const at = s.now + 1100
    boss.attackAt = at
    boss.attack = kind
    draw(at - 80)
    assert.equal(light.intensity > 0, kind === 'coal')
    boss.attackAt = 0
    s.flashes = [{ ...boss.attackPos, kind, at, id: 1, from: boss }]
    draw(at)
    assert.equal(light.position.x, boss.attackPos.x)
    assert.equal(light.position.z, boss.attackPos.z)
    assert.equal(light.color.r > light.color.b, kind === 'coal')
    const peak = light.intensity
    draw(at + 100)
    assert(light.intensity > 0 && light.intensity < peak)
    draw(at + 400)
    assert.equal(light.intensity, 0)
  }
  draw(s.flashes[0].at)
  assert(light.intensity > 0)
  s.phase = 'working'
  draw(s.now + 1)
  assert.equal(light.intensity, 0)
})

test('A stomp holds one sole high and plants it on impact even after the attack is cleared', () => {
  const { boss, scene, frame } = encounter()
  boss.attack = 'stomp'
  boss.attackAt = 9000
  assert.equal(frame(8865), 0)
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
  frame(9040)
  const low = height()
  for (let t = 9100; t <= 9400; t += 50) frame(t)
  assert(height() > low + 0.35)
  boss.attack = 'swing'
  boss.attackAt = 11000
  assert.equal(frame(10475), 2)
})

test('An interrupted throw drops the socket immediately and relaxes without releasing', () => {
  const { boss, scene, hand, frame } = encounter()
  boss.attack = 'coal'
  boss.attackAt = 7600 + coalFlight
  frame(7450)
  const arm = scene.getObjectsByProperty('name', 'YuleArm').find((o) => o.scale.x < 0)!
  assert(arm.rotation.x > 2)
  boss.stunUntil = 8200
  boss.attackAt = 0
  delete boss.attack
  for (let t = 7460; t <= 7630; t += 10) {
    assert.equal(frame(t), 0)
    assert(Number.isNaN(hand.x))
  }
  assert(Math.abs(arm.rotation.x) < 0.3)
})

test('fallen bodies settle on the snow, stay still, and match the view of a later arrival', () => {
  for (const kind of ['wolf', 'bear', 'minion'] as const) {
    for (const side of [-1, 1]) {
      const s = newWorld()
      const e = spawnEnemy(s, kind, { x: 0, z: 6 })
      e.yaw = 0
      s.now = 50_000
      const observer = { x: 1, z: 10 }
      const view = () => {
        const scene = new T.Scene()
        const render = visitor(scene, models)
        return (dt: number) => {
          models.shadows.begin(0, 6)
          render(s, s.now + dt, 1 / 60, observer)
          scene.updateMatrixWorld()
          const bodies: number[][] = []
          let lo = Infinity,
            hi = -Infinity
          scene.traverseVisible((o) => {
            if (!(o instanceof T.Mesh) || (!o.name && o.material !== models.finished)) return
            // Card vertices describe one tuft in its own frame. Use the
            // original body vertices for the ground-contact measurement.
            if (o.geometry instanceof T.InstancedBufferGeometry) return
            const pose = o.matrixWorld.clone()
            if (o instanceof T.InstancedMesh) {
              assert.equal(o.count, 1)
              const instance = new T.Matrix4()
              o.getMatrixAt(0, instance)
              pose.multiply(instance)
            }
            bodies.push(pose.toArray())
            const points = o.geometry.getAttribute('position')
            const v = new T.Vector3()
            for (let i = 0; i < points.count; i += 3) {
              v.fromBufferAttribute(points, i).applyMatrix4(pose)
              const height = v.y - snowHeight(v.x, v.z)
              lo = Math.min(lo, height)
              hi = Math.max(hi, height)
            }
          })
          return { lo, hi, bodies }
        }
      }
      const see = view()
      const live = see(0)
      strike(s, e, 200, { x: side, z: 3 })
      s.enemies = []
      const falling = see(244)
      const rest = see(950)
      assert(rest.lo < 0.052 && rest.lo > -0.22, kind + ' meets the snow at ' + rest.lo)
      assert(rest.hi < live.hi * 0.74 && rest.hi > 0.5)
      assert(falling.hi > rest.hi && falling.hi < live.hi)
      assert.deepEqual(see(51_000), rest)
      assert.deepEqual(view()(58_000), rest)
      s.corpses = []
      assert.equal(see(60_000).bodies.length, 0)
      const next = spawnEnemy(s, kind, { x: 0, z: 6 })
      next.yaw = 0
      assert(see(61_000).hi > rest.hi * 1.33)
    }
  }
})

test('Fallen guards keep the last pose, reflections and slope in a bounded set of draws', async () => {
  const scene = new T.Scene()
  const render = visitor(scene, models)
  const me = newElf(0)
  const world = newWorld()
  const body = {
    id: 1,
    kind: 'minion' as const,
    at: 200,
    x: -8,
    z: -23,
    yaw: 2.42,
    side: -1,
    dx: 1,
    dz: -1,
  }
  const frame = (age: number) => {
    render(world, body.at + age, 1 / 60, me)
    scene.updateMatrixWorld()
  }
  world.corpses = [body]
  frame(823)
  const pose: T.Matrix4[] = []
  scene.traverseVisible((node) => {
    if (node instanceof T.Mesh && node.material === models.finished) {
      assert(!(node instanceof T.InstancedMesh))
      pose.push(node.matrixWorld.clone())
    }
  })
  assert.equal(pose.length, 5)
  const batches = () =>
    scene.children.filter(
      (q): q is T.InstancedMesh =>
        q instanceof T.InstancedMesh && q.material === models.finished && q.visible,
    )
  frame(824)
  assert.equal(batches().length, pose.length)
  for (const [i, part] of batches().entries()) {
    const matrix = new T.Matrix4()
    part.getMatrixAt(0, matrix)
    assert(matrix.determinant() > 0)
    matrix.premultiply(part.matrixWorld)
    assert(matrix.elements.every((n, j) => Math.abs(n - pose[i].elements[j]) < 0.0001))
    assert(part.castShadow && part.receiveShadow)
  }
  const matrices = batches().map((b) => b.instanceMatrix)
  const versions = matrices.map((attr) => attr.version)
  frame(1000)
  assert.deepEqual(
    matrices.map((attr) => attr.version),
    versions,
  )
  // Looking away can temporarily remove a body from the batch. A
  // different body in the same slot must still refresh all five parts.
  const original = me.x
  me.x = 80
  frame(1100)
  assert.equal(batches().length, 0)
  me.x = original
  frame(1200)
  assert.equal(batches().length, 5)
  assert.deepEqual(
    matrices.map((attr) => attr.version),
    versions,
  )
  const firstBody = new T.Matrix4()
  batches()[0].getMatrixAt(0, firstBody)
  world.corpses = [{ ...body, id: 2, x: body.x + 3 }]
  frame(1400)
  for (const [i, attr] of matrices.entries()) assert(attr.version > versions[i])
  const next = new T.Matrix4()
  batches()[0].getMatrixAt(0, next)
  assert(Math.abs(next.elements[12] - firstBody.elements[12]) > 2)

  world.corpses = Array.from({ length: tune.maxCorpses }, (_, i) => ({
    ...body,
    id: i + 1,
    x: (i % 12) - 4,
    z: 10 - Math.floor(i / 12),
    side: i % 2 ? 1 : -1,
  }))
  frame(2000)
  assert.equal(batches().length, 5)
  assert(batches().every((b) => b.count === tune.maxCorpses))
  frame(2400)
  assert.equal(
    scene.children.filter((b) => b instanceof T.InstancedMesh && b.visible).length,
    6,
  )
  world.corpses = []
  frame(2600)
  assert.equal(batches().length, 0)
  assert(!scene.children.some((b) => b instanceof T.InstancedMesh && b.visible))
})

test('settled guard batches follow the eye and keep offscreen casters on High', async () => {
  const { guardRanks } = await import('../src/guard-ranks.ts')
  const m = await loadVisitors()
  const scene = new T.Scene()
  const patrol = guardRanks(scene, m)
  const draw = visitor(scene, m, undefined, patrol)
  const s = newWorld()
  s.corpses = [-12, 12].map((z, i) => ({
    id: i + 1,
    kind: 'minion',
    at: 200,
    x: 0,
    z,
    yaw: 0,
    side: 1,
    dx: 0,
    dz: 0,
  }))
  const camera = new T.PerspectiveCamera(60, 1, 0.1, 60)
  camera.position.y = 1
  const sun = new T.DirectionalLight()
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { top: 30, bottom: -30, left: -30, right: 30, far: 160 })
  sun.shadow.camera.updateProjectionMatrix()
  const sample = (yaw: number, z: number, low: boolean) => {
    camera.rotation.y = yaw
    sun.position.set(0, 30, z)
    m.view.refresh(camera, sun, 0.03)
    m.low = low
    draw(s, 3000, 1 / 60, { x: 0, z: 0 })
    return scene.children.filter(
      (o): o is T.InstancedMesh =>
        o instanceof T.InstancedMesh && o.material === patrol.material && o.visible,
    )
  }
  for (const yaw of [0, Math.PI]) {
    const batches = sample(yaw, 0, false)
    assert.equal(batches.length, 5)
    for (const batch of batches) {
      assert.equal(batch.count, 1)
      const matrix = new T.Matrix4()
      batch.getMatrixAt(0, matrix)
      assert(Math.cos(yaw) * matrix.elements[14] < -10)
    }
  }
  // A low sun can cast the rear guard's shadow in front of us.
  assert.deepEqual(
    sample(0, 80, false).map((b) => b.count),
    [2, 2, 2, 2, 2],
  )
  assert.deepEqual(
    sample(0, 80, true).map((b) => b.count),
    [1, 1, 1, 1, 1],
  )
})

test('marching guards keep hand, boot, eye and shadow transforms when batched or recycled', async () => {
  const { guardRanks } = await import('../src/guard-ranks.ts')
  const scene = new T.Scene()
  const patrol = guardRanks(scene, models)
  const render = visitor(scene, models, undefined, patrol)
  const state = newWorld()
  const guards = Array.from({ length: 68 }, (_, i) => {
    const e = spawnEnemy(state, 'minion', { x: (i % 20) * 0.86 - 7, z: 7 - i * 0.17 })
    e.yaw = i * 0.433
    return e
  })
  let time = 100_000
  function verify(n: number) {
    state.enemies = guards.slice(0, n)
    state.now = time += 61
    models.shadows.begin(0, 3)
    render(state, state.now, 0.061, { x: 0, z: 3 })
    scene.updateMatrixWorld()
    patrol.pose()
    const sources: T.Mesh[] = []
    const draws: T.InstancedMesh[] = []
    let eyes = 0
    scene.traverseVisible((o) => {
      if (o instanceof T.Sprite) eyes++
      if (o instanceof T.InstancedMesh) draws.push(o)
      else if (o instanceof T.Mesh && o.name.startsWith('Guard')) sources.push(o)
    })
    assert.equal(eyes, n * 2)
    assert.equal(sources.length, n * 5)
    assert.equal(sources.filter((p) => p.layers.isEnabled(0)).length, 0)
    assert.equal(draws.length, n ? 4 : 0)
    const unpaired = sources.filter((p) => !p.layers.isEnabled(0))
    for (const draw of draws) {
      assert(draw.castShadow && draw.receiveShadow)
      assert(draw.boundingSphere && draw.boundingSphere.radius > 0)
      assert(draw.instanceMatrix.version > 0)
      assert.deepEqual(draw.instanceMatrix.updateRanges, [])
      for (let i = 0; i < draw.count; i++) {
        const matrix = new T.Matrix4()
        draw.getMatrixAt(i, matrix)
        assert(matrix.determinant() > 0, 'mirrored hand must be reflected on the mesh')
        matrix.premultiply(draw.matrixWorld)
        const j = unpaired.findIndex(
          (part) =>
            part.geometry === draw.geometry &&
            matrix.elements.every((x, j) => Math.abs(x - part.matrixWorld.elements[j]) < 1e-5),
        )
        assert(j >= 0, draw.name + ' missed a posed limb')
        unpaired.splice(j, 1)
      }
    }
    assert.equal(unpaired.length, 0)
  }
  verify(12)
  verify(20)
  verify(68)
  verify(3)
  verify(0)
  verify(20)
})
