import assert from 'node:assert/strict'
import { budget, offer, orderGoal, stockYard, workForToday } from '../src/game/planner.ts'
import { demand } from '../src/game/orders.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { newWorld } from '../src/game/world.ts'
import type { Design } from '../src/game/designs.ts'
import { rulesFor } from '../src/game/tuning.ts'
import { tune } from '../src/game/rules.ts'
import { duskDuration, shiftDuration, type CampaignDays } from '../src/game/campaign.ts'
import { Expedition, seconds } from './expedition.ts'

const builds: Design[][] = [
  [],
  ['walk'],
  ['pickaxe', 'mechanical', 'electronic'],
  ['pickaxe', 'electronic'],
  ['pickaxe', 'mechanical'],
  ['pickaxe', 'electronic', 'swiftMill'],
]

// Repeat identical earned production through the fourth bell, changing
// only which toy designs the elves buy immediately before Christmas Eve.
export function finalDesigns(crew: number) {
  const seed = 301
  const families: Design[][] = [[], ['mechanical'], ['mechanical', 'electronic']]
  const base: Design[] = ['pickaxe', 'walk']
  let history: unknown
  return families.map((choices) => {
    const e = new Expedition(crew, seed, 'balanced')
    const { s } = e
    const first = [e.day(base), e.day(base), e.day(base), e.day([...base, ...choices])]
    const prior = {
      orders: first.map((d) => d.offer),
      stock: s.stock,
      patches: s.patches,
      score: s.score,
      weather: s.weather,
    }
    history ??= structuredClone(prior)
    assert.deepEqual(prior, history)
    assert(first.every((d) => !d.outstanding))
    assert.deepEqual(first[3].unlocks, choices)
    const due = demand(s.orders)
    const proposal = budget(s, [])
    const goal = orderGoal(5, crew, choices.includes('mechanical'), choices.includes('electronic'))
    const result = e.day()
    assert.equal(result.made, goal)
    assert.equal(s.phase, 'vacation')
    assert.deepEqual(e.errors, [])
    return {
      crew,
      seed,
      choices,
      firstFour: first.map((d) => d.made),
      stock: result.startStock,
      goal,
      due,
      basic: due.car + due.bird + due.train,
      millSeconds: seconds(proposal.millMs),
      wispTrip: result.fenTrip,
      finalParcel: result.finalParcel,
      outcome: s.phase,
    }
  })
}

// Deliberately keep all prior obligations open. This independently stresses
// the aggregate headroom guard, rather than assuming every day went well.
export function stressOrders(
  seeds = 100,
  difficulty: Difficulty = 'easy',
  calendar: CampaignDays = 5,
) {
  const [first, last] = calendar === 5 ? [2, 6] : [1, 10]
  let days = 0,
    catchUpDays = 0,
    peakDusk = 0,
    mostDue = 0,
    offersWithDebt = 0
  const distinct = new Set<string>()
  for (let seed = 1; seed <= seeds; seed++)
    for (let crew = first; crew <= last; crew++)
      for (const build of builds) {
        let n = seed * 51
        const random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
        const s = newWorld(0, difficulty, calendar)
        s.owned.push(...build)
        stockYard(s, crew)
        for (let day = 1; day <= calendar; day++) {
          s.day = day
          if (day > 1) s.patches.wood = s.patches.berry = 0
          const proposed = offer(s, random, crew)
          const robots = Number(calendar === 12 && day >= 6)
          const consoles = Number(calendar === 12 && day >= 9)
          const required = robots + consoles
          const due = demand(proposed)
          assert(due.robot >= robots)
          assert(due.console >= consoles)
          if (!build.includes('electronic')) assert.equal(due.console, consoles)
          if (!build.includes('mechanical')) assert.equal(due.robot, robots)
          const work = workForToday(s, [...s.orders, ...proposed])
          const plan = required
            ? budget({ ...s, orders: work }, [], crew)
            : budget(s, proposed, crew)
          const message = () => JSON.stringify({ seed, crew, day, build, proposed, plan })
          if (!proposed.length) {
            assert(calendar === 12 && s.orders.length > 0, message())
            catchUpDays++
          }
          // Even a full ledger gets the required toys each morning. No
          // optional delivery may be added if the work already runs over.
          if (!plan.ok) {
            const count = Object.values(due).reduce((a, b) => a + b)
            if (calendar === 5) {
              assert.equal(count, 1, message())
              assert(budget({ ...s, orders: [] }, proposed, crew).ok, message())
            } else assert.equal(count, required, message())
            assert.deepEqual(plan.problems, ['Shift window'], message())
          }
          if (calendar === 5 && day === 3)
            assert(
              proposed.some((o) => o.kind === 'bird'),
              message(),
            )
          assert(
            (!plan.ok ||
              day === 1 ||
              (day === calendar
                ? plan.orderMs <= (shiftDuration(calendar) * rulesFor(s).finalPace) / 100
                : plan.totalMs <= shiftDuration(calendar))) &&
              plan.duskMs <= duskDuration(calendar),
            message(),
          )
          if (!build.includes('electronic')) assert.equal(due.walkieTalkie, 0)
          for (const line of proposed)
            if (line.kind === 'walkieTalkie')
              assert(line.qty >= 2 && day >= (calendar === 5 ? 4 : 7), message())
          assert.equal(s.dropped.length, 0, 'No emergency materials for normal offers')
          distinct.add(JSON.stringify(proposed))
          if (s.orders.length) offersWithDebt++
          s.orders.push(...proposed)
          peakDusk = Math.max(peakDusk, plan.duskMs)
          mostDue = Math.max(
            mostDue,
            s.orders.reduce((sum, o) => sum + o.qty, 0),
          )
          days++
        }
      }
  return {
    difficulty,
    seeds,
    builds: builds.length,
    days,
    offersWithDebt,
    catchUpDays,
    distinct: distinct.size,
    mostDue,
    peakDuskSeconds: Number((peakDusk / 1000).toFixed(2)),
  }
}

// No speed designs or help clicks. Leave the yard *at* first glow, not
// before it. A larger batch includes a missed line and uses saved wisps.
export function duskTest(seed: number, stored: number) {
  const e = new Expedition(2, seed, 'balanced')
  const { s } = e
  s.day = 4
  s.weather = 'storm'
  s.owned.push('pickaxe', 'electronic')
  const count = stored ? 4 : 1
  s.orders = [{ day: 4, kind: 'console', qty: 1, done: 0 }]
  if (stored) s.orders.unshift({ day: 3, kind: 'console', qty: 3, done: 0 })
  s.stock.ore = count * 2
  s.stock.wisp = stored
  const forecast = budget(s, [])
  assert(forecast.ok)
  e.t.game.advance(s.deadline - tune.duskStart - 7000)
  e.run(e.supplies(forecast.jobs), e.production(forecast.jobs))
  assert(
    s.orders.every((o) => o.qty === o.done),
    'Did not deliver ' + JSON.stringify({ seed, stored, orders: s.orders }),
  )
  assert.equal(s.stock.ore + s.stock.wisp, 0)
  const margin = seconds(tune.duskStart - e.duskDelivery * 1000)
  assert(e.duskDelivery > 0 && margin >= 5, JSON.stringify({ seed, stored, margin }))
  return {
    seed,
    stored,
    consoles: count,
    wispsNeeded: count - stored,
    slaps: e.slaps,
    roundTrip: e.fenTrip,
    glowToDeposit: e.wispTime,
    glowToLastDelivery: e.duskDelivery,
    margin,
  }
}
