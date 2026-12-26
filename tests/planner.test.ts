import test from 'node:test'
import assert from 'node:assert/strict'
import { target } from '../src/game/interaction.ts'
import { Expedition } from './expedition.ts'
import { Trial } from './simulation.ts'
import { haulTrial } from './hauls.ts'
import { stressOrders, duskTest } from './forecast.ts'
import { budget, goalSize, offer } from '../src/game/planner.ts'
import { bench, chest, fork, patches } from '../src/game/yard.ts'
import { free, clear } from '../src/game/movement.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import type { Product } from '../src/game/items.ts'
import type { World } from '../src/game/world.ts'

const unit = (kind: Product) => ({ day: 2, kind, qty: 1, done: 0 })
function deplete(s: World) {
  for (const k of Object.keys(s.patches)) s.patches[k] = 0
}

test('the planner rejects overlapping claims on the same last timber, ore and whole dusk window', () => {
  const t = new Trial(),
    { s } = t
  s.day = 2
  s.orders = []
  s.owned.push('axe', 'mechanical', 'electronic', 'pickaxe')
  s.stock.wood = 3
  s.stock.berry = 1
  s.stock.ore = 2
  deplete(s)
  for (const [a, b] of [
    ['car', 'train'],
    ['robot', 'console'],
  ] as const) {
    assert(budget(s, [unit(a)]).ok)
    assert(budget(s, [unit(b)]).ok)
    assert(!budget(s, [unit(a), unit(b)]).ok)
  }
  s.stock.ore = 14
  s.orders = [{ ...unit('console'), day: 1, qty: 4 }]
  assert(!budget(s, [unit('console')]).ok)
  s.stock.wisp++
  assert(budget(s, [unit('console')]).ok)
})

test('sublinear crew scaling and seeded whole-order checks include unresolved prior work', () => {
  const { days, offersWithDebt, mostDue, distinct } = stressOrders(6)
  assert.equal(days, 900)
  assert.equal(offersWithDebt, 720)
  assert(mostDue >= 20 && distinct > 40)
  for (let day = 1; day <= 5; day++) {
    const sizes = [2, 3, 4, 5, 6].map((n) => goalSize(day, n))
    assert(sizes[4] > sizes[0] && sizes[4] < 3 * sizes[0])
    assert.deepEqual(
      [...sizes].sort((a, b) => a - b),
      sizes,
    )
  }
})

test('four unsaved wisps, a wolf and a storm leave time for the normal mill and hand deliveries', () => {
  const sample = duskTest(8, 0),
    stored = duskTest(8, 4)
  assert.equal(sample.wispsNeeded, 4)
  assert(sample.roundTrip > 25)
  assert(sample.slaps > 0)
  assert(sample.glowToLastDelivery < 120)
  assert(stored.glowToLastDelivery < sample.glowToLastDelivery)
  assert.equal(stored.roundTrip, 0)
})
test('the same 16 logs take one loaded two-rider run instead of four hand hauls', () => {
  const walking = haulTrial(false),
    sled = haulTrial(true)
  assert.equal(walking.wood, sled.wood)
  assert.equal(sled.riders, 2)
  assert(sled.total < walking.total / 2)
  assert(sled.downhill[0] < walking.downhill[0])
})

test('stored, held, dropped and sled supplies count toward feasibility without a free grant', () => {
  const t = new Trial(),
    { s } = t
  s.day = 2
  s.orders = []
  deplete(s)
  s.stock.stick = 1
  t.a.hand = { kind: 'bundle', id: 54, items: ['stick'] }
  s.sleds.push({
    id: 7,
    x: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    pusher: '',
    riders: [],
    cargo: [{ id: 79, kind: 'bundle', items: ['cone'] }],
  })
  const first = offer(s, () => 0.5)
  assert.deepEqual(first, [unit('bird')])
  assert.equal(s.dropped.length, 0)
  t.ok('a', 'x')
  const drops = s.dropped.length
  assert(budget(s, [unit('bird')]).ok)
  assert.equal(s.dropped.length, drops)
})

test('exhausting the valley can yield a hand-foraged windfall, never an empty order or a restocked patch', () => {
  const t = new Trial(),
    { s } = t
  s.day = 2
  s.orders = []
  deplete(s)
  const order = offer(s, () => 0.3)
  assert.deepEqual(order, [unit('car')])
  assert(budget(s, order).ok)
  assert(patches.every((q) => s.patches[q.id] === 0))
  assert.equal(s.stock.cone + s.stock.stick, 0)
  assert.equal(s.dropped.length, 1)
  const d = s.dropped[0]
  assert.equal(d.item.kind, 'bundle')
  assert(dist(d, chest) > 10 && free(d, 0.34, s))
  t.advance(500)
  t.by('a', d, 0, 0)
  t.ok('a', 'e')
  t.by('a', chest)
  t.ok('a', 'e')
  assert.equal(s.stock.wood, 2)
  assert.equal(s.stock.cone, 0)
})

test('the workbench cannot install over a loose parcel and strand it inside the new collision box', () => {
  const t = new Trial(),
    { s } = t
  assert(free(bench, 0.34, s))
  t.by('a', bench, 0, 0)
  const parcel = { id: 22, kind: 'car' as const, wrap: 'ribbon' as const }
  t.a.hand = parcel
  t.ok('a', 'x')
  t.next('axe')
  const d = s.dropped[0]
  assert(free(d, 0.34, s))
  assert(clear(d, d, undefined, s))
  t.by('b', d, 0, 0)
  t.ok('b', 'e')
  assert.equal(t.b.hand, parcel)
})

test('a trail barricade cannot bury an emergency supply bundle', () => {
  const t = new Trial(),
    { s } = t
  s.day = 2
  s.orders = []
  deplete(s)
  s.defenses.push({
    ...fork,
    z: fork.z - 0.5,
    kind: 'barricade',
    yaw: Math.PI / 2,
    id: ++s.serial,
    fireAt: 0,
    hitAt: 0,
    hp: 180,
  })
  assert(!free(fork, 0.34, s))
  const order = offer(s, () => 0.2)
  assert.deepEqual(order, [unit('car')])
  const d = s.dropped[0]
  assert(free(d, 0.34, s))
  assert(dist(d, fork) < 5)
  t.advance(500)
  t.by('a', d, 0, 0)
  t.ok('a', 'e')
  assert.equal(t.a.hand, d.item)
})

test('an automatic start just after dawn cannot spend ore promised to another order', () => {
  const t = new Trial()
  const { s } = t
  deplete(s)
  s.day = 4
  s.orders = []
  s.owned.push('axe', 'pickaxe', 'mechanical', 'electronic')
  Object.assign(s.stock, { ore: 2, wisp: 1, wood: 24, berry: 12 })
  s.mill.running = {
    kind: 'car',
    id: ++s.serial,
    finish: s.deadline + 100,
    duration: 11000,
    lastBoost: 0,
  }
  s.mill.queue.push({ id: ++s.serial, kind: 'robot', qty: 1 })
  s.made = 1
  t.next()
  assert.equal(s.day, 5)
  assert.equal(s.stock.ore, 2)
  assert.equal(s.mill.running?.kind, 'car')
  assert(!s.orders.some((q) => q.kind === 'console'))
  const before = structuredClone(s)
  assert(!budget(s, [unit('console')]).ok)
  assert(budget(s, []).ok)
  assert.deepEqual(s, before)
  t.advance(100)
  assert.equal(s.stock.ore, 1)
  assert.equal(s.mill.running?.kind, 'robot')
  assert(budget(s, []).ok)
})

test('every pinecone lives on a bough and a running jump cannot replace a teammate', () => {
  const branches = patches.filter((p) => p.item === 'cone')
  assert(branches.every((p) => p.high && p.high >= 1))
  const low = branches.filter((p) => p.high === 1)
  assert.equal(low.length, 4)
  for (const site of low) {
    const e = new Expedition(2, 1, 'handOnly')
    const t = e.t
    // Reach the bough by walking from the actual spawn, then try to
    // replace the bottom elf with the peak of a jump.
    e.run(e.patch('a', site))
    const yaw = bearing(t.a, site)
    t.ok('a', 'jump', {}, yaw)
    t.step(10)
    assert(t.a.y > 0.8)
    assert.equal(target(t.a, t.s)?.patch?.id, site.id)
    assert.match(t.send('a', 'e', {}, yaw)!, /Lift a friend/)
    assert.equal(t.s.patches[site.id], site.capacity)
    t.step(20)
    for (const q of low) if (q !== site) t.s.patches[q.id] = 0
    e.run(e.pine('a', 'b', 1, 0))
    assert.deepEqual(e.errors, [])
    assert.equal(t.s.patches[site.id], site.capacity - 1)
    assert.equal(t.s.stock.cone, 1)
    assert(!t.b.on)
  }
})

test('one available elf can finish a stored bird but is not promised any wild cones', () => {
  const t = new Trial()
  t.next()
  const s = t.s
  s.orders = []
  const wild = budget(s, [unit('bird')], 1)
  assert.equal(wild.ok, false)
  assert.equal(wild.shortages.cone, 1)
  const pair = budget(s, [unit('bird')], 2)
  assert(pair.ok && pair.lifts === 1)
  assert(offer(s, () => 0.8, 1).every((q) => q.kind !== 'bird'))
  s.stock.cone = 1
  assert(budget(s, [unit('bird')], 1).ok)
  deplete(s)
  s.stock.cone = 0
  const fallback = offer(s, () => 0.8, 1)
  assert.deepEqual(fallback, [unit('car')])
  assert(s.dropped.every((d) => d.item.kind === 'bundle' && !d.item.items.includes('cone')))
})
test('the gate has enough for a first tool, with larger stock along the trails', () => {
  const piles = patches.filter((p) => !p.starter && !p.tool && !p.high && p.item !== 'wisp')
  const near = piles.filter((p) => dist(p, chest) < 20)
  assert.deepEqual(
    near.map((p) => [p.item, p.capacity]),
    [
      ['wood', 4],
      ['stick', 4],
      ['stone', 4],
    ],
  )
  for (const k of ['stick', 'stone', 'berry', 'wood']) {
    assert(piles.some((p) => p.item === k && p.capacity > 5 && dist(p, chest) > 30))
  }
})
