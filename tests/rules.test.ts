import test from 'node:test'
import assert from 'node:assert/strict'
import { Shift } from '../src/game/shift.ts'
import { landing } from '../src/game/slap.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld, type World } from '../src/game/world.ts'
import { newElf, type Action } from '../src/game/player.ts'
import { target } from '../src/game/interaction.ts'
import { free, clear, walk } from '../src/game/movement.ts'
import { dist, type Vec } from '../src/game/geometry.ts'
import { mill, tree, wood, berry } from '../src/game/yard.ts'

const car = (id: number) => ({ kind: 'car' as const, id })

function pair() {
  const game = new Shift()
  let now = 1_000_000,
    seq = 0
  game.join('a')
  game.ready('a', now)
  game.join('b')
  game.step(now + 10000)
  assert.equal(game.s.phase, 'waiting')
  assert.equal(game.s.deadline, 0)
  now += 10000
  game.ready('b', now)
  const s = game.s,
    a = s.players.a,
    b = s.players.b
  assert.equal(s.deadline - now, 180000)
  function tick(ms: number) {
    now += ms
    game.step(now)
  }
  function act(id = 'a', key: Action['key'] = 'e', yaw = 0, step = 150) {
    now += step
    return game.press(id, { key, seq: ++seq, round: s.round, yaw }, now)
  }
  return { game, tick, act, s, a, b }
}
function atMill(p: Vec, offset = 0) {
  Object.assign(p, { x: mill.x + offset, z: mill.z + 1.2 })
}
test('two players pool loads, preserve surplus and block until the chute clears', () => {
  const { s, a, b, act, tick } = pair()
  atMill(a, -0.6)
  atMill(b, 0.6)
  a.bag = ['wood', 'wood', 'wood']
  b.bag = ['berry', 'berry', 'wood']
  act()
  assert.deepEqual(s.machines.mill.stock, { wood: 3, berry: 0 })
  act('b')
  assert.equal(s.machines.mill.finish, s.now + 12000)
  assert.deepEqual(s.machines.mill.stock, { wood: 2, berry: 1 })
  a.bag = ['berry', 'wood']
  act()
  assert.deepEqual(s.machines.mill.stock, { wood: 3, berry: 2 })
  tick(11849)
  assert.deepEqual(s.machines.mill.output, null)
  tick(1)
  assert.deepEqual(s.machines.mill.output, car(1))
  assert.equal(s.machines.mill.finish, 0)
  tick(15000)
  assert.equal(s.total, 1)
  act('a', 'e', 0, 0)
  act('b', 'e', 0, 0)
  assert.deepEqual(a.toy, car(1))
  assert.deepEqual(b.toy, null)
  assert.deepEqual(s.machines.mill.output, null)
  assert.equal(s.machines.mill.finish, s.now + 12000)
  assert.deepEqual(s.machines.mill.stock, { wood: 1, berry: 1 })
  assert.match(act()!, /car/)
  tick(12000)
  assert.deepEqual(s.machines.mill.output, car(2))
  b.bag = ['wood']
  act('b')
  assert.deepEqual(s.machines.mill.stock, { wood: 2, berry: 1 })
  assert.deepEqual(b.toy, null)
  act('b')
  assert.deepEqual(b.toy, car(2))
  assert.deepEqual(s.machines.mill.stock, { wood: 0, berry: 0 })
})
test('limited pickups, replenishment, mixture, blocked messages, repeated packets', () => {
  const { s, a, game, act, tick } = pair()
  Object.assign(a, { x: wood.x, z: wood.z + 1.5 })
  act()
  act()
  act('a', 'e', 0, 0)
  assert.deepEqual(a.bag, ['wood', 'wood'])
  game.press('a', { round: s.round, seq: 3, key: 'e', yaw: 0 }, s.now + 120)
  assert.equal(a.bag.length, 2)
  Object.assign(a, { x: berry.x, z: berry.z + 1.5 })
  act()
  assert.equal(a.bag[2], 'berry')
  assert.match(act()!, /full/)
  assert.equal(s.patches.wood.length, 2)
  tick(tune.replenish)
  assert.deepEqual(s.patches, { wood: [], berry: [] })
})
test('slap checks reach at impact, windup, cooldown, ingredients and same-car recovery', () => {
  const { s, a, b, game, act, tick } = pair()
  a.x = 0
  a.z = 1
  b.x = 0
  b.z = 0
  b.toy = car(4)
  game.slapEnabled = false
  act('a', 'f')
  tick(300)
  assert.deepEqual(b.toy, car(4))
  game.slapEnabled = true
  act('a', 'f')
  tick(166)
  assert.deepEqual(b.toy, car(4))
  tick(1)
  assert.deepEqual(b.toy, null)
  const toy = s.dropped[0]
  assert.deepEqual(toy.toy, car(4))
  assert(free(toy, 0.46))
  assert(clear(b, toy))
  assert(dist(b, toy) < 1.5)
  act('a', 'e', 0, 25)
  assert.deepEqual(a.toy, null)
  tick(440)
  act()
  assert.deepEqual(a.toy, car(4))
  assert.equal(s.dropped.length, 0)
  const last = a.swingAt
  act('a', 'f')
  assert.equal(a.swingAt, last)
  b.bag = ['wood', 'berry']
  tick(1600)
  act('a', 'f')
  tick(180)
  assert.deepEqual(b.bag, ['wood', 'berry'])
  tick(1600)
  act('b', 'f', Math.PI)
  a.z = 3.2
  tick(180)
  assert.deepEqual(a.toy, car(4))
})
test('choose a loose car over berries and reject occlusion', () => {
  const { s, a } = pair()
  Object.assign(a, { x: berry.x, z: berry.z + 1.7 })
  s.dropped.push({ toy: car(3), x: berry.x + 0.65, z: berry.z + 1.3, at: 0, from: berry })
  assert.equal(target(a, s)?.kind, 'drop')
  assert(!clear(a, { x: berry.x, z: berry.z - 1 }))
  assert(!clear({ x: 4.92, z: 10.67 }, { x: 4.92, z: 12.07 }))
  a.x = -5.7
  a.z = -8
  assert(!target(a, s))
})
test('drop spots stay clear of posts, the chute, a trunk and the edge', () => {
  const { s, a, b } = pair()
  for (const q of [
    { x: 17, z: 26 },
    { x: -19, z: -11.8 },
    { x: 7.6, z: 0.8 },
    { x: -9, z: -5.16 },
    { x: 4.92, z: 11.92 },
  ]) {
    Object.assign(b, q)
    for (let i = 0; i < 32; i++) {
      a.aim = (i * Math.PI) / 16
      const point = landing(a, b, s)
      assert(free(point, 0.48) && clear(b, point))
    }
  }
})
function five(s: World) {
  s.total = 7
  s.parked = [1, 2, 3, 4, 5].map(car)
  s.machines.mill.output = car(7)
  Object.assign(s.players.a, { x: tree.x, z: tree.z + 2.5, toy: car(6) })
  s.players.b.bag = ['berry']
  s.machines.mill.stock = { wood: 2, berry: 1 }
  s.patches.berry = [s.deadline + 1]
}
for (const win of [true, false])
  test(
    win
      ? 'last millisecond counts, replay wipes the world'
      : 'expiry excludes a held sixth and waiting seventh, replay wipes the world',
    () => {
      const { s, a, act, game, tick } = pair()
      five(s)
      tick(tune.duration - 100)
      act('a', 'e', 0, win ? 99 : 100)
      assert.equal(s.phase, win ? 'won' : 'lost')
      assert.deepEqual(a.toy, win ? null : car(6))
      assert.equal(s.parked.length, win ? 6 : 5)
      act()
      assert.equal(s.parked.length, win ? 6 : 5)
      act('b', 'again')
      const fresh = newWorld(s.round + 1)
      fresh.now = game.s.now
      fresh.phase = 'working'
      fresh.deadline = fresh.now + 180000
      fresh.players = { a: { ...newElf(0), ready: true }, b: { ...newElf(1), ready: true } }
      assert.deepEqual(game.s, fresh)
      const n = game.s.now
      game.input('a', { x: 1, z: 0, yaw: 1, round: s.round, seq: 300 }, n)
      game.press('a', { key: 'f', round: s.round, seq: 1, yaw: 0 }, n)
      game.step(n + 35)
      assert.equal(game.s.players.a.x, 0)
      assert.equal(game.s.players.a.ack, 0)
    },
  )
test('replacement waits for readiness in the same room with clean hands', () => {
  const { game, s } = pair()
  five(s)
  game.leave('a', s.now)
  game.join('c')
  assert.equal(game.s.phase, 'waiting')
  assert.equal(game.s.players.c.i, 0)
  game.ready('c', s.now + 300)
  assert.equal(game.s.phase, 'working')
  assert.deepEqual(game.s.players.b.bag, [])
})
test('malformed, oversized and stale movement is bounded', () => {
  const { s, game, tick, a } = pair()
  const input = { round: s.round, x: 1e9, z: 1e9, yaw: 0, seq: 2 }
  game.input('a', { ...input, yaw: NaN, seq: 3 }, s.now)
  game.input('a', input, s.now)
  game.input('a', { ...input, x: -9, seq: 1 }, s.now)
  tick(34)
  assert.equal(a.ack, 2)
  assert(a.x > 0 && Math.hypot(a.vx, a.vz) <= tune.speed)
  tick(500)
  tick(33)
  assert.equal(a.vx, 0)
})
test('timed clear running routes from mill to patches and delivery fir', () => {
  for (const [name, goal, expected] of [
    ['logs', { x: -6.8, z: 19.3 }, 5],
    ['berries', { x: 11.1, z: 10 }, 5],
    ['fir', { x: 5.55, z: -0.3 }, 3],
  ] as const) {
    const elf = newElf(0)
    atMill(elf)
    let i = 0
    for (; i < 210 && dist(elf, goal) > 0.22; i++)
      walk(elf, { x: goal.x - elf.x, z: goal.z - elf.z, yaw: 0 }, 1 / tune.hz)
    console.log(name, i / tune.hz, 's')
    assert(Math.abs(i / tune.hz - expected) < 0.55)
  }
})

test('delivered toys stay parked when either player tries to pick them up', () => {
  const { s, a, b, act } = pair()
  s.parked = [car(2)]
  for (const p of [a, b]) Object.assign(p, { x: tree.x, z: tree.z + 2.4 })
  assert.equal(act('a'), 'Bring a red car')
  assert.equal(act('b'), 'Bring a red car')
  assert.equal(a.toy, null)
  assert.equal(b.toy, null)
  assert.deepEqual(s.parked, [car(2)])
})
test('a fence post blocks a slap and a grab even inside the distance limit', () => {
  const { s, a, b, act, tick } = pair()
  Object.assign(a, { x: 4.92, z: 12.03 })
  Object.assign(b, { x: 4.92, z: 10.68, toy: car(1) })
  act('a', 'f')
  tick(220)
  assert.equal(a.swingAt, 0)
  assert.deepEqual(b.toy, car(1))
  s.dropped = [{ toy: car(2), x: b.x, z: b.z, from: b, at: s.now - tune.flight }]
  act('a')
  assert.deepEqual(a.toy, null)
  assert.equal(s.dropped.length, 1)
})
test('a struck carrier can get their own car back and a full bag cannot steal it', () => {
  const { s, a, b, act, tick } = pair()
  Object.assign(a, { x: 0, z: 1, bag: ['wood', 'berry', 'wood'] })
  Object.assign(b, { x: 0, z: 0, toy: car(3) })
  act('a', 'f')
  tick(185)
  tick(450)
  const drop = s.dropped[0]
  assert.match(act('a', 'e', Math.atan2(drop.x - a.x, a.z - drop.z))!, /Empty/)
  assert.equal(a.bag.length, 3)
  act('b', 'e', Math.atan2(drop.x - b.x, b.z - drop.z))
  assert.deepEqual(b.toy, car(3))
  assert.equal(s.dropped.length, 0)
})
test('the timer freezes a partially complete job and rejects late interactions', () => {
  const { s, a, b, act, tick } = pair()
  atMill(a)
  atMill(b, 1)
  tick(tune.duration - 500)
  a.bag = ['berry', 'wood', 'wood']
  act()
  const due = s.machines.mill.finish
  tick(400)
  assert.equal(s.phase, 'lost')
  tick(15000)
  act('b')
  assert.equal(s.machines.mill.finish, due)
  assert.equal(s.total, 0)
  assert.deepEqual(b.toy, null)
})
