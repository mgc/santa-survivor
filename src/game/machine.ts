import { presentSpots, spawnPresent } from './big-present.ts'
import { carried, loadInWay, newSaw, sawSlots, station, type Mount } from './cannon-body.ts'
import { dropWearable } from './wearables.ts'
import {
  ingredientIds,
  emptyStock,
  products,
  hasBow,
  isToy,
  isBenchMaterial,
  isWearable,
  materialText,
  type BenchMaterial,
  papers,
  isFood,
  foods,
  type Food,
  type KitchenSupply,
  stockText,
  supplyQuantity,
  type Bundle,
  type Item,
  type Product,
  type Toy,
  type Stock,
  type Finish,
} from './items.ts'
import { recipeFor } from './tuning.ts'
import {
  benchDesign,
  benchIds,
  recipes,
  crafts,
  meals,
  type BenchItem,
  type Cost,
} from './recipes.ts'
import { fits, foothold } from './carry.ts'
import { latestPaper } from './designs.ts'
import { markUse, trapped, type Elf } from './player.ts'
import type { TableJob, World } from './world.ts'
import { tune } from './rules.ts'
import { above } from './hauling.ts'
import { aiming, clear } from './movement.ts'
import { clearLanding, landing, preparePickup, spawnBarrel, takeBarrel } from './drops.ts'
import { bench, deck, mill, stations, wrap } from './yard.ts'
import { dist } from './geometry.ts'

export type Job = { id: number; kind: Product; qty: number; owner?: string }
export type Running = {
  id: number
  owner?: string
  fastUntil?: number
  kind: Product
  finish: number
  duration: number
  lastBoost: number
  wandUntil?: number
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
export function cycle(s: World, kind: Product, swift = s.owned.includes('swiftMill')) {
  return recipeFor(s, kind).duration * (swift ? 0.75 : 1)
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

type SupplyStation = 'mill' | 'bench' | 'kitchen'

function atStation(s: World, p: Elf, station: SupplyStation | 'wrap') {
  const pos = stations[station]
  return (
    p.connected &&
    p.hp > 0 &&
    !p.sled &&
    !p.horse &&
    !p.on &&
    dist(p, pos) <= tune.reach[station] &&
    !above(s, p) &&
    clear(p, pos, station, s)
  )
}

export function contributing(
  s: World,
  p: Elf,
  station: SupplyStation = 'mill',
): p is Elf & { hand: Bundle } {
  return p.hand?.kind === 'bundle' && atStation(s, p, station)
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

// The operator may spend their own belt items. A helper contributes only
// what they visibly hold. The chest shelf comes last, as with raw stock.
function shelfSupplies(s: World, operator: Elf, station: 'kitchen' | 'bench') {
  const items = [operator.hand, ...operator.pack]
  for (const p of Object.values(s.players))
    if (p.id !== operator.id && atStation(s, p, station)) items.push(p.hand)
  return items.concat(s.shelf)
}

export function benchSupplies(s: World, operator: Elf) {
  const extras: Record<BenchMaterial, number[]> = { bone: [], wolfHead: [], crowBody: [] }
  for (const item of shelfSupplies(s, operator, 'bench'))
    if (item && isBenchMaterial(item.kind)) extras[item.kind].push(item.id)
  return { ...stationSupplies(s, 'bench', operator), extras }
}

export function benchShortage(pool: ReturnType<typeof benchSupplies>, kind: BenchItem, n: number) {
  const cost = crafts[kind]
  if (cost.extra) {
    const missing = n - pool.extras[cost.extra].length
    if (missing > 0) return materialText(cost.extra, missing)
  }
  return shortage(pool.stock, cost, n)
}

export function kitchenSupplies(s: World, cook: Elf) {
  const extras: Record<KitchenSupply, number[]> = { snowball: [], meat: [], bearMeat: [] }
  for (const item of shelfSupplies(s, cook, 'kitchen')) {
    if (item?.kind === 'snowball' || item?.kind === 'meat' || item?.kind === 'bearMeat')
      extras[item.kind].push(item.id)
  }
  return { ...stationSupplies(s, 'kitchen', cook), extras }
}

export function mealShortage(pool: ReturnType<typeof kitchenSupplies>, food: Food, n: number) {
  const { cost, extra } = meals[food]
  const raw = shortage(pool.stock, cost, n)
  if (!extra) return raw
  const need = n - pool.extras[extra].length
  if (need <= 0) return raw
  return [raw, supplyQuantity(extra, need)].filter(Boolean).join(' + ')
}

function spendExtras(s: World, operator: Elf, ids: number[]) {
  const due = new Set(ids)
  for (const p of Object.values(s.players)) if (p.hand && due.has(p.hand.id)) p.hand = null
  operator.pack = operator.pack.map((item) => (item && due.has(item.id) ? null : item))
  s.shelf = s.shelf.filter((item) => !due.has(item.id))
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
  const i = m.queue.findIndex((j) => covers(stock, recipeFor(s, j.kind).inputs))
  if (i < 0) return
  const j = m.queue[i],
    owner = j.owner && s.players[j.owner],
    fastUntil = owner ? owner.quickUntil : 0,
    duration = workTime(cycle(s, j.kind), at, fastUntil)
  spend(s, recipeFor(s, j.kind).inputs, carriers)
  m.running = { id: ++s.serial, kind: j.kind, finish: at + duration, duration, lastBoost: 0 }
  if (j.owner) m.running.owner = j.owner
  if (fastUntil > at) m.running.fastUntil = fastUntil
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
  s.mill.queue.push({ id: ++s.serial, kind, qty, ...(by && { owner: by.id }) })
  start(s, s.now, by)
}
export function cancel(s: World, id?: number) {
  const i = s.mill.queue.findIndex((j) => j.id === id)
  if (i < 0) return 'Only waiting jobs can be cancelled'
  s.mill.queue.splice(i, 1)
}

// Leave the steel outside the porch, clear of the other stations. Check
// both ends before paying for the batch, including the elves' footing.
function sawSpots(s: World, qty: number) {
  const result: Mount[] = []
  const existing = Object.values(s.saws).map((saw) => saw.motion)
  for (let row = 0; row < 3; row++) {
    for (const dx of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const m = { x: bench.x + dx * 1.68, z: deck.south + 2.15 + 4.4 * row, yaw: -Math.PI / 2 }
      if ([...existing, ...result].some((q) => dist(m, q) < 1.65)) continue
      const saw = newSaw(0, m)
      if (
        !fits(s, saw, m) ||
        !sawSlots.every((slot) => {
          const spot = station(m, slot)
          return foothold(s, spot) && !loadInWay(s, spot, tune.radius)
        })
      )
        continue
      result.push(m)
      if (result.length === qty) return result
    }
  }
}

export function craft(
  s: World,
  p: Elf,
  choice?: string,
  qty = 1,
  station: 'bench' | 'kitchen' = 'bench',
  coordinator = true,
) {
  const designs = station === 'kitchen' ? foods : benchIds
  const kind = designs.find((k) => k === choice)
  if (!kind) return 'Choose a design'
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > tune.queue) return 'Choose 1–' + tune.queue
  // Keep the serial when a hunting material becomes gear or a meal.
  // Concurrent crafts and pickups in other replicas resolve to one owner.
  let serials: number[] = []
  if (isFood(kind)) {
    const pool = kitchenSupplies(s, p)
    const missing = mealShortage(pool, kind, qty)
    if (missing) return 'Need ' + missing
    const { cost, extra } = meals[kind]
    spend(s, cost, pool.carriers, qty)
    if (extra) {
      serials = pool.extras[extra].slice(0, qty)
      spendExtras(s, p, serials)
    }
  } else {
    const design = benchDesign(kind)
    if (design && !s.owned.includes(design)) return 'Design not learned'
    const pool = benchSupplies(s, p)
    const missing = benchShortage(pool, kind, qty)
    if (missing) return 'Need ' + missing
    const { carriers } = pool
    const extra = crafts[kind].extra
    if (extra) {
      serials = pool.extras[extra].slice(0, qty)
      spendExtras(s, p, serials)
    }
    if (kind === 'bigPresent' || kind === 'saw') {
      if (kind === 'bigPresent' && (s.phase !== 'working' || s.now >= s.deadline))
        return 'Collection is closed'
      const spots = kind === 'saw' ? sawSpots(s, qty) : presentSpots(s, qty)
      if (!spots) return 'Clear space outside the Workbench'
      // Both recipes use the same patch of snow. Allocate the space
      // and spend the ingredients on one peer, even for simultaneous taps.
      if (!coordinator) {
        s.presentCrafts[p.id] ??= { at: s.now, round: s.round, qty, kind }
        return
      }
      spend(s, crafts[kind], carriers, qty)
      for (const spot of spots) {
        if (kind === 'bigPresent') spawnPresent(s, spot)
        else {
          const saw = newSaw(++s.serial, spot)
          s.saws[saw.id] = saw
        }
      }
      markUse(p, s.now, 'handle')
      return
    }
    spend(s, crafts[kind], carriers, qty)
  }
  for (let i = 0; i < qty; i++) {
    // A barrel is always a live world object, including while in hand.
    if (kind === 'barrel') {
      const pos = p.hand
        ? landing(p, p, s, (q) => clearLanding(s, q, 0.47), [1.14, 2, 2.9, 3.8, 4.7])
        : p
      const barrel = spawnBarrel(s, pos)
      if (!p.hand) takeBarrel(s, p, barrel)
      continue
    }
    const id = serials[i] ?? ++s.serial
    if (isWearable(kind)) {
      dropWearable(s, p, { id, kind }, { ...bench })
      continue
    }
    const item: Item = kind === 'wood' ? { id, kind: 'bundle', items: [kind] } : { id, kind }
    if (p.hand)
      s.dropped.push({ ...landing(p, p, s), from: { ...stations[station] }, at: s.now, item })
    else p.hand = item
  }
  const cold = kind === 'popsicle' || kind === 'iceCream' || kind === 'cocktail'
  markUse(p, s.now, isFood(kind) ? (cold ? 'freeze' : 'cook') : 'handle')
}

export function settleLoadCrafts(s: World) {
  for (const id in s.presentCrafts) {
    const request = s.presentCrafts[id],
      p = s.players[id]
    delete s.presentCrafts[id]
    if (
      request.round === s.round &&
      Math.abs(s.now - request.at) <= 1900 &&
      p &&
      !carried(s, id) &&
      atStation(s, p, 'bench')
    )
      craft(s, p, request.kind === 'saw' ? 'saw' : 'bigPresent', request.qty)
  }
}

// Only the portion of a job inside the ice cream window runs at double
// speed. Store a real deadline, avoiding a stream of per-tick edits in co-op.
export function workTime(work: number, at: number, until: number) {
  return work - Math.min(work / 2, Math.max(0, until - at))
}

type Timer = { finish: number; duration: number; fastUntil?: number }
function retime(job: Timer, at: number, until: number, scale = 1) {
  if (job.finish <= at) return
  const left = job.finish - at
  const work = left + Math.max(0, Math.min(job.finish, job.fastUntil ?? 0) - at)
  const next = workTime(work * scale, at, until)
  // Preserve the displayed progress when the wand changes the rate mid-cycle.
  if (scale !== 1) job.duration *= next / left
  else job.duration += next - left
  job.finish = at + next
  if (until > at) job.fastUntil = until
  else delete job.fastUntil
}

export function hurry(s: World, p: Elf) {
  p.quickUntil = s.now + tune.iceCreamMs
  if (s.phase !== 'working') return
  if (s.mill.running?.owner === p.id) retime(s.mill.running, s.now, p.quickUntil)
  if (s.fold?.owner === p.id && !s.fold.toy.wrap) retime(s.fold, s.now, p.quickUntil)
  if (s.tying?.owner === p.id && !hasBow(s.tying.toy)) retime(s.tying, s.now, p.quickUntil)
}

export function pauseJobs(s: World, at: number) {
  if (s.mill.running?.wandUntil) stopWand(s.mill.running, at)
  if (s.mill.running?.fastUntil) retime(s.mill.running, at, 0)
  if (s.fold?.fastUntil && !s.fold.toy.wrap) retime(s.fold, at, 0)
  if (s.tying?.fastUntil && !hasBow(s.tying.toy)) retime(s.tying, at, 0)
}

export function delayJobs(s: World, pause: number) {
  if (s.mill.running) s.mill.running.finish += pause
  if (s.fold && !s.fold.toy.wrap) s.fold.finish += pause
  if (s.tying && !hasBow(s.tying.toy)) s.tying.finish += pause
}

export function foldTime(choice: Finish) {
  return choice === 'bag' ? 750 : choice === 'fancy' ? 4000 : tune.fold
}

function tableJob(s: World, p: Elf, toy: Toy, work: number): TableJob {
  const duration = workTime(work, s.now, p.quickUntil)
  const job: TableJob = { toy, owner: p.id, duration, finish: s.now + duration }
  if (p.quickUntil > s.now) job.fastUntil = p.quickUntil
  return job
}

export function fold(s: World, p: Elf, choice: string = latestPaper(s)) {
  if (!isToy(p.hand) || p.hand.wrap) return 'Bring a loose toy'
  if (s.fold) return 'Wrapping table occupied'
  if (!Object.hasOwn(papers, choice) || !s.owned.includes(choice as Finish))
    return 'Choose an unlocked finish'
  const wrap = choice as Finish
  s.fold = { ...tableJob(s, p, p.hand, foldTime(wrap)), wrap }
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

// Two guests can offer different gifts to the same mat on the same tick.
// Only the coordinator transfers the named serial, in either direction.
export function settleBow(s: World, p: Elf) {
  const request = p.bowRequest
  p.bowRequest = null
  if (
    !request ||
    request.round !== s.round ||
    Math.abs(s.now - request.at) > 1900 ||
    s.phase !== 'working' ||
    s.now >= s.deadline ||
    !s.owned.includes('ribbon') ||
    carried(s, p.id) ||
    !atStation(s, p, 'wrap')
  )
    return
  if (request.take) {
    const gift = s.tying?.toy
    if (!gift || gift.id !== request.id || !hasBow(gift) || !preparePickup(s, p)) return
    p.hand = gift
    s.tying = null
    markUse(p, s.now, 'wrap')
  } else {
    const gift = p.hand
    if (s.tying || !isToy(gift) || gift.id !== request.id || !gift.wrap || hasBow(gift)) return
    s.tying = tableJob(s, p, gift, tune.tieBow)
    p.hand = null
    markUse(p, s.now, 'handle')
  }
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
  // The finished parcel stays on the bow mat until an elf takes it.
  const job = s.tying
  if (job && !job.toy.bow && job.finish <= through && job.finish < s.deadline) job.toy.bow = true
  const f = s.fold
  if (f && !f.toy.wrap && f.finish <= through && f.finish < s.deadline) {
    f.toy.wrap = f.wrap
    const p = s.players[f.owner]
    if (
      !s.owned.includes('ribbon') &&
      p?.connected &&
      p.hp > 0 &&
      (!p.hand || p.hand.kind === 'scissors') &&
      !p.sled &&
      !p.horse &&
      !carried(s, p.id) &&
      !p.on &&
      !above(s, p) &&
      dist(p, wrap) <= tune.reach.wrap &&
      clear(p, wrap, 'wrap', s)
    )
      collectFold(s, p)
  }
}

export function canCast(p: Elf, s: World) {
  return (
    p.hand?.kind === 'wand' &&
    s.phase === 'working' &&
    !!s.mill.running &&
    p.connected &&
    p.hp > 0 &&
    !p.sled &&
    !p.horse &&
    !p.slip &&
    !p.on &&
    !p.impactAt &&
    !trapped(p, s.now) &&
    !carried(s, p.id) &&
    dist(p, mill) <= tune.reach.mill &&
    clear(p, mill, 'mill', s)
  )
}

export function casting(p: Elf, s: World, now = s.now) {
  const cast = p.activity
  return (
    cast?.kind === 'wand' &&
    cast.job === s.mill.running?.id &&
    cast.item === p.hand?.id &&
    cast.at <= now + 100 &&
    now < cast.at + tune.wandCastMs &&
    canCast(p, s)
  )
}

function stopWand(job: Running, now: number) {
  retime(job, Math.min(now, job.wandUntil!), job.fastUntil ?? 0, tune.wandSpeed)
  delete job.wandUntil
}

// Only the coordinator changes the mill clock. Overlapping casts renew the
// same rate, even when two players click on the same frame. The cutoff lets
// a delayed tick settle only the part of the cycle that was actually boosted.
export function updateWand(s: World) {
  const job = s.mill.running
  if (!job) return
  const now = Math.min(s.now, s.deadline)
  if (job.wandUntil && now >= job.wandUntil) stopWand(job, now)
  let until = 0
  for (const id in s.players) {
    const p = s.players[id]
    if (p.activity && casting(p, s, now)) until = Math.max(until, p.activity.at + tune.wandCastMs)
  }
  if (until && job.finish > now) {
    if (!job.wandUntil) retime(job, now, job.fastUntil ?? 0, 1 / tune.wandSpeed)
    job.wandUntil = until
  } else if (job.wandUntil) stopWand(job, now)
}

export function assist(p: Elf, s: World) {
  if (s.phase !== 'working' || !p.hp || p.sled || p.horse || p.on) return
  if (canCast(p, s)) return 'Click or C to use wand'
  const j = s.mill.running
  if (
    j &&
    p.hand?.kind === 'saw' &&
    recipes[j.kind].tool === 'saw' &&
    aiming(p, mill, tune.reach.mill, 0.62, 'mill', s)
  )
    return 'Saw faster'
  if (
    s.fold &&
    !s.fold.toy.wrap &&
    p.hand?.kind === 'scissors' &&
    aiming(p, wrap, tune.reach.wrap, 0.82, 'wrap', s)
  )
    return 'Snip faster'
}
export function boostMill(s: World, id: number | undefined, gain: number) {
  const j = s.mill.running
  if (!j || j.id !== id || (j.lastBoost && s.now - j.lastBoost < tune.clickDelay)) return false
  j.lastBoost = s.now
  j.finish = Math.max(s.now, j.finish - gain)
  return true
}
export function boost(s: World, p: Elf, id?: number, coordinator = true) {
  if (!assist(p, s) || (p.boostAt && s.now - p.boostAt < tune.clickDelay)) return
  if (p.hand?.kind === 'wand') {
    if (!id || s.mill.running?.id !== id) return
    // A refresh extends the cast without restarting the dance on any screen.
    const prior = p.activity
    const started = prior?.kind === 'wand' && casting(p, s) ? (prior.started ?? prior.at) : s.now
    p.activity = { kind: 'wand', item: p.hand.id, job: id, at: s.now, started }
    if (coordinator) updateWand(s)
  } else if (p.hand?.kind === 'scissors') {
    if (
      !s.fold ||
      id !== s.fold.toy.id ||
      (s.fold.lastBoost && s.now - s.fold.lastBoost < tune.clickDelay)
    )
      return
    s.fold.lastBoost = s.now
    s.fold.finish = Math.max(s.now, s.fold.finish - 510)
  } else if (!boostMill(s, id, tune.clickGain)) return
  p.boostAt = s.now
  // Guests publish the shortened deadline. A second call to finishJobs
  // could append this serial twice or spend the next batch twice.
  if (coordinator) finishJobs(s, s.now)
}
