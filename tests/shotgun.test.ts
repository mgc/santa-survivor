import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnEnemy } from '../src/game/combat.ts'
import { shotTargets } from '../src/game/damage.ts'
import { bearing, diff, dist } from '../src/game/geometry.ts'
import { pelletCount, pellets, shotgun } from '../src/game/shotgun.ts'
import { snowCover, snowDepth } from '../src/game/snowpack.ts'
import { elevation } from '../src/game/terrain.ts'
import { Trial } from './simulation.ts'

function range() {
  const t = new Trial()
  t.by('a', { x: 0, z: 8 }, 0, 0)
  t.by('b', t.a, 5, 0)
  t.a.yaw = 0
  t.a.hand = { id: ++t.s.serial, kind: 'shotgun' }
  return t
}

test('a missed shot still spreads out from one muzzle, with the same pattern on both clients', () => {
  const t = range()
  t.ok('a', 'click')
  const f = t.s.flashes.at(-1)!
  assert.equal(f.kind, 'shotgun')
  assert(f.spread)
  const { muzzle } = f.spread
  assert.deepEqual(f.spread.hits, [])
  assert(dist(t.a, muzzle) > 1)
  const paths = pellets(t.s, f.from, f.spread, f.id)
  assert.equal(paths.length, pelletCount)
  assert.deepEqual(pellets(t.s, f.from, structuredClone(f.spread), f.id), paths)
  assert.notDeepEqual(pellets(t.s, f.from, f.spread, f.id + 1), paths)
  for (const { to } of paths) {
    assert(Math.abs(diff(bearing(muzzle, to), t.a.yaw)) <= shotgun.arc)
    assert(dist(f.from, to) <= shotgun.range + 0.001)
  }
  assert(paths.some(({ to }) => to.x < -2))
  assert(paths.some(({ to }) => to.x > 2))
  assert(paths.some(({ to }) => to.y > 2))
  assert(
    paths.some(
      ({ to, stopped }) =>
        stopped && to.y === elevation(to.x, to.z) + snowDepth(to.x, to.z, snowCover(t.s)),
    ),
  )
})

test('one shell hits each wolf once and keeps the original contacts through knockback', () => {
  const t = range()
  const pack = [-2.3, 0, 2.3, 5].map((x) => spawnEnemy(t.s, 'wolf', { x, z: 1.5 }, 3000))
  const targets = shotTargets(t.s, t.a, 'shotgun')
  assert.equal(targets.length, 3)
  t.ok('a', 'click')
  const shot = t.s.flashes.at(-1)!
  assert(shot.spread)
  assert.deepEqual(
    shot.spread.hits.map((p) => p.z),
    [1.5, 1.5, 1.5],
  )
  assert(pack[1].z < 1.5)
  assert.deepEqual(
    pack.map((e) => e.maxHp - e.hp),
    [54, 54, 54, 0],
  )
  const paths = pellets(t.s, shot.from, shot.spread, shot.id)
  for (const point of shot.spread.hits) assert(paths.some(({ to }) => to === point))
  t.ok('a', 'click', {}, 0, 100)
  assert.equal(t.s.flashes.filter((f) => f.spread).length, 1)
})

test('a barricade stops its side of the spray and shields the wolf behind it', () => {
  const t = range()
  t.s.defenses.push({
    id: ++t.s.serial,
    hp: 180,
    kind: 'barricade',
    yaw: 0,
    hitAt: 0,
    fireAt: 0,
    x: -1.4,
    z: 4,
  })
  const left = spawnEnemy(t.s, 'wolf', { x: -2.25, z: 1.3 }, 3000)
  const right = spawnEnemy(t.s, 'wolf', { x: 2.25, z: 1.3 }, 3000)
  t.ok('a', 'click')
  assert.equal(left.hp, left.maxHp)
  assert.equal(right.hp, right.maxHp - 54)
  const f = t.s.flashes.at(-1)!
  assert(f.spread)
  const paths = pellets(t.s, f.from, f.spread, f.id)
  assert(paths.some(({ to, stopped }) => stopped && to.x < -0.25 && to.z >= 4))
  assert(!paths.some(({ to }) => to.x < -1 && to.z < 3))
  assert(paths.some(({ to }) => to.x > 1 && to.z < 3))
})
