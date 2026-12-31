import assert from 'node:assert/strict'
import { test } from 'node:test'
import { movement } from '../src/client/keys.ts'
import { flightTime } from '../src/game/drops.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { canStow } from '../src/game/items.ts'
import { speed, walk } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { limits, timber } from '../src/game/terrain.ts'
import { wornHat } from '../src/game/world.ts'
import { bench, smallTrees } from '../src/game/yard.ts'
import { Trial, trialMap } from './simulation.ts'

// Keep the landing zone clear for a full jump from Timber Run.
trialMap(5)

test('skis cost two wood and two sticks per pair and land individually at the Workbench', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', bench)
  s.stock.wood = s.stock.stick = 4
  s.owned.push('walk')
  for (const choice of ['skis', 'shoes'])
    assert.equal(t.send('a', 'craft', { choice }), 'Design not learned')
  s.owned.push('skis')
  const batch = { choice: 'skis', qty: 2 }
  for (const k of ['wood', 'stick'] as const) {
    s.stock[k]--
    const stock = { ...s.stock }
    assert.equal(t.send('a', 'craft', batch), 'Need 1 ' + k)
    assert.deepEqual(s.stock, stock)
    assert.equal(s.dropped.length, 0)
    s.stock[k]++
  }
  t.ok('a', 'craft', batch)
  assert.equal(s.stock.wood, 0)
  assert.equal(s.stock.stick, 0)
  assert.equal(s.dropped.length, 2)
  assert.notEqual(s.dropped[0].item.id, s.dropped[1].item.id)
  for (const d of s.dropped) {
    assert.equal(d.item.kind, 'skis')
    assert.equal(canStow(d.item), false)
    assert.deepEqual(d.from, bench)
  }
  t.advance(Math.max(...s.dropped.map(flightTime)))
  assert.equal(a.footwear, null)
  assert.equal(b.footwear, null)
  const [first, second] = s.dropped
  t.ok('a', 'e', {}, bearing(a, first))
  assert.deepEqual(a.footwear, first.item)
  assert.equal(b.footwear, null)
  t.by('b', second, 0, 0.55)
  t.ok('b', 'e')
  assert.deepEqual(b.footwear, second.item)
  assert.equal(s.dropped.length, 0)
})

test('unstrapping either pair gives a brief safe fall, a single drop and a free handoff', () => {
  for (const kind of ['skis', 'shoes'] as const) {
    const t = new Trial()
    const { a, b, s } = t
    t.by('a', { x: 0, z: 12 }, 0, 0)
    const pair = (a.footwear = { id: ++s.serial, kind })
    const axe = (a.hand = { id: ++s.serial, kind: 'axe' })
    a.skiGlide = kind === 'skis'
    a.vz = a.skiGlide ? -tune.skiTopSpeed : 0
    t.send('a', 'unstrap')
    assert.equal(a.footwear, null)
    assert.equal(a.skiGlide, false)
    assert(a.slip?.riseAt && !a.slip.water)
    t.send('a', 'unstrap')
    t.send('a', 'jump')
    assert.equal(a.vy, 0)
    t.step(23)
    assert.equal(a.slip, null)
    assert.equal(a.hp, tune.maxHealth)
    assert.equal(a.hand, axe)
    assert.equal(a.knock, null)
    assert.equal(s.dropped.length, 1)
    const [drop] = s.dropped
    assert.deepEqual(drop.item, pair)
    assert(dist(a, drop) <= tune.reach.drop)
    t.by('b', drop, 0, 0.6)
    t.ok('b', 'e')
    assert.deepEqual(b.footwear, pair)
    t.send('a', 'unstrap')
    assert.equal(s.dropped.length, 0)
    assert.equal(a.slip, null)
  }
})

test('jumping, riding, lifting and downed elves keep their footwear', () => {
  for (const state of [{ y: 1 }, { vy: 1 }, { sled: 1 }, { horse: 'front' }, { hp: 0 }, {}]) {
    const t = new Trial()
    const { a, b, s } = t
    const pair = (a.footwear = { id: ++s.serial, kind: 'skis' })
    Object.assign(a, state)
    if (!Object.keys(state).length) b.on = a.id
    t.send('a', 'unstrap')
    assert.equal(a.footwear, pair)
    assert.equal(s.dropped.length, 0)
    assert.equal(a.slip, null)
  }
})

test('changing footwear keeps the hat and full belt, and returns the old pair for another elf', () => {
  const t = new Trial()
  const { s, a, b } = t
  s.owned.push('walk', 'shoes', 'skis')
  t.by('a', bench)
  const old = (a.footwear = { kind: 'shoes', id: ++s.serial })
  const hand = (a.hand = { kind: 'axe', id: ++s.serial })
  const pack = (a.pack = a.pack.map(() => ({ kind: 'axe', id: ++s.serial })))
  s.crowns[++s.serial] = { by: a.id, at: s.now, kind: 'wolfHat', yaw: 0, x: a.x, z: a.z }
  s.stock.wood = s.stock.stick = 2
  t.ok('a', 'craft', { choice: 'skis' })
  const skis = s.dropped[0]
  t.advance(flightTime(skis))
  t.ok('a', 'e')
  assert.deepEqual(a.footwear, skis.item)
  assert.equal(wornHat(s, a), 'wolfHat')
  assert.deepEqual(a.hand, hand)
  assert.deepEqual(a.pack, pack)
  assert.deepEqual(
    s.dropped.map((d) => d.item),
    [old],
  )
  const [shoes] = s.dropped
  t.advance(flightTime(shoes))
  t.by('b', shoes, 0, 0.55)
  t.ok('b', 'e')
  assert.deepEqual(b.footwear, old)
  t.next()
  assert.deepEqual(a.footwear, skis.item)
  assert.deepEqual(b.footwear, old)
  t.game.disconnect(a.id, s.now)
  assert.deepEqual(t.game.join(a.id).footwear, skis.item)
  t.game.leave(a.id, s.now)
  assert.deepEqual(
    s.dropped.filter((d) => d.item.kind === 'skis').map((d) => d.item),
    [skis.item],
  )
  assert.equal(t.game.join(a.id).footwear, null)
})

function run(kind: 'skis' | 'shoes', at = { x: 0, z: 16 }) {
  const t = new Trial()
  const { s, a } = t
  t.by('a', at, 0, 0)
  s.owned.push('walk', 'skis', 'shoes')
  a.footwear = { kind, id: ++s.serial }
  function step(ticks: number, forward: number, yaw = Math.PI, coast = false, side = 0) {
    const input = movement(yaw, forward, side, false, coast)
    for (let i = 0; i < ticks; i++) walk(a, input, 1 / tune.hz, [], s)
    return Math.hypot(a.vx, a.vz)
  }
  return { a, step, pace: speed(a, s) }
}

test('skis match snowshoes on level ground and carry a few metres of momentum between kicks', () => {
  const shoes = run('shoes')
  const skis = run('skis')
  assert.equal(skis.pace, shoes.pace)
  assert.equal(skis.step(12, 1), shoes.step(12, 1))
  assert.equal(skis.a.z, shoes.a.z)
  const start = skis.a.z
  assert(skis.step(6, 0) > shoes.step(6, 0))
  assert(skis.a.skiGlide)
  assert.equal(skis.step(30, 0), 0)
  assert(!skis.a.skiGlide)
  assert(skis.a.z - start > 2 && skis.a.z - start < 4)
})

test('skis need a push, then coast down Timber Run with sled steering, a speed cap and braking', () => {
  const { a, step, pace } = run('skis', timber)
  assert.equal(step(30, 0), 0)
  const push = step(9, 1)
  const glide = step(25, 0, Math.PI, true)
  assert(glide > push && glide > 2 * pace && glide <= tune.skiTopSpeed)
  assert(a.skiGlide)
  assert(a.z > timber.z + 10)
  step(2, 0, Math.PI - 0.2, true)
  assert(a.vx > 0)
  step(3, 0, Math.PI, true, 1)
  assert(a.vx < 0)
  assert(step(8, -1) < pace)
  assert(!a.skiGlide)
  for (let i = 0; i < 5 && a.vz > tune.skiGlideMin; i++) step(1, -1)
  assert.equal(step(30, 0), 0, 'releasing the brake at low speed keeps the skis planted')
})

test('skis raise a normal jump by about 15% without replacing the crow hat boost', () => {
  function peak(kind?: 'skis' | 'shoes', hat = false) {
    const t = new Trial()
    const { a, s } = t
    if (kind) a.footwear = { kind, id: ++s.serial }
    if (hat) s.crowns[++s.serial] = { by: a.id, at: s.now, kind: 'crowHat', yaw: 0, x: a.x, z: a.z }
    t.ok('a', 'jump')
    let height = 0
    for (let i = 0; i < 40; i++) {
      t.step()
      height = Math.max(height, a.y)
    }
    return height
  }
  const boots = peak()
  const skis = peak('skis')
  assert.equal(peak('shoes'), boots)
  assert(skis > boots * 1.12 && skis < boots * 1.18)
  const boosted = peak('skis', true)
  assert.equal(boosted, peak(undefined, true))
  assert(boosted > skis)
})

test('jumping during a descent preserves takeoff velocity until landing, with or without W', () => {
  for (const held of [false, true]) {
    const t = new Trial()
    const { a, s } = t
    t.by('a', timber, 0, 0)
    s.owned.push('walk', 'skis')
    const skis = (a.footwear = { kind: 'skis', id: ++s.serial })
    const step = (forward: boolean) => {
      const u = movement(Math.PI, +forward, 0, false, !forward)
      t.game.input('a', { ...u, round: s.round, seq: ++t.sequence }, s.now)
      t.step()
    }
    for (let i = 0; i < 32; i++) step(held || i < 12)
    assert(a.skiGlide && a.vz > 15)
    const { z, vx, vz } = a
    t.ok('a', 'jump', {}, Math.PI, 0)
    assert.equal(a.vy, tune.skiJump)
    let ticks = 0
    do {
      step(held)
      ticks++
      assert.equal(a.vz, vz)
      assert.equal(a.vx, vx)
      assert(a.skiGlide)
    } while ((a.y || a.vy) && ticks < 40)
    assert(ticks > 15 && ticks < 40)
    assert(Math.abs(a.z - z - (vz * ticks) / tune.hz) < 1e-6)
    assert.deepEqual(a.footwear, skis)
    assert.equal(a.knock, null)
  }
})

test('skiing uphill shortens the glide and a tree stops the downhill run', () => {
  const hill = run('skis', { x: 12, z: -70 })
  const flat = run('skis')
  for (const { step } of [flat, hill]) step(12, 1, 0)
  assert(hill.step(8, 0) < flat.step(8, 0))
  const tree = smallTrees.get('forest11')!
  const trees = run('skis', { x: tree.x, z: tree.z - 4 })
  trees.step(9, 1)
  assert.equal(trees.step(30, 0), 0)
  assert(trees.a.z < tree.z && dist(trees.a, tree) < 1.5)
})

test('a tree crash releases one pair of skis and hand cargo, then another elf can wear the skis', () => {
  const t = new Trial()
  const { s, a, b } = t
  s.owned.push('walk', 'skis')
  s.day = 3
  s.lastStormDay = 2
  const skis = (a.footwear = { kind: 'skis', id: ++s.serial })
  const axe = (a.hand = { kind: 'axe', id: ++s.serial })
  const bow = (a.pack[0] = { kind: 'bow', id: ++s.serial })
  t.by('a', timber, 0, 0)
  const step = (forward: number) => {
    const input = movement(Math.PI, forward, 0, false, !forward)
    t.game.input('a', { ...input, round: s.round, seq: ++t.sequence }, s.now)
    t.step()
  }
  let top = 0
  for (let i = 0; i < 120 && !a.knock; i++) {
    step(i < 12 ? 1 : 0)
    top = Math.max(top, Math.hypot(a.vx, a.vz))
  }
  assert(top > 23 && top <= tune.skiTopSpeed)
  const fall = a.knock!
  assert.equal(fall.cause, 'fall')
  assert.equal(fall.ride, 'skis')
  assert(dist(fall.from, fall.to) > 1)
  assert.equal(dist(a, fall.to), 0)
  assert.equal(a.hp, 65)
  assert.equal(b.hp, 100)
  assert.equal(a.skiGlide, false)
  assert.equal(a.hand, null)
  assert.deepEqual(
    s.dropped.map((d) => d.item),
    [axe, skis],
  )
  assert(s.dropped.every((d) => d.thrown))
  const pair = s.dropped[1]
  assert(dist(a, pair) < tune.reach.drop)
  assert.equal(dist(fall.from, pair.from), 0)
  assert.equal(a.footwear, null)
  assert.deepEqual(a.pack[0], bow)
  for (let i = 0; i < 10; i++) step(-1)
  assert.equal(dist(a, fall.to), 0)
  for (let i = 0; i < 10; i++) step(-1)
  assert(a.vz < 0)
  assert.equal(a.knock?.id, fall.id)
  assert.equal(a.hp, 65)
  t.by('b', pair, 0, 0.2)
  t.ok('b', 'e', {}, bearing(b, pair))
  assert.deepEqual(b.footwear, skis)
  assert.equal(a.footwear, null)
  assert.deepEqual(
    s.dropped.map((d) => d.item),
    [axe],
  )
})

test('a slow approach stops safely and a fast glancing scrape preserves tangential speed', () => {
  for (const glance of [false, true]) {
    const t = new Trial()
    const { a, s } = t
    t.by('a', { x: limits.right - tune.radius - 0.04, z: 10 }, 0, 0)
    a.footwear = { kind: 'skis', id: ++s.serial }
    a.vx = glance ? 3 : 8
    a.vz = glance ? 19 : 0
    t.step()
    assert.equal(a.knock, null)
    assert.equal(a.hp, 100)
    assert.equal(a.footwear.kind, 'skis')
    assert.equal(s.dropped.length, 0)
    assert(Math.abs(a.vx) < 0.01)
    if (glance) assert(a.vz > 17)
  }
})
