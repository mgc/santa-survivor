import test from 'node:test'
import assert from 'node:assert/strict'
import { Shift } from '../src/game/shift.ts'
import { bearing, dist, type Vec } from '../src/game/geometry.ts'
import { clear, free } from '../src/game/movement.ts'
import { pathTo } from '../src/game/navigation.ts'
import { landing } from '../src/game/slap.ts'
import { target } from '../src/game/interaction.ts'
import { tune } from '../src/game/rules.ts'
import { tree, mill, wrap, wood, chest, obstacles, porch, limits } from '../src/game/yard.ts'
import { recipes } from '../src/game/recipes.ts'
import { starLit } from '../src/game/orders.ts'
import type { Action, Elf } from '../src/game/player.ts'
import type { Item } from '../src/game/items.ts'
import { Trial } from './simulation.ts'

const hand = (p: Elf) => p.hand
const aim = (p: Elf, q: Vec) => bearing(p, q)

test('only an explicit solo start opens a shift for one connected elf', () => {
  const g = new Shift(142, 1)
  g.join('one', 100)
  g.join('two', 100)
  g.press('one', { seq: 1, round: 0, key: 'difficulty', choice: 'hard', yaw: 0 }, 101)
  g.press('one', { seq: 2, round: 0, key: 'solo', yaw: 0 }, 102)
  assert.equal(g.s.phase, 'waiting')
  assert(!g.s.players.one.ready)
  g.press('one', { seq: 3, round: 0, key: 'ready', yaw: 0 }, 103)
  g.disconnect('two', 104)
  assert.equal(g.s.phase, 'waiting')
  g.press('one', { seq: 4, round: 0, key: 'solo', yaw: 0 }, 105)
  assert.equal(g.s.phase, 'working')
  assert.equal(g.s.dayCrew, 1)
  assert.equal(g.s.difficulty, 'hard')
  assert(g.s.orders.length)
  g.join('two', 106)
  assert.equal(g.s.days, 12)
  assert.equal(g.s.deadline, 105 + 240_000)
  assert.equal(g.s.dayCrew, 1)
})

test('Restart Game returns a solo campaign to a fresh lobby and rejects stale requests', () => {
  const t = new Trial(1, 142, 'hard', 12)
  t.ok('a', 'solo')
  t.next()
  t.a.hand = { kind: 'axe', id: ++t.s.serial }
  t.s.score = 42
  const { round } = t.s
  t.ok('a', 'restart')
  assert.equal(t.s.phase, 'waiting')
  assert.equal(t.s.round, round + 1)
  assert.equal(t.s.day, 1)
  assert.equal(t.s.score, 0)
  assert.equal(t.a.hand, null)
  assert.equal(t.s.orders.length, 0)
  assert(!t.a.ready)
  t.ok('a', 'restart')
  assert.equal(t.s.round, round + 1)
  t.ok('a', 'solo')
  t.game.press('a', { key: 'restart', round, seq: ++t.sequence, yaw: 0 }, t.s.now)
  assert.equal(t.s.phase, 'working')
  assert.equal(t.s.day, 1)
  assert(t.s.orders.length)
})

test('Play again gives the last elf three seconds plus a five-second countdown', () => {
  const t = new Trial(6)
  for (const p of Object.values(t.s.players)) p.hp = 0
  t.step()
  assert.equal(t.s.phase, 'defeat')
  const deadline = t.s.deadline
  for (const id of 'abcd') t.ok(id, 'ready')
  t.advance(60_000)
  assert.equal(t.s.readyDeadline, 0)
  t.ok('e', 'ready')
  const end = t.s.now + 8000
  assert.equal(t.s.readyDeadline, end)
  t.advance(4000)
  assert.equal(t.s.readyDeadline, end)
  assert.equal(t.s.deadline, deadline)
  t.advance(end - t.s.now - 1)
  assert.equal(t.s.phase, 'defeat')
  t.advance(1)
  assert.equal(t.s.phase, 'waiting')
  assert.equal(t.s.readyDeadline, 0)
  assert.equal(t.s.started, end)
  assert(Object.values(t.s.players).every((p) => !p.ready && p.connected))
})

test('A pair can cancel the replay clock and still return immediately on unanimity', () => {
  const t = new Trial(2)
  t.a.hp = t.b.hp = 0
  t.step()
  t.ok('b', 'ready')
  assert.equal(t.s.readyDeadline, t.s.now + 8000)
  t.advance(5000)
  t.ok('b', 'ready')
  t.advance(5000)
  assert.equal(t.s.readyDeadline, 0)
  assert.equal(t.s.phase, 'defeat')
  t.ok('a', 'ready')
  assert.equal(t.s.readyDeadline, t.s.now + 8000)
  t.ok('b', 'ready')
  assert.equal(t.s.phase, 'waiting')
  assert.equal(t.s.readyDeadline, 0)
})

test('Play again after a solo defeat returns to the lobby and waits for an explicit start', () => {
  const t = new Trial(1, 142, 'hard')
  t.ok('a', 'solo')
  t.next()
  t.a.hp = 0
  t.step()
  assert.equal(t.s.phase, 'defeat')
  const round = t.s.round
  t.ok('a', 'restart')
  assert.equal(t.s.phase, 'defeat')
  t.ok('a', 'ready')
  assert.equal(t.s.phase, 'waiting')
  assert(t.s.round > round)
  assert.equal(t.s.day, 1)
  assert.equal(t.s.dayCrew, 0)
  assert.equal(t.s.difficulty, 'easy')
  assert.equal(t.s.score, 0)
  assert.equal(t.a.hp, tune.maxHealth)
  assert(!t.a.ready && !t.s.defeated)
  t.ok('a', 'difficulty', { choice: 'medium' })
  t.advance(tune.duration)
  assert.equal(t.s.phase, 'waiting')
  t.ok('a', 'solo')
  assert.equal(t.s.phase, 'working')
  assert.equal(t.s.dayCrew, 1)
  assert.equal(t.s.difficulty, 'medium')
})

for (const ending of ['vacation', 'freedom']) {
  test(`a solo winner can return to the lobby after ${ending}, even after reconnecting`, () => {
    const t = new Trial(1, 142, 'hard')
    t.ok('a', 'solo')
    t.s.day = 5
    if (ending === 'vacation') for (const order of t.s.orders) order.done = order.qty
    t.next()
    if (ending === 'freedom') {
      t.s.enemies.find((e) => e.kind === 'santa')!.hp = t.s.retreat
      t.step()
    }
    assert.equal(t.s.phase, ending)
    t.game.disconnect('a', t.s.now)
    assert.equal(t.s.phase, ending)
    t.game.join('a')
    t.ok('a', 'ready')
    assert.equal(t.s.phase, 'waiting')
    assert.equal(t.s.difficulty, 'easy')
    assert(!t.a.ready)
  })
}

test('a lone voter can return to the lobby and welcome a disconnected teammate back', () => {
  const t = new Trial()
  t.a.hp = t.b.hp = 0
  t.step()
  t.game.disconnect('b', t.s.now)
  t.ok('a', 'ready')
  assert.equal(t.s.phase, 'waiting')
  assert(!t.a.ready && !t.b.connected)
  t.game.join('b')
  t.ok('b', 'ready')
  assert.equal(t.s.phase, 'waiting')
  t.ok('a', 'ready')
  assert.equal(t.s.phase, 'working')
  assert.equal(t.s.dayCrew, 2)
})

test('a private crew starts with all connected votes and refuses an eleventh elf', () => {
  const g = new Shift(142, 1)
  g.join('one', 100)
  g.press('one', { seq: 1, round: 0, key: 'ready', yaw: 0 }, 110)
  assert.equal(g.s.phase, 'waiting')
  const others = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
  for (const id of others) g.join(id, 120)
  assert.throws(() => g.join('eleven', 121), /slot/)
  assert.equal(new Set(Object.values(g.s.players).map((p) => p.name)).size, 10)
  for (const id of others.slice(0, -1))
    g.press(id, { seq: 1, round: 0, key: 'ready', yaw: 0 }, 122)
  assert.equal(g.s.phase, 'waiting')
  g.disconnect('ten', 123)
  assert.equal(g.s.phase, 'working')
  assert.equal(g.s.deadline, 123 + 300_000)
  g.join('ten', 124)
  assert.equal(g.s.players.ten.i, 9)
  assert.equal(g.s.players.ten.ready, false)
  assert.equal(g.s.deadline, 123 + 300_000)
  const pair = new Trial()
  assert.equal(pair.s.phase, 'working')
  assert.equal(pair.s.orders[0].qty, 11)
})

test('every working date gives four full minutes of daylight, one minute of dusk and one bell', () => {
  const t = new Trial(2)
  for (let day = 1; day <= 5; day++) {
    const { s } = t
    assert.equal(s.day, day)
    assert.equal(s.phase, 'working')
    assert.equal(s.deadline - s.started, 300_000)
    t.game.advance(s.started + 239_999)
    assert(!s.dusk && !s.enemies.length)
    t.game.advance(s.started + 240_000)
    assert(s.dusk && s.enemies.length)
    assert.equal(s.deadline - s.now, 60_000)
    t.game.advance(s.deadline - 1)
    assert.equal(s.phase, 'working')
    assert(s.dusk)
    t.bell()
    assert.equal(s.phase, 'tally')
    assert.equal(s.tally?.day, day)
    assert(!s.enemies.length)
    t.reveal()
    if ((s.phase as string) === 'snowflake') t.unanimous()
  }
  assert.equal(t.s.phase, 'siege')
})

test('a complete first toy uses two shared loads, wrapping, drop recovery and one deliberate delivery', () => {
  const t = new Trial(),
    { s, a, b } = t
  t.by('a', wood, -0.48)
  t.by('b', wood, 0.48)
  t.ok('a', 'e')
  t.ok('b', 'e')
  assert.equal(s.patches.wood, 2)
  for (const id of t.ids) {
    t.by(id, chest)
    t.ok(id, 'e')
  }
  assert.equal(s.stock.wood, 2)
  t.by('a', mill)
  t.ok('a', 'queue', { choice: 'car', qty: 1 })
  assert.equal(s.stock.wood, 0)
  assert.equal(s.made, 0)
  t.advance(recipes.car.duration)
  const toy = s.mill.output[0]
  assert.equal(s.made, 1)
  assert.equal(s.orders[0].done, 0)
  assert.equal(target(a, s)?.kind, 'mill')
  t.ok('a', 'e')
  assert.equal(hand(a), toy)
  assert.equal(s.mill.output.length, 0)
  t.by('a', tree)
  assert.match(t.send('a', 'e', {}, 0, 150)!, /wrapping/)
  assert.equal(s.parked.length, 0)
  t.ok('a', 'x')
  assert.equal(s.dropped[0].item, toy)
  assert.equal(hand(a), null)
  t.advance(tune.flight)
  t.by('b', tree, 0.65, 2.8)
  t.ok('b', 'e', {}, aim(b, s.dropped[0]))
  assert.equal(hand(b), toy)
  t.by('b', wrap)
  t.ok('b', 'e')
  assert.equal(hand(b), null)
  assert.equal(s.fold?.toy, toy)
  t.advance(tune.fold)
  assert.equal(toy.wrap, 'basic')
  assert.equal(hand(b), toy)
  t.by('a', wrap, -1)
  t.ok('a', 'f', {}, aim(a, b))
  t.advance(tune.windup - 1)
  assert.equal(hand(b), toy)
  t.advance(1)
  assert.equal(hand(b), null)
  assert.equal(s.dropped[0].item, toy)
  const d = s.dropped[0]
  assert(free(d, 0.34, s) && clear(d, b, undefined, s))
  t.advance(tune.flight)
  t.by('a', d, 0.1, 0)
  t.ok('a', 'e')
  assert.equal(hand(a), toy)
  t.by('a', tree)
  t.ok('a', 'x')
  assert.equal(s.parked.length, 0)
  t.advance(tune.flight)
  t.ok('a', 'e')
  assert.equal(hand(a), toy)
  t.ok('a', 'e', {}, 0)
  assert.equal(hand(a), null)
  assert.deepEqual(s.parked, [{ ...toy, forDay: 1 }])
  assert.equal(s.orders[0].done, 1)
  assert.equal(s.delivered, 1)
  assert.equal(starLit(s), false)
  assert.match(t.send('a', 'e', {}, 0, 150)!, /wrapped/)
  assert.equal(s.parked.length, 1)
})

test('Space hops with the item wherever E has a target, without using it', () => {
  const t = new Trial(),
    { a, s } = t
  t.by('a', wood)
  t.ok('a', 'jump')
  t.step(6)
  assert(a.y > 0)
  assert.equal(a.hand, null)
  assert.equal(s.patches.wood, 4)
  t.step(30)
  assert.equal(a.y, 0)
  a.hand = { kind: 'car', id: 21 }
  t.by('a', wrap)
  t.ok('a', 'jump')
  t.step(8)
  assert(a.y > 0)
  assert.equal(s.fold, null)
  a.hand.wrap = 'fancy'
  t.by('a', tree)
  t.ok('a', 'jump')
  t.step(8)
  assert(a.y > 0)
  assert.equal(s.parked.length, 0)
  assert.equal(hand(a)?.id, 21)
})

test('slaps respect windup, cooldown and occlusion; every visible load is recoverable without backpack loss', () => {
  const t = new Trial(),
    { s, a, b } = t
  const items: Item[] = [
    { id: 7, kind: 'bundle', items: ['wood', 'berry', 'ore', 'wisp'] },
    { id: 8, kind: 'wand' },
    { id: 9, kind: 'bow' },
    { id: 10, kind: 'trap' },
    { id: 11, kind: 'robot' },
    { id: 12, kind: 'console', wrap: 'ribbon' },
    { id: 13, kind: 'sled' },
  ]
  b.pack[1] = { kind: 'axe', id: 100 }
  for (const item of items) {
    t.by('a', { x: 0, z: 0 }, 0, 1.3)
    t.by('b', { x: 0, z: 0 }, 0, 0)
    b.hand = item
    t.advance(tune.cooldown)
    t.ok('a', 'f')
    const at = a.swingAt
    t.advance(tune.windup)
    assert.equal(b.hand, null)
    assert.equal(b.pack[1]?.kind, 'axe')
    const d = s.dropped[0]
    assert(dist(d, b) < 1.5 && free(d, 0.34, s) && clear(b, d, undefined, s))
    assert.equal(s.dropped.length, 1)
    assert.equal(d.item, item)
    t.ok('a', 'f')
    assert.equal(a.swingAt, at)
    t.advance(tune.flight)
    t.ok('b', 'e', {}, aim(b, d))
    assert.equal(hand(b), item)
    assert.equal(s.dropped.length, 0)
  }
  assert.equal(b.hp, 100)
  t.advance(tune.cooldown)
  t.ok('a', 'f')
  b.x = 3
  t.advance(tune.windup)
  assert.equal(s.dropped.length, 0)
  t.advance(tune.cooldown)
  const post = porch[0]
  t.by('a', post, 0, 0.77)
  t.by('b', post, 0, -0.77)
  assert(!clear(a, b))
  const hit = a.swingAt
  t.ok('a', 'f')
  t.advance(tune.windup)
  assert.equal(a.swingAt, hit)
  assert.match(t.send('a', 'snatch', {}, 0, 150)!, /reach/)
})

test('the snatch exchange preserves identity and rejects full hands, range and hidden targets', () => {
  const t = new Trial(),
    { s, a, b } = t
  t.by('a', { x: 0, z: 0 })
  t.by('b', { x: 0, z: 0 }, 0, 0)
  const present = { id: 19, kind: 'train' as const, wrap: 'bag' as const }
  b.hand = present
  a.hand = { kind: 'bundle', items: ['wood'], id: 7 }
  assert.match(t.send('a', 'snatch')!, /Empty/)
  t.ok('a', 'x')
  assert.equal(s.dropped.length, 1)
  t.ok('a', 'snatch')
  assert.equal(hand(a), present)
  assert.equal(hand(b), null)
  t.ok('b', 'snatch', {}, Math.PI)
  assert.equal(hand(b), present)
  b.x = 10
  assert.match(t.send('a', 'snatch')!, /reach/)
  assert.equal(s.dropped.length, 1)
})

test('a fenced goal can fit Santa but have no incoming step at his radius', () => {
  const santa = { x: 18, z: 1 }
  const gap = { x: 22, z: -2 }
  const radius = 0.94
  assert(free(gap, radius))
  assert.deepEqual(pathTo(gap, gap, radius), [gap])
  let checks = 0
  const route = pathTo(santa, gap, radius, () => {
    checks++
    return false
  })
  assert.deepEqual(route, [])
  assert(checks <= 50, 'only the two 5 × 5 endpoint searches should run')
  assert(pathTo(santa, gap, 0.32).length > 1)
})

test('long sight lines still catch grazing contacts on both axes with and without clearance', () => {
  for (const { x, z, w, d } of obstacles) {
    for (const pad of [0, 0.32]) {
      const a = { x: x - 8, z: z + d + pad - 1e-6 }
      const b = { x: x + 8, z: a.z }
      const c = { x: x - w - pad + 1e-6, z: z + 8 }
      const e = { x: c.x, z: z - 8 }
      assert(!clear(a, b, undefined, undefined, undefined, pad))
      assert(!clear(c, e, undefined, undefined, undefined, pad))
    }
  }
})

test('landing stays clear at the south fence, gate post, tree, corner and chute', () => {
  const t = new Trial(),
    { a, b, s } = t
  for (const q of [
    { x: 0, z: 26.3 },
    { x: 22.35, z: 3.46 },
    { x: tree.x, z: tree.z + 1.8 },
    { x: limits.left + 0.4, z: limits.south - 0.4 },
    { x: mill.x, z: mill.z + 1.02 },
  ]) {
    Object.assign(b, q)
    for (let i = 0; i < 24; i++) {
      a.aim = (i * Math.PI) / 12
      const pos = landing(a, b, s)
      assert(free(pos, 0.34, s) && clear(b, pos, undefined, s), JSON.stringify([q, pos]))
    }
  }
})

test('a parked loaded sled and a standing teammate cannot hide a parcel or consume it on pickup', () => {
  const t = new Trial(),
    { s, a, b } = t
  const at = { x: 0, z: 8 }
  t.by('a', at, 0, 0)
  const present = { id: ++s.serial, kind: 'bird' as const, wrap: 'fancy' as const }
  a.hand = present
  t.ok('a', 'x')
  const cargo = { id: ++s.serial, kind: 'axe' as const }
  s.sleds.push({
    ...at,
    id: ++s.serial,
    cargo: [cargo],
    riders: [],
    pusher: '',
    vx: 0,
    vz: 0,
    yaw: 0,
  })
  t.by('b', at, 0, 1.26)
  t.advance(tune.flight)
  assert.equal(target(b, s)?.drop?.item, present)
  t.ok('b', 'e')
  assert.equal(b.hand, present)
  assert.equal(s.sleds[0].cargo[0], cargo)
  assert.equal(s.dropped.length, 0)
  t.by('a', tree)
  t.by('b', tree, 1, 2.5)
  t.ok('b', 'e')
  assert.deepEqual(s.parked, [{ ...present, forDay: 1 }])
})

test('recoverable landings at open sides of each solid stay in line of sight and within one reach', () => {
  const t = new Trial(),
    { s, a } = t
  let total = 0
  for (const box of obstacles) {
    for (const [dx, dz] of [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ]) {
      const point = { x: box.x + dx * (box.w + 0.36), z: box.z + dz * (box.d + 0.36) }
      if (!free(point, tune.radius, s)) continue
      a.aim = bearing(point, box)
      const d = landing(a, point, s)
      assert.ok(
        free(d, tune.radius, s) &&
          clear(point, d, undefined, s) &&
          dist(point, d) < tune.reach.drop,
        JSON.stringify([point, box, d]),
      )
      total++
    }
  }
  assert(total > obstacles.length * 2)
})

test('stale, malformed, oversized and repeated packets cannot move twice or bypass pickup capacity', () => {
  const t = new Trial(),
    { game, s, a } = t
  const frame = { round: s.round, seq: 2, x: 1e9, z: 1e9, yaw: 0 }
  game.input('a', { ...frame, yaw: NaN, seq: 3 }, s.now)
  game.input('a', frame, s.now)
  game.input('a', { ...frame, x: -1, seq: 1 }, s.now)
  t.step()
  assert.equal(a.ack, 2)
  assert(a.x > 0 && Math.hypot(a.vx, a.vz) <= tune.speed)
  t.advance(500)
  t.step(2)
  assert.equal(a.vx, 0)
  // Leave one spare log so the fifth pickup tests capacity, not an empty pile.
  s.patches.wood = tune.capacity + 1
  t.by('a', wood)
  const key = { round: s.round, seq: 4, key: 'e', yaw: 0 } as const
  for (const attack of [
    null,
    {},
    0,
    { ...key, yaw: Infinity },
    { ...key, seq: 4.3 },
    { ...key, key: '__proto__' },
    { ...key, choice: {} },
    { ...key, round: s.round - 1 },
    { ...key, id: NaN },
  ]) {
    game.press('a', attack as Action, s.now)
  }
  assert.equal(a.hand, null)
  game.press('a', key, s.now)
  game.press('a', { ...key, seq: 5 }, s.now + 30)
  game.press('a', key, s.now + 160)
  assert.equal(s.patches.wood, tune.capacity)
  t.sequence = 6
  for (let n = 1; n < tune.capacity; n++) t.ok('a', 'e')
  assert.match(t.send('a', 'e', {}, 0, 150)!, /full/)
  assert.equal(s.patches.wood, 1)
  assert.deepEqual(hand(a), {
    kind: 'bundle',
    items: ['wood', 'wood', 'wood', 'wood'],
    id: s.serial,
  })
})

test('disconnect releases a visible load without erasing the campaign; reconnect keeps worn equipment and resets the sequence', () => {
  const t = new Trial(),
    { s, a, b, game } = t
  a.hand = { kind: 'car', id: 27, wrap: 'ribbon' }
  a.pack[2] = { id: 12, kind: 'bow' }
  s.stock.wood = 19
  const finish = s.deadline
  game.disconnect('a', s.now + 200)
  assert.equal(s.phase, 'working')
  assert.equal(a.connected, false)
  assert.equal(a.hand, null)
  assert.equal(s.dropped[0].item.id, 27)
  assert.equal(s.stock.wood, 19)
  assert.equal(b.connected, true)
  game.join('a', s.now + 500)
  assert.equal(a.connected, true)
  assert.equal(a.pack[2]?.kind, 'bow')
  assert.equal(a.ack, 0)
  assert.equal(s.deadline, finish)
  game.leave('a', s.now + 150)
  assert.equal(s.dropped.length, 2)
  assert(!('a' in s.players))
  game.join('new', s.now)
  assert.equal(s.players.new.i, 0)
  assert.equal(s.phase, 'working')
  assert.equal(s.stock.wood, 19)
})
