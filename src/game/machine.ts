import {
  ingredientIds,
  emptyStock,
  products,
  isToy,
  papers,
  gearNames,
  stockText,
  type Bundle,
  type Gear,
  type Product,
  type Toy,
  type Stock,
  type Finish,
} from './items.ts'
import { recipes, crafts, type Cost } from './recipes.ts'
import { latestPaper } from './designs.ts'
import { markUse, type Elf } from './player.ts'
import type { World } from './world.ts'
import { tune } from './rules.ts'
import { above } from './hauling.ts'
import { aiming, clear } from './movement.ts'
import { landing, preparePickup } from './drops.ts'
import { bench, mill, wrap } from './yard.ts'
import { dist } from './geometry.ts'

export type Job = { id: number; kind: Product; qty: number }
export type Running = {
  id: number
  kind: Product
  finish: number
  duration: number
  lastBoost: number
}
export type Machine = { queue: Job[]; running: Running | null; output: Toy[] }
export function newMachine(): Machine {
  return { queue: [], running: null, output: [] }
}

export function missing(stock: Stock, cost: Cost, qty = 1) {
  const needed: Partial<Stock> = {}
  for (const k of ingredientIds) {
    const n = (cost[k] ?? 0) * qty - stock[k]
    if (n > 0) needed[k] = n
  }
  return needed
}
export function shortage(stock: Stock, cost: Cost, qty = 1) {
  const unmet = missing(stock, cost, qty)
  return stockText(unmet) + (unmet.wisp ? ' · Wisp Fen at dusk' : '')
}
function covers(stock: Stock, cost: Cost, qty = 1) {
  return ingredientIds.every((k) => stock[k] >= (cost[k] ?? 0) * qty)
}
export function cycle(s: World, kind: Product) {
  return recipes[kind].duration * (s.owned.includes('swiftMill') ? 0.75 : 1)
}
export function hopper(s: World) {
  return tune.hopper * (s.owned.includes('bigChute') ? 2 : 1)
}

// The simulation, pickup prompt and conveyor share the same clock.
export const emergenceMs = 850
export function emerging(s: World) {
  const job = s.mill.running
  if (s.phase === 'working' && job && s.now >= job.finish - emergenceMs) return job
}
function complete(s: World) {
  const { id, kind } = s.mill.running!
  s.mill.running = null
  s.made++
  return { id, kind }
}
export function takeToy(s: World, p: Elf, coordinator = true) {
  const m = s.mill
  if (s.phase !== 'working' || (!m.output.length && !emerging(s))) return
  if (!preparePickup(s, p)) return
  // Empty the front of the chute first. An early handoff completes the
  // same paid serial that would otherwise roll into the chute.
  p.hand = m.output.shift() ?? complete(s)
  // Only one peer may debit the next job, even if the timer fires
  // concurrently with this pickup.
  if (coordinator) start(s)
}

const stations = { mill, bench }
type SupplyStation = keyof typeof stations

export function contributing(
  s: World,
  p: Elf,
  station: SupplyStation = 'mill',
): p is Elf & { hand: Bundle } {
  const pos = stations[station]
  return (
    p.hand?.kind === 'bundle' &&
    p.connected &&
    p.hp > 0 &&
    !p.sled &&
    !p.on &&
    dist(p, pos) <= tune.reach[station] &&
    !above(s, p) &&
    clear(p, pos, station, s)
  )
}

// Menus and purchases use the same pool. Each station can reach only
// the bundles beside it, even when both stations share the same chest.
export function stationSupplies(s: World, station: SupplyStation, operator?: Elf) {
  const carriers: Elf[] = []
  const stock = { ...s.stock }
  for (const p of Object.values(s.players)) {
    if (!contributing(s, p, station)) continue
    for (const k of p.hand.items) stock[k]++
    if (p === operator) carriers.unshift(p)
    else carriers.push(p)
  }
  return { stock, carriers }
}

export function millStock(s: World) {
  return stationSupplies(s, 'mill').stock
}

// Only consume materials on a successful start. The elf at the controls
// gets first use of their own bundle, then helpers, then stored supplies.
function spend(s: World, cost: Cost, carriers: Elf[], qty = 1) {
  const due = emptyStock()
  for (const k of ingredientIds) due[k] = (cost[k] ?? 0) * qty
  for (const p of carriers) {
    if (p.hand?.kind !== 'bundle') continue
    const items = p.hand.items.filter((k) => {
      if (!due[k]) return true
      due[k]--
      return false
    })
    if (items.length !== p.hand.items.length) p.hand = items.length ? { ...p.hand, items } : null
  }
  for (const k of ingredientIds) s.stock[k] -= due[k]
}

// A queued batch has no claim on ingredients. Re-check each waiting unit
// against the complete shared inventory before making a single debit.
export function start(s: World, at = s.now, by?: Elf) {
  const m = s.mill
  if (
    s.phase !== 'working' ||
    m.running ||
    !m.queue.length ||
    m.output.length >= hopper(s) ||
    at >= s.deadline
  )
    return
  const { stock, carriers } = stationSupplies(s, 'mill', by)
  const i = m.queue.findIndex((j) => covers(stock, recipes[j.kind].inputs))
  if (i < 0) return
  const j = m.queue[i],
    duration = cycle(s, j.kind)
  spend(s, recipes[j.kind].inputs, carriers)
  m.running = { id: ++s.serial, kind: j.kind, finish: at + duration, duration, lastBoost: 0 }
  if (--j.qty === 0) m.queue.splice(i, 1)
}

export function queue(s: World, choice?: string, qty = 1, by?: Elf) {
  if (!choice || !Object.hasOwn(products, choice)) return 'Choose a toy'
  const kind = choice as Product
  if (!s.owned.includes(recipes[kind].requires)) return 'Design not learned'
  if (
    !Number.isSafeInteger(qty) ||
    qty < 1 ||
    s.mill.queue.reduce((n, j) => n + j.qty, qty) > tune.queue
  )
    return 'Queue limit · ' + tune.queue + ' units'
  s.mill.queue.push({ id: ++s.serial, kind, qty })
  start(s, s.now, by)
}
export function cancel(s: World, id?: number) {
  const i = s.mill.queue.findIndex((j) => j.id === id)
  if (i < 0) return 'Only waiting jobs can be cancelled'
  s.mill.queue.splice(i, 1)
}

export function craft(s: World, p: Elf, choice?: string, qty = 1) {
  if (!choice || !Object.hasOwn(gearNames, choice)) return 'Choose a design'
  const kind = choice as Gear
  if (!s.owned.includes(kind)) return 'Design not learned'
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > tune.queue) return 'Choose 1–' + tune.queue
  const { stock, carriers } = stationSupplies(s, 'bench', p)
  if (!covers(stock, crafts[kind], qty)) return 'Need ' + shortage(stock, crafts[kind], qty)
  spend(s, crafts[kind], carriers, qty)
  for (let i = 0; i < qty; i++) {
    const item = { id: ++s.serial, kind }
    if (p.hand) s.dropped.push({ ...landing(p, p, s), from: { ...bench }, at: s.now, item })
    else p.hand = item
  }
  markUse(p, s.now, 'handle')
}

export function foldTime(choice: Finish) {
  return choice === 'bag' ? 750 : choice === 'ribbon' ? 2400 : choice === 'fancy' ? 4000 : tune.fold
}

export function fold(s: World, p: Elf, choice: string = latestPaper(s)) {
  if (!isToy(p.hand) || p.hand.wrap) return 'Bring a loose toy'
  if (s.fold) return 'Wrapping table occupied'
  if (!Object.hasOwn(papers, choice) || !s.owned.includes(choice as Finish))
    return 'Choose an unlocked finish'
  const wrap = choice as Finish,
    duration = foldTime(wrap)
  s.fold = { toy: p.hand, wrap, owner: p.id, duration, finish: s.now + duration }
  const slot = p.pack.findIndex((x) => x?.kind === 'scissors')
  p.hand = p.pack[slot] ?? null
  if (slot >= 0) {
    s.fold.slot = slot
    p.pack[slot] = null
  }
  markUse(p, s.now, null)
}
export function collectFold(s: World, p: Elf) {
  const t = s.fold?.toy
  if (!t?.wrap) return 'Still wrapping'
  const slot = s.fold?.owner === p.id && p.hand?.kind === 'scissors' ? s.fold.slot : undefined
  if (!preparePickup(s, p, slot)) return 'Empty your hands first'
  p.hand = t
  s.fold = null
}

// Called before each action and fixed step. If a clock jump crosses the bell,
// settle only completions strictly before it. The paid job itself is frozen.
export function finishJobs(s: World, through: number) {
  const m = s.mill
  while (m.running && m.running.finish <= through && m.running.finish < s.deadline) {
    const { finish } = m.running
    m.output.push(complete(s))
    start(s, finish)
  }
  const f = s.fold
  if (f && !f.toy.wrap && f.finish <= through && f.finish < s.deadline) {
    f.toy.wrap = f.wrap
    const p = s.players[f.owner]
    if (
      p?.connected &&
      p.hp > 0 &&
      (!p.hand || p.hand.kind === 'scissors') &&
      !p.sled &&
      !p.on &&
      !above(s, p) &&
      dist(p, wrap) <= tune.reach.wrap &&
      clear(p, wrap, 'wrap', s)
    )
      collectFold(s, p)
  }
}

export function assist(p: Elf, s: World) {
  if (s.phase !== 'working' || !p.hp || p.sled || p.on) return
  const j = s.mill.running
  if (
    j &&
    p.hand?.kind === recipes[j.kind].tool &&
    aiming(p, mill, tune.reach.mill, 0.62, 'mill', s)
  ) {
    return p.hand.kind === 'saw'
      ? 'Saw faster'
      : p.hand.kind === 'iron'
        ? 'Solder'
        : 'Tighten screws'
  }
  if (
    s.fold &&
    !s.fold.toy.wrap &&
    p.hand?.kind === 'scissors' &&
    aiming(p, wrap, tune.reach.wrap, 0.82, 'wrap', s)
  )
    return 'Snip faster'
}
export function boost(s: World, p: Elf, id?: number, coordinator = true) {
  if (!assist(p, s) || (p.boostAt && s.now - p.boostAt < tune.clickDelay)) return
  if (p.hand?.kind === 'scissors') {
    if (
      !s.fold ||
      id !== s.fold.toy.id ||
      (s.fold.lastBoost && s.now - s.fold.lastBoost < tune.clickDelay)
    )
      return
    s.fold.lastBoost = s.now
    s.fold.finish = Math.max(s.now, s.fold.finish - 510)
  } else {
    const j = s.mill.running
    if (!j || j.id !== id || (j.lastBoost && s.now - j.lastBoost < tune.clickDelay)) return
    j.lastBoost = s.now
    j.finish = Math.max(s.now, j.finish - tune.clickGain)
  }
  p.boostAt = s.now
  // Guests publish the shortened deadline. A second call to finishJobs
  // could append this serial twice or spend the next batch twice.
  if (coordinator) finishJobs(s, s.now)
}
