import assert from 'node:assert/strict'
import { budget, offer, stockYard } from '../src/game/planner.ts'
import { newWorld } from '../src/game/world.ts'
import type { Design } from '../src/game/designs.ts'
import { tune } from '../src/game/rules.ts'
import { Expedition } from './expedition.ts'

const builds: Design[][] = [
  [],
  ['axe'],
  ['axe', 'pickaxe', 'mechanical', 'electronic'],
  ['pickaxe', 'electronic'],
  ['pickaxe', 'mechanical'],
  ['axe', 'pickaxe', 'electronic', 'swiftMill'],
]

// Deliberately keep all prior obligations open. This independently stresses
// the aggregate headroom guard, rather than assuming every day went well.
export function stressOrders(seeds = 100) {
  let days = 0,
    peakDusk = 0,
    mostDue = 0,
    offersWithDebt = 0
  const distinct = new Set<string>()
  for (let seed = 1; seed <= seeds; seed++)
    for (let crew = 2; crew <= 6; crew++)
      for (const build of builds) {
        let n = seed * 51
        const random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296
        const s = newWorld()
        s.owned.push(...build)
        stockYard(s, crew)
        for (let day = 1; day <= 5; day++) {
          s.day = day
          if (day > 1) s.patches.wood = s.patches.berry = 0
          const proposed = offer(s, random, crew)
          const plan = budget(s, proposed, crew)
          const message = () => JSON.stringify({ seed, crew, day, build, proposed, plan })
          assert(proposed.length > 0 && plan.ok, message())
          assert(plan.totalMs <= tune.duration && plan.duskMs <= tune.duskStart, message())
          if (!build.includes('electronic')) assert(!proposed.some((o) => o.kind === 'console'))
          if (!build.includes('mechanical')) assert(!proposed.some((o) => o.kind === 'robot'))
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
    seeds,
    builds: builds.length,
    days,
    offersWithDebt,
    distinct: distinct.size,
    mostDue,
    peakDuskSeconds: Number((peakDusk / 1000).toFixed(2)),
  }
}

// Deliberately adverse isolated scenario. Four outstanding consoles, no
// speed designs, no boost clicks, two moving elves and a wolf.
export function duskTest(seed: number, stored: number) {
  const e = new Expedition(2, seed, 'balanced')
  const { s } = e
  s.day = 4
  s.weather = 'storm'
  s.owned.push('pickaxe', 'electronic')
  s.orders = [
    { day: 3, kind: 'console', qty: 2, done: 0 },
    { day: 4, kind: 'console', qty: 2, done: 0 },
  ]
  s.stock.ore = 8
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
  assert(e.duskDelivery > 0 && e.duskDelivery < tune.duskStart / 1000)
  return {
    seed,
    stored,
    wispsNeeded: 4 - stored,
    slaps: e.slaps,
    roundTrip: e.fenTrip,
    glowToDeposit: e.wispTime,
    glowToLastDelivery: e.duskDelivery,
  }
}
