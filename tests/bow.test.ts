import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { arrowMount, arrows, longbow } from '../src/archery.ts'
import {
  arrowSpeed,
  bowAim,
  drawTime,
  embedTime,
  flight,
  launch,
  maxAngle,
  maxFlight,
  trace,
} from '../src/game/bow.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { shotTargets, weaponStats } from '../src/game/damage.ts'
import { speed } from '../src/game/movement.ts'
import { elevation } from '../src/game/terrain.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function yard() {
  const t = new Trial()
  t.by('a', { x: 0, z: 10 }, 0, 0)
  t.by('b', t.a, 10, 0)
  t.a.hand = { kind: 'bow', id: ++t.s.serial }
  return t
}

test('hold never fires by itself, release uses room time and damage waits for contact', () => {
  const speeds = [],
    damage = [],
    shove = []
  for (const wait of [0, drawTime / 2, drawTime, drawTime * 3]) {
    const t = yard(),
      { a, s } = t
    const bear = spawnEnemy(s, 'bear', { x: 0, z: 7 }, 20_000)
    const pace = speed(a, s)
    t.ok('a', 'draw', {}, 0)
    assert(speed(a, s) < pace)
    t.advance(wait)
    assert.deepEqual(s.arrows, {})
    const preview = bowAim(a, s.now)
    t.ok('a', 'loose', {}, 0, 0)
    t.ok('a', 'loose', {}, 0, 0)
    assert.equal(speed(a, s), pace)
    const [arrow] = Object.values(s.arrows)
    assert.equal(Object.keys(s.arrows).length, 1)
    assert.equal(arrow.yaw, preview.yaw)
    assert.equal(arrow.angle, preview.angle)
    assert.equal(bear.hp, bear.maxHp)
    assert(!s.flashes.some((f) => f.kind === 'arrowHit'))
    speeds.push(arrowSpeed(arrow))
    t.advance(300)
    assert.equal(arrow.impact?.enemy, bear.id)
    const impacts = s.flashes.filter((f) => f.kind === 'arrowHit')
    assert.deepEqual(
      impacts.map((f) => f.shotPower),
      [arrow.power],
    )
    damage.push(bear.maxHp - bear.hp)
    shove.push(7 - bear.z)
    t.advance(500)
    assert.equal(bear.maxHp - bear.hp, damage.at(-1))
  }
  assert.deepEqual(speeds, [8, 21, 34, 34])
  assert.deepEqual(damage, [5, 26, 48, 48])
  assert(shove[0] === 0 && shove[1] > 0 && shove[2] > shove[1] && shove[2] === shove[3])
})

test('the next draw can be held through nocking but only charges once the bow is ready', () => {
  const t = yard()
  const { a, s } = t
  t.ok('a', 'click', {}, 0, 0)
  t.ok('a', 'loose', {}, 0, 0)
  assert.equal(a.fireAt, 0)
  assert.deepEqual(s.arrows, {})
  t.ok('a', 'draw', { angle: 9 }, 0, 0)
  assert.equal(a.angle, maxAngle)
  t.ok('a', 'loose', { angle: NaN }, 0, 0)
  assert.deepEqual(s.arrows, {})
  t.ok('a', 'loose', {}, 0, drawTime)
  const first = a.fireAt
  t.ok('a', 'draw', {}, 0, 30)
  const nocked = first + weaponStats.bow.cooldown
  assert.equal(a.drawing?.at, nocked)
  t.ok('a', 'draw', {}, 0, 60)
  assert.equal(a.drawing?.at, nocked)
  t.ok('a', 'loose', {}, 0, nocked - s.now + drawTime / 2)
  assert.deepEqual(
    Object.values(s.arrows).map((arrow) => arrow.power),
    [1, 0.5],
  )
})

test('a cancelled, interrupted or swapped bow cannot shoot on release', () => {
  for (const key of ['lower', 'dodge', 'equip', 'x'] as const) {
    const t = yard()
    spawnEnemy(t.s, 'wolf', { x: 0, z: 4 })
    t.ok('a', 'draw')
    t.ok('a', key, { qty: 1 }, 0, drawTime)
    assert.equal(t.a.drawing, null)
    t.ok('a', 'loose', {}, 0, 400)
    assert.deepEqual(t.s.arrows, {})
  }
})

test('the displayed arrow tip and direction coincide with launch at different elevations and draw weights', () => {
  const { s, a } = yard()
  const root = new T.Group()
  const grip = new T.Group()
  root.add(grip)
  const pose = longbow(grip)
  a.yaw = 0.67
  a.drawing = { item: a.hand!.id, at: s.now }
  root.position.set(a.x, elevation(a.x, a.z), a.z)
  root.rotation.y = -a.yaw
  for (const angle of [-0.72, 0, 0.77, maxAngle])
    for (const elapsed of [0, 500, drawTime]) {
      a.angle = angle
      const now = s.now + elapsed
      pose(a, now, a.yaw, true)
      const tip = grip.getObjectByName('Nocked arrow')!
      const shot = launch(s, a, now)
      const expected = flight(shot, 0)
      const direction = new T.Vector3(
        expected.x - shot.from.x,
        expected.y - shot.from.y,
        expected.z - shot.from.z,
      ).normalize()
      assert(tip.getWorldDirection(new T.Vector3()).negate().distanceTo(direction) < 1e-6)
      assert(
        tip
          .getWorldPosition(new T.Vector3())
          .distanceTo(new T.Vector3(expected.x, expected.y, expected.z)) < 1e-6,
      )
    }
})

test('gravity, pitch and moving targets determine the hit, even across a long tick', () => {
  const t = yard(),
    { s, a } = t
  const foe = spawnEnemy(s, 'minion', { x: 0, z: 2 })
  a.yaw = 0
  a.angle = 0.6
  assert.equal(shotTargets(s, a, 'bow').length, 0)
  a.angle = -0.5
  assert.equal(shotTargets(s, a, 'bow').length, 0)
  a.angle = 0
  assert.equal(shotTargets(s, a, 'bow')[0], foe)
  t.ok('a', 'draw', {}, 0)
  t.ok('a', 'loose', {}, 0, drawTime)
  const [arrow] = Object.values(s.arrows)
  t.advance(60)
  foe.x = 2
  t.advance(450)
  assert.equal(foe.hp, foe.maxHp)
  const hit = arrow.impact!
  assert.equal(hit.enemy, undefined)
  assert(hit.angle < 0)
  assert(Math.abs(hit.y - elevation(hit.x, hit.z)) < 0.01)
  assert(hit.z < foe.z)
})

test('fixed launches and impacts survive sync and expire 30 seconds from impact', () => {
  for (const enemy of [true, false]) {
    const t = yard(),
      { s, a } = t
    if (enemy) spawnEnemy(s, 'bear', { x: 0, z: 4 })
    const peer = replica(t.game)
    t.ok('a', 'draw', {}, 0)
    t.ok('a', 'loose', {}, 0, drawTime)
    const [arrow] = Object.values(s.arrows)
    assert.deepEqual(peer.sync().arrows, s.arrows)
    const commits = peer.commits
    t.advance(40)
    peer.sync()
    assert.equal(peer.commits, commits)
    t.advance(650)
    assert(arrow.impact)
    assert.equal(!!arrow.impact.enemy, enemy)
    assert.deepEqual(peer.sync().arrows, s.arrows)
    assert.deepEqual(peer.join().arrows, s.arrows)
    const expiry = arrow.impact.at + embedTime
    t.game.advance(expiry - 1)
    assert.equal(s.arrows[arrow.id], arrow)
    t.game.advance(expiry + 1)
    assert.deepEqual(peer.sync().arrows, {})
    assert.equal(a.hp, 100)
  }
})

test('an embedded shaft follows the head when a bear moves, turns and rears', () => {
  const t = yard()
  const foe = spawnEnemy(t.s, 'bear', { x: 0, z: 4 })
  t.shoot(0)
  const scene = new T.Scene()
  const show = arrows(scene)
  const body = new T.Group()
  const head = new T.Group()
  head.position.set(0, 1.1, -0.85)
  body.scale.setScalar(1.4)
  body.add(head)
  const mounts = new Map([[foe.id, arrowMount(body, head)]])
  assert.equal(Object.values(t.s.arrows)[0].impact?.head, true)
  body.position.set(foe.x, 0, foe.z)
  body.rotation.y = -foe.yaw
  show(t.s, t.s.now, mounts, [])
  const shaft = scene.children.find((o) => o instanceof T.Mesh)!
  const local = head.worldToLocal(shaft.position.clone())
  body.rotation.y += 1.8
  head.rotation.x = 0.6
  head.position.y += 0.18
  body.position.add(new T.Vector3(4, 2, -1))
  show(t.s, t.s.now + 500, mounts, [])
  assert(head.localToWorld(local).distanceTo(shaft.position) < 1e-6)
  show(t.s, t.s.now + embedTime, mounts, [])
  assert.equal(shaft.visible, false)
})

test('walls block arrows at point blank and shots can clear a low barricade', () => {
  const { s, a } = yard()
  a.yaw = 0
  s.defenses.push({
    kind: 'barricade',
    hp: 100,
    x: 0,
    z: 9.4,
    yaw: 0,
    id: ++s.serial,
    hitAt: 0,
    fireAt: 0,
  })
  a.angle = 0
  assert.equal(trace(s, launch(s, a, s.now), 0, maxFlight)?.ms, 0)
  s.defenses[0].z = 7
  a.angle = 0.5
  assert(trace(s, launch(s, a, s.now), 0, maxFlight)!.ms > 300)
})
