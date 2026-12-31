import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Trial, trialMap } from './simulation.ts'
import { launch, trace, bowHeight, trackCrow } from '../src/game/bow.ts'
import { coalFlight, spawnEnemy } from '../src/game/combat.ts'
import { advanceArrows, advanceSnowballs, fire, flightEnd, throwPoint } from '../src/game/damage.ts'
import { bedding, muzzleLength, newCannon, newSaw, sawSlots } from '../src/game/cannon-body.ts'
import { advanceCannonball, ballRadius, fireCannon } from '../src/game/cannon-fire.ts'
import { spawnPresent } from '../src/game/big-present.ts'
import { crowPosition } from '../src/game/crow-flight.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { pellets, spread } from '../src/game/shotgun.ts'
import { snowDepth, support } from '../src/game/snowpack.ts'
import { bridge, creek, deck, elevation, pond } from '../src/game/terrain.ts'
import { PackedSnow } from '../src/packed-snow.ts'
import { snowHeight } from '../src/snow.ts'

// An open slope where the test shots cross a drift.
trialMap(3)

// Only the shared glow needs a canvas. The tests inspect placement transforms
// and the generated warning surfaces directly, without a WebGL context.
const canvas = {
  getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
}
Reflect.set(globalThis, 'document', { createElement: () => canvas })
const { Models } = await import('../src/models.ts').finally(() =>
  Reflect.deleteProperty(globalThis, 'document'),
)
const { blastPreview } = await import('../src/blast.ts')
const { powder } = await import('../src/powder.ts')
const { assault } = await import('../src/coal.ts')
const { coalRelease } = await import('../src/visitor.ts')
const { sawView } = await import('../src/saw-view.ts')
const { cannonView } = await import('../src/cannon-view.ts')
const { presentView } = await import('../src/present-view.ts')
const { marker } = await import('../src/goods.ts')

// An open hill with a face-high drift. Both slope and depth change along a shot.
const peak = { x: 14.5, z: -50, yaw: 0 }
const surface = (x: number, z: number) => elevation(x, z) + snowDepth(x, z, 1)
function near(a: number, b: number, epsilon = 0.00001) {
  assert(Math.abs(a - b) < epsilon, a + ' should match ' + b)
}
function hill() {
  const { a, s } = new Trial()
  s.day = 2
  s.lastStormDay = 1
  s.weather = 'sun'
  a.footwear = { kind: 'shoes', id: ++s.serial }
  Object.assign(a, peak, { z: peak.z + 4 })
  return { s, a }
}

test('the rescue glow follows the hollow but stays above the bridge, deck and ice', () => {
  const scene = new T.Scene()
  const beacon = new T.Vector4()
  const pack = new PackedSnow()
  function makeMarker() {
    Reflect.set(globalThis, 'document', { createElement: () => canvas })
    try {
      return marker(scene, beacon, pack)
    } finally {
      Reflect.deleteProperty(globalThis, 'document')
    }
  }
  const show = makeMarker()
  const group = scene.children[0]
  const [halo, ring] = group.children
  const signal = { ...peak, radius: 1.4 }
  show(0, signal)
  assert(halo.visible && ring.visible)
  assert.equal(beacon.z, 0)

  pack.value = 1
  show(0, signal)
  assert(!halo.visible && !ring.visible)
  assert.equal(beacon.x, peak.x)
  assert.equal(beacon.y, peak.z)
  near(beacon.z, 1 / signal.radius)
  const point = group.children[2]
  const original = point.position.y
  pack.press(peak.x + 0.9 * signal.radius, peak.z, 0, 0, 1, 0.89)
  show(0, signal)
  assert(point.position.y < original - 0.5)
  for (const p of [
    pond,
    bridge,
    { x: creek.x, z: creek.z - 5 },
    { x: deck.left + 1, z: deck.north + 2 },
  ]) {
    show(0, p)
    assert(halo.visible && ring.visible)
    assert.equal(beacon.z, 0)
    near(group.position.y, elevation(p.x, p.z) + 0.074)
  }
  show(0, peak)
  show(1)
  assert(!group.visible)
  assert.equal(beacon.z, 0)
})

test('grenade dashes, centre and flight end agree on the snowy slope', () => {
  const { a, s } = hill()
  a.z = peak.z + 9
  a.hand = { kind: 'grenade', id: ++s.serial }
  const scene = new T.Scene()
  const preview = blastPreview(scene)
  preview(s, a)
  const ring = scene.children[0] as T.Mesh
  const points = ring.geometry.attributes.position
  for (let i = 0; i < points.count; i++)
    assert(points.getY(i) > surface(points.getX(i), points.getZ(i)))
  const marker = ring.children[0]
  near(marker.position.y, surface(peak.x, peak.z) + 0.12)
  fire(s, a, 'grenade')
  const g = s.grenades[0]
  near(g.from.y, elevation(a.x, a.z) + snowDepth(a.x, a.z, support.shoes) + 1.61)
  const end = throwPoint(g, g.explodeAt, new T.Vector3(), 1)
  near(end.y, marker.position.y + 0.02)
})

test('snowballs clear a drift to reach the raised chest and arrows embed relative to the rig', () => {
  for (const kind of ['bow', 'snowball'] as const) {
    const { s, a } = hill()
    const wolf = spawnEnemy(s, 'wolf', peak)
    const lift = snowDepth(wolf.x, wolf.z, support.paws)
    a.hand = { kind, id: ++s.serial }
    const start = s.now
    if (kind === 'snowball') {
      near(flightEnd(s, a, kind).height!, lift + 0.72)
      fire(s, a, kind)
      s.now += 300
      advanceSnowballs(s, start)
      assert.equal(wolf.hp, wolf.maxHp - 1)
    } else {
      a.angle = 0.28
      const arrow = launch(s, a, start)
      near(arrow.from.y, elevation(a.x, a.z) + snowDepth(a.x, a.z, support.shoes) + bowHeight)
      const hit = trace(s, arrow, 0, 400)!
      assert.equal(hit.target, wolf)
      const local = hit.point.y - elevation(wolf.x, wolf.z) - lift
      arrow.id = ++s.serial
      s.arrows[arrow.id] = arrow
      s.now += 400
      advanceArrows(s, new Map())
      near(arrow.impact!.y, local)
    }
  }
})

test('a shell leaves the supported gun and pellets land on the drift or the raised wolf', () => {
  const { s, a } = hill()
  const wolf = spawnEnemy(s, 'wolf', peak)
  const shot = spread(s, a, [wolf])
  const lip = elevation(a.x, a.z) + snowDepth(a.x, a.z, support.shoes) + 1.1
  near(shot.muzzle.y, lip + 1.29 * Math.sin(shot.angle))
  near(shot.hits[0].y, elevation(peak.x, peak.z) + snowDepth(peak.x, peak.z, support.paws) + 0.84)
  const paths = pellets(s, a, shot, 73)
  assert(paths.some(({ to }) => to === shot.hits[0]))
  assert(paths.some(({ to, stopped }) => stopped && Math.abs(to.y - surface(to.x, to.z)) < 1e-6))
  // A delayed effects packet should see the snow at firing time.
  s.weather = 'storm'
  delete s.lastStormDay
  const at = (s.started + s.deadline) / 2
  s.now = at
  const fresh = pellets(s, a, shot, 73)
  s.now += 500
  assert.deepEqual(pellets(s, a, shot, 73, at), fresh)
  assert.notDeepEqual(pellets(s, a, shot, 73), fresh)
})

test('the bow and shotgun agree with the dive above a snowshoed elf', () => {
  const { s, a } = hill()
  const hitAt = s.now + 94
  s.crows.push({
    id: 1,
    mode: 'dive',
    orbit: { ...peak, player: a.id },
    epoch: s.now,
    hitAt,
    start: hitAt - 1200,
    end: hitAt + 1010,
    aim: peak,
    mark: peak,
    lockedAt: hitAt - 460,
  })
  const c = s.crows[0]
  const q = crowPosition(c, s.now, s)
  const chest = elevation(a.x, a.z) + snowDepth(a.x, a.z, support.shoes) + bowHeight
  a.hand = { kind: 'bow', id: ++s.serial }
  a.drawing = { item: a.hand.id, at: s.now - 1600 }
  a.angle = Math.atan2(elevation(q.x, q.z) + q.y - chest, dist(a, q))
  a.yaw = bearing(a, q)
  trackCrow(s, a)
  assert.equal(a.drawing?.crow, c.id)
  const { target, ms } = trace(s, launch(s, a, s.now), 0, 350)!
  assert(target && 'crow' in target && target.crow === c)
  near(target.height, crowPosition(c, s.now + ms, s).y)
  s.now = hitAt
  a.drawing = null
  a.hand = { kind: 'shotgun', id: ++s.serial }
  fire(s, a, 'shotgun')
  const pellet = s.flashes.find((f) => f.spread)!.spread!.hits[0]
  near(pellet.y, elevation(peak.x, peak.z) + 1.18 + snowDepth(peak.x, peak.z, support.shoes))
})

test('a low arrow and a cannonball stop at the top of the drift', () => {
  const { s, a } = hill()
  a.angle = -0.12
  const { point } = trace(s, launch(s, a, s.now), 0, 400)!
  near(point.y, surface(point.x, point.z), 0.003)
  const c = newCannon(peak)
  s.cannon = c
  fireCannon(s, c, a.id)
  const shot = c.shot!
  shot.pitch = -0.6
  shot.from = { ...peak, y: surface(peak.x, peak.z) + 0.7 }
  s.now += 100
  advanceCannonball(s, shot.at)
  const hit = shot.impact!
  near(hit.y - surface(hit.x, hit.z), ballRadius, 0.16)
})

test('barrel, stomp and coal warnings follow each sample and the coal leaves the raised hand', () => {
  const { s } = hill()
  const camera = new T.PerspectiveCamera()
  function check(scene: T.Scene) {
    let found = false
    scene.traverseVisible((mesh) => {
      if (!(mesh instanceof T.Mesh && mesh.geometry instanceof T.PlaneGeometry)) return
      found = true
      const points = mesh.geometry.attributes.position
      for (let i = 0; i < points.count; i++) {
        const p = mesh.localToWorld(new T.Vector3().fromBufferAttribute(points, i))
        assert(p.y > surface(p.x, p.z))
      }
    })
    assert(found)
  }
  s.barrels = [{ ...peak, id: ++s.serial, explosive: true, explodeAt: s.now + 300 }]
  const barrel = new T.Scene()
  powder(barrel).update(s, s.now, camera)
  check(barrel)
  s.phase = 'siege'
  const boss = spawnEnemy(s, 'santa', { x: peak.x, z: peak.z - 4 })
  const scene = new T.Scene()
  const fx = assault(scene)
  boss.attackPos = peak
  boss.attackAt = s.now + coalFlight
  for (const attack of ['stomp', 'coal'] as const) {
    boss.attack = attack
    fx.update(s, s.now, boss, new T.Vector3(), camera)
    check(scene)
  }
  near(
    fx.spill.position.y,
    elevation(boss.x, boss.z) + snowDepth(boss.x, boss.z, support.horse) + coalRelease.y,
    0.001,
  )
})

test('the saw, present, cannon bed and muzzle rest on the same pack as their carriers', () => {
  const { s, a } = hill()
  const scene = new T.Scene()
  const m = new Models()
  for (const part of ['CannonBed', 'Carronade', 'HempGrip', 'IronShot'])
    m.meshes.set(part, new T.BoxGeometry())
  m.powder.value = 1
  const c = newCannon(peak)
  s.cannon = c
  const cannon = cannonView(scene, m, new T.PointLight())
  cannon.update(s, a, s.now, 1, new T.Vector3())
  const bed = bedding(peak, 1)
  assert(bed.y > surface(peak.x, peak.z) - 0.09)
  near(scene.getObjectByName('CannonBed')!.parent!.position.y, bed.y)
  fireCannon(s, c, a.id)
  const lip = scene
    .getObjectByName('Carronade')!
    .localToWorld(new T.Vector3(0, 0, -muzzleLength))
  near(c.shot!.from.y, lip.y, 0.02)
  s.cannon = null
  spawnPresent(s, peak)
  presentView(scene, m).update(
    s,
    a,
    s.now,
    1,
    () => {},
    () => {},
  )
  near(scene.getObjectByName('BigPresent')!.position.y, bed.y + 0.018)
  s.presents = {}
  const saw = newSaw(++s.serial, peak)
  s.saws[saw.id] = saw
  const blade = sawView(scene, m)
  for (const held of [false, true]) {
    if (held) {
      saw.liftedAt = s.now - 500
      saw.grips[a.id] = { slot: sawSlots[0], at: saw.liftedAt }
      saw.grips.b = { slot: sawSlots[1], at: saw.liftedAt }
    }
    blade.update(s, a, s.now, 1)
    assert(scene.getObjectByName('CrosscutSaw')!.position.y > snowHeight(peak.x, peak.z, 1))
  }
})
