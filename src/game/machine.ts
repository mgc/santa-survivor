import {
  ingredientIds,
  products,
  isToy,
  papers,
  gearNames,
  stockText,
  type Gear,
  type Product,
  type Toy,
  type Stock,
  type Finish,
} from './items.ts'
import { recipes, crafts, type Cost } from './recipes.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'
import { tune } from './rules.ts'
import { above } from './hauling.ts'
import { aiming, clear } from './movement.ts'
import { mill, wrap } from './yard.ts'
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
function claim(stock: Stock, cost: Cost, qty = 1) {
  if (ingredientIds.some((k) => stock[k] < (cost[k] ?? 0) * qty)) return false
  for (const k of ingredientIds) stock[k] -= (cost[k] ?? 0) * qty
  return true
}
export function cycle(s: World, kind: Product) {
  return recipes[kind].duration * (s.owned.includes('swiftMill') ? 0.75 : 1)
}
export function hopper(s: World) {
  return tune.hopper * (s.owned.includes('bigChute') ? 2 : 1)
}

// A queued batch has no claim on ingredients. Re-check each waiting unit
// against the complete shared inventory before making a single debit.
export function start(s: World, at = s.now) {
  const m = s.mill
  if (s.phase !== 'working' || m.running || m.output.length >= hopper(s) || at >= s.deadline) return
  const i = m.queue.findIndex((j) => claim(s.stock, recipes[j.kind].inputs))
  if (i < 0) return
  const j = m.queue[i],
    duration = cycle(s, j.kind)
  m.running = { id: ++s.serial, kind: j.kind, finish: at + duration, duration, lastBoost: 0 }
  if (--j.qty === 0) m.queue.splice(i, 1)
}

export function queue(s: World, choice?: string, qty = 1) {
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
  start(s)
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
  if (s.shelf.length + qty - (p.hand ? 0 : 1) > tune.shelf) return 'Clear space on the chest shelf'
  if (!claim(s.stock, crafts[kind], qty)) return 'Need ' + shortage(s.stock, crafts[kind], qty)
  for (let i = 0; i < qty; i++) {
    const item = { id: ++s.serial, kind }
    if (p.hand) s.shelf.push(item)
    else p.hand = item
  }
  p.useAt = s.now
}

export function foldTime(choice: Finish) {
  return choice === 'bag' ? 750 : choice === 'ribbon' ? 2400 : choice === 'fancy' ? 4000 : tune.fold
}

export function fold(s: World, p: Elf, choice = 'basic') {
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
  p.useAt = s.now
}
export function collectFold(s: World, p: Elf) {
  const t = s.fold?.toy
  if (!t?.wrap) return 'Still wrapping'
  if (p.hand?.kind === 'scissors') {
    const start = s.fold?.owner === p.id ? s.fold.slot : undefined
    const slot = start !== undefined && !p.pack[start] ? start : p.pack.indexOf(null)
    if (slot < 0) return 'Make room for scissors'
    p.pack[slot] = p.hand
  } else if (p.hand) return 'Empty your hands first'
  p.hand = t
  s.fold = null
}

// Called before each action and fixed step. If a clock jump crosses the bell,
// settle only completions strictly before it. The paid job itself is frozen.
export function finishJobs(s: World, through: number) {
  const m = s.mill
  while (m.running && m.running.finish <= through && m.running.finish < s.deadline) {
    const { id, kind, finish } = m.running
    m.output.push({ id, kind })
    m.running = null
    s.made++
    start(s, finish)
  }
  const f = s.fold
  if (f && !f.toy.wrap && f.finish <= through && f.finish < s.deadline) {
    f.toy.wrap = f.wrap
    const p = s.players[f.owner]
    if (
      p?.connected &&
      p.hp > 0 &&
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
export function boost(s: World, p: Elf, id?: number) {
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
  finishJobs(s, s.now)
}
