import assert from 'node:assert/strict'
import test from 'node:test'
import { exposed } from '../src/client/aim.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { flightEnd, shotTargets, throwPoint, weaponStats } from '../src/game/damage.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { cabin, fences, snowPile, spawn, wood } from '../src/game/yard.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

function armed() {
  const t = new Trial()
  t.by('a', { x: 0, z: 12 }, 0, 0)
  t.by('b', t.a, 5, 0)
  t.a.hand = { kind: 'snowball', id: ++t.s.serial }
  t.a.yaw = 0
  return t
}

test('the pile is usable on day one, leaves room for the wood run and supplies fresh throws', () => {
  const t = new Trial()
  const { a, s } = t
  const west = fences.find((f) => f.x < cabin.x && Math.abs(f.z - snowPile.z) < f.d)!
  assert(west.x + 1 < snowPile.x && snowPile.x < cabin.x - 5)
  assert(Math.abs(cabin.z - snowPile.z) < 3.73)
  const bow = { kind: 'bow', id: ++s.serial } as const
  a.hand = bow
  for (const start of spawn) {
    t.by(a.id, start, 0, 0)
    for (let i = 0; i < 100 && dist(a, wood) > 1.85; i++) {
      const d = dist(a, wood)
      t.game.input(
        a.id,
        {
          round: s.round,
          seq: ++t.sequence,
          yaw: bearing(a, wood),
          x: (wood.x - a.x) / d,
          z: (wood.z - a.z) / d,
        },
        s.now,
      )
      t.step()
      assert.notEqual(target(a, s)?.kind, 'snowball')
    }
    assert.equal(target(a, s)?.patch?.id, 'wood')
  }
  t.by('a', snowPile)
  assert.equal(target(a, s)?.kind, 'snowball')
  t.ok('a', 'e')
  assert.equal(a.pack[0], bow)
  assert.equal(a.hand.kind, 'snowball')
  const first = a.hand.id
  t.ok('a', 'e')
  assert.equal(a.hand.id, first)
  t.ok('a', 'click', {}, Math.PI / 2)
  assert.equal(s.snowballs[0].id, first)
  t.ok('a', 'e', {}, 0)
  assert.notEqual(a.hand.id, first)
  assert.equal(a.hand.kind, 'snowball')
  const second = a.hand
  t.ok('a', 'click', {}, Math.PI / 2)
  assert.equal(a.hand, second, 'cooldown does not consume a new snowball')
  t.ok('a', 'click', {}, Math.PI / 2, weaponStats.snowball.cooldown)
  assert.equal(a.hand, null)
  assert.equal(s.snowballs[0].id, second.id)
})

test('one delayed hit deals one damage to a single foe without blood or splash damage', () => {
  for (const kind of ['wolf', 'bear', 'minion', 'santa'] as const) {
    const t = armed()
    const { s, a } = t
    const foe = spawnEnemy(s, kind, { x: 0, z: 6 })
    const ready = foe.readyAt
    const behind = spawnEnemy(s, 'minion', { x: 0, z: 4 })
    const remote = replica(t.game)
    t.ok('a', 'click')
    const g = s.snowballs[0]
    assert.equal(a.hand, null)
    assert.equal(s.grenades.length, 0)
    assert.deepEqual(remote.sync().snowballs, [g])
    t.game.advance(g.releaseAt)
    assert.equal(foe.hp, foe.maxHp)
    t.game.advance(g.landAt + 1)
    assert.equal(foe.hp, foe.maxHp - 1)
    assert.equal(foe.readyAt, ready, 'a hit never shortens an existing recovery')
    if (kind === 'bear' || kind === 'wolf') {
      assert(foe.z < 6)
      if (kind === 'bear') assert.equal(foe.hitBy, a.id)
    } else {
      assert.equal(foe.z, 6)
      assert.equal(foe.stunUntil, 0)
    }
    assert.equal(behind.hp, behind.maxHp)
    assert.equal(a.hp, 100)
    assert.equal(s.blood.length, 0)
    assert.equal(s.snowballs.length, 0)
    assert.deepEqual(
      s.flashes.map((f) => f.kind),
      ['snow'],
    )
    assert.equal(s.flashes[0].damage, kind === 'santa' ? 1 : undefined)
    if (kind === 'santa') assert.equal(s.flashes[0].enemyKind, 'santa')
    const copy = remote.sync()
    assert.equal(copy.enemies.find((e) => e.id === foe.id)?.hp, foe.hp)
    assert.equal(copy.snowballs.length, 0)
  }
})

test('a snowball knocks a wolf or bear away from the throw and interrupts its bite', () => {
  for (const kind of ['wolf', 'bear'] as const) {
    const t = armed()
    const { s, a } = t
    const foe = spawnEnemy(s, kind, { x: a.x, z: a.z - 1.5 }, 0)
    t.step()
    const bite = foe.attackAt
    const before = dist(a, foe)
    assert(bite > s.now)
    t.ok('a', 'click', {}, 0, 0)
    const ball = s.snowballs[0]
    t.game.advance(ball.releaseAt)
    assert.equal(foe.attackAt, bite)
    t.game.advance(ball.landAt)
    assert(s.now < bite)
    assert(dist(a, foe) > before + 0.6)
    assert.equal(foe.attackAt, 0)
    assert(foe.stunUntil > s.now && foe.readyAt > s.now)
    t.game.step(bite)
    assert.equal(a.hp, 100)
    assert(!s.flashes.some((f) => f.kind === 'wolfBite' || f.kind === 'bearBite'))
  }
})

test('a direct throw bursts against the body and never travels past maximum range', () => {
  const reach = weaponStats.bow.range
  for (const range of [1.5, 3, 7, 9, 16, 23, reach, reach + 0.38]) {
    const t = armed()
    const { a, b, s } = t
    t.by('a', { x: 0, z: 24 }, 0, 0)
    t.by('b', a, 0, -range)
    // At the limit, aim slightly right. The offset of the throwing hand
    // must not shorten the range of a shot that just catches a shoulder.
    t.ok('a', 'click', {}, range > reach ? 0.07 : 0)
    const g = s.snowballs[0]
    assert(dist(g, a) <= weaponStats.snowball.range)
    t.game.advance(g.landAt)
    assert.equal(b.hp, 99, 'player at ' + range)
    const hit = s.flashes.find((f) => f.kind === 'snow')!
    assert(dist(hit, b) < 0.55)
    assert(hit.height! > 0.65, 'contact height ' + hit.height + ' at ' + range)
  }
})

test('throwing past the pile uses the clear bow sightline when the mitten would hit snow', () => {
  const t = armed()
  const { a, b, s } = t
  t.by('a', snowPile, 0, 1.7)
  t.by('b', a, -1.5, -2.6)
  a.yaw = bearing(a, b)
  assert.deepEqual(shotTargets(s, a, 'bow'), [b])
  assert.deepEqual([...exposed(s, a, 'snowball')], [b.id])
  t.ok('a', 'click')
  t.game.advance(s.snowballs[0].landAt)
  assert.equal(b.hp, 99)
  assert(dist(s.flashes[0], b) < 0.55)
})

test('snowballs keep the original aim tolerance and hit an off-centre target 18 metres away within half a second', () => {
  for (const offset of [1.4, 2]) {
    const t = armed()
    const { a, b, s } = t
    t.by('a', { x: 0, z: 24 }, 0, 0)
    t.by('b', a, offset, -18)
    a.yaw = 0
    const aimed = offset === 1.4
    assert.deepEqual(shotTargets(s, a, 'snowball'), aimed ? [b] : [])
    assert.deepEqual(shotTargets(s, a, 'bow'), [])
    assert.deepEqual([...exposed(s, a, 'snowball')], aimed ? [b.id] : [])
    t.ok('a', 'click', {}, 0)
    const start = s.now
    const g = s.snowballs[0]
    assert(g.releaseAt - start <= 100)
    t.game.advance(start + 200)
    assert.equal(b.hp, 100)
    t.game.advance(start + 500)
    assert.equal(b.hp, aimed ? 99 : 100)
    t.game.advance(g.landAt + 1)
    assert.equal(s.snowballs.length, 0)
    assert.equal(s.flashes.length, 1)
    assert.equal(b.hp, aimed ? 99 : 100)
    if (!aimed) assert(Math.abs(dist(a, s.flashes[0]) - weaponStats.bow.range) < 0.1)
  }
})

test('a player can dodge or intercept a snowball after release', () => {
  for (const intercept of [false, true]) {
    const t = armed()
    const { s, a, b } = t
    t.by('b', a, 0, -8)
    assert.deepEqual([...exposed(s, a, 'snowball')], [b.id])
    t.ok('a', 'click', {}, 0)
    const g = s.snowballs[0]
    t.game.advance(g.releaseAt)
    t.by('b', a, 3, -8)
    if (intercept) {
      const point = throwPoint(g, (g.releaseAt + g.landAt) / 2, { ...g.from })
      t.by('b', point, 0, 0)
    }
    t.game.advance(g.landAt)
    assert.equal(b.hp, intercept ? 99 : 100)
    assert.equal(s.blood.length, 0)
    assert.equal(s.flashes.length, 1)
    const f = s.flashes[0]
    assert.equal(f.kind, 'snow')
    if (intercept) assert(dist(f, b) < 0.55)
    else assert(dist(f, g) < 0.01)
  }
})

test('a snowball splashes on powder or cover without igniting a fuse or hurting anyone behind it', () => {
  for (const wall of [false, true]) {
    const t = armed()
    const { s, a, b } = t
    t.by('b', a, 0, -7)
    const at = { x: a.x, z: a.z - 5, id: ++s.serial }
    if (wall) s.defenses.push({ ...at, kind: 'barricade', yaw: 0, hp: 180, hitAt: 0, fireAt: 0 })
    else s.barrels.push({ ...at, explosive: true })
    assert.deepEqual([...exposed(s, a, 'snowball')], [])
    assert(flightEnd(s, a, 'snowball').z >= at.z)
    t.ok('a', 'click')
    t.advance(1200)
    assert.equal(b.hp, 100)
    assert.equal(s.snowballs.length, 0)
    assert(s.barrels.every((v) => v.explodeAt === undefined))
    assert.deepEqual(
      s.flashes.map((f) => f.kind),
      ['snow'],
    )
    assert(s.flashes[0].z >= at.z)
    assert(s.flashes[0].height! > 0.65, 'puff on the face of the cover')
  }
})

test('the last point of health counts and a lethal snowball still gives just one puff', () => {
  const t = armed()
  const { a, b, s } = t
  t.by('b', a, 0, -4)
  b.hp = 1
  b.hitAt = s.now
  t.ok('a', 'click')
  t.game.advance(s.snowballs[0].landAt)
  assert.equal(b.hp, 0)
  assert.equal(s.blood.length, 0)
  assert.deepEqual(
    s.flashes.map((f) => f.kind),
    ['down', 'snow'],
  )
  assert.equal(s.flashes[0].victimId, b.id)
})

test('a spent snowball never carries into the next day and an unthrown one can travel in the belt', () => {
  const t = armed()
  const { s, a } = t
  const belt = { kind: 'snowball', id: ++s.serial } as const
  a.pack[0] = belt
  t.game.advance(s.deadline - 200)
  t.ok('a', 'click', {}, 0, 0)
  assert.equal(s.snowballs.length, 1)
  t.next()
  assert.equal(s.snowballs.length, 0)
  assert.equal(a.pack[0], belt)
})
