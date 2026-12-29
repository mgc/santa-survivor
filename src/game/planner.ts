import { canRequireExtraWood, duskDuration, shiftDuration, type CampaignDays } from './campaign.ts'
// Dawn planning is deliberately separate from both presentation and the
// network snapshot. Never send a list of future offers or a random seed.
import { dist, forward, type Vec } from './geometry.ts'
import { crafts, recipes } from './recipes.ts'
import { demand, goods, unmade } from './orders.ts'
import { cycle, start, foldTime } from './machine.ts'
import { tune } from './rules.ts'
import { difficultyRules, type Difficulty } from './difficulty.ts'
import { emptyStock, ingredientIds, productIds, type Item, type Product } from './items.ts'
import {
  chest,
  fen,
  fork,
  patches,
  redwoods,
  routes,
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
const paths = [
  [...routes.west],
  [...routes.east].reverse(),
  [...routes.lane.slice(0, -1)]
    .reverse()
    .concat([...routes.split].reverse().slice(1), routes.ridge.slice(1)),
  [...routes.lane.slice(0, -1)]
    .reverse()
    .concat([...routes.timber].reverse().slice(1), routes.east.slice(1)),
]
const mapped = paths.flatMap((path) => {
  let length = dist(chest, path[0]) + 4
  return path.map((v, i) => {
    if (i) length += dist(v, path[i - 1])
    return { v, length }
  })
})
export function trailMetres(q: Vec) {
  let best = Infinity,
    total = 0
  for (const p of mapped) {
    const d = dist(p.v, q)
    if (d < best || (d === best && p.length + d < total)) {
      best = d
      total = p.length + d
    }
  }
  return total
}
const sources = patches
  // Standing redwoods require two elves and a physical saw. Account
  // for them separately when planning the long Hard campaign.
  .filter((p) => p.tool !== 'saw')
  // Every new order can use a two-elf branch. Taller stacks are optional.
  .filter((p) => !p.high || p.high === 1)
  .map((p) => ({ p, m: p.starter ? dist(p, chest) : trailMetres(p) }))
  .sort((a, b) => a.m - b.m)
const grove = redwoods.map((p) => ({ p, m: trailMetres(p) })).sort((a, b) => a.m - b.m)
const saplings = [...smallTrees.values()]
  .map((p) => ({ p, m: trailMetres(p) }))
  .sort((a, b) => a.m - b.m)
const openingExtras = ['train', 'bird'] as const

// The long calendar has three stretches of four shifts. Give the workshop
// a lighter order between peaks. Even ten elves share a single mill.
const targets = {
  5: [3, 4, 6, 7, 9],
  12: [3, 4, 5, 6, 5, 6, 6, 5, 6, 7, 6, 7],
}
const longLimits = [8, 7, 7, 8, 7, 8, 9, 8, 9, 10, 9, 10]

function baseGoal(day: number, crew: number, difficulty: Difficulty, days: CampaignDays) {
  const limit = days === 12 ? longLimits[day - 1] : 16
  const base = Math.min(limit, Math.round(targets[days][day - 1] * (Math.max(2, crew) / 2) ** 0.58))
  const { goalPercent, minExtraToys } = difficultyRules[difficulty]
  const goal = base + Math.max(minExtraToys, Math.ceil((base * goalPercent) / 100))
  // Once starter piles expire, smaller crews spend most of a shift hauling.
  if (days === 12 && day > 1 && crew <= 3) return Math.min(goal, crew <= 2 ? 10 : 13)
  return goal
}
export function openingSize(crew: number, difficulty: Difficulty = 'easy', days: CampaignDays = 5) {
  return baseGoal(1, crew, difficulty, days) + openingExtras.length
}
export function goalSize(
  day: number,
  crew: number,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = 5,
) {
  if (day === 1) return openingSize(crew, difficulty, days)
  const count = baseGoal(day, crew, difficulty, days)
  // Add the same number across difficulties, after rounding the base goal.
  if (day === 2 && crew >= 2) return count + (crew === 2 ? 2 : 3)
  return count
}
// The public target can be shown before a vote, without revealing rolls.
// Unlocking either family saves basic deliveries on every remaining morning.
// The final offer still has to fit alongside debt, with the tools and stock
// the crew actually has at dawn.
export function orderGoal(
  day: number,
  crew: number,
  mechanical: boolean,
  electronic: boolean,
  difficulty: Difficulty = 'easy',
  days: CampaignDays = 5,
) {
  const missing = day < 3 ? 0 : Number(!mechanical) + Number(!electronic)
  const count = goalSize(day, crew, difficulty, days)
  return count + missing * (days === 12 ? 1 : 2)
}
export function stockYard(s: World, crew: number) {
  for (const p of patches) s.patches[p.id] = p.item === 'wisp' ? 0 : p.capacity
  const cars = baseGoal(1, crew, s.difficulty, s.days)
  s.patches.wood = 2 * cars + (s.days === 12 && crew === 1 ? 4 : 2)
  s.patches.berry = cars
}

function available(p: Patch, s: World) {
  return !p.tool || s.owned.includes(p.tool) ? (s.patches[p.id] ?? 0) : 0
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
export function budget(world: World, proposed: Order[], crew = online(world).length) {
  const s = atMillArrival(world)
  const lines = [...s.orders, ...proposed],
    jobs = unmade(s, lines)
  const count = Object.values(demand(lines)).reduce((a, b) => a + b, 0)
  const materials = emptyStock()
  const problems: string[] = []
  let millMs = Math.max(0, (s.mill.running?.finish ?? 0) - s.now)
  for (const k of productIds) {
    if (!jobs[k]) continue
    if (!s.owned.includes(recipes[k].requires)) problems.push('Locked ' + k)
    millMs += cycle(s, k) * jobs[k]
    for (const a of ingredientIds) materials[a] += jobs[k] * (recipes[k].inputs[a] ?? 0)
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
    tools++
  }
  // Count the known mobility designs. Most of every trail is snow, but
  // allow a third of the snowshoe gain for deck crossings and turns.
  const pace =
    tune.speed *
    (1 +
      (s.owned.includes('walk') ? tune.walkGain : 0) +
      (s.owned.includes('shoes') ? (tune.snowGain * 2) / 3 : 0))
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
    for (const { p, m } of sources) {
      if (!units) break
      if (p.item !== item || (p.high && crew < 2)) continue
      let n = Math.min(units, available(p, s))
      units -= n
      while (n > 0) {
        const qty = Math.min(tune.capacity, n)
        // Empty outbound, fully loaded return, bend and deposit allowance.
        const travel = (m / pace + m / (0.868 * pace) + 4 + 0.3 * qty) * 1000
        // Each trip for pinecones ties up two elves until they climb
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
      const take = Math.min(shortages.stick, s.patches[p.id] ?? p.capacity)
      if (take) loads.push(((m * 2.2) / pace + 6) * 1000 + (take + 1) * tune.chopDelay)
      shortages.stick -= take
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
  const paper = s.owned.includes('bag') ? 'bag' : s.owned.includes('ribbon') ? 'ribbon' : 'basic'
  const handling =
    2900 + 4900 / (s.owned.includes('walk') ? 1 + tune.walkGain : 1) + foldTime(paper)
  // The final courier need not return from the tree to the mill.
  const lastParcel =
    2000 + 3200 / (s.owned.includes('walk') ? 1 + tune.walkGain : 1) + foldTime(paper)
  const duskMs = wisp ? returnMs + cycle(s, 'console') * wisp + lastParcel : 0
  if (duskMs > duskDuration(s.days)) problems.push('Dusk window')
  const gatheringMs =
    loads.reduce((a, b) => a + b, 0) + tools * 6_000 + craftWood * 4_000 + (wisp ? returnMs : 0)
  const first = goods(s).length || s.mill.running || !loads.length ? 0 : Math.min(...loads)
  // Quick Game leaves space for one more basic order per remaining day.
  // On the long calendar reserve less and allow a shift devoted to arrears.
  const remaining = s.days - s.day
  const reserve =
    s.days === 5 ? remaining * 24_000 : proposed.length ? Math.min(40_000, remaining * 5000) : 0
  const assembly = first + millMs + handling
  const work = (gatheringMs + count * handling + 8_000) / Math.max(1, crew)
  // Leave room for a slow first batch, sorting mixed supplies, and evading
  // wildlife. The robot and console lines share one mill, not parallel lanes.
  const margin = s.difficulty === 'hard' ? 20_000 : s.difficulty === 'medium' ? 32_000 : 44_000
  const totalMs = Math.max(assembly, work, ...loads) + margin
  if (totalMs + reserve > shiftDuration(s.days)) problems.push('Shift window')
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
    totalMs,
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
  const capacity = Math.floor(wood / 2) + Math.min(Math.floor(sticks / 2), cones)
  const debt = s.orders.reduce((n, o) => n + o.qty - o.done, 0)
  let spare = capacity + goods(s).length + Number(!!s.mill.running) - debt
  for (let d = s.day; d <= s.days; d++) spare -= goalSize(d, crew, s.difficulty, s.days)
  const perDay = Math.max(0, Math.ceil(spare / (s.days + 1 - s.day)))
  const share = oneFamily ? Math.floor(perDay / 2) : perDay
  return Math.min(requested, goalSize(s.day, crew, s.difficulty, s.days) + share)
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
  return owed + (remaining === 1 ? available : 2 * Math.ceil(available / (2 * remaining)))
}

export function offer(s: World, roll: () => number, crew = online(s).length): Order[] {
  const { day, owned } = s
  const count = baseGoal(day, crew, s.difficulty, s.days)
  if (day === 1) {
    // A solo elf cannot reach a branch at the opening bell. Keep the
    // advertised toy count and replace the pine bird with a car.
    const first =
      s.days === 12 && crew === 1
        ? [line(day, 'car', count + 1), line(day, 'train', 1)]
        : [line(day, 'car', count), ...openingExtras.map((kind) => line(day, kind, 1))]
    if (budget(s, first, crew).ok) return first
  }
  const logging = owned.includes('axe')
  const high = owned.includes('pickaxe') && owned.includes('electronic') && day >= 3
  const mechanical = owned.includes('pickaxe') && owned.includes('mechanical') && day >= 3
  const wishlist: Product[] = []
  const robots = mechanical ? Math.max(1, Math.floor(count * (roll() < 0.5 ? 0.25 : 0.35))) : 0
  const advanced = high
    ? Math.max(1, Math.floor((count + (day === s.days ? 1 : 0)) * (roll() < 0.5 ? 0.18 : 0.25)))
    : 0
  if (high) wishlist.push('console')
  if (mechanical) wishlist.push('robot')
  const easy: Product = logging ? (roll() < 0.62 ? 'car' : 'train') : 'bird'
  wishlist.push(easy)
  for (let i = 1; i < advanced; i++) wishlist.push('console')
  for (let i = 1; i < robots; i++) wishlist.push('robot')
  const second = easy === 'car' ? 'train' : 'car'
  if (logging && wishlist.length < count) wishlist.push(second)
  while (wishlist.length < count) wishlist.push(logging && roll() < 0.34 ? second : easy)
  // Keep the original advanced mix and number of random draws. Extra
  // basics never inflate the wisp trip or reroll weather and wildlife.
  let requested = orderGoal(day, crew, mechanical, high, s.difficulty, s.days)
  // Repeat the opening car/train mix without advancing the weather and wildlife rolls.
  if (day === 2) wishlist.push(...wishlist.slice(0, requested - count))
  if (day >= 3 && !logging && requested > count)
    requested = handGoal(s, crew, requested, mechanical || high)
  while (wishlist.length < requested) wishlist.push(logging ? 'car' : 'bird')
  // Prioritize one pine bird in place of a basic slot. Budget the lift
  // and its two sticks before accepting the other requested deliveries.
  if (day === 3 || (s.days === 12 && day % 3 === 0)) {
    wishlist.pop()
    wishlist.unshift('bird')
  }
  // Add only complete, jointly feasible lines. A blocked wisp or timber line
  // can give way to a bird made with hand-gathered supplies after a miss.
  const wood = woodAllowance(s, crew)
  const accepted: Product[] = []
  for (const aim of wishlist) {
    const choices = new Set<Product>([aim, logging ? 'car' : 'bird', logging ? 'bird' : 'car'])
    for (const k of choices) {
      const proposed = groups(day, [...accepted, k])
      const plan = budget(s, proposed, crew)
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
        budget(s, groups(day, [...accepted, 'bird']), crew).ok
      ) {
        accepted.push('bird')
      } else accepted.push(k)
      break
    }
  }
  if (accepted.length) return groups(day, accepted)
  // Try every learned recipe before invoking the trail fallback. A team
  // may have manufactured and stored an otherwise impossible order.
  for (const k of productIds) {
    const test = [line(day, k, 1)]
    if (owned.includes(recipes[k].requires) && budget(s, test, crew).ok) return test
  }
  // Avoid piling a mandatory extra car on an already full ledger. The
  // original dated lines stay open, including on Christmas Eve.
  if (s.days === 12 && s.orders.some((o) => o.done < o.qty)) return []
  return windfall(s, crew)
}

// A crew can turn an entire valley of supplies into optional gear and gifts.
// Only then can a final hand-foraged design need fresh loose material. Leave
// that material physically on the trail. Never refill a harvested patch, grant
// ownership of a tool, supply ore/wisps or write anything into shared stock.
function windfall(s: World, crew: number): Order[] {
  // Two fallen logs can make a car. Cones are never loose trail supplies.
  const fallback = [line(s.day, 'car', 1)]
  const { shortages } = budget(s, fallback, crew)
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
