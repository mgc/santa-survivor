import test from 'node:test'
import assert from 'node:assert/strict'
import type { Product, Toy } from '../src/game/items.ts'
import { gearNames, ingredientIds, ingredientName, products, stockText } from '../src/game/items.ts'
import { cycle, foldTime, hopper, shortage } from '../src/game/machine.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { hasBench, designIds, designs, treeCost, type Design } from '../src/game/designs.ts'
import { match, starLit, wispMissing } from '../src/game/orders.ts'
import { bearing } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { mill, wrap, bench, tree, chest, patches, wood } from '../src/game/yard.ts'
import { campaignDays, weatherAtDawn } from '../src/game/campaign.ts'
import { Trial } from './simulation.ts'
import { preview } from '../src/client/signs.ts'
import { replica } from './replica.ts'

function deliver(t: Trial, kind: Product = 'car', paper: Toy['wrap'] = 'basic') {
  const p = t.by('a', tree)
  p.hand = { kind, id: ++t.s.serial, wrap: paper }
  t.ok('a', 'e')
}

test('storms take 40% of day two and 80% of day three, splitting the rest evenly', () => {
  // Sample the middle of every 1/60 bucket without depending on a lucky seed.
  const counts = (day: number) => {
    const n = { sun: 0, fog: 0, snow: 0, storm: 0 }
    for (let i = 0; i < 60; i++) n[weatherAtDawn(day, (i + 0.5) / 60)]++
    return n
  }
  assert.deepEqual(counts(1), { sun: 60, fog: 0, snow: 0, storm: 0 })
  assert.deepEqual(counts(2), { sun: 12, fog: 12, snow: 12, storm: 24 })
  assert.deepEqual(counts(3), { sun: 4, fog: 4, snow: 4, storm: 48 })
  for (const [day, threshold] of [
    [2, 0.6],
    [3, 0.2],
    [4, 0.75],
  ]) {
    assert.equal(weatherAtDawn(day, threshold - Number.EPSILON), 'snow')
    assert.equal(weatherAtDawn(day, threshold), 'storm')
  }
  for (let day = 4; day <= 12; day++)
    assert.deepEqual(counts(day), { sun: 15, fog: 15, snow: 15, storm: 15 })
})

test('both calendars can roll either storm independently and keep the opening sun', () => {
  for (const days of campaignDays) {
    for (const [seed, second, third] of [
      [1, 'fog', 'sun'],
      [1973, 'sun', 'storm'],
      [1002, 'storm', 'snow'],
      [1000, 'storm', 'storm'],
    ] as const) {
      const t = new Trial(2, seed, 'easy', days)
      assert.equal(t.s.weather, 'sun')
      t.next()
      assert.equal(t.s.weather, second)
      t.next()
      assert.equal(t.s.weather, third)
      assert.equal(t.s.lastStormDay, second === 'storm' ? 2 : undefined)
    }
  }
})

test('three exact cars earn four points for any crew, and a fourth earns one in storage or two as an extra', () => {
  for (const crew of [2, 6])
    for (const fourth of ['none', 'shelf', 'deliver']) {
      const t = new Trial(),
        { s } = t
      s.orders[0].qty = 3
      // Late joiners keep the original opening order. Their number is used at the next dawn.
      for (const id of 'cdef'.slice(0, crew - 2)) t.game.join(id, s.now)
      const count = fourth === 'none' ? 3 : 4
      // Stage the timber for this scoring test before both elves load up.
      s.patches.wood = count * 2
      for (const id of ['a', 'b']) {
        t.by(id, wood)
        for (let i = 0; i < count; i++) t.ok(id, 'e')
        t.by(id, chest)
        t.ok(id, 'e')
      }
      t.by('a', mill)
      t.ok('a', 'queue', { choice: 'car', qty: count })
      for (let i = 0; i < count; i++) {
        t.game.advance(s.mill.running!.finish)
        t.by('a', mill)
        t.ok('a', 'e')
        if (i === 3 && fourth === 'shelf') {
          t.by('a', chest)
        } else {
          t.by('a', wrap)
          t.ok('a', 'e')
          t.advance(tune.fold)
          t.by('a', tree)
        }
        t.ok('a', 'e')
      }
      t.bell()
      assert.equal(s.tally?.made, count)
      assert.equal(s.tally?.today, 3)
      assert.equal(s.tally?.extra, Number(fourth === 'deliver'))
      assert.equal(s.bank, 1 + count + Number(fourth === 'deliver'))
      assert.equal(s.shelf.length, Number(fourth === 'shelf'))
    }
})

test('a waiting console lets a car pass and atomically claims ore and one wisp when ready', () => {
  const t = new Trial(),
    { s } = t
  s.owned.push('pickaxe', 'electronic')
  t.by('a', mill)
  s.stock.ore = 2
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'console', qty: 2 })
  assert.equal(s.mill.running, null)
  assert.equal(s.stock.ore, 2)
  assert.match(shortage(s.stock, recipes.console.inputs), /1 wisp · Wisp Fen at dusk/)
  t.ok('a', 'queue', { choice: 'car' })
  assert.equal(t.s.mill.running?.kind, 'car')
  assert.equal(s.stock.wood, 0)
  t.advance(recipes.car.duration)
  assert.equal(s.mill.output[0].kind, 'car')
  assert.equal(s.mill.running, null)
  t.by('b', chest)
  t.b.hand = { kind: 'bundle', id: ++s.serial, items: ['wisp'] }
  t.ok('b', 'e')
  assert.equal(t.s.mill.running?.kind, 'console')
  assert.equal(s.mill.queue[0].qty, 1)
  assert.equal(s.stock.ore, 0)
  assert.equal(s.stock.wisp, 0)
  t.advance(recipes.console.duration)
  assert.deepEqual(
    s.mill.output.map((x) => x.kind),
    ['car', 'console'],
  )
  assert.equal(s.made, 2)
  t.ok('a', 'cancel', { id: s.mill.queue[0].id })
  assert.equal(s.mill.queue.length, 0)
  assert.equal(s.stock.ore, 0)
})

test('station authority rejects distant use, missing designs, invalid quantities and competition for the same last inputs', () => {
  const t = new Trial(),
    { s } = t
  const queue = { choice: 'car' }
  assert.match(t.send('a', 'queue', queue)!, /closer/)
  t.by('a', mill)
  for (const qty of [-4, 0, 999]) assert.match(t.send('a', 'queue', { ...queue, qty })!, /limit/)
  t.send('a', 'queue', { ...queue, qty: 1.1 })
  assert.equal(s.mill.queue.length, 0)
  assert.match(t.send('a', 'queue', { choice: 'console' })!, /learned/)
  assert.match(t.send('a', 'queue', { choice: 'constructor' })!, /Choose/)
  s.owned.push('barricade')
  t.by('b', bench)
  s.stock.wood = 2
  s.stock.stick = 1
  t.ok('a', 'queue', queue)
  assert.equal(s.stock.wood, 0)
  assert.match(t.send('b', 'craft', { choice: 'barricade' })!, /1 wood/)
  assert.equal(s.stock.stick, 1)
  assert.match(t.send('a', 'cancel', { id: s.mill.running!.id })!, /waiting/)
  assert.equal(s.stock.wood, 0)
})

test('the starting bench turns four sticks into one wood per unit and shares real bundles', () => {
  const t = new Trial()
  const { a, b, s } = t
  const two = { choice: 'wood', qty: 2 }
  assert.match(t.send('a', 'craft', two)!, /closer/)
  t.by('a', bench)
  t.by('b', bench, 0.9)
  a.hand = { id: ++s.serial, kind: 'bundle', items: ['stick', 'stick', 'stick'] }
  b.hand = { id: ++s.serial, kind: 'bundle', items: ['stick', 'berry', 'stick'] }
  s.stock.stick = 2
  assert.match(t.send('a', 'craft', two)!, /Need 1 stick/)
  assert.equal(a.hand.items.length, 3)
  assert.equal(b.hand.items.length, 3)
  assert.equal(s.stock.stick, 2)
  assert.equal(s.dropped.length, 0)
  s.stock.stick++
  const peers = replica(t.game)
  t.ok('a', 'craft', two)
  for (const view of [s, peers.sync(), peers.join()]) {
    const hand = view.players.a.hand
    assert(hand?.kind === 'bundle')
    assert.deepEqual(hand.items, ['wood'])
    const helper = view.players.b.hand
    assert(helper?.kind === 'bundle')
    assert.deepEqual(helper.items, ['berry'])
    assert.equal(view.stock.stick, 0)
    assert.equal(view.stock.wood, 0)
    assert.equal(view.dropped.length, 1)
    const drop = view.dropped[0].item
    assert(drop.kind === 'bundle')
    assert.deepEqual(drop.items, ['wood'])
    assert.notEqual(hand.id, drop.id)
  }
  t.advance(1000)
  t.ok('a', 'e')
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(s.stock.wood, 2)
  t.by('a', mill)
  t.ok('a', 'queue', { choice: 'car' })
  assert.equal(s.mill.running?.kind, 'car')
  assert.equal(s.stock.wood, 0)
})

test('only a valid, nearby wand speeds up the current toy and the next toy starts normally', () => {
  const t = new Trial()
  const { s, a, b } = t
  s.owned.push('pickaxe', 'mechanical', 'wand')
  s.stock.wood = s.stock.ore = 2
  t.by('a', mill)
  t.by('b', mill, 0.85)
  t.ok('a', 'queue', { choice: 'robot', qty: 2 })
  const job = s.mill.running!
  const due = job.finish
  a.hand = { kind: 'saw', id: ++s.serial }
  t.ok('a', 'click', { id: job.id })
  assert.equal(job.finish, due)
  a.hand = { kind: 'wand', id: ++s.serial }
  t.by('a', mill, 0, 3)
  t.ok('a', 'click', { id: job.id })
  assert.equal(job.finish, due)
  t.by('a', mill)
  t.ok('a', 'click', { id: job.id })
  const at = s.now
  const boosted = at + (due - at) / 1.3
  assert.equal(job.finish, boosted)
  b.hand = { kind: 'wand', id: ++s.serial }
  for (let i = 0; i < 20; i++) t.send('b', 'click', { id: job.id }, 0, 4)
  assert.equal(job.finish, boosted)
  b.hand = null
  t.ok('b', 'f', {}, -Math.PI / 2, 0)
  t.advance(tune.windup)
  assert.equal(a.hand, null)
  assert.equal(s.dropped[0].item.kind, 'wand')
  t.advance(1)
  assert(Math.abs(job.finish - (due - 0.3 * (s.now - at))) < 0.01)
  const resumed = job.finish
  t.ok('a', 'click', { id: job.id })
  assert.equal(job.finish, resumed)
  b.hand = { kind: 'wand', id: ++s.serial }
  t.game.advance(resumed - 80)
  t.send('b', 'click', { id: job.id }, -0.42)
  t.advance(80)
  const next = s.mill.running!
  assert.notEqual(next.id, job.id)
  assert.equal(s.mill.output[0].id, job.id)
  assert.equal(s.stock.wood, 0)
  assert.equal(s.stock.ore, 0)
  assert.equal(next.duration, cycle(s, 'robot'))
  const d = next.finish
  t.send('b', 'click', { id: job.id }, -0.42, 500)
  assert.equal(next.finish, d)
  t.game.advance(d)
  assert.equal(s.made, 2)
  assert.equal(s.mill.running, null)
})

test('hopper capacity, unlocked cycles and per-serial chute pickup apply to real batches', () => {
  const t = new Trial(),
    { s } = t
  s.owned.push('swiftMill', 'bigChute')
  t.by('a', mill)
  s.stock.wood = 14
  t.ok('a', 'queue', { choice: 'car', qty: 7 })
  assert.equal(cycle(s, 'car'), 8250)
  assert.equal(hopper(s), 6)
  t.advance(100_000)
  assert.equal(s.made, 6)
  assert.equal(s.mill.queue[0].qty, 1)
  assert.equal(s.stock.wood, 2)
  assert.equal(new Set(s.mill.output.map((x) => x.id)).size, 6)
  const first = s.mill.output[0]
  t.ok('a', 'e')
  assert.equal(t.a.hand, first)
  assert.equal(s.stock.wood, 0)
  t.advance(cycle(s, 'car'))
  assert.equal(s.made, 7)
  assert.equal(s.mill.output.length, 6)
  assert.equal(s.mill.queue.length, 0)
})

test('basic, fancy and bag finishes persist and scissors return to the carrier’s own belt', () => {
  for (const choice of ['basic', 'fancy', 'bag'] as const) {
    const t = new Trial(),
      { s, a } = t
    s.owned.push('pickaxe', 'scissors')
    t.by('a', wrap)
    const toy = { kind: 'car' as const, id: 92 }
    const tool = { kind: 'scissors' as const, id: 73 }
    a.hand = toy
    a.pack[1] = tool
    if (choice !== 'basic') {
      assert.match(t.send('a', 'wrap', { choice })!, /unlocked/)
      s.owned.push(choice)
    }
    t.ok('a', 'wrap', { choice })
    assert.equal(s.fold?.toy, toy)
    assert.equal(s.fold?.duration, foldTime(choice))
    assert.equal(a.hand, tool)
    assert.equal(a.pack[1], null)
    const due = s.fold!.finish
    t.ok('a', 'click', { id: toy.id })
    assert(s.fold!.finish < due)
    t.game.advance(due)
    assert.equal(s.fold, null)
    assert.deepEqual(a.hand, { id: 92, kind: 'car', wrap: choice })
    assert.equal(a.pack[1], tool)
    t.by('a', tree)
    t.ok('a', 'e')
    t.bell()
    assert.equal(s.tally?.fancy, Number(choice === 'fancy'))
  }
  assert(foldTime('bag') < foldTime('basic'))
})

test('unattended folds stay on the table for a teammate', () => {
  const t = new Trial(),
    { s, a, b } = t
  t.by('a', wrap)
  a.hand = { kind: 'robot', id: 56 }
  t.ok('a', 'e')
  t.by('a', mill)
  t.advance(tune.fold)
  assert.equal(a.hand, null)
  assert.equal(s.fold?.toy.wrap, 'basic')
  t.by('b', wrap)
  t.ok('b', 'e')
  assert.deepEqual(b.hand, { kind: 'robot', id: 56, wrap: 'basic' })
  assert.equal(s.fold, null)
})

test('the last millisecond counts; the bell itself rejects delivery and suspends work until dawn exactly once', () => {
  for (const offset of [-1, 0]) {
    const t = new Trial(),
      { s, a } = t
    t.by('a', mill)
    s.stock.wood = 2
    t.game.advance(s.deadline - 1200)
    t.ok('a', 'queue', { choice: 'car' })
    const job = s.mill.running!,
      remaining = job.finish - s.deadline
    t.by('a', tree)
    a.hand = { kind: 'car', id: 51, wrap: 'ribbon' }
    const old = s.round
    t.game.press('a', { key: 'e', round: old, seq: ++t.sequence, yaw: 0 }, s.deadline + offset)
    if (offset < 0) t.bell()
    assert.equal(s.phase, 'tally')
    assert.equal(s.parked.length, 0)
    assert.equal(s.orders[0].done, Number(offset < 0))
    assert.equal(s.tally?.earned, 1 + Number(offset < 0))
    assert.equal(s.stock.wood, 0)
    const oldTally = structuredClone(s.tally)
    for (let n = 0; n < 7; n++) t.advance(100)
    assert.deepEqual(s.tally, oldTally)
    t.reveal()
    t.unanimous()
    assert.equal(s.mill.running?.id, job.id)
    assert.equal(s.mill.running?.finish, s.now + remaining)
    t.advance(remaining - 1)
    assert.equal(s.mill.output.length, 0)
    t.advance(1)
    assert.equal(s.mill.output.length, 1)
    assert.equal(s.stock.wood, 0)
    assert.equal(s.made, 1)
  }
})

test('jobs finishing just before, exactly at and just after the bell are paid only once', () => {
  for (const offset of [-1, -0.25, 0, 0.25, 1]) {
    const t = new Trial(),
      { s } = t
    s.stock.wood = 2
    t.by('a', mill)
    t.game.advance(s.deadline - recipes.car.duration + offset)
    t.ok('a', 'queue', { choice: 'car' }, 0, 0)
    t.bell()
    assert.equal(s.tally?.made, Number(offset < 0))
    assert.equal(s.stock.wood, 0)
    t.reveal()
    t.unanimous()
    t.advance(5)
    assert.equal(s.made, Number(offset >= 0))
    assert.equal(s.mill.output.length, 1)
    assert.equal(s.stock.wood, 0)
  }
})

test('the cutoff freezes an unfinished fold and its serial through voting, including a last fractional tick', () => {
  for (const offset of [-0.25, 0, 725]) {
    const t = new Trial(),
      { s, a, b } = t
    t.by('a', wrap)
    const item: Toy = { id: ++s.serial, kind: 'car' }
    const scissors = { id: ++s.serial, kind: 'scissors' as const }
    a.hand = item
    a.pack[2] = scissors
    t.game.advance(s.deadline - tune.fold + offset)
    t.ok('a', 'e', {}, 0, 0)
    t.bell()
    assert.equal(s.tally?.today, 0)
    assert.equal(s.tally?.made, 0)
    if (offset < 0) {
      assert.equal(s.fold, null)
      assert.equal(a.hand, item)
      assert.equal(a.pack[2], scissors)
      continue
    }
    const end = s.fold!.finish
    assert.equal(a.hand, scissors)
    t.reveal()
    t.advance(210_000)
    assert.equal(s.fold!.toy, item)
    assert.equal(s.fold!.toy.wrap, undefined)
    assert.equal(s.fold!.finish, end)
    t.unanimous()
    assert.equal(s.fold!.finish, s.now + offset)
    t.advance(offset)
    assert.equal(s.fold!.toy.wrap, 'basic')
    assert.equal(a.hand, scissors)
    t.by('b', wrap)
    t.ok('b', 'e')
    assert.equal(b.hand, item)
    assert.equal(s.fold, null)
  }
})

test('every raw supply survives in the sled, on the snow or in hand through collection and can still be deposited', () => {
  const t = new Trial(3),
    { s, a, b } = t,
    c = s.players.c
  s.made = 5
  t.next('walk', 'sled')
  t.by('a', { x: 0, z: 7 }, 0, 0)
  a.hand = { id: ++s.serial, kind: 'sled' }
  t.ok('a', 'e', {}, 0)
  const sled = s.sleds[0]
  const cargo = { id: ++s.serial, kind: 'bundle' as const, items: ingredientIds.slice(0, 3) }
  const dropped = { id: ++s.serial, kind: 'bundle' as const, items: ingredientIds.slice(3, 6) }
  const held = { id: ++s.serial, kind: 'bundle' as const, items: ingredientIds.slice(6) }
  a.hand = cargo
  t.ok('a', 'e', {}, 0)
  assert.equal(sled.cargo[0], cargo)
  t.ok('a', 'ride', {}, 0)
  t.by('b', { x: -13, z: 11 }, 0, 0)
  b.hand = dropped
  t.ok('b', 'x')
  c.hand = held
  t.next()
  assert.deepEqual(sled.riders, [])
  assert.equal(sled.cargo[0], cargo)
  assert.equal(s.dropped[0].item, dropped)
  assert.equal(c.hand, held)
  t.by('a', sled)
  t.by('b', s.dropped[0], 0, 0)
  t.ok('a', 'e')
  t.ok('b', 'e')
  assert.equal(a.hand, cargo)
  assert.equal(b.hand, dropped)
  for (const id of t.ids) {
    t.by(id, chest)
    t.ok(id, 'e')
  }
  for (const k of ingredientIds) assert.equal(s.stock[k], 1, k)
  assert.equal(sled.cargo.length + s.dropped.length + s.shelf.length, 0)
})

test('incapacitated and restored seats can vote at night and after a wipe, but neither can spend during play', () => {
  const t = new Trial(),
    { s, a, b } = t
  a.hp = 0
  s.made = 1
  t.bell()
  t.reveal()
  assert.equal(s.phase, 'snowflake')
  assert.equal(a.hp, 0)
  assert.equal(b.hp, 100)
  t.ok('a', 'buy', { choice: 'pickaxe' })
  t.ok('a', 'ready')
  assert(a.ready)
  t.game.disconnect('b', s.now)
  assert.equal(s.day, 2)
  assert.equal(a.hp, 100)
  assert.equal(b.hp, 100)
  t.game.join('b', s.now)
  assert.match(t.send('b', 'buy', { choice: 'saw' })!, /Snowflake/)
  for (let day = 2; day <= 5; day++) t.next()
  a.hp = b.hp = 0
  t.step()
  assert.equal(s.phase, 'defeat')
  t.unanimous()
  assert.equal(t.s.phase, 'waiting')
  t.unanimous()
  assert.equal(t.s.phase, 'working')
  assert.equal(t.a.hp + t.b.hp, 200)
})

test('today, oldest matching debt, extras and quality points stay separate and never buy future credit', () => {
  const t = new Trial(),
    { s } = t
  s.day = 3
  s.orders = [
    { kind: 'car', day: 1, qty: 2, done: 1 },
    { kind: 'car', day: 2, qty: 1, done: 0 },
    { kind: 'car', day: 3, qty: 3, done: 0 },
  ]
  s.made = 7
  deliver(t, 'train', 'fancy')
  assert.equal(s.parked[0].forDay, 0)
  assert.equal(s.orders[2].done, 0)
  for (const day of [3, 3, 3, 1, 2, undefined]) {
    assert.equal(match(s, 'car')?.day, day)
    deliver(t)
  }
  assert.equal(starLit(s), true)
  assert.deepEqual(
    s.parked.map((g) => g.forDay),
    [0, 3, 3, 3, 1, 2, 0],
  )
  t.bell()
  assert.deepEqual(s.tally, {
    day: 3,
    made: 7,
    today: 3,
    target: 3,
    makeup: 2,
    extra: 2,
    fancy: 1,
    giftBonus: 0,
    award: 0,
    earned: 10,
    bank: 10,
    score: 10,
    missing: [],
  })
  t.reveal()
  t.unanimous()
  assert(s.orders.filter((o) => o.day === 4).every((o) => o.done === 0))
  assert.equal(s.parked.length, 0)
})

test('robot and console bonuses stack with extra and fancy points on delivery only', () => {
  const t = new Trial(),
    { s } = t
  s.day = 4
  s.orders = [
    { day: 3, kind: 'robot', qty: 1, done: 0 },
    { day: 4, kind: 'console', qty: 1, done: 0 },
  ]
  s.made = 4
  s.shelf.push({ id: ++s.serial, kind: 'console', wrap: 'fancy' })
  const robot: Toy = { id: ++s.serial, kind: 'robot', wrap: 'bag' }
  assert.match(preview(s, robot), /Make up.*Robot \+1/)
  deliver(t, 'robot', 'bag')
  deliver(t, 'console', 'ribbon')
  assert.match(
    preview(s, { ...robot, kind: 'console', wrap: 'fancy' }),
    /Extra \+1 · Console \+2 · Fancy \+1/,
  )
  deliver(t, 'console', 'fancy')
  assert.equal(s.score, 0)
  t.bell()
  assert.equal(s.tally?.giftBonus, 5)
  assert.equal(s.tally?.fancy, 2)
  assert.equal(s.tally?.extra, 1)
  assert.equal(s.tally?.earned, 12)
  assert.equal(s.score, 12)
  assert.equal(s.bank, 12)
  t.reveal()
  t.unanimous()
  s.orders = [{ day: 5, kind: 'console', qty: 1, done: 0 }]
  t.by('a', chest)
  t.ok('a', 'take', { id: s.shelf[0].id })
  t.by('a', tree)
  t.ok('a', 'e')
  t.bell()
  assert.equal(s.tally?.made, 0)
  assert.equal(s.tally?.giftBonus, 2)
  assert.equal(s.tally?.earned, 3)
  t.reveal()
  assert.equal(s.phase, 'vacation')
  assert.equal(s.score, 15)
  assert.equal(s.bank, 15)
})

test('a shelf parcel earns its production point once and its delivery bonuses on the later day', () => {
  const t = new Trial(),
    { s } = t
  s.stock.wood = 2
  t.by('a', mill)
  t.ok('a', 'queue', { choice: 'car' })
  t.advance(recipes.car.duration)
  t.ok('a', 'e')
  s.owned.push('fancy')
  t.by('a', wrap)
  t.ok('a', 'wrap', { choice: 'fancy' })
  t.advance(foldTime('fancy'))
  const toy = t.a.hand!
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(s.shelf[0], toy)
  t.bell()
  assert.equal(s.tally?.earned, 2)
  assert.equal(s.tally?.today, 0)
  t.reveal()
  t.unanimous()
  t.by('b', chest)
  t.ok('b', 'take', { id: toy.id })
  assert.equal(t.b.hand, toy)
  // Deliver after today's car orders are complete. This must pay day-one debt.
  for (const line of s.orders) if (line.day === 2 && line.kind === 'car') line.done = line.qty
  t.by('b', tree)
  t.ok('b', 'e')
  t.bell()
  assert.equal(s.tally?.made, 0)
  assert.equal(s.tally?.makeup, 1)
  assert.equal(s.tally?.extra, 0)
  assert.equal(s.tally?.fancy, 1)
  assert.equal(s.score, 3)
})

test('forced day-one award, shared buy/refund, and a hand-crafted axe after an empty first day', () => {
  const t = new Trial(),
    { s } = t
  assert.match(t.send('a', 'buy', { choice: 'barricade' })!, /Snowflake/)
  t.bell()
  assert.equal(s.score, 1)
  assert.equal(s.bank, 1)
  assert.equal(s.tally?.award, 1)
  t.reveal()
  assert.equal(s.phase, 'snowflake')
  t.ok('a', 'buy', { choice: 'barricade' })
  assert.equal(s.chosen.barricade, 'Red')
  assert.equal(s.bank, 0)
  assert(hasBench(s))
  assert.match(t.send('b', 'buy', { choice: 'barricade' })!, /Chosen/)
  assert.match(t.send('b', 'buy', { choice: 'cane' })!, /more/)
  assert.match(t.send('b', 'undo', { choice: 'basic' })!, /tonight/)
  t.ok('a', 'ready')
  t.ok('b', 'undo', { choice: 'barricade' })
  assert.equal(t.a.ready, true)
  assert.equal(s.bank, 1)
  t.ok('b', 'buy', { choice: 'barricade' })
  assert.equal(t.a.ready, true)
  t.ok('b', 'ready')
  assert.equal(s.day, 2)
  assert.equal(s.patches.wood + s.patches.berry, 0)
  assert.equal(s.score, 1)
  assert.equal(s.bank, 0)
  assert.equal(s.orders[0].done, 0)
  assert(hasBench(s))
  assert.deepEqual(crafts.axe, { stick: 2, stone: 1 })
  for (const id of ['stick0', 'stick0', 'stone0']) {
    const patch = patches.find((p) => p.id === id)!
    t.by('a', patch, 0, 1)
    t.ok('a', 'e')
  }
  t.by('a', chest)
  t.ok('a', 'e')
  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'axe' })
  assert.equal(t.a.hand?.kind, 'axe')
  assert.equal(s.stock.stone + s.stock.stick, 0)
  const wood = patches.find((p) => p.id === 'wood0')!
  t.by('a', wood, 0, 1.4)
  t.ok('a', 'click', { choice: wood.id })
  t.fellNotched('a', wood)
  for (let i = 1; i < 4; i++) t.ok('a', 'click', { choice: wood.id }, t.a.yaw, tune.chopDelay)
  assert.equal(s.dropped.length, 4)
  assert.equal(t.a.hand?.kind, 'axe')
  t.advance(tune.flight)
  for (let i = 0; i < 4; i++) t.ok('a', 'e', {}, bearing(t.a, s.dropped[0]))
  assert.equal(s.dropped.length, 0)
  assert.equal(t.a.pack[0]?.kind, 'axe')
  assert.equal(s.patches.wood0, wood.capacity - 4)
  const load = s.players.a.hand
  assert(load?.kind === 'bundle')
  assert.deepEqual(load.items, ['wood', 'wood', 'wood', 'wood'])
  t.next()
  assert.equal(s.day, 3)
  assert.equal(s.patches.wood0, wood.capacity - 4)
  assert.equal(s.tally, null)
})

test('a pair can unlock Nimbleness and Snowshoes for eight points and add Sled for two', () => {
  for (const [crew, payout] of [
    [2, 8],
    [4, 9],
    [2, 10],
  ]) {
    const t = new Trial(crew)
    const { s } = t
    // The opening pays one point even with work left for tomorrow.
    for (let i = 1; i < payout; i++) deliver(t, s.orders.find((o) => o.done < o.qty)!.kind)
    s.made = s.parked.length
    t.bell()
    t.reveal()
    assert.equal(s.bank, payout)
    t.ok('a', 'buy', { choice: 'walk' })
    t.ok('b', 'buy', { choice: 'sled' })
    if (payout < 10) {
      assert.match(t.send('a', 'buy', { choice: 'shoes' })!, /more point/)
      t.ok('b', 'undo', { choice: 'sled' })
      t.ok('a', 'buy', { choice: 'shoes' })
      assert.equal(s.bank, payout - 8)
      assert.match(t.send('b', 'buy', { choice: 'sled' })!, /more point/)
    } else {
      t.ok('a', 'buy', { choice: 'shoes' })
      assert.equal(s.bank, 0)
    }
    t.unanimous()
    assert.equal(s.day, 2)
    assert(s.owned.includes('shoes'))
    assert.equal(s.owned.includes('sled'), payout === 10)
  }
})

test('item and unlock labels use title case while prose and quantities stay in sentence case', () => {
  const names = [
    ...ingredientIds.map(ingredientName),
    ...Object.values(gearNames),
    ...Object.values(products).flatMap(({ name, short, order }) => [name, short, order]),
    ...designIds.map((id) => designs[id].name),
  ]
  for (const name of names) assert.match(name, /^[A-Z][a-z]*(?:[ -][A-Z][a-z]*)*$/)
  assert.equal(designs.boneKnife.name, 'Bone Knife')
  assert.match(designs.boneKnife.effect, /the sharpened candy cane/)
  assert.equal(stockText(crafts.wand), '1 stick + 1 ore + 1 wisp')
})

test('snowflake branches require their inner node and can be undone only from the tips', () => {
  const forks: [Design, Design, ...Design[]][] = [
    ['walk', 'sled'],
    ['walk', 'shoes'],
    ['walk', 'skis'],
    ['skis', 'millinery', 'walk'],
    ['barricade', 'trap'],
    ['barricade', 'recorder'],
    ['recorder', 'fountain', 'barricade'],
    ['barricade', 'armor'],
    ['armor', 'turret', 'barricade', 'pickaxe'],
    ['pickaxe', 'turret', 'barricade', 'armor'],
    ['cane', 'boneKnife'],
    ['boneKnife', 'sword', 'cane', 'pickaxe'],
    ['cane', 'bow'],
    ['trap', 'barrel', 'barricade', 'pickaxe'],
    ['pickaxe', 'barrel', 'barricade', 'trap'],
    ['bow', 'shotgun', 'cane', 'pickaxe'],
    ['pickaxe', 'shotgun', 'cane', 'bow'],
    ['cane', 'grenade', 'pickaxe'],
    ['pickaxe', 'scissors'],
    ['pickaxe', 'wand'],
    ['mechanical', 'electronic', 'pickaxe'],
    ['swiftMill', 'bigChute'],
  ]
  for (const [inner, outer, ...other] of forks) {
    const t = new Trial()
    t.bell()
    t.reveal()
    t.s.bank = treeCost()
    for (const choice of other) t.ok('a', 'buy', { choice })
    const start = t.s.bank
    assert.equal(t.send('b', 'buy', { choice: outer }), 'Requires ' + designs[inner].name)
    assert.equal(t.s.bank, start)
    t.ok('a', 'buy', { choice: inner })
    t.ok('b', 'buy', { choice: outer })
    assert.equal(t.send('a', 'undo', { choice: inner }), 'Undo ' + designs[outer].name + ' first')
    t.ok('a', 'undo', { choice: outer })
    t.ok('b', 'undo', { choice: inner })
    assert.equal(t.s.bank, start)
  }
})

test('edits preserve votes, dependencies block undo, previous purchases are permanent, and disconnects cannot deadlock readiness', () => {
  const t = new Trial(3),
    { s, game } = t
  s.made = 10
  t.bell()
  t.reveal()
  const points = s.bank
  assert.match(t.send('a', 'buy', { choice: 'mechanical' })!, /Pickaxe/)
  for (const choice of ['pickaxe', 'mechanical', 'electronic']) t.ok('a', 'buy', { choice })
  assert.equal(
    s.bank,
    points - designs.pickaxe.price - designs.electronic.price - designs.mechanical.price,
  )
  t.ok('a', 'ready')
  assert.match(t.send('b', 'undo', { choice: 'pickaxe' })!, /Mechanical Toys/)
  assert.match(t.send('b', 'undo', { choice: 'mechanical' })!, /Electronic Toys/)
  assert.equal(t.a.ready, true)
  t.ok('b', 'undo', { choice: 'electronic' })
  assert.equal(t.a.ready, true)
  t.ok('b', 'undo', { choice: 'mechanical' })
  t.ok('b', 'undo', { choice: 'pickaxe' })
  assert.equal(s.bank, points)
  t.ok('c', 'buy', { choice: 'barricade' })
  game.disconnect('c', s.now)
  assert.equal(s.chosen.barricade, 'Green')
  assert.equal(s.deadline, s.now + 5000)
  game.join('c', s.now)
  assert.equal(s.deadline, 0)
  t.ok('b', 'ready')
  assert.equal(s.phase, 'snowflake')
  game.disconnect('c', s.now)
  assert.equal(s.phase, 'working')
  assert.equal(s.owned.filter((x) => x === 'barricade').length, 1)
  assert.equal(s.day, 2)
  assert.equal(s.score, points)
  game.leave('c', s.now)
  t.bell()
  assert.equal(s.tally?.earned, 0)
  t.reveal()
  assert.equal(s.phase, 'snowflake')
  assert.match(t.send('a', 'undo', { choice: 'barricade' })!, /tonight/)
  assert(s.owned.includes('barricade'))
})

test('zero-income nights use banked points if present and skip only with an empty bank', () => {
  const t = new Trial(),
    { s } = t
  t.next()
  const bank = s.bank
  t.bell()
  t.reveal()
  assert.equal(s.phase, 'snowflake')
  assert.equal(bank, 1)
  t.ok('b', 'buy', { choice: 'barricade' })
  t.unanimous()
  assert.equal(s.bank, 0)
  assert(hasBench(s))
  t.bell()
  t.reveal()
  assert.equal(s.day, 4)
  t.bell()
  t.reveal()
  assert.equal(s.day, 5)
  assert.equal(s.score, 1)
})

test('one idle teammate starts a five-second countdown with frozen work and exactly one dawn', () => {
  const t = new Trial(3),
    { s, game } = t
  s.stock.wood = 2
  t.by('a', mill)
  game.advance(s.deadline - 1_500)
  t.ok('a', 'queue', { choice: 'car' })
  const job = s.mill.running!,
    before = job.finish,
    remaining = job.finish - s.deadline
  t.bell()
  t.reveal()
  t.ok('a', 'buy', { choice: 'barricade' })
  t.ok('a', 'ready')
  t.advance(30 * 60_000)
  assert.equal(s.deadline, 0)
  t.ok('b', 'ready')
  const dawn = s.now + 5000
  assert.equal(s.deadline, dawn)
  t.ok('c', 'undo', { choice: 'barricade' })
  t.ok('c', 'buy', { choice: 'barricade' })
  assert.equal(s.deadline, dawn)
  assert(t.a.ready && t.b.ready && !s.players.c.ready)
  game.advance(dawn - 1)
  assert.equal(s.phase, 'snowflake')
  assert.equal(job.finish, before)
  assert.equal(s.stock.wood, 0)
  assert.equal(s.mill.output.length, 0)
  t.advance(1)
  assert.equal(s.phase, 'working')
  assert.equal(s.day, 2)
  assert.equal(job.finish, s.now + remaining)
  assert.equal(s.owned.filter((k) => k === 'barricade').length, 1)
  assert.equal(s.dayCrew, 3)
  assert.equal(s.deadline, dawn + tune.duration)
  t.advance(remaining)
  assert.equal(s.mill.output.length, 1)
  assert.equal(s.mill.output[0].id, job.id)
  assert.equal(s.made, 1)
})

test('a withdrawn vote cancels the countdown and solo planning never times out', () => {
  const t = new Trial()
  t.bell()
  t.reveal()
  t.ok('a', 'ready')
  t.advance(4700)
  t.ok('a', 'ready')
  assert.equal(t.s.deadline, 0)
  t.advance(6000)
  assert.equal(t.s.phase, 'snowflake')
  t.ok('b', 'ready')
  assert.equal(t.s.deadline, t.s.now + 5000)
  t.game.disconnect('b', t.s.now)
  assert.equal(t.s.deadline, 0)
  t.advance(120_000)
  assert.equal(t.s.phase, 'snowflake')
  t.ok('a', 'ready')
  assert.equal(t.s.day, 2)
  assert.equal(t.s.dayCrew, 1)
})

test('the last vote can buy a faster mill or a defense kit and both endings stay open', () => {
  const kit = ['cane', 'bow', 'barricade', 'recorder', 'fountain'] as const
  for (const mill of [true, false])
    for (const clear of [true, false]) {
      const t = new Trial(1, 73)
      t.ok('a', 'solo')
      const { s } = t
      // Stage the Easy solo workshop budget before the last bell and
      // compare the full cycle time for its eleven Christmas Eve presents.
      for (let day = 1; day <= 3; day++) t.next()
      for (const o of s.orders) o.done = o.qty
      s.owned.push('pickaxe', 'mechanical', 'electronic', 'walk')
      s.bank = 19
      if (mill) t.next('swiftMill')
      else t.next(...kit)
      assert.equal(s.bank, mill ? 3 : 1)
      assert.equal(s.day, 5)
      const queue = 6 * cycle(s, 'car') + 4 * cycle(s, 'robot') + cycle(s, 'console')
      assert.equal(queue, mill ? 99_750 : 133_000)
      // Use this room's actual orders for the ending, independent of the
      // forecast's rolls. Only the very last gift differs.
      for (const o of s.orders) o.done = o.qty
      const last = s.orders.find((o) => o.day === 5)!
      last.done--
      if (clear) deliver(t, last.kind)
      t.next()
      assert.equal(s.phase, clear ? 'vacation' : 'siege')
    }
})

test('a recovered miss still earns Vacation; one short at any score launches the siege with no fifth vote', () => {
  for (const clear of [true, false]) {
    const t = new Trial(),
      { s } = t
    const remaining: number[] = []
    for (let day = 1; day <= 5; day++) {
      assert.equal(s.day, day)
      assert.equal(s.phase, 'working')
      if (day === 5 && !clear) s.score = 5000
      for (const o of s.orders.filter((o) => o.day === day)) {
        const n = o.qty - Number(day === 1 && o.kind === 'car')
        for (let i = 0; i < n; i++) deliver(t, o.kind)
      }
      if (day === 2) {
        assert(starLit(s))
        if (clear) deliver(t, 'car')
      }
      if (day === 5) assert.equal(starLit(s), clear)
      assert.equal(s.phase, 'working')
      s.made = day === 1 ? 2 : 4
      t.bell()
      remaining.push(5 - s.day)
      assert.equal(s.tally?.award, Number(day === 1))
      assert.equal(s.tally?.made, day === 1 ? 2 : 4)
      assert.equal(s.enemies.length, 0)
      t.reveal()
      if (day < 5) {
        assert.equal(s.phase, 'snowflake')
        t.unanimous()
      }
    }
    assert.deepEqual(remaining, [4, 3, 2, 1, 0])
    assert.equal(s.phase, clear ? 'vacation' : 'siege')
    assert.equal(s.score, clear ? 19 : 5004)
    assert.equal(wispMissing(s), 0)
    t.advance(2000)
    assert.equal(s.score, clear ? 19 : 5004)
    assert.equal(s.day, 5)
  }
})

test('a fold finished while the owner lifts a friend waits for a free pair of hands', () => {
  const t = new Trial(),
    { s, a, b } = t
  t.by('a', wrap)
  t.by('b', a, 1.2, 0)
  const tag = ++s.serial
  a.hand = { kind: 'car', id: tag }
  t.ok('a', 'e')
  t.ok('a', 'lift', {}, Math.PI / 2)
  assert.equal(b.on, a.id)
  t.advance(tune.fold)
  assert.equal(a.hand, null)
  assert.deepEqual(s.fold?.toy, { kind: 'car', id: tag, wrap: 'basic' })
  t.ok('a', 'lift')
  t.ok('a', 'e', {}, 0)
  assert.deepEqual(a.hand, { kind: 'car', id: tag, wrap: 'basic' })
  assert.equal(s.fold, null)
})

test('all upgrades cost their listed price regardless of purchase order or refunds', () => {
  const t = new Trial(),
    { s } = t
  t.bell()
  t.reveal()
  assert.equal(treeCost(), 211)
  s.bank = treeCost()
  const sequence: Design[] = [
    'pickaxe',
    'mechanical',
    'electronic',
    'ribbon',
    'barricade',
    'cane',
    'boneKnife',
    'sword',
    'saw',
    'scissors',
    'bag',
    'walk',
  ]
  for (const choice of sequence) {
    const before = s.bank
    t.ok('a', 'buy', { choice })
    assert.equal(before - s.bank, designs[choice].price)
  }
  assert.match(t.send('b', 'buy', { choice: 'trap', price: 10 })!, /Price changed/)
  t.ok('b', 'buy', { choice: 'trap', price: undefined })
  const beforeUndo = s.bank
  t.ok('b', 'undo', { choice: 'ribbon' })
  assert.equal(s.bank, beforeUndo + 5)
  t.ok('a', 'buy', { choice: 'fancy' })
  t.ok('a', 'undo', { choice: 'trap' })
  assert.equal(s.bank, beforeUndo + 5 - 4 + 4)
  assert.match(t.send('b', 'buy', { choice: 'axe' })!, /Already owned/)
  for (const choice of designIds) {
    if (s.owned.includes(choice) || s.chosen[choice]) continue
    const before = s.bank
    t.ok('a', 'buy', { choice })
    assert.equal(before - s.bank, designs[choice].price)
  }
  assert.equal(s.bank, 0)
  assert.equal(s.score, 1)
  t.unanimous()
  assert.deepEqual(s.owned.slice().sort(), designIds.slice().sort())
})
