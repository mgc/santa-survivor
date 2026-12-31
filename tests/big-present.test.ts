import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as A from '@automerge/automerge'
import { Trial } from './simulation.ts'
import { replica } from './replica.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { deliveryRadius } from '../src/game/big-present.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import {
  station,
  carried,
  deliverySlots,
  newCannon,
  offset,
  presentDepth,
  type BigPresent,
} from '../src/game/cannon-body.ts'
import { bearing, dist, forward } from '../src/game/geometry.ts'
import { latestPaper, designs } from '../src/game/designs.ts'
import { target } from '../src/game/interaction.ts'
import { goods, stage, settle, unmade } from '../src/game/orders.ts'
import { Shift } from '../src/game/shift.ts'
import { tune } from '../src/game/rules.ts'
import { tree } from '../src/game/yard.ts'

function start(crew = 2) {
  const t = new Trial(crew)
  const { s } = t
  s.owned.push('bigPresent')
  s.stock.stick = 8
  t.settings('a', 'bench')
  t.ok('a', 'craft', { choice: 'bigPresent' })
  const box = Object.values(s.presents)[0]
  assert.ok(box)
  return { t, s, box }
}

function fill(t: Trial, box: BigPresent, count = 4) {
  for (let i = 0; i < count; i++) {
    const id = i % 2 ? 'a' : 'b'
    const p = t.by(id, box.motion, 0, id === 'a' ? 1.65 : -1.65)
    p.hand = { id: ++t.s.serial, kind: 'car' }
    t.s.made++
    assert.equal(target(p, t.s)?.kind, 'present')
    t.ok(id, 'e')
    assert.equal(p.hand, null)
  }
}
function sides(t: Trial, box: BigPresent) {
  for (const [id, slot] of [
    ['a', 1],
    ['b', 4],
  ] as const) {
    const at = station(box.motion, slot)
    t.by(id, at, 0, 0)
    t.s.players[id].yaw = bearing(at, box.motion)
  }
}
function lift(t: Trial, box: BigPresent) {
  sides(t, box)
  t.ok('a', 'e')
  t.ok('b', 'e')
  assert.notEqual(box.liftedAt, null)
  assert.equal(Object.keys(box.grips).length, 2)
}
function walk(t: Trial, n: number, yaw = Math.PI / 2, second = yaw) {
  for (let i = 0; i < n; i++) {
    const now = t.s.now + 1000 / tune.hz
    for (const id of ['a', 'b']) {
      const a = id === 'a' ? yaw : second
      t.game.input(id, { seq: ++t.sequence, round: t.s.round, ...forward(a), yaw: a }, now)
    }
    t.game.step(now)
  }
}

test('Wrapping unlock takes effect at dawn, separate from paper and belt gear', () => {
  const t = new Trial(),
    { s } = t
  t.settings('a', 'bench')
  s.stock.stick = 8
  assert.match(t.send('a', 'craft', { choice: 'bigPresent' })!, /not learned/)
  assert.equal(s.stock.stick, 8)
  assert.equal(designs.bigPresent.family, 'Wrapping')
  s.made = 5
  t.next('bigPresent')
  assert.equal(s.bank, 0)
  assert.equal(latestPaper(s), 'basic')
  t.settings('a', 'bench')
  t.settings('b', 'bench')
  s.stock.stick = 1
  t.a.hand = {
    id: ++s.serial,
    kind: 'bundle',
    items: ['stick', 'stick', 'stick'],
  }
  t.b.hand = {
    id: ++s.serial,
    kind: 'bundle',
    items: ['stick', 'stick', 'stick'],
  }
  assert.equal(t.send('a', 'craft', { choice: 'bigPresent' }), 'Need 1 stick')
  assert.equal(t.a.hand.items.length, 3)
  assert.equal(s.stock.stick, 1)
  s.stock.stick++
  t.ok('a', 'craft', { choice: 'bigPresent' })
  assert.equal(t.a.hand, null)
  assert.equal(t.b.hand, null)
  assert.equal(s.stock.stick, 0)
  assert.equal(s.dropped.length, 0)
  assert.deepEqual(Object.values(s.presents)[0].toys, [])
  t.settings('a', 'wrap').hand = { id: ++s.serial, kind: 'car' }
  assert.match(t.send('a', 'wrap', { choice: 'bigPresent' })!, /finish/)
})

test('a batch lands separately, spends only on success, and leaves occupied hands alone', () => {
  const { t, s, box } = start()
  t.a.hand = { kind: 'axe', id: ++s.serial }
  s.stock.stick = 160
  assert.match(t.send('a', 'craft', { choice: 'bigPresent', qty: 20 })!, /Clear space/)
  assert.equal(s.stock.stick, 160)
  t.ok('a', 'craft', { choice: 'bigPresent', qty: 2 })
  assert.equal(t.a.hand.kind, 'axe')
  assert.equal(s.stock.stick, 144)
  const all = Object.values(s.presents)
  assert.equal(all.length, 3)
  for (const other of all.slice(1)) assert.ok(dist(box.motion, other.motion) > 3)
})

test('four loose serials stay in the order planner, can be unpacked, and never overflow', () => {
  const { t, s, box } = start()
  fill(t, box)
  const ids = box.toys.map((o) => o.id)
  assert.equal(unmade(s).car, s.orders[0].qty - ids.length)
  assert.equal(s.delivered, 0)
  assert.deepEqual(
    goods(s).map((o) => o.id),
    ids,
  )
  t.a.hand = { kind: 'train', id: ++s.serial }
  assert.match(t.send('a', 'e')!, /full/)
  assert.equal(t.a.hand.kind, 'train')
  t.a.hand = null
  t.ok('a', 'snatch')
  assert.equal(s.players.a.hand?.id, ids[3])
  assert.equal(box.toys.length, 3)
  t.a.hand = { kind: 'car', id: ids[3], wrap: 'ribbon' }
  assert.match(t.send('a', 'e')!, /loose toy/)
  assert.equal(box.toys.length, 3)
  delete t.a.hand.wrap
  t.ok('a', 'e')
  assert.deepEqual(
    box.toys.map((o) => o.id),
    ids,
  )
})

test('opposite sides, one second, no solo strength override or third carrier, and drop on separation', () => {
  const { t, s, box } = start(3)
  sides(t, box)
  t.a.strongUntil = s.now + 60_000
  t.ok('a', 'e')
  walk(t, 38)
  assert.deepEqual(box.grips, {})
  assert.equal(box.landing?.cause, 'light')
  assert.equal(dist(box.motion, box.parked), 0)
  sides(t, box)
  t.ok('a', 'e')
  t.by('b', t.a, 0.2, 0)
  assert.match(t.send('b', 'e')!, /free side/)
  assert.equal(box.liftedAt, null)
  t.advance(1200)
  lift(t, box)
  t.by('c', box.motion, 1.7, 0)
  assert.match(t.send('c', 'e')!, /free side/)
  assert.equal(t.send('a', 'jump'), undefined)
  assert.equal(t.a.vy, 0)
  assert.equal(t.send('a', 'equip', { qty: 1 }), undefined)
  walk(t, 38, 0, Math.PI)
  assert.equal(box.landing?.cause, 'split')
  assert.deepEqual(box.grips, {})
  lift(t, box)
  walk(t, 30)
  assert.ok(Math.abs(box.motion.vx - 0.55) < 0.001)
  t.ok('b', 'x')
  assert.equal(carried(s, 'a'), undefined)
  lift(t, box)
  t.game.disconnect('b', s.now)
  assert.equal(carried(s, 'a'), undefined)
  assert.equal(box.liftedAt, null)
})

test('the whole bench-to-tree route is clear, four staged toys fill current orders, debt and extras at 3×', () => {
  const { t, s, box } = start()
  s.day = 2
  s.orders = [
    { day: 1, kind: 'car', qty: 1, done: 0 },
    { day: 2, kind: 'car', qty: 2, done: 0 },
  ]
  s.stock.wood = 8
  t.settings('a', 'mill')
  t.ok('a', 'queue', { choice: 'car', qty: 4 })
  const ids: number[] = []
  for (const id of ['a', 'b', 'a', 'b']) {
    t.settings(id, 'mill')
    t.advance(s.mill.running!.finish - s.now)
    ids.push(s.mill.output[0].id)
    t.ok(id, 'e')
    t.by(id, box.motion, 0, id === 'a' ? 1.65 : -1.65)
    t.ok(id, 'e')
    assert.equal(s.players[id].hand, null)
  }
  assert.equal(s.stock.wood, 0)
  assert.deepEqual(
    box.toys.map((o) => o.id),
    ids,
  )
  lift(t, box)
  let steps = 0
  while (s.presents[box.id] && steps++ < 850) {
    assert.equal(s.delivered, 0)
    assert.ok(dist(box.motion, tree) > deliveryRadius)
    walk(t, 1)
    assert.equal(box.motion.blocked, false)
  }
  assert.ok(dist(box.motion, tree) <= deliveryRadius)
  assert.equal(s.delivered, 4)
  assert.deepEqual(
    s.parked.map((o) => o.id),
    ids,
  )
  assert.deepEqual(
    s.parked.map((o) => o.forDay),
    [2, 2, 1, 0],
  )
  assert.equal(goods(s).length, 0)
  assert.equal(carried(s, 'b'), undefined)
  t.step(5)
  t.bell()
  assert.equal(s.tally?.made, 4)
  assert.equal(s.tally?.extra, 1)
  assert.equal(s.tally?.bigPresentBonus, 10)
  assert.equal(s.tally?.earned, 15)
  assert.equal(s.score, 15)
  assert.equal(s.bank, 15)
})

test('a delivered box blocks its own spot at the fir until collection', () => {
  const { t, s, box } = start()
  assert.ok(stage(s, { kind: 'car', id: ++s.serial, wrap: 'basic' }))
  Object.assign(box.motion, { x: tree.x - deliveryRadius + 0.05, z: tree.z })
  fill(t, box)
  lift(t, box)
  walk(t, 1)
  assert.equal(s.delivered, 5)

  function approach(index: number) {
    const slot = deliverySlots[index]
    t.settings('b', 'bench')
    t.by('a', offset(slot, 0, -2), 0, 0)
    walk(t, 18, slot.yaw)
    return dist(t.a, tree) - dist(slot, tree)
  }
  assert.ok(Math.abs(approach(0) - (presentDepth + tune.radius)) < 0.001)
  assert.ok(approach(1) < 0, 'four packed toys occupy only one spot')
  t.next()
  assert.ok(approach(0) < 0, 'the spot opens again after collection')
})

test('a partial load cannot score, and the bell parks a full one until both elves lift again', () => {
  const { t, s, box } = start()
  Object.assign(box.motion, { x: tree.x - deliveryRadius + 0.05, z: tree.z })
  fill(t, box, 3)
  lift(t, box)
  walk(t, 3)
  assert.equal(s.delivered, 0)
  t.ok('a', 'e')
  fill(t, box, 1)
  assert.equal(s.delivered, 0)
  lift(t, box)
  t.bell()
  assert.equal(s.delivered, 0)
  assert.deepEqual(box.grips, {})
  assert.equal(box.toys.length, 4)
  assert.equal(s.score, 5)
  t.reveal()
  t.unanimous()
  lift(t, box)
  walk(t, 1)
  assert.equal(s.delivered, 4)
  t.bell()
  assert.equal(s.tally?.made, 0)
  assert.equal(s.tally?.earned, 8)
  assert.equal(s.score, 13)
})

test('a fight at the bell frees both carriers and saves an undelivered box for tomorrow', () => {
  const { t, s, box } = start()
  fill(t, box)
  lift(t, box)
  const wolf = spawnEnemy(s, 'wolf', { x: 8, z: 6 })
  t.bell()
  assert.equal(s.phase, 'clearing')
  assert.equal(carried(s, 'a'), undefined)
  assert.equal(carried(s, 'b'), undefined)
  assert.equal(box.liftedAt, null)
  assert.equal(box.toys.length, 4)
  assert.equal(s.delivered, 0)
  assert.equal(s.score, 0)
  assert.notEqual(target(t.a, s)?.kind, 'present')
  wolf.hp = 0
  t.step(1)
  assert.equal(s.phase, 'tally')
  assert.equal(s.score, 5)
  assert.equal(s.presents[box.id].toys.length, 4)
})

test('the box triples robot, console and extra points when the yard is finally safe', () => {
  const { t, s, box } = start()
  s.day = 3
  s.orders = [
    { day: 2, kind: 'robot', qty: 1, done: 0 },
    { day: 3, kind: 'console', qty: 1, done: 0 },
    { day: 3, kind: 'car', qty: 1, done: 0 },
  ]
  Object.assign(box.motion, { x: tree.x - deliveryRadius + 0.05, z: tree.z })
  fill(t, box)
  box.toys[0].kind = 'robot'
  box.toys[1].kind = box.toys[2].kind = 'console'
  lift(t, box)
  walk(t, 1)
  const wolf = spawnEnemy(s, 'wolf', { x: 8, z: 6 })
  t.bell()
  assert.equal(s.phase, 'clearing')
  assert.equal(s.score, 0)
  const late = replica(t.game).join()
  assert.deepEqual(late.parked, s.parked)
  assert.equal(late.delivered, 4)
  assert.deepEqual([late.stats.a.presents, late.stats.b.presents], [4, 4])
  wolf.hp = 0
  t.step(1)
  assert.equal(s.tally?.makeup, 1)
  assert.equal(s.tally?.extra, 1)
  assert.equal(s.tally?.giftBonus, 5)
  assert.equal(s.tally?.bigPresentBonus, 20)
  assert.equal(s.score, 3 * (2 + 3 + 4 + 1))
})

test('hand-in order keeps the same extras and payout after joining or changing coordinator', () => {
  const { t, s, box } = start()
  s.day = 3
  s.orders = [{ day: 3, kind: 'car', qty: 1, done: 0 }]
  Object.assign(box.motion, { x: tree.x - deliveryRadius + 0.05, z: tree.z })
  fill(t, box)
  // A later serial reaches the tree before the four packed cars.
  assert.ok(stage(s, { kind: 'car', id: ++s.serial, wrap: 'basic' }))
  s.made++
  const sync = replica(t.game)
  lift(t, box)
  walk(t, 1)
  assert.deepEqual(
    s.parked.map((t) => t.forDay),
    [3, 0, 0, 0, 0],
  )
  const guest = sync.sync()
  const late = sync.join()
  for (const copy of [guest, late, s]) {
    assert.deepEqual(copy.parked, s.parked)
    assert.equal(copy.delivered, 5)
    settle(copy)
    assert.equal(copy.tally?.bigPresentBonus, 16)
    assert.equal(copy.bank, 25)
  }
})

// Branch from one observed state, then give both commands to the coordinator.
function simultaneous(t: Trial, key: 'e' | 'craft') {
  const { s } = t
  const doc = A.from(createDoc(t.game, 'a'))
  const owner = new Projection()
  owner.remember(t.game)
  const [left, right] = ['b', 'c'].map((id) => {
    const guest = new Shift(undefined, 1),
      local = new Projection()
    guest.coordinator = false
    local.read(guest, doc, s.now, true)
    Object.assign(guest.s.players[id], structuredClone(s.players[id]))
    const error = guest.press(
      id,
      { key, choice: 'bigPresent', round: s.round, seq: 1, yaw: s.players[id].yaw },
      s.now,
    )
    assert.equal(error, undefined)
    const edits = local.changes(guest)
    return A.change(A.clone(doc), (d) => edits.forEach((edit) => edit(d)))
  })
  owner.read(t.game, A.merge(left, right), s.now)
}

test('concurrent workbench clicks cannot spend the last eight sticks twice', () => {
  const t = new Trial(3)
  const { s } = t
  s.owned.push('bigPresent')
  s.stock.stick = 8
  t.settings('b', 'bench')
  t.settings('c', 'bench')
  simultaneous(t, 'craft')
  assert.equal(Object.keys(s.presentCrafts).length, 2)
  assert.equal(s.stock.stick, 8)
  t.step()
  assert.deepEqual(s.presentCrafts, {})
  assert.equal(s.stock.stick, 0)
  assert.equal(Object.keys(s.presents).length, 1)
  t.step(10)
  assert.equal(Object.keys(s.presents).length, 1)
})

test('simultaneous guest claims for the fourth slot keep the losing toy in hand', () => {
  const { t, s, box } = start(3)
  fill(t, box, 3)
  t.by('c', box.motion, 1.7, 0)
  t.b.hand = { kind: 'car', id: ++s.serial }
  s.players.c.hand = { kind: 'train', id: ++s.serial }
  const before = goods(s)
    .map((k) => k.id)
    .sort()
  simultaneous(t, 'e')
  assert.equal(Object.keys(s.presents[box.id].requests).length, 2)
  t.step()
  assert.equal(s.presents[box.id].toys.length, 4)
  assert.equal([t.b.hand, s.players.c.hand].filter(Boolean).length, 1)
  assert.deepEqual(
    goods(s)
      .map((k) => k.id)
      .sort(),
    before,
  )
})

test('motion is ephemeral and cannot rewind a parked present or displace the cannon', () => {
  const { t, s, box } = start()
  fill(t, box)
  const sync = replica(t.game)
  const stream = new MotionStream(),
    received = new MotionStream()
  const remote = new Shift(undefined, 1)
  remote.s = sync.sync()
  remote.coordinator = false
  lift(t, box)
  sync.sync()
  const before = beforeStep(s)
  walk(t, 20)
  const frame = structuredClone(stream.frame(t.game, 'a', before)!)
  assert.ok(frame.presents?.length)
  received.receive(remote, frame, 'a')
  assert.equal(dist(box.motion, remote.s.presents[box.id].motion), 0)
  const n = sync.commits
  walk(t, 40)
  sync.sync()
  assert.equal(sync.commits, n)
  t.ok('b', 'x')
  sync.sync()
  received.receive(remote, { ...frame, tick: frame.tick + 1 }, 'a')
  assert.deepEqual(remote.s.presents[box.id].parked, box.parked)
  assert.equal(dist(remote.s.presents[box.id].motion, box.parked), 0)
  const late = sync.join()
  assert.deepEqual(late.presents[box.id].toys, box.toys)
  assert.deepEqual(late.cannon?.parked, newCannon().parked)
})

test('two teams can haul independently even with equal revisions and early motion packets', () => {
  const { t, s, box } = start(4)
  s.stock.stick = 8
  t.ok('a', 'craft', { choice: 'bigPresent' })
  const second = Object.values(s.presents).find((b) => b.id !== box.id)!
  const sync = replica(t.game)
  const stream = new MotionStream()
  const received = new MotionStream()
  const remote = new Shift(undefined, 1)
  remote.s = sync.sync()
  remote.coordinator = false
  lift(t, box)
  for (const [id, slot] of [
    ['c', 1],
    ['d', 4],
  ] as const) {
    const pos = station(second.motion, slot)
    t.by(id, pos, 0, 0)
    t.ok(id, 'e', {}, bearing(pos, second.motion))
  }
  assert.notEqual(second.liftedAt, null)
  assert.equal(box.revision, second.revision)
  // An old pull by the same elf on a different box must be ignored.
  const other = {
    type: 'motion' as const,
    id: 'b',
    tick: 1,
    round: s.round,
    pull: { revision: second.revision, present: second.id, x: 1, z: 0 },
  }
  stream.receive(t.game, other, 'a')
  assert.equal(t.game.pads.get('b')!.x, 0)
  const before = beforeStep(s)
  walk(t, 30)
  const frame = structuredClone(stream.frame(t.game, 'a', before)!)
  assert.equal(frame.presents?.length, 2)
  received.receive(remote, frame, 'a')
  assert.equal(remote.s.presents[box.id].liftedAt, null)
  sync.sync()
  received.hydrate(remote.s)
  assert(dist(box.motion, box.parked) > 0.35)
  assert.equal(dist(second.motion, second.parked), 0)
  for (const b of [box, second]) assert.deepEqual(remote.s.presents[b.id].motion, b.motion)
  t.ok('c', 'x')
  assert.equal(carried(s, 'd'), undefined)
  assert.equal(carried(s, 'a'), box)
})

test('a concurrent snatch cannot leave a packed serial in another hand', () => packedSnatch(false))
test('a concurrent snatch cannot leave a packed radio in another belt', () => packedSnatch(true))

function packedSnatch(stow: boolean) {
  const { t, s, box } = start()
  t.by('a', box.motion, 0, 1.65)
  t.by('b', t.a, 0, 1.3)
  const id = ++s.serial
  t.a.hand = { kind: stow ? 'walkieTalkie' : 'train', id }
  const base = A.from(createDoc(t.game, 'a'))
  const owner = new Projection()
  owner.remember(t.game)
  const guest = new Shift(undefined, 1)
  guest.coordinator = false
  const local = new Projection()
  local.read(guest, base, s.now, true)
  for (const key of t.ids) Object.assign(guest.s.players[key], structuredClone(s.players[key]))
  const snatch = guest.press(
    'b',
    { key: 'snatch', round: s.round, seq: 1, yaw: t.b.yaw },
    s.now + 160,
  )
  assert.equal(snatch, undefined)
  assert.equal(guest.s.players.b.hand?.id, id)
  if (stow) {
    const belt = guest.press(
      'b',
      { key: 'equip', round: s.round, seq: 2, qty: 2, yaw: t.b.yaw },
      s.now + 320,
    )
    assert.equal(belt, undefined)
    assert.equal(guest.s.players.b.pack[1]?.id, id)
  }
  const take = local.changes(guest)
  const stolen = A.change(A.clone(base), (d) => take.forEach((edit) => edit(d)))
  t.ok('a', 'e')
  const pack = owner.changes(t.game)
  const boxed = A.change(A.clone(base), (d) => pack.forEach((edit) => edit(d)))
  const merged = A.merge(boxed, stolen)
  owner.read(t.game, merged, s.now)
  assert.equal(s.presents[box.id].toys[0].id, id)
  assert.deepEqual(
    goods(s).map((toy) => toy.id),
    [id],
  )
  assert.equal(t.b.hand, null)
  assert.equal(t.b.pack[1], null)
  const repair = owner.changes(t.game)
  const saved = A.change(merged, (d) => repair.forEach((edit) => edit(d)))
  assert.equal(saved.world.players.b.hand, null)
  assert.equal(saved.world.players.b.pack[1], null)
  assert.equal(saved.owners[id], undefined)
  const late = new Shift(undefined, 1)
  new Projection().read(late, saved, s.now, true)
  assert.deepEqual(
    goods(late.s).map((toy) => toy.id),
    [id],
  )
  assert.equal(late.s.players.b.hand, null)
  assert.equal(late.s.players.b.pack[1], null)
  t.ok('a', 'snatch')
  assert.equal(t.a.hand?.id, id)
  assert.equal(goods(s).length, 1)
}
