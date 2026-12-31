import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { treeScale } from '../src/tree-wire.ts'
import { Follow } from '../src/camera.ts'
import {
  beds,
  bedStep,
  doorstep,
  entry,
  exitMat,
  loftScale,
  loftX,
  porchDoor,
} from '../src/game/interior.ts'
import { center as faceCenter } from '../src/faces/geometry.ts'
import { newElf } from '../src/game/player.ts'
import { newWorld } from '../src/game/world.ts'
import type { Bundle, DefenseKind, GearItem } from '../src/game/items.ts'
import { elevation } from '../src/game/terrain.ts'
import { cabin, tree, wrap } from '../src/game/yard.ts'
import { elfSupport, snowDepth } from '../src/game/snowpack.ts'
import { snowHeight } from '../src/snow.ts'
import { PackedSnow } from '../src/packed-snow.ts'
import { snowWake } from '../src/snow-wake.ts'

test('each bed can be found from the runner and its sleeper stays in frame on tall screens', () => {
  const rig = new Follow()
  for (const [w, h] of [[1280, 720], [1024, 768], [390, 844]]) {
    rig.resize(w, h)
    for (const [i, bed] of beds.entries()) {
      const p = Object.assign(newElf(i), entry)
      rig.reset(p)
      rig.update(p, 1 / 60)
      const foot = new T.Vector3(bed.x, 1.95, bed.z).project(rig.camera)
      assert(Math.abs(foot.x) < 1 && Math.abs(foot.y) < 1)
      Object.assign(p, bedStep(i), { sleepRound: 1 })
      for (let frame = 0; frame < 30; frame++) rig.update(p, 1 / 60)
      for (const edge of [-0.4, 0.4]) {
        const x = loftX + (bed.pillowX + edge) / loftScale
        const hat = new T.Vector3(x, 2.3, bed.pillowZ / loftScale).project(rig.camera)
        assert(Math.abs(hat.x) < 1 && Math.abs(hat.y) < 1, `${w}×${h}, bed ${i}`)
      }
    }
    rig.update(newElf(0), 1 / 60)
    assert.equal(rig.camera.filmOffset, 0)
  }
})

test('the cabin camera tracks through the centre of the rug and lets the elf walk out of frame', () => {
  const rig = new Follow()
  rig.resize(1440, 810)
  const p = Object.assign(newElf(0), entry)
  rig.reset(p)
  rig.update(p, 1 / 60)
  const start = rig.camera.position.clone()
  p.x += 0.1
  p.z -= 0.1
  rig.update(p, 1 / 60)
  assert(rig.camera.position.x > start.x && rig.camera.position.z < start.z)
  for (const x of [5.4, 1.1, 0, -1.1, -5.4]) {
    p.x = loftX + x / loftScale
    p.z = 2.17 / loftScale
    rig.update(p, 1 / 60, [], undefined, undefined, true)
    const chest = new T.Vector3(p.x, 1.2 / loftScale, p.z).project(rig.camera)
    assert(Math.abs(chest.x) < 0.001 && Math.abs(chest.y) < 0.6)
    assert.equal(rig.camera.rotation.y, 0)
  }
  Object.assign(p, exitMat)
  rig.update(p, 1 / 60, [], undefined, undefined, true)
  assert(rig.camera.position.distanceTo(start) < 0.001)
  const hat = new T.Vector3(p.x, 3, p.z).project(rig.camera)
  assert(hat.y < -1)
})

test('the porch view frames the elf against the door until they aim or move', () => {
  const rig = new Follow()
  const s = newWorld()
  s.phase = 'working'
  const p = newElf(0)
  s.players[p.id] = p
  Object.assign(p, doorstep, { yaw: 0, face: Math.PI, useCue: 'door' })
  rig.resize(1280, 720)
  const settle = () => {
    for (let i = 0; i < 45; i++) rig.update(p, 1 / 60, [p], undefined, s)
    return rig.camera.position.clone()
  }
  rig.reset(p)
  const porch = settle()
  const door = new T.Vector3(porchDoor.x, 2.2, porchDoor.z).project(rig.camera)
  const elf = new T.Vector3(p.x, 1.2, p.z).project(rig.camera)
  assert(Math.abs(door.x) < 0.01 && Math.abs(elf.x) < 0.01 && elf.y < door.y)
  for (const kind of ['bow', 'barricade'] as const) {
    rig.reset(p)
    p.vx = 0
    p.hand = { kind, id: 1 }
    assert(settle().distanceTo(porch) < 0.01)
    if (kind === 'bow') p.drawing = { at: 0, item: 1 }
    else p.vx = 1
    assert(settle().distanceTo(porch) > 0.1)
    p.drawing = null
  }
})

// Camera framing is checked in projection, including both ends of the orbit.
test('All ten hats and the base elf fit when the carrier tilts the view up', () => {
  const players = Array.from({ length: 10 }, (_, i) => newElf(i))
  const root = players[0]
  root.x = 2.62
  root.z = 10.04
  root.yaw = 0
  for (let i = 1; i < players.length; i++) players[i].on = players[i - 1].id
  for (const [w, h] of [
    [1280, 720],
    [1440, 900],
  ]) {
    const rig = new Follow()
    rig.reset(root)
    rig.resize(w, h)
    for (const pitch of [-0.18, 0.166, 0.66]) {
      rig.pitch = pitch
      for (let i = 0; i < 120; i++) rig.update(root, 1 / 60, players)
      for (const y of [0, 9 * 1.76 + 2]) {
        const q = new T.Vector3(root.x, elevation(root.x, root.z) + y, root.z).project(rig.camera)
        assert(q.y < 0.97 && q.y > -0.97, 'outside frame at ' + [w, h, y, pitch, q.y])
      }
    }
  }
})

test('the follow camera sees the elf over windblown banks at the feet of trees', () => {
  const s = newWorld()
  Object.assign(s, { phase: 'working', day: 3, lastStormDay: 2, weather: 'sun' })
  const p = newElf(0)
  s.players[p.id] = p
  const rig = new Follow()
  rig.resize(1280, 720)
  // Some of the highest drifts sit on top of a pre-existing mound around
  // a trunk. Check the line to the face against the combined surface.
  for (const [x, z, yaw] of [
    [-42.35, 20.6, 0],
    [48.85, 7.6, Math.PI],
    [-25.25, -73, Math.PI / 2],
  ]) {
    Object.assign(p, { x, z, yaw })
    rig.reset(p)
    for (let i = 0; i < 60; i++) rig.update(p, 1 / 60, [p], undefined, s)
    const eye = rig.camera.position
    const face = elevation(x, z) + snowDepth(x, z, elfSupport(false)) + faceCenter
    const span = Math.hypot(eye.x - x, eye.z - z)
    assert(span > 3)
    for (let d = 0.82; d < span; d += 0.1) {
      const t = d / span
      const bank = snowHeight(x + (eye.x - x) * t, z + (eye.z - z) * t, 1)
      assert(face + (eye.y - face) * t > bank, 'hidden face at ' + [x, z, d])
    }
  }
})

test('turning away from either side of the cabin door clears the lanterns', () => {
  for (const [x, yaw] of [
    [-8, 2.3293],
    [-16.1, -2.33],
  ]) {
    const elf = Object.assign(newElf(0), { x, z: -1, yaw })
    const rig = new Follow()
    rig.resize(1440, 900)
    for (const pitch of [-0.18, 0, 0.166, 0.3, 0.47]) {
      rig.reset(elf)
      rig.pitch = pitch
      rig.update(elf, 1)
      for (const lamp of [-13.286, -10.539]) {
        const gap = rig.camera.position.distanceTo(new T.Vector3(lamp, 2.222, -3.48))
        assert(gap > 0.84 || rig.camera.near > gap + 0.31, 'lantern at ' + [x, pitch, gap])
        if (pitch === -0.18) assert(Math.abs(rig.camera.rotation.x) < 0.09, 'steep porch turn')
      }
    }
  }
})

async function loadModels() {
  // The only DOM access during this test is for the shared radial shadow texture.
  const canvas = {
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }
  Reflect.set(globalThis, 'document', { createElement: () => canvas })
  try {
    const { Models } = await import('../src/models.ts')
    return new Models()
  } finally {
    Reflect.deleteProperty(globalThis, 'document')
  }
}

test('Wrapping stays below the roof and in view from both ends and behind the table', () => {
  const s = newWorld(),
    elf = newElf(0)
  s.phase = 'working'
  s.fold = {
    owner: elf.id,
    toy: { kind: 'car', id: 1 },
    wrap: 'basic',
    duration: 3200,
    finish: 3200,
  }
  const follow = new Follow()
  follow.resize(1280, 720)
  for (const [x, z] of [
    [0, 1.5],
    [0, -1.5],
    [-2.24, 0.18],
    [2.28, 0.16],
  ]) {
    Object.assign(elf, { x: wrap.x + x, z: wrap.z + z, yaw: Math.atan2(-x, z) })
    for (const pitch of [-0.18, 0.166, 0.94]) {
      follow.reset(elf)
      follow.pitch = pitch
      for (let i = 0; i < 40; i++) follow.update(elf, 1 / 30, [elf], undefined, s)
      const q = new T.Vector3(wrap.x, 1.86, wrap.z + 0.14).project(follow.camera)
      assert(
        Math.abs(q.x) < 0.55 && Math.abs(q.y) < 0.51 && Math.abs(q.z) < 1,
        'parcel at ' + [x, z, pitch],
      )
      assert(follow.camera.position.y < 4.7)
      assert.equal(follow.yaw, elf.yaw)
    }
  }
})

test('Defeat frames the fallen crew above the replay vote, including on a late arrival', async () => {
  await loadModels()
  const { aftermath } = await import('../src/aftermath.ts')
  const s = newWorld(),
    late = newElf(2)
  s.phase = 'defeat'
  s.players[late.id] = late
  for (const [x, z] of [
    [10.32, -76.5],
    [-38.5, -10.61],
    [10.24, -5.34],
  ]) {
    const crew = [0, 1].map((i) => ({ ...newElf(i), x: x + 2.1 * i, z: z + 0.36 * i, hp: 0 }))
    s.defeated = crew
    const camera = new Follow().camera
    camera.aspect = 16 / 9
    const shot = aftermath()
    for (const time of [0, 3.5, 7]) {
      const actors = shot(s, late, time, camera)
      assert.deepEqual(
        actors.map((p) => [p.id, p.x, p.z]),
        crew.map((p) => [p.id, p.x, p.z]),
      )
      for (const p of actors) {
        const q = new T.Vector3(p.x, elevation(p.x, p.z) + 0.36, p.z).project(camera)
        assert(
          Math.abs(q.x) < 0.85 && Math.abs(q.z) < 1 && q.y < 0.82 && q.y > -0.44,
          'fallen elf at ' + [x, z, time],
        )
      }
    }
  }
})

test('The defeat camera frames boots and snowshoes above the lip of a full drift', async () => {
  await loadModels()
  const { aftermath } = await import('../src/aftermath.ts')
  const s = newWorld()
  s.phase = 'defeat'
  s.day = 2
  s.lastStormDay = 1
  s.weather = 'sun'
  const p = Object.assign(newElf(0), { x: 14.5, z: -50, hp: 0, face: 0 })
  s.defeated = [p]
  for (const shoes of [false, true]) {
    if (shoes) p.footwear = { kind: 'shoes', id: ++s.serial }
    const pack = new PackedSnow()
    pack.value = 1
    const wake = snowWake(new T.Scene(), new T.Scene(), pack)
    const shot = aftermath()
    const camera = new Follow().camera
    camera.aspect = 16 / 9
    const y = snowHeight(p.x, p.z, elfSupport(shoes))
    const shoulders = new T.Vector3(p.x, y + 0.294, p.z)
    for (const time of [0, 1.75, 3.5]) {
      const cast = shot(s, p, time, camera)
      if (!time) wake.update(s, cast, s.now, 1 / 60)
      const q = shoulders.clone().project(camera)
      assert(Math.abs(q.x) < 0.1 && Math.abs(q.y) < 0.29)
      for (let i = 1; i <= 48; i++) {
        const v = shoulders.clone().lerp(camera.position, i / 48)
        const h = snowHeight(v.x, v.z, pack.remaining(v.x, v.z))
        assert(v.y > h + 0.1, 'drift blocks shoulder at ' + [shoes, time, i])
      }
    }
  }
})

test('A full crew stays on the gate for Freedom and in frame after a defeat nearby', async () => {
  const models = await loadModels()
  const { finales } = await import('../src/endings.ts')
  for (const name of ['Breach', 'Broken', 'Wheel', 'KitPick', 'CampLight', 'CampWick'])
    models.meshes.set(name, new T.BoxGeometry())
  const scene = new T.Scene()
  const yard: [T.PointLight, T.PointLight] = [new T.PointLight(), new T.PointLight()]
  scene.add(...yard)
  const stage = finales(scene, models, yard)
  function lights() {
    const visible: T.PointLight[] = []
    scene.traverseVisible((object) => {
      if (object instanceof T.PointLight) visible.push(object)
    })
    return visible
  }
  const beam = scene.getObjectByName('Breach')!
  const camera = new Follow().camera
  camera.aspect = 16 / 9
  const s = newWorld()
  const crew = Array.from({ length: 10 }, (_, i) => newElf(i, String(i), 5))
  assert.deepEqual(lights(), yard)
  s.phase = 'siege'
  stage(s, crew, 0, camera)
  assert.deepEqual(lights(), yard)
  s.phase = 'freedom'
  for (const count of [6, 7, 8, 9, 10, 2]) {
    const { actors } = stage(s, crew.slice(0, count), 0, camera)
    assert.equal(lights().length, yard.length)
    assert(lights().every((light) => light.parent?.name === 'CampLight' && light.intensity > 0))
    assert.equal(actors.length, count)
    for (const p of actors) {
      // The flat snow on the gate beam is 7.324 m wide in art/kit.py.
      assert(Math.abs(p.x - beam.position.x) + 0.3 < 3.662 * beam.scale.x)
      const q = new T.Vector3(p.x, 1.6, p.z).project(camera)
      assert(Math.abs(q.x) < 0.92)
    }
  }
  s.phase = 'waiting'
  stage(s, crew, 0, camera)
  assert.deepEqual(lights(), yard)
  s.phase = 'defeat'
  s.defeated = crew
  for (const me of crew) {
    s.round++
    for (const t of [0, 3.5, 7]) {
      const { actors } = stage(s, [me], t, camera)
      assert.equal(actors[0].id, me.id)
      for (const p of actors) {
        const q = new T.Vector3(p.x, elevation(p.x, p.z) + 0.36, p.z).project(camera)
        assert(
          Math.abs(q.x) < 0.93 && q.y > -0.44 && q.y < 0.93,
          [me.name, p.name, t, q.x, q.y].join(' '),
        )
      }
    }
  }
})

test('A miniature in hand deploys at full scale, cargo leaves the stack intact', async () => {
  const models = await loadModels()
  const { goods } = await import('../src/goods.ts')
  for (const name of ['Runner', 'Cinches', 'Log', 'Spring', 'Palisade', 'TurretGun', 'TurretBase'])
    models.meshes.set(name, new T.BoxGeometry())
  const scene = new T.Scene(),
    hand = new T.Group(),
    view = goods(scene, models)
  scene.add(hand)
  const me = newElf(0)
  const s = newWorld()
  s.players[me.id] = me
  s.phase = 'working'
  const refresh = () => {
    view.begin()
    if (me.hand) view.inHand(me.hand, hand)
    view.update(s, me, 3000, 1 / 60, () => {})
    view.finish()
  }
  for (const kind of ['trap', 'turret', 'barricade', 'fountain', 'sled'] as (
    DefenseKind | 'sled'
  )[]) {
    const item: GearItem = { id: ++s.serial, kind }
    me.hand = item
    refresh()
    const small = hand.children[0]
    assert(small.scale.x < 0.6)
    me.hand = null
    const place = { id: item.id, x: 4, z: 1, yaw: 0.2 }
    if (kind === 'sled') s.sleds.push({ ...place, vx: 0, vz: 0, riders: [], pusher: '', cargo: [] })
    else s.defenses.push({ ...place, kind, fireAt: 0, hitAt: 0, hp: 40 })
    refresh()
    assert(small.parent === scene)
    assert.deepEqual(small.scale.toArray(), [1, 1, 1])
    assert(Math.abs(small.rotation.y + 0.2) < 0.0001)
  }
  const bundle: Bundle = { id: ++s.serial, kind: 'bundle', items: ['wood', 'wood', 'wood', 'wood'] }
  me.hand = bundle
  refresh()
  const pose = () =>
    hand.children[0].children.map((o) => [...o.position.toArray(), ...o.scale.toArray()])
  const inHand = pose()
  me.hand = null
  s.sleds[0].cargo = [bundle]
  refresh()
  assert(!hand.children.length)
  const stack = scene.getObjectByName('Log')!.parent!
  assert.equal(stack.parent!.name, 'runner')
  assert.equal(stack.children.length, 4)
  me.hand = bundle
  s.sleds[0].cargo = []
  refresh()
  assert.deepEqual(pose(), inHand)
})

test('chocolate arcs move, shower the drinker, then stop until the shared refill', async () => {
  const models = await loadModels()
  const { fountainArt } = await import('../src/fountain.ts')
  const basin = new T.Group()
  const update = fountainArt(models).place(basin)
  const rain = basin.children.find((mesh) => mesh instanceof T.InstancedMesh)!
  update(3000, 0, 0)
  assert(rain.visible && rain.count > 0)
  const before = rain.instanceMatrix.array.slice()
  update(3160, 0, 0)
  assert.notDeepEqual(rain.instanceMatrix.array, before)
  const span = () => {
    const position = new T.Vector3()
    const matrix = new T.Matrix4()
    let radius = 0
    for (let i = 0; i < rain.count; i++) {
      rain.getMatrixAt(i, matrix)
      position.setFromMatrixPosition(matrix)
      radius = Math.max(radius, Math.hypot(position.x, position.z))
    }
    return radius
  }
  assert(span() < 0.8, 'ready jets fall into the basin')
  update(3600, 3200, 0)
  assert(rain.visible && span() > 1, 'a drink triggers a wider shower')
  update(5200, 3200, 0)
  assert(!rain.visible)
  update(63_199, 3200, 0)
  assert(!rain.visible)
  update(63_200, 3200, 0)
  assert(rain.visible && rain.count > 0 && span() < 0.8)
})

async function turretScene() {
  const models = await loadModels()
  const { turretEffects } = await import('../src/turret.ts')
  const scene = new T.Scene()
  const iron = new T.SphereGeometry(0.29)
  models.meshes.set('IronShot', iron)
  const fx = turretEffects(scene, models)
  const group = scene.children[0]
  const balls = group.children.find(
    (o) => o instanceof T.Mesh && o.geometry === iron,
  ) as T.InstancedMesh
  const sparks = group.children.find(
    (o) => o instanceof T.InstancedMesh && o !== balls,
  ) as T.InstancedMesh
  const smoke = group.children.find(
    (o) => o instanceof T.Mesh && !(o instanceof T.InstancedMesh),
  ) as T.Mesh<T.InstancedBufferGeometry>
  return { fx, group, balls, sparks, smoke }
}

test('Thirty-six simultaneous turrets and an oversized burst fit the cannonball, smoke and spark buffers', async () => {
  const { spawnEnemy } = await import('../src/game/combat.ts')
  const { place } = await import('../src/game/inventory.ts')
  const { bearing, forward } = await import('../src/game/geometry.ts')
  const { tune } = await import('../src/game/rules.ts')
  const { Trial } = await import('./simulation.ts')
  const t = new Trial()
  const { a, s } = t
  const boss = spawnEnemy(s, 'santa', { x: 0, z: -0.5 })
  for (let i = 0; i < 36; i++) {
    const pos = { x: ((i % 6) - 2.5) * 1.7, z: 2 + 1.75 * Math.floor(i / 6) }
    const yaw = bearing(pos, boss),
      dir = forward(yaw)
    Object.assign(a, { x: pos.x - 2.28 * dir.x, z: pos.z - 2.28 * dir.z, yaw })
    a.hand = { kind: 'turret', id: ++s.serial }
    assert.equal(place(s, a), undefined)
  }
  t.step()
  assert.equal(s.flashes.filter((f) => f.kind === 'turret').length, 36)
  assert(s.flashes.length <= tune.maxFlashes)
  const { fx, group, balls, sparks, smoke } = await turretScene()
  const flashes = s.flashes.filter((f) => f.kind === 'turret')
  assert(!s.flashes.some((f) => f.kind === 'hit'), 'no second spray at launch')
  assert(flashes.every((f) => f.enemyId === boss.id))
  const travel = flashes.reverse().map((f) => fx.fire(f, s.now))
  assert.equal(fx.impactAt(boss.id, boss.hitAt), s.now + Math.min(...travel) * 1000)
  fx.update(s, s.now)
  assert.equal(balls.count, 36)
  assert.equal(sparks.count, 0)
  assert(smoke.visible && smoke.geometry.instanceCount > 36)
  s.flashes = Array(tune.maxFlashes + 16).fill(flashes[0])
  for (const f of s.flashes) fx.fire(f, s.now)
  fx.update(s, s.now)
  assert.equal(balls.count, tune.maxFlashes)
  t.step()
  assert(s.flashes.length <= tune.maxFlashes)
  fx.update(s, s.now + 275)
  assert(!balls.visible && sparks.visible)
  assert(sparks.count <= sparks.instanceMatrix.count)
  assert(smoke.geometry.instanceCount <= smoke.geometry.getAttribute('origin').count)
  fx.update(s, s.now + 850)
  assert(!group.visible)
})

test('a late turret shot leaves the angled bore, arcs to its target and bursts once', async () => {
  const { fx, group, balls } = await turretScene()
  const s = newWorld()
  const d = {
    kind: 'turret' as const,
    x: -6,
    z: 7,
    yaw: 0.45,
    id: 8,
    fireAt: 500,
    hitAt: 0,
    hp: 85,
  }
  const from = { x: d.x, z: d.z }
  const f = { x: -5, z: -5, kind: 'turret' as const, id: 21, from, at: d.fireAt, enemyId: 7 }
  const gun = new T.Group(),
    base = new T.Group()
  base.add(gun)
  base.position.set(d.x, elevation(d.x, d.z), d.z)
  base.rotation.y = -d.yaw
  const matrix = new T.Matrix4()
  const pos = () => {
    balls.getMatrixAt(0, matrix)
    return new T.Vector3().setFromMatrixPosition(matrix)
  }
  const now = f.at + 365
  const travel = 1000 * fx.fire(f, now)
  assert(travel > 200 && travel < 300)
  assert.equal(fx.impactAt(7, f.at), now + travel)
  assert.equal(fx.impactAt(8, f.at), f.at)
  fx.aim(gun, d, now)
  fx.update(s, now)
  const muzzle = gun.localToWorld(new T.Vector3(0, 0.345, -1.029))
  assert(muzzle.distanceTo(pos()) < 0.00001)
  assert.equal(balls.count, 1, 'a remote client sees the shot even with a late packet')
  fx.aim(gun, d, now + 45)
  assert(gun.localToWorld(new T.Vector3(0, 0.345, -1.029)).distanceTo(muzzle) > 0.2)
  fx.update(s, now + travel / 2)
  const end = new T.Vector3(f.x, elevation(f.x, f.z) + 1.04, f.z)
  const front = new T.Vector3(f.x - d.x, 0, f.z - d.z).normalize()
  end.addScaledVector(front, -0.543) // guard plus shot radii
  assert(pos().y > (muzzle.y + end.y) / 2 + 0.15)
  fx.update(s, now + travel - 1)
  assert(pos().distanceTo(end) < 0.05)
  fx.update(s, now + travel + 1)
  assert(!balls.visible && group.visible)
  fx.reset()
  assert(!group.visible)
  assert.equal(fx.impactAt(7, f.at), f.at)
  assert.equal(fx.fire({ ...f, ...from }, now), 0)
  fx.update(s, now)
  assert(!balls.visible && group.visible, 'point blank shots burst without a backwards flight')
})

test('At a walk, a run and with upgraded boots, the planted foot holds its contact point', async () => {
  const { bootPose, stepLength } = await import('../src/stride.ts')
  const { tune } = await import('../src/game/rules.ts')
  for (const speed of [
    2.1,
    3.6,
    tune.speed,
    tune.speed * (1 + tune.walkGain),
    tune.speed * (1 + tune.snowGain),
    tune.speed * (1 + tune.walkGain + tune.snowGain),
  ]) {
    const length = stepLength(speed),
      run = Math.min(1, speed / tune.speed)
    const advance = (speed * Math.PI) / length / 60
    let contacts = 0
    for (const side of [0, 1]) {
      let planted: number | undefined
      for (let i = 1; i <= 360; i++) {
        const stride = i * advance + side * Math.PI
        const { landed, air, z } = bootPose(stride, advance, length, run)
        if (landed) {
          contacts++
          planted = undefined
        }
        if (air > 1e-6) {
          planted = undefined
          continue
        }
        const soil = z - (i * speed) / 60
        if (planted !== undefined) assert(Math.abs(planted - soil) < 1e-6, 'heel slid at ' + speed)
        planted = soil
      }
    }
    assert.equal(contacts, Math.floor((6 * speed) / length))
  }
})

test('A slide into a wall keeps head and boots in the playable view in either direction', () => {
  const a = newElf(0),
    rig = new Follow()
  rig.resize(1280, 720)
  for (const [x, z, yaw] of [
    [-4.02, -8.92, -1.69],
    [-8.98, -8.66, 1.39],
    [-2.36, -9.65, 1.62],
    [-8.98, -3.73, 2.39],
    [-15.37, -3.63, 3.08],
    [-1.68, -10.2, Math.PI],
    [-1.1, -12.15, 0],
    [7.28, -5.38, Math.PI],
    [4.92, -8.63, -1.59],
    [-1.72, -5, Math.PI],
    [14.95, -6.8, 1.56],
  ]) {
    Object.assign(a, { x, z, yaw })
    for (const pitch of [-0.18, 0.166, 0.94]) {
      rig.reset(a)
      rig.pitch = pitch
      for (let i = 0; i < 46; i++) rig.update(a, 1 / 60, [a], { x: -6.5, z: -9.2 })
      for (const y of [0, 1.84]) {
        const q = new T.Vector3(x, elevation(x, z) + y, z).project(rig.camera)
        assert(
          Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && Math.abs(q.z) <= 1,
          JSON.stringify({ x, z, yaw, pitch, y, q }),
        )
      }
    }
  }
})

test('A stopped head-on handoff clears both hats without steering the player', () => {
  for (const offset of [-0.23, 0, 0.23]) {
    const [red, blue] = [newElf(0), newElf(1)]
    Object.assign(blue, { x: 1.1, z: 6, yaw: 0 })
    Object.assign(red, {
      x: blue.x + 1.51 * Math.sin(offset),
      z: blue.z - 1.51 * Math.cos(offset),
      hand: { id: 7, kind: 'car', wrap: 'basic' },
    })
    const follow = new Follow()
    follow.resize(1280, 720)
    const centre = (p: typeof red) =>
      new T.Vector3(p.x, elevation(p.x, p.z) + 1.2, p.z).project(follow.camera).x * 640
    const settle = (boss?: typeof red) => {
      for (let f = 0; f < 64; f++) follow.update(blue, 1 / 60, [blue, red], boss)
      assert.equal(follow.yaw, 0)
      return Math.abs(centre(red) - centre(blue))
    }
    follow.reset(blue)
    assert(settle() > 74, 'carrier hidden by hat')
    const side = Math.sign(centre(blue))
    if (!offset) {
      red.x += 0.13 * side
      settle()
      assert.equal(Math.sign(centre(blue)), side, 'small turn should not swap shoulders')
      red.x = blue.x
    }
    blue.vx = 4
    settle()
    assert(Math.abs(centre(blue)) < 1, 'still offset when walking')
    blue.vx = 0
    follow.reset(blue)
    settle(red)
    assert(Math.abs(centre(blue)) < 1, 'still offset during siege')
    blue.hand = { kind: 'bow', id: 18 }
    settle()
    assert(Math.abs(centre(blue)) < 1, 'still offset when aiming')
  }
})

test('The cap clears an approaching wolf before the bite without changing aim', async () => {
  const { spawnEnemy } = await import('../src/game/combat.ts')
  const s = newWorld()
  s.phase = 'working'
  const elf = newElf(0)
  Object.assign(elf, { x: 1.1, z: 9, yaw: 0, hand: { kind: 'axe', id: ++s.serial } })
  const wolf = spawnEnemy(s, 'wolf', { x: elf.x, z: 7.5 })
  const rig = new Follow()
  rig.resize(1280, 720)
  function advance(frames: number) {
    for (let i = 0; i < frames; i++) rig.update(elf, 1 / 60, [elf], undefined, s)
    assert.equal(rig.yaw, 0)
    assert.equal(rig.pitch, 0.166)
  }
  function px(p: typeof elf | typeof wolf) {
    return (
      new T.Vector3(p.x, elevation(p.x, p.z) + (p === elf ? 1.2 : 0.7), p.z).project(rig.camera).x *
      640
    )
  }
  for (const offset of [-0.2, 0, 0.2]) {
    rig.reset(elf)
    wolf.x = elf.x + offset
    wolf.z = elf.z - 1.5
    advance(24)
    assert(Math.abs(px(elf) - px(wolf)) > 60, 'wolf hidden behind the hat')
    assert(Math.abs(px(wolf)) < 32, 'the target moved too far from the aim line')
    const side = Math.sign(px(elf))
    wolf.x = elf.x + 0.09 * side
    advance(12)
    assert.equal(Math.sign(px(elf)), side, 'small motions change shoulders')
    wolf.z = elf.z + 1.5
    advance(48)
    assert(Math.abs(px(elf)) < 1, 'wolf behind the player changed the view')
  }
  wolf.z = elf.z - 1.5
  wolf.hp = 0
  advance(36)
  assert(Math.abs(px(elf)) < 1)
})

test('opening sightlines leave the fir clear of the clock for all ten seats', () => {
  for (const [w, h] of [
    [1280, 720],
    [1440, 900],
  ]) {
    for (let i = 0; i < 10; i++) {
      const p = newElf(i)
      const rig = new Follow()
      rig.resize(w, h)
      rig.reset(p)
      rig.update(p, 1 / 60)
      const point = (x: number, y: number, z: number) => {
        const q = new T.Vector3(x, y, z).project(rig.camera)
        return { x: ((q.x + 1) * w) / 2, y: ((1 - q.y) * h) / 2 }
      }
      const ground = elevation(p.x, p.z)
      const feet = point(p.x, ground, p.z)
      const hat = point(p.x, ground + 1.81, p.z)
      const body = (feet.y - hat.y) / h
      assert(Math.abs(feet.x - w / 2) < 1)
      assert(feet.y / h > 0.77 && feet.y / h < 0.82)
      assert(body > 0.21 && body < 0.27)
      // Highest tip, center and outer points of the star at its unlit scale.
      const star = point(tree.x, 8.84 * treeScale, tree.z)
      const tip = point(tree.x, (8.84 + 0.855) * treeScale, tree.z)
      const edge = point(tree.x + 0.855 * treeScale, 8.84 * treeScale, tree.z)
      assert(tip.y > 0 && edge.x < w)
      assert(edge.x < w - 140 || tip.y > 0.115 * h, 'star touches clock for ' + p.name)
      assert(star.x > w * 0.75)
      assert(point(cabin.x, 2, -3.8).x > 0)
    }
  }
})

test('the near edge of a placement preview clears the hat without changing yaw', () => {
  const p = newElf(0)
  Object.assign(p, { x: 2.32, z: 6.11, yaw: 0 })
  const rig = new Follow()
  rig.resize(1280, 720)
  p.z = -4
  p.hand = { id: 1, kind: 'barricade' }
  rig.reset(p)
  rig.update(p, 1 / 60)
  const deck = rig.camera.position.clone()
  for (let n = 0; n < 50; n++) rig.update(p, 1 / 60)
  assert(deck.distanceTo(rig.camera.position) < 0.01, 'camera rose through the eaves')
  p.z = 6.11
  p.hand = null
  for (const kind of ['trap', 'turret', 'barricade', 'fountain', 'sled'] as const) {
    for (const pitch of [-0.18, 0.166, 0.94]) {
      rig.reset(p)
      rig.pitch = pitch
      rig.update(p, 1 / 60)
      const original = rig.camera.position.clone()
      const project = (h: number, forward: number) => {
        const q = new T.Vector3(p.x, elevation(p.x, p.z - forward) + h, p.z - forward).project(
          rig.camera,
        )
        assert(Math.abs(q.x) < 0.01 && Math.abs(q.y) < 1 && Math.abs(q.z) < 1)
        return (1 - q.y) * 360
      }
      p.hand = { id: 1, kind }
      for (let n = 0; n < 50; n++) rig.update(p, 1 / 60)
      const gap = () => project(1.86, 0) - project(0, 2.28 - 0.48)
      assert(gap() > 25, kind + ' blocked by hat · ' + gap())
      assert.equal(rig.pitch, pitch)
      p.hand = null
      for (let n = 0; n < 17; n++) rig.update(p, 1 / 60)
      assert(gap() > 25)
      for (let n = 0; n < 112; n++) rig.update(p, 1 / 60)
      assert(original.distanceTo(rig.camera.position) < 0.01)
    }
  }
})

test('Spray follows impact direction, lands in the snow and rebuilds without replaying the hit', async () => {
  await loadModels()
  const { blood, droplets } = await import('../src/blood.ts')
  const { hurt } = await import('../src/game/damage.ts')
  const { Trial } = await import('./simulation.ts')
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', { x: 0, z: 6 }, 0, 0)
  t.by('b', a, 0, -1.57)
  hurt(s, a, 15, b)
  const samples = () => {
    const out: number[][] = []
    droplets(s.blood[0], (d) => out.push([d.x, d.z, d.vz, d.duration, d.size]))
    return out
  }
  const first = samples()
  assert(first.length > 100)
  assert.deepEqual(samples(), first)
  assert(first.filter((d) => d[2] > 0).length > first.length * 0.66)
  const scene = new T.Scene(),
    pass = new T.Scene()
  const splatter = blood(scene, pass)
  const spray = scene.children[0] as T.InstancedMesh
  const marks = (pass.children[0] as T.Mesh).geometry as T.InstancedBufferGeometry
  assert(!splatter.update(s.blood, s.now + 100))
  assert.equal(spray.count, first.length)
  assert(splatter.update(s.blood, s.now + 1280))
  assert.equal(spray.count, 0)
  assert.equal(marks.instanceCount, first.length)
  const coordinates = () =>
    Array.from(marks.attributes.mark.array)
      .slice(0, marks.instanceCount * 4)
      .sort((a, b) => a - b)
  const old = coordinates()
  assert(!splatter.update(s.blood, s.now + 2300))
  splatter.reset()
  assert(splatter.update(s.blood, s.now + 4800))
  assert.equal(spray.count, 0)
  assert.deepEqual(coordinates(), old)
  splatter.reset()
  assert(!splatter.update([], s.now + 8000))
  assert.equal(marks.instanceCount, 0)
})
