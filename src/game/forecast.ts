import { consoleDay, type CampaignDays } from './campaign.ts'
import { newSaw } from './cannon-body.ts'
import { creature, gateRolls, northRaid, wildlife } from './combat.ts'
import { Flock } from './crows.ts'
import { benchEntries } from './crow-flight.ts'
import { weaponStats } from './damage.ts'
import { buyBlock, priceFor, type Design } from './designs.ts'
import { enemyDamage, type Difficulty } from './difficulty.ts'
import { emptyStock, ingredientIds, type Stock } from './items.ts'
import { demand, settle, stage } from './orders.ts'
import {
  budget,
  loadTime,
  offer,
  orderChange,
  orderGoal,
  orderRolls,
  stockYard,
  trailMetres,
  workForToday,
  type Collection,
} from './planner.ts'
import { newElf } from './player.ts'
import { crafts } from './recipes.ts'
import { emergenceMs } from './machine.ts'
import { tune } from './rules.ts'
import { fell } from './timber.ts'
import { preset, recipeFor, type Rules } from './tuning.ts'
import { newWorld, type Order, type World } from './world.ts'
import { bench, onYard, type Patch, patches, redwoods, smallTrees } from './yard.ts'

// Plan in an isolated, fully stocked valley. Never sample the room's
// private RNG, reveal upcoming offers or spend a player's supplies.
export type Scenario = {
  difficulty: Difficulty
  days: CampaignDays
  crew: number
  strategy: 'advanced' | 'mechanical' | 'wooden'
  pace: 'learning' | 'steady' | 'fast'
  timber: 'saw' | 'sticks'
}
export type ForecastDay = {
  day: number
  carry: ReturnType<typeof demand>
  earned: number
  bank: number
  toys: ReturnType<typeof demand>
  target: number
  requested: number
  delivered: number
  outstanding: number
  loads: number
  millMs: number
  workMs: number
  materials: Stock
  craftWood: number
  redwoodWood: number
  raiders: number
  bears: number
  wolves: number
  crows: number
  upgrades: Design[]
  footwear: number
  bankedWisps: number
}

export type Forecast = {
  shifts: ForecastDay[]
  supply: Stock
  windfall: Stock
  used: Stock
  score: number
  extraSticks: number
  extraTimber: number
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const wisps = patches.filter((p) => p.item === 'wisp').length
let saplingSticks: number
const redwoodLogs = sum(redwoods.map((p) => p.capacity))

function random(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

export function upgradePlan(scenario: Scenario, rules: Rules) {
  const priority: Design[] = []
  if (scenario.strategy !== 'wooden') priority.push('pickaxe', 'mechanical')
  if (scenario.strategy === 'advanced') priority.push('electronic')
  priority.push('walk', 'swiftMill', 'bag')
  if (rules.extraWood && scenario.crew >= 2 && scenario.timber === 'saw') priority.push('saw')
  priority.push('shoes')
  return priority
}

function upgrade(s: World, priority: readonly Design[]) {
  const bought: Design[] = []
  for (const k of priority) {
    if (s.owned.includes(k)) continue
    if (buyBlock(s, k)) break
    s.owned.push(k)
    s.bank -= priceFor(s, k)
    bought.push(k)
  }
  return bought
}

let benchSources: { p: Patch; metres: number }[]
onYard(() => {
  saplingSticks = sum([...smallTrees.values()].map((p) => p.capacity))
  benchSources = patches
    .filter((p) => !p.starter && !p.high && p.tool !== 'saw')
    .map((p) => ({ p, metres: trailMetres(p) }))
    .sort((a, b) => a.metres - b.metres)
})
// The order arrives before anyone can craft last night's designs. Charge
// the same round trips and bench time as the planner does for other tools.
function equip(s: World, used: Stock) {
  let ms = 0
  const pace = tune.speed * (s.owned.includes('walk') ? 1 + tune.walkGain : 1)
  function pay(kind: 'saw' | 'shoes') {
    const cost = crafts[kind]
    const needs = ingredientIds.filter((k) => cost[k])
    for (const k of needs) {
      const stocks = benchSources.filter(({ p }) => p.item === k).map(({ p }) => s.patches[p.id])
      if (sum(stocks) < cost[k]!) return false
    }
    ms += 6_000
    for (const k of needs) {
      let n = cost[k]!
      for (const { p, metres } of benchSources) {
        if (p.item !== k || !s.patches[p.id]) continue
        const take = Math.min(n, s.patches[p.id])
        ms += loadTime(metres, pace, take)
        n -= take
        s.patches[p.id] -= take
        used[k] += take
        if (!n) break
      }
    }
    return true
  }
  if (s.owned.includes('saw') && !Object.keys(s.saws).length && pay('saw')) {
    const id = ++s.serial
    s.saws[id] = newSaw(id, { ...bench, yaw: 0 })
  }
  if (s.owned.includes('shoes'))
    for (const p of Object.values(s.players))
      if (!p.footwear && pay('shoes')) p.footwear = { kind: 'shoes', id: ++s.serial }
  return ms
}

// Sample interruptions, not combat wins. Gate wolves always take a
// defender. Long gathering routes expose the crew to more trail animals.
// Price a fight in axe swings, approach time and recovery from a clean hit.
function guardTime(s: World, rules: Rules, loads: number, atDusk: boolean, roll: () => number) {
  let ms = 0
  if (atDusk)
    for (const e of s.enemies) {
      if (!e.raider && roll() >= Math.min(0.65, loads / 36)) continue
      const hp = creature[e.kind].hp
      const axe = weaponStats.axe
      const fight = Math.ceil(hp / axe.damage) * axe.cooldown
      const hit = enemyDamage(s.difficulty, creature[e.kind].damage, rules)
      const recovery = hit >= tune.maxHealth ? 12000 : (4000 * hit) / tune.maxHealth
      ms += (fight + 1800 + recovery) * (1 + rules.speedPercent / 100)
    }
  if (loads && s.crows.length && roll() < 0.45) ms += s.crows.length * 1500
  if (s.benchRaid === 'pending') ms += benchEntries.length * 1500
  return ms / s.dayCrew
}

function spend(s: World, plan: ReturnType<typeof budget>, take: Collection, used: Stock) {
  for (const [p, qty] of take.patches) {
    s.patches[p.id] = (s.patches[p.id] ?? p.capacity) - qty
    if (p.tool === 'saw' && !s.timber[p.id]) {
      const tree = { notch: 0, at: 0 }
      s.timber[p.id] = { ...tree, fall: fell(p, tree, ++s.serial, 0) }
    }
  }
  for (const kind of take.tools) s.shelf.push({ kind, id: ++s.serial })
  for (const k of ingredientIds) {
    const n = plan.materials[k]
    used[k] += n
    s.stock[k] = Math.max(0, s.stock[k] - n)
  }
  // Loose bundles come from the planner's last-resort windfalls. Only
  // debit ingredients collected for this shift, including partial loads.
  s.dropped = s.dropped.filter(({ item }) => {
    if (item.kind !== 'bundle') return true
    item.items = item.items.filter((k) => {
      if (!take.loose[k]) return true
      take.loose[k]--
      return false
    })
    return item.items.length > 0
  })
}

// A partial shift carries unfinished orders and their unspent inputs
// into tomorrow. Skip work that lacks a wisp, even with spare mill time.
function fit(s: World, due: Order[], limit: number, availableWisps: number, early: number) {
  const lines: Order[] = []
  for (const o of due) {
    const cost = recipeFor(s, o.kind).inputs.wisp ?? 0
    const qty = Math.min(o.qty - o.done, limit, cost ? Math.floor(availableWisps / cost) : Infinity)
    if (qty <= 0) continue
    lines.push({ ...o, done: 0, qty })
    limit -= qty
    availableWisps -= qty * cost
  }
  const empty = { ...s, orders: [] }
  function collect() {
    const take: Collection = { patches: new Map(), loose: emptyStock(), tools: [] }
    const plan = budget(empty, lines, s.dayCrew, take)
    return { lines, take, plan }
  }
  const fits = ({ plan }: ReturnType<typeof collect>) =>
    plan.millMs - early * sum(Object.values(plan.jobs)) <= s.deadline &&
    !ingredientIds.some((k) => plan.shortages[k])
  const full = collect()
  if (fits(full)) return full
  // Starter piles expire, even for unfinished orders. When yesterday's
  // work no longer fits the valley, fulfill only the affordable quantities.
  const candidates = lines.splice(0)
  for (const order of candidates) {
    const line = { ...order }
    lines.push(line)
    let low = 0,
      high = order.qty
    while (low < high) {
      line.qty = Math.ceil((low + high) / 2)
      if (fits(collect())) low = line.qty
      else high = line.qty - 1
    }
    if (low) line.qty = low
    else lines.pop()
  }
  return collect()
}

export function forecast(
  scenario: Scenario,
  rules: Rules,
  seed = 73,
  sample = false,
  priority: readonly Design[] = upgradePlan(scenario, rules),
): Forecast {
  const { difficulty, days, crew, pace, strategy } = scenario
  const s = newWorld(0, difficulty, days)
  s.tuning = { active: { [preset(difficulty, days)]: rules }, proposed: {} }
  s.phase = 'working'
  s.dayCrew = crew
  for (let i = 0; i < crew; i++) s.players[i] = newElf(i)
  s.deadline = rules.shiftSeconds * 1000
  stockYard(s, crew)
  const supply = emptyStock(),
    windfall = emptyStock(),
    used = emptyStock()
  for (const p of patches)
    if (p.tool !== 'saw' && (!p.high || (p.high === 1 && crew >= 2)))
      supply[p.item] += s.patches[p.id]
  const flock = new Flock(seed)
  const orderRoll = orderRolls(seed)
  const gateRoll = gateRolls(seed)
  const shifts: ForecastDay[] = []
  const roll = random(seed)
  const effort = random(seed ^ 0x7629b5ec)
  const factor = { learning: 1.28, steady: 1.07, fast: 0.92 }[pace]
  const team = factor * (0.91 + 0.18 * effort())
  for (s.day = 1; s.day <= days; s.day++) {
    s.crows = flock.dawn(s.day, s)
    const change = orderChange(s.day, rules, orderRoll)
    const target = orderGoal(
      s.day,
      crew,
      s.owned.includes('mechanical'),
      s.owned.includes('electronic'),
      difficulty,
      days,
      rules,
      change,
    )
    const before = s.dropped.length
    const next = offer(s, roll, crew, change)
    for (const { item } of s.dropped.slice(before))
      if (item.kind === 'bundle') for (const k of item.items) windfall[k]++
    const toys = demand(next)
    const carry = demand(s.orders)
    s.orders.push(...next)
    const gearMs = equip(s, used)
    const remaining = sum(Object.values(demand(s.orders)))
    const workOrders = workForToday(s)
    const availableJobs = sum(Object.values(demand(workOrders)))
    const estimate = budget({ ...s, orders: workOrders }, [], crew)
    s.enemies = []
    s.northWolfAt = 0
    wildlife(s, roll, gateRoll)
    northRaid(s)
    const raiders = s.enemies.filter((e) => e.raider).length
    const bears = s.enemies.filter((e) => e.kind === 'bear').length
    const wolves = s.enemies.length - bears - raiders
    const speed = sample ? team * (0.87 + 0.26 * effort()) : factor / 1.07
    // A courier can collect an emerging toy before it rolls out. Even
    // fast crews need a first load of materials and one final tree trip.
    const early = pace === 'fast' ? emergenceMs : 0
    // A pair makes the opening lift together before starting the mill.
    const setup = s.day === 1 && crew === 2 && estimate.lifts ? 36_000 : 14_000
    const millFloor = estimate.millMs - early * availableJobs + (availableJobs ? setup : 0)
    // A parcel delivered in daylight can't be delayed by a dusk wolf.
    // A missing wisp, conversely, cannot arrive before the fen lights up.
    const dusk = s.deadline - rules.duskSeconds * 1000
    const finish = Math.max(
      millFloor,
      Math.max(estimate.workMs, estimate.laborMs + gearMs / crew) * speed,
      estimate.wisp ? dusk + estimate.duskMs * speed : 0,
    )
    const workMs =
      finish + (sample ? guardTime(s, rules, estimate.loads, finish > dusk, effort) : 0)
    const available = Math.min(wisps, Math.max(estimate.wisp + 1, crew, rules.minWisps))
    supply.wisp += available
    const canReturn = estimate.duskMs * speed <= rules.duskSeconds * 1000
    const availableWisps = s.stock.wisp + (canReturn ? available : 0)
    const limit = Math.min(
      availableJobs,
      Math.floor((availableJobs * s.deadline) / Math.max(1, workMs)),
    )
    const { lines, plan, take } = fit(s, workOrders, limit, availableWisps, early)
    spend(s, plan, take, used)
    s.made = 0
    for (const o of lines)
      for (let i = 0; i < o.qty; i++) {
        s.made++
        stage(s, { id: ++s.serial, kind: o.kind, wrap: s.owned.includes('bag') ? 'bag' : 'basic' })
      }
    const beforePoints = s.bank
    settle(s)
    const earned = s.bank - beforePoints
    s.parked = []
    // A solo elf also needs to bank wisps before consoles become mandatory.
    // Allow one trip after work, with time to reach the fen before dusk.
    if (
      strategy === 'advanced' &&
      (crew >= 2 || (days === 12 && s.day >= consoleDay - 1)) &&
      s.day >= 2 &&
      s.day < days &&
      s.stock.wisp < tune.capacity
    ) {
      const spare = Math.max(0, Math.min(tune.capacity, available) - plan.wisp)
      const canBank =
        crew === 1 ? workMs + 24_000 <= dusk : !sample || workMs + 35_000 / crew <= s.deadline
      if (canBank) s.stock.wisp += spare
    }
    for (const p of patches) if (p.starter) s.patches[p.id] = 0
    const upgrades = s.day < days ? upgrade(s, priority) : []
    shifts.push({
      day: s.day,
      carry,
      earned,
      bank: s.bank,
      toys,
      target,
      requested: sum(Object.values(toys)),
      delivered: s.made,
      outstanding: remaining - s.made,
      loads: estimate.loads,
      millMs: estimate.millMs,
      workMs,
      materials: plan.materials,
      craftWood: plan.craftWood,
      redwoodWood: plan.redwoodWood,
      raiders,
      bears,
      wolves,
      crows: s.crows.length + (s.benchRaid === 'pending' ? benchEntries.length : 0),
      upgrades,
      bankedWisps: s.stock.wisp,
      footwear: Object.values(s.players).filter((p) => p.footwear).length,
    })
    if (s.benchRaid === 'pending') s.benchRaid = 'spent'
  }
  return {
    shifts,
    supply,
    windfall,
    used,
    score: s.score,
    extraSticks: rules.extraWood ? saplingSticks : 0,
    extraTimber: Object.keys(s.saws).length ? redwoodLogs : 0,
  }
}

export const sampleSize = 48

export function summarize(runs: Forecast[]) {
  const mean = (ns: number[]) => sum(ns) / runs.length
  const last = runs.map((r) => r.shifts.at(-1)!)
  // Count a purchase once. An upgrade never reached during a run should
  // lower the purchase rate, without inventing an extra night.
  const purchases: Partial<Record<Design, { night: number; count: number }>> = {}
  for (const run of runs)
    for (const shift of run.shifts)
      for (const k of shift.upgrades) {
        const p = (purchases[k] ??= { night: 0, count: 0 })
        p.night += shift.day
        p.count++
      }
  for (const p of Object.values(purchases)) p.night /= p.count
  return {
    purchases,
    windfalls: runs.filter((r) => ingredientIds.some((k) => r.windfall[k] > 0)).length,
    complete: last.filter((d) => !d.outstanding).length,
    remaining: mean(last.map((d) => d.outstanding)),
    delivered: mean(runs.map((r) => sum(r.shifts.map((d) => d.delivered)))),
    shifts: runs[0].shifts.map((_, i) => {
      const shifts = runs.map((r) => r.shifts[i])
      const times = shifts.map((d) => d.workMs).sort((a, b) => a - b)
      return {
        onTime: shifts.filter((d) => !d.outstanding).length,
        median: times[Math.floor(times.length / 2)],
        slow: times[Math.floor(times.length * 0.9)],
      }
    }),
  }
}
export type Outcomes = ReturnType<typeof summarize>
