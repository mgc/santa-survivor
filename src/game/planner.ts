import { valley } from './terrain.ts'
import type { Junction } from './valley.ts'
import { entrances, routesHome, type Entrance } from './trail-network.ts'
import { splitMix } from '../random.ts'
import {
  canRequireExtraWood,
  duskDuration,
  requiredToys,
  shiftDuration,
  type CampaignDays,
} from './campaign.ts'
// Dawn planning is deliberately separate from both presentation and the
// network snapshot. Never send a list of future offers or a random seed.
import { dist, forward, type Vec } from './geometry.ts'
import { crafts, recipes } from './recipes.ts'
import { demand, goods, unmade } from './orders.ts'
import { cycle, start, foldTime } from './machine.ts'
import { tune } from './rules.ts'
import type { Difficulty } from './difficulty.ts'
import { builtIn, preset, recipeFor, rulesFor, type Rules } from './tuning.ts'
import {
  emptyStock,
  ingredientIds,
  productIds,
  type Item,
  type Product,
  type Stock,
} from './items.ts'
import {
  chest,
  onYard,
  fen,
  fork,
  patches,
  redwoods,
  smallTrees,
  spawn,
  type Patch,
} from './yard.ts'
import { redwoodStrokes } from './timber.ts'
import { sawSpeed } from './cannon-physics.ts'
import { free } from './movement.ts'
import { online, type World, type Order } from './world.ts'

// Estimate travel using marked bends and shortcuts, not straight lines
// through the forest. Side paths join their nearest trail segment.
let home: ReturnType<typeof routesHome>
// Follow the same shortest route as the Outpost signs, in reverse.
export function departureFor(node: Junction) {
  for (let road = home.back.get(node); road; road = home.back.get(node)) {
    node = node === road.from ? road.to : road.from
  }
  if (Object.hasOwn(entrances, node)) return node as Entrance
}
export function trailMetres(q: Vec) {
  let best = Infinity,
    total = 0
  for (const p of home.mapped) {
    const dx = p.v.x - q.x,
      dz = p.v.z - q.z
    if (Math.abs(dx) > best || Math.abs(dz) > best) continue
    const d = Math.hypot(dx, dz)
    if (d < best || (d === best && p.length + d < total)) {
      best = d
      total = p.length + d
    }
  }
  return total
}
// Empty outbound, fully loaded return, bend and deposit allowance.
export function loadTime(metres: number, pace: number, qty: number) {
  return (metres / pace + metres / (0.868 * pace) + 4 + 0.3 * qty) * 1000
}
let sources: { p: Patch; m: number }[]
let branches: Patch[]
let grove: { p: (typeof redwoods)[number]; m: number }[]
let saplings: { p: Patch; m: number }[]
onYard(() => {
  home = routesHome(valley, chest)
  sources = patches
    // Standing redwoods require two elves and a physical saw. Account
    // for them separately when planning the long Hard campaign.
    .filter((p) => p.tool !== 'saw')
    // Plan for pairs. A low cone, taller stack or felled tree is a bonus.
    // Never assign a solo elf a required trip to find a wild cone.
    .filter((p) => p.high === 1 || (!p.high && p.item !== 'cone'))
    .map((p) => ({ p, m: p.starter ? dist(p, chest) : trailMetres(p) }))
    .sort((a, b) => a.m - b.m)
  branches = sources.filter(({ p }) => p.item === 'cone').map(({ p }) => p)
  grove = redwoods.map((p) => ({ p, m: trailMetres(p) })).sort((a, b) => a.m - b.m)
  saplings = [...smallTrees.values()]
    .map((p) => ({ p, m: trailMetres(p) }))
    .sort((a, b) => a.m - b.m)
})
function baseGoal(day: number, crew: number, rules: Rules, days: CampaignDays, change = 0) {
  const { goalPercent, minExtraToys, crewExponent, pairCap, trioCap } = rules
  const limit = rules[`limit${day}`]
  const base = Math.min(
    limit,
    Math.round(rules[`target${day}`] * (Math.max(2, crew) / 2) ** (crewExponent / 100)),
  )
  // A solo elf has to make every trip as well as run the mill.
  // Reserve space for each of the reachable wooden toy designs.
  if (day === 1) {
    const opening = crew === 1 ? Math.ceil(base / 2) + 1 : Math.max(3, base)
    return opening + minExtraToys
  }
  const goal = base + Math.max(minExtraToys, Math.ceil((base * goalPercent) / 100))
  // Once starter piles expire, smaller crews spend most of a shift hauling.
  const crewCap = crew <= 2 ? pairCap : crew === 3 ? trioCap : 0
  const cap = day === days || !crewCap ? Infinity : crewCap
  const target = Math.min(goal, cap)
  return day <= 3 ? target : Math.max(1, Math.min(cap, target + change))
}
export function openingSize(
  crew: number,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = 5,
  rules: Rules = builtIn[preset(difficulty, days)],
) {
  return baseGoal(1, crew, rules, days)
}
export function goalSize(
  day: number,
  crew: number,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = 5,
  rules: Rules = builtIn[preset(difficulty, days)],
  change = 0,
) {
  if (day === 1) return openingSize(crew, difficulty, days, rules)
  const count = baseGoal(day, crew, rules, days, change)
  // Add the same number across difficulties, after rounding the base goal.
  if (day === 2 && crew >= 2) return count + (crew === 2 ? rules.secondPair : rules.secondTeam)
  return Math.max(count, requiredToys(day, days).length)
}
// Draw quantity separately so the toy mix, weather and wildlife keep their rolls.
export function orderRolls(seed: number) {
  return splitMix(seed ^ 0x243f6a88)
}

export function orderChange(day: number, rules: Rules, roll: () => number) {
  if (day <= 3) return 0
  const n = rules.orderVariation
  return Math.floor(roll() * (2 * n + 1)) - n
}

// The public target can be shown before a vote, without revealing rolls.
// Unlocking either family saves basic deliveries on every remaining morning.
// Optional slots still have to fit alongside debt and the required toys.
export function orderGoal(
  day: number,
  crew: number,
  mechanical: boolean,
  electronic: boolean,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = 5,
  rules: Rules = builtIn[preset(difficulty, days)],
  change = 0,
) {
  const missing = day < 3 ? 0 : Number(!mechanical) + Number(!electronic)
  const count = goalSize(day, crew, difficulty, days, rules, change)
  return count + missing * rules.lockedExtra
}
export function stockYard(s: World, crew: number) {
  // One pack at each loose timber or twig site for solo, up to two
  // for a crew. Even turning every loose stick into wood leaves work
  // for a woodcutter. Trees and tool materials at the gate stay intact.
  const loose = Math.min(2 * tune.capacity, ((crew + 1) * tune.capacity) / 2)
  for (const p of patches) {
    const byHand = !p.tool && (p.item === 'wood' || p.item === 'stick')
    s.patches[p.id] = p.item === 'wisp' ? 0 : byHand ? Math.min(loose, p.capacity) : p.capacity
  }
  // Teach the first delivery in the yard, then send the crew out for
  // axe ingredients, timber and berries. A pair can start both designs.
  const train = recipeFor(s, 'train').inputs
  s.patches.wood = recipeFor(s, 'car').inputs.wood! + (crew > 1 ? train.wood! : 0)
  s.patches.berry = train.berry!
}

function available(p: Patch, s: World) {
  return !p.tool || s.owned.includes(p.tool) ? (s.patches[p.id] ?? 0) : 0
}

// The closest cone to the workshop can be a long way from the next one.
// Try each starting tree, then walk to its closest remaining neighbour.
// A full pack needs at most four stops. Nobody sees this list on the map.
export function coneTrip(s: World, count: number, used?: Set<Patch>) {
  if (count <= 0) return []
  const trees = branches.filter((p) => available(p, s) && !used?.has(p))
  const stops = Math.min(trees.length, count, tune.capacity)
  let route: Patch[] = []
  let metres = Infinity
  for (const first of trees) {
    const path = [first]
    let length = dist(first, chest)
    while (path.length < stops) {
      const last = path[path.length - 1]
      let next: Patch | undefined
      let nearest = Infinity
      for (const q of trees) {
        if (path.includes(q)) continue
        const d = dist(last, q)
        if (d < nearest) {
          nearest = d
          next = q
        }
      }
      path.push(next!)
      length += nearest
    }
    length += dist(path[path.length - 1], chest)
    if (length < metres) {
      metres = length
      route = path
    }
  }
  return route
}

function extraTimber(s: World, crew: number) {
  const canSaw = crew >= 2 && Object.keys(s.saws).length > 0
  // An axe crew can keep working an existing log before a second
  // redwood needs a partner. Keep nearer trees first within each group.
  return grove
    .filter(({ p }) => s.patches[p.id] && (canSaw || s.timber[p.id]?.fall))
    .sort((a, b) => Number(!!s.timber[b.p.id]?.fall) - Number(!!s.timber[a.p.id]?.fall))
}
function timberSupply(s: World, crew: number, looseWood: number) {
  const extra = canRequireExtraWood(s)
  const wood = sources.reduce(
    (sum, { p }) => sum + (p.item === 'wood' ? available(p, s) : 0),
    s.stock.wood + looseWood,
  )
  const trees = extra ? extraTimber(s, crew) : []
  const logs = trees.reduce((n, { p }) => n + s.patches[p.id], 0)
  return { extra, trees, wood: wood + logs }
}

function looseSupplies(s: World) {
  const portable = emptyStock()
  const bundles: { pos: Vec; items: typeof ingredientIds }[] = []
  function account(pos: Vec, item: Item | null) {
    if (item?.kind !== 'bundle') return
    bundles.push({ pos, items: item.items })
    for (const k of item.items) portable[k]++
  }
  for (const d of s.dropped) account(d, d.item)
  for (const p of Object.values(s.players)) account(p, p.hand)
  for (const v of s.sleds) for (const item of v.cargo) account(v, item)
  return { portable, bundles }
}

// An overnight batch can claim scarce ingredients before anyone has
// walked to the controls. Include that claim and toy without mutating
// the real queue. An early console or Swift Mill can allow a second start.
function atMillArrival(s: World): World {
  const { running, queue, output } = s.mill
  if (!running || !queue.length || running.finish - s.now > 10_000) return s
  const copy: World = {
    ...s,
    stock: { ...s.stock },
    players: structuredClone(s.players),
    mill: {
      running: null,
      queue: queue.map((job) => ({ ...job })),
      output: [...output, { id: running.id, kind: running.kind }],
    },
  }
  start(copy, running.finish)
  return copy.mill.running ? atMillArrival(copy) : s
}

// Leave locked jobs and consoles awaiting wisps on the ledger, but don't
// let them disqualify the work the crew can do to earn points today.
// Finished and paid toys can still be delivered without their ingredients.
export function workForToday(world: World, orders = world.orders): Order[] {
  if (!requiredToys(world.day, world.days).length) return orders
  const s = atMillArrival(world)
  const jobs = unmade(s, orders)
  const banked = Math.floor(s.stock.wisp / rulesFor(s).console_wisp)
  const blockedRobots = s.owned.includes('mechanical') ? 0 : jobs.robot
  const blockedConsoles = s.owned.includes('electronic')
    ? Math.max(0, jobs.console - banked)
    : jobs.console
  if (!blockedRobots && !blockedConsoles) return orders
  const available = demand(orders)
  available.robot -= blockedRobots
  available.console -= blockedConsoles
  // Follow the tree's delivery order when only part of the debt is covered.
  const priority = (o: Order) => (o.day === s.day ? 0 : o.day)
  const lines = [...orders].sort((a, b) => priority(a) - priority(b))
  return lines.flatMap((o) => {
    if (o.kind !== 'robot' && o.kind !== 'console') return [o]
    const qty = Math.min(o.qty - o.done, available[o.kind])
    available[o.kind] -= qty
    return qty ? [{ ...o, qty: o.done + qty }] : []
  })
}

// Forecasts can use the very same route choices to debit an isolated
// valley. The live planner only prices routes and never collects them.
export type Collection = {
  patches: Map<Patch, number>
  loose: Stock
  tools: ('axe' | 'pickaxe')[]
}
export function budget(
  world: World,
  proposed: Order[],
  crew = online(world).length,
  take?: Collection,
) {
  const s = atMillArrival(world)
  const rules = rulesFor(s)
  const lines = [...s.orders, ...proposed],
    jobs = unmade(s, lines)
  const count = Object.values(demand(lines)).reduce((a, b) => a + b, 0)
  const materials = emptyStock()
  const problems: string[] = []
  const eve = s.day === s.days
  let millMs = Math.max(0, (s.mill.running?.finish ?? 0) - s.now)
  let swiftMs = millMs
  let wispCycle = 0
  for (const k of productIds) {
    if (!jobs[k]) continue
    if (!s.owned.includes(recipes[k].requires)) problems.push('Locked ' + k)
    const duration = cycle(s, k)
    millMs += duration * jobs[k]
    if (eve) swiftMs += cycle(s, k, true) * jobs[k]
    const { inputs } = recipeFor(s, k)
    if (inputs.wisp) wispCycle = Math.max(wispCycle, duration)
    for (const a of ingredientIds) materials[a] += jobs[k] * (inputs[a] ?? 0)
  }
  const carried: (Item | null)[] = [
    ...s.shelf,
    ...s.dropped.map((d) => d.item),
    ...s.sleds.flatMap((v) => v.cargo),
    ...Object.values(s.players).flatMap((p) => [p.hand, ...p.pack]),
  ]
  const { portable, bundles } = looseSupplies(s)
  const timber = timberSupply(s, crew, portable.wood)
  // Use only the difference. Bird recipes and tools claim their own
  // sticks, and bundles in the valley can only be counted once.
  const craftWood = timber.extra ? Math.max(0, materials.wood - timber.wood) : 0
  materials.stick += craftWood * crafts.wood.stick!
  // A first cut and first seam each need one physical tool. Both recipes
  // compete for the same loose stones and sticks as every other item.
  // Hand-gathered supplies can make the first axe. Sticks from trees
  // cannot pay for their own harvesting tool.
  const byHand = (item: 'stick' | 'wood' | 'ore') =>
    sources.reduce(
      (n, { p }) => n + (p.item === item && !p.tool ? available(p, s) : 0),
      s.stock[item] + portable[item],
    )
  const looseSticks = timber.extra ? byHand('stick') : 0
  let tools = 0
  for (const [a, k] of [
    ['wood', 'axe'],
    ['ore', 'pickaxe'],
  ] as const) {
    const needed = materials[a] - (a === 'wood' ? craftWood : 0)
    const fellSaplings = timber.extra && k === 'axe' && materials.stick > looseSticks
    if ((!fellSaplings && needed <= byHand(a)) || carried.some((v) => v?.kind === k)) continue
    if (!s.owned.includes(k)) {
      problems.push('Need ' + k)
      continue
    }
    // A windfall after the final tree has fallen needs no replacement axe.
    const cutting = fellSaplings || (a === 'wood' && timber.trees.length)
    if (!cutting && !sources.some(({ p }) => p.item === a && p.tool === k && available(p, s)))
      continue
    if (timber.extra && k === 'axe' && looseSticks < crafts.axe.stick!)
      problems.push('Need sticks for axe')
    for (const i of ingredientIds) materials[i] += crafts[k][i] ?? 0
    take?.tools.push(k)
    tools++
  }
  // Estimate the crew's average pace from the pairs actually worn.
  // Allow a third of the snow gain for deck crossings and turns.
  const equipped = online(s).filter((p) => p.footwear).length
  const pace =
    tune.speed *
    (1 +
      (s.owned.includes('walk') ? tune.walkGain : 0) +
      (tune.snowGain * 2 * equipped) / (3 * Math.max(1, crew)))
  const loads: number[] = []
  const shortages = emptyStock()
  let wisp = 0,
    lifts = 0
  for (const item of ingredientIds) {
    let units = Math.max(0, materials[item] - s.stock[item] - (item === 'wood' ? craftWood : 0))
    if (item === 'wisp') {
      wisp = units
      continue
    }
    if (item === 'cone' && units) {
      // A walking stack can carry one bundle between several trees.
      const used = new Set<Patch>()
      while (crew >= 2 && units > 0) {
        const route = coneTrip(s, units, used)
        if (!route.length) break
        const last = route.length - 1
        const m = (trailMetres(route[0]) + trailMetres(route[last])) / 2
        // Both elves spend time lifting, detouring around trees and aiming.
        let trip = loadTime(m, pace, route.length) + 3000 + 1000 * route.length
        for (const [i, tree] of route.entries()) {
          used.add(tree)
          take?.patches.set(tree, 1)
          if (i) trip += (1200 * dist(route[i - 1], tree)) / pace
        }
        loads.push(trip, trip)
        lifts++
        units -= route.length
      }
      shortages.cone = units
      continue
    }
    for (const { p, m } of sources) {
      if (!units) break
      if (p.item !== item || (p.high && crew < 2)) continue
      let n = Math.min(units, available(p, s))
      units -= n
      if (n) take?.patches.set(p, n)
      while (n > 0) {
        const qty = Math.min(tune.capacity, n)
        const travel = loadTime(m, pace, qty)
        // A lifted harvest ties up two elves until they climb
        // down. Count both, including time to align shoulders and pick.
        if (p.high) {
          loads.push(travel + 4000, travel + 4000)
          lifts++
        } else loads.push(travel)
        n -= qty
      }
    }
    shortages[item] = units
  }
  // A visible load on the snow, in hand or on a sled is still recoverable.
  // Count its return trip once even when the bundle contains mixed supplies.
  for (const b of bundles) {
    let used = false
    for (const k of b.items)
      if (shortages[k]) {
        shortages[k]--
        if (take) take.loose[k]++
        used = true
      }
    if (used) loads.push(((trailMetres(b.pos) * 2.2) / pace + 5) * 1000)
  }
  // Count walking the saw out and making paired cuts once per standing
  // redwood. A felled log is immediately workable with a normal axe.
  let redwoodWood = 0
  for (const { p, m } of timber.trees) {
    if (!shortages.wood) break
    const taken = Math.min(shortages.wood, s.patches[p.id])
    take?.patches.set(p, taken)
    redwoodWood += taken
    shortages.wood -= taken
    if (!s.timber[p.id]?.fall) {
      const paired = (m / sawSpeed + 6) * 1000 + redwoodStrokes * tune.chopDelay
      loads.push(paired, paired)
    }
    for (let i = 0; i < taken; i += tune.capacity) loads.push(((m * 2.2) / pace + 6) * 1000)
  }
  // Only touched small trees have entries in the shared patch counts.
  // Use whole trips, including the hinge stroke and collecting loose sticks.
  if (timber.extra && s.owned.includes('axe') && shortages.stick) {
    for (const { p, m } of saplings) {
      if (!shortages.stick) break
      const n = Math.min(shortages.stick, s.patches[p.id] ?? p.capacity)
      if (n) {
        take?.patches.set(p, n)
        loads.push(((m * 2.2) / pace + 6) * 1000 + (n + 1) * tune.chopDelay)
      }
      shortages.stick -= n
    }
  }
  for (const item of ingredientIds)
    if (shortages[item]) problems.push('Need ' + shortages[item] + ' ' + item)
  const returnMs = ((trailMetres(fen) * 2) / tune.speed + 9) * 1000
  // A full trip at first glow can fit Quick Game. With only 30 seconds
  // of dusk, the time check below requires banked wisps or existing toys.
  if (wisp > 1) problems.push('More than one missing wisp')
  // Allow 2.9 s for interactions and about 27 m for the full
  // mill–table–tree circuit including turning to approach each target.
  const paper = s.owned.includes('bag') ? 'bag' : 'basic'
  const circuit = 2900 + 4900 / (s.owned.includes('walk') ? 1 + tune.walkGain : 1)
  const handling = circuit + foldTime(paper)
  // The final courier need not return from the tree to the mill.
  const lastParcel =
    2000 + 3200 / (s.owned.includes('walk') ? 1 + tune.walkGain : 1) + foldTime(paper)
  const duskMs = wisp ? returnMs + wispCycle * wisp + lastParcel : 0
  if (duskMs > duskDuration(s.days, s)) problems.push('Dusk window')
  const gatheringMs =
    loads.reduce((a, b) => a + b, 0) + tools * 6_000 + craftWood * 4_000 + (wisp ? returnMs : 0)
  const first = goods(s).length || s.mill.running || !loads.length ? 0 : Math.min(...loads)
  // Quick Game leaves space for one more basic order per remaining day.
  // On the long calendar reserve less and allow a shift devoted to arrears.
  const remaining = s.days - s.day
  const reserve =
    s.days === 12 && !proposed.length
      ? 0
      : Math.min(rules.reserveCap || Infinity, remaining * rules.reserveSeconds) * 1000
  const labor = (perToy: number) => (gatheringMs + count * perToy + 8_000) / Math.max(1, crew)
  const laborMs = labor(handling)
  // Leave room for a slow first batch, sorting mixed supplies, and evading
  // wildlife. The robot and console lines share one mill, not parallel lanes.
  const margin = rules.marginSeconds * 1000
  const workMs = Math.max(first + millMs + handling, laborMs, ...loads)
  const totalMs = workMs + margin
  // Opening work can spill into tomorrow. Keep every material, access
  // and dusk check. Christmas Eve can ask for advance stock or tool help.
  const window = shiftDuration(s.days, rules)
  // Price the final rush against one workshop standard. Buying a faster
  // mill or bag shouldn't turn the saved time into more orders. Actual
  // timers, dusk access and the time left on a paid job still apply.
  const express = circuit + foldTime('bag')
  const orderMs = eve ? Math.max(first + swiftMs + express, labor(express), ...loads) : workMs
  if (eve) {
    if (orderMs > (window * rules.finalPace) / 100) problems.push('Shift window')
  } else if (s.day !== 1 && totalMs + reserve > window) problems.push('Shift window')
  return {
    ok: !problems.length,
    problems,
    jobs,
    materials,
    shortages,
    craftWood,
    redwoodWood,
    loads: loads.length,
    lifts,
    wisp,
    millMs,
    duskMs,
    gatheringMs,
    laborMs,
    orderMs,
    totalMs,
    workMs,
  }
}

function line(day: number, kind: Product, qty: number): Order {
  return { day, kind, qty, done: 0 }
}
function groups(day: number, units: Product[]) {
  const kinds = [...new Set(units)]
  return kinds.map((k) => line(day, k, units.filter((id) => id === k).length))
}

// A crew still making everything by hand can run out of sticks before
// Christmas. Share the extra work across the remaining days, leaving the
// original goals intact. Count only low branches and reachable fallen logs.
function handGoal(world: World, crew: number, requested: number, oneFamily: boolean) {
  const s = atMillArrival(world)
  const { portable } = looseSupplies(s)
  for (const { p } of sources) if (!p.high || crew >= 2) portable[p.item] += available(p, s)
  const wood = portable.wood + s.stock.wood
  const sticks = portable.stick + s.stock.stick
  const cones = portable.cone + s.stock.cone
  const bird = recipeFor(s, 'bird').inputs
  const capacity =
    Math.floor(wood / recipeFor(s, 'car').inputs.wood!) +
    Math.min(Math.floor(sticks / bird.stick!), Math.floor(cones / bird.cone!))
  const debt = s.orders.reduce((n, o) => n + o.qty - o.done, 0)
  let spare = capacity + goods(s).length + Number(!!s.mill.running) - debt
  for (let d = s.day; d <= s.days; d++)
    spare -= goalSize(d, crew, s.difficulty, s.days, rulesFor(s))
  const perDay = Math.max(0, Math.ceil(spare / (s.days + 1 - s.day)))
  const share = oneFamily ? Math.floor(perDay / 2) : perDay
  return Math.min(requested, goalSize(s.day, crew, s.difficulty, s.days, rulesFor(s)) + share)
}

// Share the remaining timber across the long calendar. Without this,
// large workshops can use every oak by day ten and get only pine birds
// for the last two shifts. This is a preference, never a hard resource cap.
function woodAllowance(s: World, crew: number) {
  if (s.days === 5 || s.day < 3 || crew < 2) return Infinity
  const { wood, extra, trees } = timberSupply(s, crew, looseSupplies(s).portable.wood)
  // An uncut redwood is a way to cover a shortfall. Simply owning a saw
  // shouldn't turn every remaining bird into another two-log delivery.
  const standing = trees.reduce((n, { p }) => n + (s.timber[p.id]?.fall ? 0 : s.patches[p.id]), 0)
  const owed = budget(s, [], crew).materials.wood
  const remaining = s.days - s.day + 1
  // Allow two four-stick loads per elf on Hard, up to six wood for the
  // workshop. This spreads work across days while the budget checks real
  // supplies and travel, including any redwoods reachable with a saw.
  const reserve = extra ? Math.min(6, 2 * crew) : 0
  const available = Math.max(0, wood - standing + reserve - owed)
  // With no later shift to borrow from, rounding up an odd supply to
  // the next car would add a seventh conversion at the very last bell.
  const logs = recipeFor(s, 'car').inputs.wood!
  return owed + (remaining === 1 ? available : logs * Math.ceil(available / (logs * remaining)))
}

export function offer(
  s: World,
  roll: () => number,
  crew = online(s).length,
  change = orderChange(s.day, rulesFor(s), roll),
): Order[] {
  const { day, owned } = s
  const rules = rulesFor(s)
  const count = baseGoal(day, crew, rules, s.days)
  if (day === 1) {
    // A pair can fill one pack while walking between trees.
    // Split the timber jobs so the berry trail matters from the start.
    const birds = crew === 1 ? 0 : Math.min(crew, tune.capacity, count - 2)
    const timberToys = count - birds
    const first = [
      line(day, 'car', Math.ceil(timberToys / 2)),
      line(day, 'train', Math.floor(timberToys / 2)),
    ]
    if (birds) first.push(line(day, 'bird', birds))
    if (budget(s, first, crew).ok) return first
  }
  const logging = owned.includes('axe')
  const high = owned.includes('pickaxe') && owned.includes('electronic') && day >= 3
  const mechanical = owned.includes('pickaxe') && owned.includes('mechanical') && day >= 3
  const wishlist: Product[] = []
  const share = (n: number, percent: number) =>
    percent ? Math.max(1, Math.floor(n * (percent / 100))) : 0
  const robots = mechanical ? share(count, roll() < 0.5 ? rules.robotLow : rules.robotHigh) : 0
  const electronicRoll = high ? roll() : 0
  const consoles = electronicRoll < 0.5 ? rules.consoleLow : rules.consoleHigh
  const advanced = high ? share(count + Number(day === s.days), consoles) : 0
  if (advanced) wishlist.push('console')
  if (robots) wishlist.push('robot')
  const easy: Product = logging ? (roll() < rules.carChance / 100 ? 'car' : 'train') : 'bird'
  wishlist.push(easy)
  for (let i = 1; i < advanced; i++) wishlist.push('console')
  for (let i = 1; i < robots; i++) wishlist.push('robot')
  const second = easy === 'car' ? 'train' : 'car'
  if (logging && wishlist.length < count) wishlist.push(second)
  while (wishlist.length < count)
    wishlist.push(logging && roll() < rules.varietyChance / 100 ? second : easy)
  // Keep the original advanced mix and number of random draws. Extra
  // basics never inflate the wisp trip or reroll weather and wildlife.
  let requested = orderGoal(day, crew, mechanical, high, s.difficulty, s.days, rules, change)
  // Repeat the opening car/train mix without advancing the weather and wildlife rolls.
  if (day === 2) wishlist.push(...wishlist.slice(0, requested - count))
  if (day >= 3 && !logging && requested > count)
    requested = handGoal(s, crew, requested, mechanical || high)
  if (wishlist.length > requested) wishlist.length = requested
  while (wishlist.length < requested) wishlist.push(logging ? 'car' : 'bird')
  // Prioritize one pine bird in place of a basic slot. Budget the lift
  // and its two sticks before accepting the other requested deliveries.
  if (day === 3 || (day > 3 && rules.birdEvery && (day - 3) % rules.birdEvery === 0)) {
    wishlist.pop()
    wishlist.unshift('bird')
  }
  // Reserve one slot per required family, counting any already rolled.
  // Only the remaining slots can be replaced or dropped by the budget.
  const required = requiredToys(day, s.days)
  for (const kind of required) {
    const i = wishlist.indexOf(kind)
    if (i >= 0) wishlist.splice(i, 1)
  }
  const slots = requested - required.length
  const planning = required.length
    ? { ...s, orders: workForToday(s, [...s.orders, ...groups(day, required)]) }
    : s
  const wood = woodAllowance(planning, crew)
  const accepted: Product[] = []
  for (const aim of wishlist.slice(0, slots)) {
    const choices = new Set<Product>([aim, logging ? 'car' : 'bird', logging ? 'bird' : 'car'])
    for (const k of choices) {
      const proposed = groups(day, [...accepted, k])
      const plan = budget(planning, proposed, crew)
      if (!plan.ok) {
        // A large crew can leave two elves a backlog that no longer fits
        // this morning. They may catch up later. Preserve the single bird
        // if they can make it today without taking an older order's inputs.
        if (
          s.days === 12 ||
          day !== 3 ||
          accepted.length ||
          k !== 'bird' ||
          plan.shortages.cone ||
          plan.shortages.stick ||
          !budget({ ...s, orders: [] }, proposed, crew).ok
        )
          continue
      }
      if (
        (k === 'car' || k === 'train') &&
        plan.materials.wood > wood &&
        budget(planning, groups(day, [...accepted, 'bird']), crew).ok
      ) {
        accepted.push('bird')
      } else accepted.push(k)
      break
    }
  }
  // Use the middle third of the electronics roll, equally likely with
  // either console share. Don't reroll weather or grow the day's target.
  // Reuse the wisps budgeted for optional consoles before replacing basics.
  // Required toys are already reserved in planning and stay out of the mix.
  if (high && day >= (s.days === 12 ? 7 : 4) && Math.abs(electronicRoll - 0.5) < 1 / 6) {
    // Each radio takes a whole pack of ore. Ask for more than a pair
    // only when ore is already banked. Leave one elf to run the mill.
    const banked = Math.floor(s.stock.ore / recipeFor(s, 'walkieTalkie').inputs.ore!)
    const maxRadios = Math.min(4, 2 + banked)
    const gatherers = Math.max(1, crew - 1)
    const mix = accepted.slice()
    let radios: Order[] | undefined
    for (let qty = 1; qty <= maxRadios; qty++) {
      let slot = mix.lastIndexOf('console')
      if (slot < 0) slot = mix.findLastIndex((k) => k === 'car' || k === 'train')
      if (slot < 0) break
      mix[slot] = 'walkieTalkie'
      if (qty < 2) continue
      const plan = budget(planning, groups(day, mix), crew)
      if (plan.ok && plan.gatheringMs <= gatherers * shiftDuration(s.days, rules))
        radios = groups(day, [...required, ...mix])
    }
    if (radios) return radios
  }
  if (accepted.length || !slots) return groups(day, [...required, ...accepted])
  // Try every learned recipe before invoking the trail fallback. A team
  // may have manufactured and stored an otherwise impossible order.
  for (const k of productIds) {
    if (k === 'walkieTalkie') continue // Never request a single radio as a fallback.
    const test = [line(day, k, 1)]
    if (owned.includes(recipes[k].requires) && budget(planning, test, crew).ok)
      return groups(day, [...required, k])
  }
  // A full ledger can still get a catch-up shift. Only the minimum is new.
  if (s.days === 12 && planning.orders.some((o) => o.done < o.qty)) return groups(day, required)
  return [...groups(day, required), ...windfall(s, crew)]
}

// A crew can turn an entire valley of supplies into optional gear and gifts.
// Only then can a final hand-foraged design need fresh loose material. Leave
// that material physically on the trail. Never refill a harvested patch, grant
// ownership of a tool, supply ore/wisps or write anything into shared stock.
function windfall(s: World, crew: number): Order[] {
  // Two fallen logs can make a car. Cones are never loose trail supplies.
  const fallback = [line(s.day, 'car', 1)]
  const { shortages } = budget({ ...s, orders: workForToday(s) }, fallback, crew)
  const items = ingredientIds
    .filter((k) => k !== 'ore' && k !== 'wisp' && k !== 'cone')
    .flatMap((k) => Array.from({ length: shortages[k] }, () => k))
  while (items.length) {
    // Player-built barricades can occupy the fork overnight. Search outward,
    // keeping the reserved spawn clear as an always-reachable last resort.
    let pos: Vec = spawn[0]
    for (let j = 0; j < 240; j++) {
      const f = forward(j * 2.39996)
      const r = 1 + j * 0.04
      const q = { x: fork.x + f.x * r, z: fork.z + f.z * r }
      if (!free(q, 0.65, s) || s.dropped.some((d) => dist(d, q) < 0.72)) continue
      pos = q
      break
    }
    s.dropped.push({
      ...pos,
      at: s.now,
      from: { ...pos },
      item: { id: ++s.serial, kind: 'bundle', items: items.splice(0, tune.capacity) },
    })
  }
  return fallback
}
