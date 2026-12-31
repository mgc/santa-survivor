import test from 'node:test'
import assert from 'node:assert/strict'
import { target } from '../src/game/interaction.ts'
import { Expedition, PreparedCrew } from './expedition.ts'
import { Trial, trialMap } from './simulation.ts'
import { replica } from './replica.ts'
import { haulTrial } from './hauls.ts'
import { stressOrders, duskTest } from './forecast.ts'
import { budget, goalSize, offer, orderGoal, stockYard } from '../src/game/planner.ts'
import type { Design } from '../src/game/designs.ts'
import { demand } from '../src/game/orders.ts'
import { bench, chest, fork, patches } from '../src/game/yard.ts'
import { free, clear } from '../src/game/movement.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import type { Product } from '../src/game/items.ts'
import { newWorld, type World } from '../src/game/world.ts'

const unit = (kind: Product) => ({ day: 2, kind, qty: 1, done: 0 })
function deplete(s: World) {
  for (const k of Object.keys(s.patches)) s.patches[k] = 0
}

test('day four can add or remove a present in either calendar without changing the opening', () => {
  for (const days of [5, 12] as const) {
    for (const [seed, change] of [[2, -1], [4, 0], [1, 1]]) {
      const t = new Trial(2, seed, 'easy', days)
      const { s } = t
      const count = () => s.orders.filter((o) => o.day === s.day).reduce((n, o) => n + o.qty, 0)
      const base = () => orderGoal(s.day, 2, false, false, 'easy', days)
      const peer = replica(t.game)
      for (let day = 1; day <= 3; day++) {
        assert.equal(count(), base())
        for (const o of s.orders) o.done = o.qty
        t.next()
      }
      assert.equal(count(), base() + change)
      assert.deepEqual(peer.sync().orders, s.orders)
      t.game.join('late', s.now)
      assert.deepEqual(peer.join().orders, s.orders)
      assert.equal(count(), base() + change)
    }
  }
})

test('each missing toy family adds only basics from day three, including Christmas Eve', () => {
  const goals = [
    [24, 6, 6, 7, 26],
    [27, 8, 8, 9, 32],
    [27, 9, 9, 10, 32],
    [27, 10, 10, 12, 32],
    [27, 11, 11, 13, 32],
    [27, 11, 12, 14, 32],
    [27, 12, 13, 16, 32],
    [27, 13, 14, 16, 32],
    [27, 13, 15, 16, 32],
  ]
  for (let crew = 2; crew <= 10; crew++)
    for (let day = 1; day <= 5; day++)
      for (const mechanical of [false, true])
        for (const electronic of [false, true]) {
          const s = newWorld()
          s.day = day
          s.owned.push('pickaxe')
          if (mechanical) s.owned.push('mechanical')
          if (electronic) s.owned.push('electronic')
          stockYard(s, crew)
          // Compare full targets without a material limit or a faster mill.
          Object.assign(s.stock, { wood: 80, berry: 40, ore: 40, wisp: 12 })
          const base = goals[crew - 2][day - 1]
          const extra = day < 3 ? 0 : 2
          const count = base + extra * (2 - Number(mechanical) - Number(electronic))
          assert.equal(orderGoal(day, crew, mechanical, electronic), count)
          for (const roll of [0, 0.99]) {
            let draws = 0
            const proposal = offer(s, () => (draws++, roll), crew, 0)
            assert(budget(s, proposal, crew).ok)
            const due = demand(proposal)
            const robots = mechanical && day >= 3 ? Math.floor(base * (roll ? 0.35 : 0.25)) : 0
            const consoles =
              electronic && day >= 3
                ? Math.floor((base + Number(day === 5)) * (roll ? 0.25 : 0.18))
                : 0
            assert.equal(due.robot, robots)
            assert.equal(due.console, consoles)
            const basics = due.car + due.train + due.bird
            const target = count - robots - consoles
            // A single mill can run out of time on the largest orders.
            if (basics < target) {
              const extraCar = { day, kind: 'car' as const, qty: 1, done: 0 }
              assert.deepEqual(budget(s, [...proposal, extraCar], crew).problems, ['Shift window'])
            } else assert.equal(basics, target)
            // Extra basic parcels should not advance the random stream used
            // by the rest of the game, even on a full-volume day five.
            const advanced = Number(robots > 0) + Number(consoles > 0)
            const rolled = day === 2 ? base - (crew === 2 ? 2 : 3) : base
            assert.equal(draws, day === 1 ? 0 : rolled - robots - consoles - 1 + advanced)
          }
        }
})

test('Christmas Eve keeps the same order when a crew chooses a mill or gift bags over gear', () => {
  for (const days of [5, 12] as const)
    for (const difficulty of ['easy', 'medium', 'hard'] as const)
      for (let crew = 1; crew <= 10; crew++) {
        const s = newWorld(0, difficulty, days)
        s.day = days
        s.owned.push('pickaxe', 'mechanical', 'electronic', 'walk')
        stockYard(s, crew)
        s.patches.wood = s.patches.berry = 0
        s.stock.wisp = 4
        s.orders.push(unit('train'))
        for (const roll of [0.1, 0.5, 0.9]) {
          const order = offer(s, () => roll, crew)
          const baseline = budget(s, order, crew)
          assert(baseline.ok)
          for (const extras of [['swiftMill'], ['bag'], ['swiftMill', 'bag']] as const) {
            const upgraded = { ...s, owned: [...s.owned, ...extras] }
            assert.deepEqual(offer(upgraded, () => roll, crew), order)
            const faster = budget(upgraded, order, crew)
            assert.equal(faster.orderMs, baseline.orderMs)
            assert(faster.workMs <= baseline.workMs)
            if (extras.length === 2) assert.equal(faster.workMs, baseline.orderMs)
          }
        }
      }
})

const toyPaths: Design[][] = [['mechanical'], ['mechanical', 'electronic']]
test('a pair can pay for robots and then consoles by the second night', () => {
  for (const path of toyPaths) {
    const e = new Expedition(2, 301, 'balanced')
    const opening = e.day(['pickaxe'])
    const second = e.day(path)
    assert.equal(opening.outstanding, 5)
    assert.equal(second.outstanding, 0)
    assert.equal(opening.earnings + second.earnings, 31)
    assert.deepEqual(second.unlocks, path)
    const due = demand(e.s.orders)
    assert.equal(
      Object.values(due).reduce((a, b) => a + b),
      path.includes('electronic') ? 6 : 8,
    )
    assert(due.robot > 0)
    assert.equal(due.console > 0, path.includes('electronic'))
  }
  const e = new Expedition(3, 301, 'balanced')
  e.day(['pickaxe'])
  const second = e.day(['mechanical', 'electronic'])
  assert.deepEqual(second.unlocks, ['mechanical', 'electronic'])
  assert.equal(second.bank, 25)
  assert.equal(
    Object.values(demand(e.s.orders)).reduce((a, b) => a + b),
    8,
  )
})

test('the morning uses committed designs after a refund, then a replay clears the discounts', () => {
  const t = new Trial(6)
  function finishToday() {
    for (const o of t.s.orders) o.done = o.qty
    t.s.made = goalSize(t.s.day, 6)
  }
  finishToday()
  t.next('pickaxe')
  finishToday()
  t.bell()
  t.reveal()
  t.ok('a', 'buy', { choice: 'mechanical' })
  t.ok('b', 'buy', { choice: 'electronic' })
  t.ok('a', 'undo', { choice: 'electronic' })
  t.unanimous()
  const due = demand(t.s.orders)
  assert(due.robot && !due.console)
  assert.equal(due.bird, 1)
  assert.equal(due.car + due.train + due.bird + due.robot, 13)
  for (let i = 0; i < 3; i++) t.next()
  assert.equal(t.s.phase, 'siege')
  for (const p of Object.values(t.s.players)) p.hp = 0
  t.step()
  t.unanimous()
  assert.equal(t.s.phase, 'waiting')
  t.unanimous()
  assert.equal(t.s.day, 1)
  finishToday()
  t.next()
  finishToday()
  t.next()
  const again = demand(t.s.orders)
  assert.equal(again.bird, 1)
  assert.equal(again.car + again.train + again.bird, 15)
  assert.equal(again.robot + again.console, 0)
})

test('the enlarged list yields to actual supplies and prior work, including goods on a shelf', () => {
  const t = new Trial(6)
  const { s } = t
  s.day = 5
  s.orders = [{ day: 4, kind: 'car', qty: 10, done: 3 }]
  s.shelf.push({ id: ++s.serial, kind: 'car' }, { id: ++s.serial, kind: 'car' })
  deplete(s)
  s.stock.wood = 24
  const limited = offer(s, () => 0.2)
  assert.deepEqual(limited, [{ day: 5, kind: 'car', qty: 7, done: 0 }])
  assert.equal(budget(s, limited).materials.wood, 24)
  assert(!budget(s, [...limited, unit('car')]).ok)
  assert.equal(s.dropped.length, 0)
  s.stock.wood = 100
  s.stock.berry = 100
  s.orders = [{ day: 4, kind: 'train', qty: 18, done: 0 }]
  const short = offer(s, () => 0.2)
  assert(budget(s, short).ok)
  assert(short.reduce((n, q) => n + q.qty, 0) < 20)
  assert(!budget(s, [...short, unit('car')]).ok)
})

for (const days of [5, 12] as const)
  test(
    'early pickups and banking logs can still earn Vacation after a missed opening in ' +
      days +
      ' days',
    () => {
      const e = new PreparedCrew(4, 301, 'bankWisps', 'easy', days)
      const campaign = e.campaign()
      assert.equal(campaign.outcome, 'vacation')
      assert.equal(campaign.days[0].outstanding, days === 5 ? 8 : 7)
      assert(campaign.days.slice(1).every((day) => day.outstanding === 0))
      assert.deepEqual(campaign.errors, ['Bell interrupted work on day 1'])
    },
  )

test('a wooden crew catches up on day two but cannot coast through the final order', () => {
  const e = new Expedition(6, 301, 'wooden')
  const campaign = e.campaign()
  assert.equal(campaign.outcome, 'siege')
  assert.deepEqual(
    campaign.days.map((d) => d.outstanding),
    [7, 0, 0, 0, 3],
  )
  assert.deepEqual(campaign.errors, [
    'Bell interrupted work on day 1',
    'Bell interrupted work on day 5',
  ])
  assert.deepEqual(
    campaign.days.map((day) => day.made),
    [20, 15, 15, 17, 33],
  )
  assert(campaign.days[2].offer.includes('1 bird'))
  const timber = patches.filter((q) => q.item === 'wood' && q.tool)
  // A bell can interrupt a paid job or leave unspent wood in the yard.
  const harvested = timber.reduce((n, q) => n + q.capacity - e.s.patches[q.id], 0)
  assert(harvested >= 140)
})

test('both toy routes recover from a missed opening and reach Christmas Eve with the free Axe', () => {
  for (const path of toyPaths) {
    const e = new Expedition(6, 301, 'balanced')
    for (let day = 1; day <= 5; day++) {
      const due = demand(e.s.orders)
      if (day >= 3) {
        assert(due.robot > 0)
        assert.equal(due.console > 0, path.includes('electronic'))
        assert(due.car + due.train + due.bird < [15, 17, 36][day - 3])
      }
      const result = e.day(['pickaxe', ...path, 'walk', 'swiftMill', 'bag', 'shoes'])
      if (day === 5) {
        // Seed 301 asks for one extra toy on Christmas Eve. The two routes
        // fill different amounts before the bell, leaving the same debt.
        assert.equal(result.made, path.includes('electronic') ? 30 : 29)
        assert.equal(result.outstanding, 3)
        assert.equal(e.s.phase, 'siege')
        break
      }
      assert.equal(result.outstanding, day === 1 ? 7 : 0)
      assert(e.s.owned.includes('axe'))
      assert(!result.unlocks.includes('axe'))
    }
    assert.deepEqual(e.errors, ['Bell interrupted work on day 1', 'Bell interrupted work on day 5'])
  }
})

test('the planner rejects overlapping claims on the same last timber, ore and whole dusk window', () => {
  const t = new Trial(),
    { s } = t
  s.day = 2
  s.orders = []
  s.owned.push('mechanical', 'electronic', 'pickaxe')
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
  s.stock.wisp = 3
  assert(budget(s, []).ok)
  assert(!budget(s, [unit('console')]).ok)
  s.stock.wisp++
  assert(budget(s, [unit('console')]).ok)
})

test('a lost Axe is recoverable, but two first tools compete for the same loose ingredients', () => {
  const t = new Trial()
  const { s } = t
  s.day = 5
  s.orders = []
  s.owned.push('pickaxe', 'mechanical')
  deplete(s)
  s.patches.wood0 = 16
  s.patches.ore0 = 18
  s.stock.stick = s.stock.stone = 2
  const request = [{ ...unit('robot'), day: 5, qty: 2 }]
  const both = budget(s, request)
  assert(!both.ok)
  assert.equal(both.shortages.stick, 1)
  assert.equal(both.shortages.stone, 1)
  const axe = { kind: 'axe' as const, id: ++s.serial }
  t.a.hand = axe
  t.ok('a', 'x')
  const one = budget(s, request)
  assert(one.ok)
  assert.equal(one.materials.stick, 1)
  assert.equal(one.materials.stone, 2)
  assert.equal(s.dropped[0].item, axe)
  t.advance(500)
  t.by('b', s.dropped[0], 0, 0)
  t.ok('b', 'e')
  assert.equal(t.b.hand, axe)
})

test('two fast console starts at dawn cannot promise their ore to a new robot', () => {
  const t = new Trial()
  const { s } = t
  s.day = 5
  s.orders = []
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  deplete(s)
  Object.assign(s.stock, { wood: 4, ore: 4, wisp: 2 })
  s.mill.running = {
    kind: 'car',
    id: ++s.serial,
    finish: s.now + 500,
    duration: 11000,
    lastBoost: 0,
  }
  s.mill.queue.push({ kind: 'console', qty: 2, id: ++s.serial })
  const before = structuredClone(s)
  assert(!budget(s, [unit('robot')]).ok)
  const prepaid = budget(s, [{ ...unit('console'), qty: 2 }])
  assert(prepaid.ok && prepaid.materials.ore === 0 && prepaid.wisp === 0)
  assert.deepEqual(s, before)
  t.advance(8000)
  assert.equal(s.stock.ore + s.stock.wisp, 0)
  assert.equal(s.mill.running?.kind, 'console')
  assert.deepEqual(
    s.mill.output.map((t) => t.kind),
    ['car', 'console'],
  )
})

test('sublinear crew scaling and seeded whole-order checks include unresolved prior work', () => {
  const { days, offersWithDebt, mostDue, distinct } = stressOrders(6)
  assert.equal(days, 900)
  assert.equal(offersWithDebt, 720)
  assert(mostDue >= 35 && distinct >= 10)
  for (let day = 1; day <= 5; day++) {
    const sizes = [2, 3, 4, 5, 6].map((n) => goalSize(day, n))
    assert(sizes[4] > sizes[0] && sizes[4] < 3 * sizes[0])
    assert.deepEqual(
      [...sizes].sort((a, b) => a - b),
      sizes,
    )
  }
})

test('one new wisp in a storm leaves five seconds to spare, including with three old consoles', (t) => {
  // A long fen round trip where pre-banking wisps saves time even
  // compared with crafting only a single console.
  trialMap(5)
  t.after(() => trialMap(1))
  const sample = duskTest(8, 0),
    debt = duskTest(40, 3),
    stored = duskTest(8, 4)
  assert.equal(sample.wispsNeeded, 1)
  assert.equal(debt.wispsNeeded, 1)
  assert.equal(debt.consoles, 4)
  assert(sample.roundTrip > 25)
  assert(sample.slaps > 0)
  assert(sample.margin >= 5 && debt.margin >= 5)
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

test('a parcel dropped toward the installed workbench stays reachable over the bell', () => {
  const t = new Trial(),
    { s } = t
  assert(!free(bench, 0.34, s))
  t.by('a', bench, 0, 1.5)
  const parcel = { id: 22, kind: 'car' as const, wrap: 'ribbon' as const }
  t.a.hand = parcel
  t.ok('a', 'x')
  t.next()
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
  s.owned.push('pickaxe', 'mechanical', 'electronic')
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

test('only two single pinecones hang low and a running jump cannot reach a full bough', () => {
  const branches = patches.filter((p) => p.item === 'cone')
  assert.deepEqual(
    branches.filter((p) => !p.high).map((p) => p.capacity),
    [1, 1],
  )
  const low = branches.filter((p) => p.high === 1)
  assert.equal(low.length, 4)
  for (const site of low) {
    const e = new Expedition(2, 1, 'wooden')
    const t = e.t
    // Reach the bough by walking from the actual spawn, then try to
    // replace the bottom elf with the peak of a jump.
    e.run(e.patch('a', site))
    const yaw = bearing(t.a, site)
    t.ok('a', 'jump', {}, yaw)
    t.step(10)
    assert(t.a.y > 0.8, site.id)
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
test('the paths have small tool supplies and larger stocks farther from camp', () => {
  const piles = patches.filter((p) => !p.starter && !p.tool && !p.high && p.item !== 'wisp')
  for (const item of ['wood', 'stick', 'stone'])
    assert(piles.some((p) => p.item === item && p.capacity === 4 && dist(p, chest) < 40))
  for (const k of ['stick', 'stone', 'berry', 'wood']) {
    assert(piles.some((p) => p.item === k && p.capacity > 5 && dist(p, chest) > 30))
  }
})
