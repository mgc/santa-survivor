import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnEnemy } from '../src/game/combat.ts'
import { barrelRadius, blast, inBlast, shotTargets, strike } from '../src/game/damage.ts'
import { dist } from '../src/game/geometry.ts'
import { weapons } from '../src/game/items.ts'
import { free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { slapTarget } from '../src/game/slap.ts'
import { east } from '../src/game/yard.ts'
import { Frames, receive } from '../src/wire.ts'
import { Trial } from './simulation.ts'

test('two yard barrels stay clear of the east gate firing lane and wall placement', () => {
  const t = new Trial()
  const { a, b, s } = t
  assert.deepEqual(
    s.barrels.map(({ x, z }) => [x, z]),
    [
      [-19, 4],
      [20, 7.5],
    ],
  )
  for (const powder of s.barrels) assert(free(powder, 1.1, s))
  t.by('b', east, -6, 4.3)
  assert(!shotTargets(s, b, 'shotgun').some((v) => 'explosive' in v))
  t.by('a', { x: 19.3, z: 1.56 }, 0, 0)
  a.hand = { kind: 'barricade', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  assert.equal(s.defenses.length, 1)
  assert(dist(s.barrels[1], s.defenses[0]) > barrelRadius)
  const ids = s.barrels.map((v) => v.id)
  t.next()
  assert.deepEqual(
    s.barrels.map((v) => v.id),
    ids,
  )
})

test('every melee weapon, aimed shot and grenade lights one fuse and leaves time to run', () => {
  for (const kind of weapons) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[1]
    const distance = kind === 'grenade' ? 9 : kind === 'bow' || kind === 'shotgun' ? 7 : 1.5
    t.by('a', powder, -distance, 0)
    a.hand = { kind, id: ++s.serial }
    t.ok('a', 'click')
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse, kind)
    assert.equal(s.flashes.filter((f) => f.kind === 'fuse' && f.barrelId === powder.id).length, 1)
    assert(!s.flashes.some((f) => f.kind === 'blast' && f.barrelId))
    for (let i = 0; i < tune.hz; i++) {
      t.game.input('a', { round: s.round, seq: ++t.sequence, yaw: a.yaw, x: -1, z: 0 }, s.now)
      t.step()
    }
    assert(!inBlast(s, powder, a, barrelRadius), kind)
    t.game.advance(powder.explodeAt - 1)
    assert(s.barrels.includes(powder))
    t.advance(1)
    assert(!s.barrels.includes(powder))
    assert.equal(a.hp, 100)
    assert.equal(s.flashes.filter((f) => f.kind === 'blast' && f.barrelId === powder.id).length, 1)
    t.next()
    assert.equal(s.barrels.length, 1)
  }
})

test('competing hits never reset a fuse and the wire state survives flash expiry and reconnect', () => {
  const t = new Trial()
  const { a, b, s } = t
  const powder = s.barrels[0]
  t.by('a', powder, 7, 0)
  t.by('b', powder, 0, 1.5)
  a.hand = { kind: 'bow', id: ++s.serial }
  const frames = new Frames()
  let view = structuredClone(s)
  assert.equal(frames.next(s), null)
  function sync() {
    const patch = frames.next(s)
    assert(patch)
    view = receive(view, structuredClone(patch))
    assert.deepEqual(view, s)
  }
  t.ok('b', 'f')
  t.ok('a', 'click', {}, a.yaw, 100)
  const due = s.now + tune.barrelFuse
  sync()
  assert.equal(view.barrels[0].explodeAt, due)
  t.advance(tune.windup - 100)
  assert.equal(s.flashes.filter((f) => f.kind === 'fuse').length, 1)
  t.ok('a', 'click', {}, a.yaw, 1_200)
  assert(!s.flashes.some((f) => f.kind === 'fuse'))
  assert.equal(slapTarget(b, s), undefined)
  t.advance(700)
  sync()
  assert.equal(view.flashes.length, 0)
  t.game.disconnect(a.id, s.now + 1)
  t.game.join(a.id, s.now + 30)
  sync()
  assert.equal(view.barrels[0].explodeAt, due)
  t.game.advance(due)
  t.game.advance(due)
  sync()
  assert.equal(view.barrels.length, 1)
  assert.equal(view.flashes.filter((f) => f.kind === 'blast').length, 1)
  assert.equal(b.hp, 56)
})

test('every telegraphed enemy strike can light powder when the elf sidesteps', () => {
  for (const kind of ['wolf', 'bear', 'minion', 'santa'] as const) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[1]
    t.by('a', powder, -0.3, 0)
    const e = spawnEnemy(s, kind, { x: powder.x, z: powder.z + 1.2 }, 0)
    t.step()
    assert(e.attackAt > s.now)
    assert.equal(powder.explodeAt, undefined)
    t.by('a', powder, -7, 0)
    t.game.step(e.attackAt)
    assert.equal(a.hp, 100)
    assert(!s.flashes.some((f) => f.victimId))
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse, kind)
    t.advance(tune.barrelFuse)
    assert.equal(e.hp, Math.max(0, e.maxHp - 120))
    strike(s, e, 1, a)
    assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, Number(kind === 'wolf'))
  }
})

test('a barricade stops a shot, claws and the blast that finally breaks it', () => {
  const t = new Trial()
  const { a, s } = t
  const powder = s.barrels[1]
  const wall = {
    x: powder.x - 1.2,
    z: powder.z,
    id: ++s.serial,
    kind: 'barricade' as const,
    hp: 55,
    hitAt: 0,
    fireAt: 0,
    yaw: Math.PI / 2,
  }
  s.defenses.push(wall)
  t.by('a', powder, -6, 0)
  a.hand = { kind: 'bow', id: ++s.serial }
  t.ok('a', 'click')
  assert.equal(powder.explodeAt, undefined)
  const wolf = spawnEnemy(s, 'wolf', { x: powder.x - 2.2, z: powder.z }, 0)
  t.step()
  assert(wolf.attackAt > s.now)
  t.game.step(wolf.attackAt)
  assert.equal(wall.hp, 40)
  assert.equal(powder.explodeAt, undefined)
  const point = { x: wolf.x, z: wolf.z }
  blast(s, point)
  assert.equal(wall.hp, 0)
  assert.equal(powder.explodeAt, undefined)
  blast(s, point)
  assert.equal(powder.explodeAt, s.now + tune.barrelFuse)
})

test('the bell freezes burning powder through both design votes and the last tally', () => {
  for (const last of [false, true]) {
    const t = new Trial()
    if (last) for (let i = 0; i < 4; i++) t.next()
    const { a, s } = t
    const powder = s.barrels[1]
    t.by('a', powder, -8, 0)
    a.hand = { kind: 'bow', id: ++s.serial }
    s.bank = 1
    t.game.advance(s.deadline - 450)
    t.ok('a', 'click', {}, a.yaw, 0)
    t.game.advance(s.deadline + 30)
    assert(s.barrels.includes(powder))
    t.reveal()
    if (!last) {
      assert.equal(s.phase, 'snowflake')
      t.advance(12_000)
      t.unanimous()
    }
    assert.equal(s.phase, last ? 'siege' : 'working')
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse - 450)
    t.advance(tune.barrelFuse - 451)
    assert(s.barrels.includes(powder))
    t.advance(1)
    assert(!s.barrels.includes(powder))
  }
})

test('an overdue room tick settles pre-bell explosions and defers the exact cutoff', () => {
  for (const before of [1, 0]) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[0]
    t.by('a', powder, 1.5, 0)
    a.hand = { kind: 'cane', id: ++s.serial }
    t.game.advance(s.deadline - tune.barrelFuse - before)
    t.ok('a', 'click', {}, a.yaw, 0)
    spawnEnemy(s, 'wolf', { x: powder.x, z: powder.z + 1.5 })
    t.game.advance(s.deadline + 50)
    assert.equal(s.phase, 'tally')
    assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, before)
    assert.equal(s.barrels.includes(powder), !before)
    assert.equal(a.hp, before ? 56 : 100)
  }
})
