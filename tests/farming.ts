import assert from 'node:assert/strict'
import { buyBlock, designIds, designs, treeCost, type Design } from '../src/game/designs.ts'
import { isToy } from '../src/game/items.ts'
import { demand, match, unmade } from '../src/game/orders.ts'
import { budget } from '../src/game/planner.ts'
import { tune } from '../src/game/rules.ts'
import { crafts } from '../src/game/recipes.ts'
import { chest } from '../src/game/yard.ts'
import { Expedition, seconds } from './expedition.ts'

export const farmingMethods = ['store', 'storeBoth', 'basic', 'ribbon', 'mixed'] as const
type Method = (typeof farmingMethods)[number]
type Plan = ReturnType<typeof unmade>

// Add a second logger for large orders, just as in a crew room. Keep travel,
// readiness, material depletion and match assignment in the production rules.
export class Farming extends Expedition {
  *serve(plan: Plan, storage: boolean) {
    const s = this.s
    // Fetch only what the current ledger can use. Stock left on a shelf
    // is not a delivery and cannot be counted against a hidden offer.
    for (const toy of [...s.shelf]) {
      if (!isToy(toy) || !match(s, toy.kind)) continue
      yield* this.station('b', chest)
      yield* this.press('b', 'take', { id: toy.id }, chest)
      assert.equal(this.t.b.hand, toy)
      yield* this.deliver(toy)
    }
    if (Object.values(plan).some(Boolean))
      yield* this.production(plan, storage ? 'store' : 'deliver')
  }

  purchase(method: Method) {
    const { s, t } = this
    const mixed = method === 'mixed'
    const wish: Design[] = []
    if (mixed) wish.push('pickaxe', 'mechanical', 'electronic', 'ribbon')
    // Budget for quick bags when tying bows. The ribbon strategy can
    // also use Fancy paper to earn a second point while the mill is idle.
    if (method === 'ribbon') wish.push('ribbon', 'bag', 'fancy')
    wish.push('walk', 'shoes', 'swiftMill', 'bigChute')
    // Save spare first-night points for Snowshoes and Swift mill.
    if (s.day > 1) {
      // Keep simple builds on wood and their chosen paper until the last
      // vote, then try to buy every remaining affordable design.
      const late: Design[] = ['mechanical', 'electronic', 'ribbon', 'bag', 'fancy', 'bigPresent']
      wish.push(
        ...designIds.filter((k) => (s.day === 4 && method !== 'storeBoth') || !late.includes(k)),
      )
    }
    const chosen: Design[] = []
    for (let i = 0; i < 2; i++)
      for (const k of wish) {
        if (buyBlock(s, k)) continue
        t.ok('a', 'buy', { choice: k })
        chosen.push(k)
      }
    t.advance(90_000)
    t.unanimous()
    return chosen
  }

  produce(method: Method, surplus: number, birds = 0) {
    const { s, t } = this
    this.first = this.dueAt = this.fenTrip = 0
    this.lead = 24_000
    const day = s.day
    const startShelf = s.shelf.length
    const jobs = unmade(s)
    const varieties = method === 'storeBoth' ? Math.floor(surplus / 2) : 0
    jobs.car += surplus - varieties - birds
    jobs.bird += birds
    jobs.train += varieties
    const stored = method === 'store' || method === 'storeBoth'
    // Starter wood covers the order. The twelve loose logs only cover six extras.
    if (day === 1 && surplus > 6) this.run(this.tool('a', 'axe'))
    this.prepare(jobs)
    this.run(this.supplies(jobs), this.serve(jobs, stored))
    const manufactureEnd = seconds(s.now - s.started)
    // Large crews can stock sticks for tomorrow's footwear in the daylight
    // left after today's orders. Each trip still uses the normal harvest.
    if (t.ids.length >= 4 && !s.owned.includes('shoes') && s.deadline - s.now > 36_000) {
      const missing = 4 * crafts.shoes.stick! - s.stock.stick
      if (missing > 0)
        this.run(
          this.gather('c', 'stick', Math.min(2 * tune.capacity, missing)),
          this.gather('d', 'stick', Math.max(0, missing - 2 * tune.capacity)),
        )
    }
    this.waitForBell()
    const tally = s.tally!
    assert(tally)
    const remaining = tally.missing.reduce((n, o) => n + o.qty - o.done, 0)
    const shelf = s.shelf.length
    const order = s.orders.filter((o) => o.day === day).map((o) => o.qty + ' ' + o.kind)
    t.reveal()
    const picks = day === 5 ? [] : this.purchase(method)
    const spent = tally.bank - s.bank
    this.spent += spent
    return {
      day,
      order,
      remaining,
      jobs,
      startShelf,
      shelf,
      extra: tally.extra,
      fancy: tally.fancy,
      made: tally.made,
      earned: tally.earned,
      score: tally.score,
      bank: s.bank,
      spent,
      picks,
      manufactureEnd,
      firstDelivery: this.first,
      lastDelivery: this.dueAt,
      fenTrip: this.fenTrip,
    }
  }
}

export function farm(
  crew: number,
  method: Method,
  surplus: number | number[] = 4,
  seed = 301,
  extraBirds = 0,
) {
  const e = new Farming(crew, seed, 'balanced')
  const schedule = Array.isArray(surplus) ? surplus : Array<number>(4).fill(surplus)
  const days = schedule.map((q) => e.produce(method, q, e.s.day === 3 ? extraBirds : 0))
  const s = e.s
  const due = demand(s.orders)
  const left = unmade(s)
  const total = (v: Plan) => Object.values(v).reduce((n, q) => n + q, 0)
  const unowned = designIds.filter((k) => !s.owned.includes(k))
  assert.equal(
    e.spent,
    s.owned.reduce((n, k) => n + designs[k].price, 0),
  )
  assert.equal(e.spent + s.bank, s.score)
  const nightFour = {
    crew,
    method,
    surplus,
    seed,
    score: s.score,
    spent: e.spent,
    bank: s.bank,
    locked: unowned.length,
    designsLeft: unowned,
    shelf: s.shelf.length,
    dueAtFifthDawn: total(due),
    alreadyMade: total(due) - total(left),
    stillNeedToMake: left,
    owedAfterFour: days[3].remaining,
    errors: e.errors,
    days,
  }
  const fifthDay = e.produce(method, 0)
  return { ...nightFour, fifthDay, outcome: s.phase }
}

// Price comparison uses the former data only in this controlled-clock process.
// Every purchase still goes through the same dependency, bank and vote checks.
const oldCosts: Partial<Record<Design, number>> = {
  skis: 0,
  boneKnife: 0,
  millinery: 0,
  bigPresent: 0, // Absent from the earlier upgrade tree.
  swiftMill: 8,
  bigChute: 6,
  scissors: 3,
  screwdriver: 3,
  iron: 3,
  sword: 5,
  bow: 5,
  shotgun: 10,
  grenade: 5,
  trap: 3,
  turret: 10,
  fountain: 0, // No fountain in the former 99-point tree.
  barrel: 0, // The original tree had no barrel purchase.
  shoes: 6,
}

function sample() {
  const runs = [2, 4, 6].flatMap((crew) => [
    farm(crew, 'store'),
    farm(crew, 'basic'),
    farm(crew, 'ribbon'),
    farm(crew, 'mixed'),
    farm(crew, 'ribbon', 6),
    farm(crew, 'mixed', 6),
    farm(crew, 'ribbon', [7, 11, 7, 7]),
    farm(crew, 'storeBoth', [6, 10, 10, 12]),
  ])
  runs.push(farm(2, 'storeBoth', [6, 10, 10, 12], 300))
  runs.push(farm(2, 'storeBoth', [6, 10, 12, 14]))
  for (const run of runs) {
    assert.equal(
      run.owedAfterFour,
      0,
      JSON.stringify([run.crew, run.method, run.surplus, run.errors]),
    )
    assert.equal(run.outcome, 'vacation')
    assert.deepEqual(run.errors, [])
    if (run.method === 'store' || run.method === 'storeBoth') {
      assert(run.days.every((d) => d.extra === 0))
      assert(run.alreadyMade > 0)
    } else {
      assert(
        run.days.every(
          (d, i) => d.extra === (Array.isArray(run.surplus) ? run.surplus[i] : run.surplus),
        ),
      )
    }
  }
  // Buy the entire tree before the last vote. The pair takes one extra
  // cone on day three's shared lift and makes a bird to save a log trip.
  const stress = [
    farm(2, 'ribbon', [17, 15, 13, 10], 300, 1),
    farm(4, 'ribbon', [13, 13, 14, 13]),
    farm(6, 'ribbon', [12, 10, 14, 12]),
  ]
  for (const run of stress) {
    assert.equal(
      run.owedAfterFour,
      0,
      JSON.stringify([run.crew, run.method, run.surplus, run.errors]),
    )
    assert.equal(run.outcome, 'vacation')
    assert.deepEqual(run.errors, [])
    assert.deepEqual(
      run.days.map((d) => d.extra),
      run.surplus,
    )
  }
  const prices = Object.fromEntries(designIds.map((k) => [k, designs[k].price]))
  return { cost: treeCost(), prices, runs, stress }
}

export function farmingReview() {
  const current = sample()
  let former
  try {
    for (const k of designIds) designs[k].price = oldCosts[k] ?? designs[k].price
    former = sample()
  } finally {
    for (const k of designIds) designs[k].price = current.prices[k]
  }
  return { former, current }
}

// Learn both advanced families through ordinary production. Then do no
// work on days three and four and try to repay everything on the last day.
export function mixedDebt(crew: number, saved: boolean, seed = 301, reduceToPair = false) {
  const e = new Farming(crew, seed, saved ? 'bankWisps' : 'balanced')
  const { s, t } = e
  // Keep day-two output at 8, 10 or 12 toys for the same depleted valley
  // when this crew (or just two of them) returns on Christmas Eve.
  const first = [e.produce('mixed', 4), e.produce('mixed', crew === 2 ? 2 : 1)]
  assert(s.owned.includes('mechanical') && s.owned.includes('electronic'))
  for (let i = 0; i < 2; i++) {
    while (s.now + 1000 / tune.hz < s.deadline) e.tick()
    if (i === 1 && reduceToPair) for (const id of t.ids.splice(2)) t.game.leave(id, s.now)
    t.next()
  }
  const weather = s.weather
  const old = demand(s.orders.filter((o) => o.day < 5))
  const proposed = s.orders.filter((o) => o.day === 5).map((o) => o.qty + ' ' + o.kind)
  const before = budget(s, [])
  const originalCrew = budget(s, [], crew)
  const stock = { ...s.stock }
  // Only one shift remains to pay off three days of orders. Outfit the
  // main hauler and the courier, leaving the other sticks for the mill.
  if (s.owned.includes('shoes')) e.run(e.snowshoes(2))
  const finale = e.produce('mixed', 0)
  return {
    crew,
    saved,
    seed,
    reduceToPair,
    first,
    weather,
    old,
    proposed,
    before,
    originalCrew,
    stock,
    finale,
    timeLeft: seconds(tune.duration - finale.lastDelivery * 1000),
    errors: e.errors,
    outcome: s.phase,
  }
}
