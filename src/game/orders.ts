import { presentCapacity } from './cannon-body.ts'
import { recipeFor } from './tuning.ts'
import { qualityBonus, productIds, products, isToy, type Product, type Toy } from './items.ts'
import type { Order, Tally, World } from './world.ts'

// Each act of staging chooses exactly one line. No staging action can pay
// ahead. The same function is used for the preview at the roots.
export function match(s: World, kind: Product) {
  const open = s.orders.filter((o) => o.kind === kind && o.done < o.qty)
  return open.find((o) => o.day === s.day) ?? open.sort((a, b) => a.day - b.day)[0]
}
export function stage(s: World, t: Toy, present?: number) {
  if ((!t.wrap && !present) || s.phase !== 'working' || s.now >= s.deadline) return false
  const line = match(s, t.kind)
  if (line) line.done++
  // When the multiplier is available, the order of hand-ins determines
  // which toys earn the extra point. Serial numbers reflect production.
  s.parked.push({
    ...t,
    forDay: line?.day ?? 0,
    ...(s.owned.includes('bigPresent') && { stageIndex: s.parked.length }),
    ...(present && { present }),
  })
  s.delivered++
  return true
}
export function progress(s: World) {
  const today = s.orders.filter((o) => o.day === s.day)
  if (!s.orders.length) return 0
  const all = s.day === s.days || (s.days === 12 && !today.length)
  const left = s.orders.reduce(
    (n, o) => n + (all || o.day === s.day ? o.qty - o.done : 0),
    0,
  )
  const done =
    today.reduce((n, o) => n + o.done, 0) +
    (all ? s.parked.filter((g) => g.forDay && g.forDay !== s.day).length : 0)
  return left ? done / (done + left) : 1
}
export function starLit(s: World) {
  return progress(s) >= 1
}

export function goods(s: World) {
  return [...s.mill.output, ...toysOutsideMill(s, true)]
}

export function toysOutsideMill(s: World, planning = false) {
  return [
    ...s.shelf,
    // The planner and guide must not rely on an undiscovered gift.
    // Replication still accounts for every toy serial in the world.
    ...Object.values(s.presents).flatMap((box) =>
      planning && box.unmarked && !box.revision && box.toys.length === presentCapacity
        ? []
        : box.toys,
    ),
    s.fold?.toy,
    s.tying?.toy,
    ...Object.values(s.players).flatMap((p) => [p.hand, ...p.pack]),
    ...s.dropped.map((d) => d.item),
    ...s.sleds.flatMap((k) => k.cargo),
  ].filter(isToy)
}
export function demand(lines: Order[]) {
  const n: Record<Product, number> = {
    car: 0,
    train: 0,
    bird: 0,
    robot: 0,
    console: 0,
    walkieTalkie: 0,
  }
  for (const o of lines) n[o.kind] += o.qty - o.done
  return n
}
export function unmade(s: World, lines = s.orders) {
  const n = demand(lines)
  for (const item of goods(s)) n[item.kind]--
  if (s.mill.running) n[s.mill.running.kind]--
  for (const kind of productIds) n[kind] = Math.max(n[kind], 0)
  return n
}
export function wispNeed(s: World) {
  const jobs = unmade(s)
  return productIds.reduce((n, k) => n + jobs[k] * (recipeFor(s, k).inputs.wisp ?? 0), 0)
}
export function wispMissing(s: World) {
  return Math.max(0, wispNeed(s) - s.stock.wisp)
}

export function settle(s: World) {
  const today = s.orders.filter((o) => o.day === s.day)
  const extra = s.parked.filter((t) => !t.forDay).length
  let wrapped = 0
  // A stored toy earns its production point now and its delivery bonuses
  // only on the shift when its tag reaches the tree.
  const award = Number(s.day === 1)
  let giftBonus = 0
  let bigPresentBonus = 0
  for (const toy of s.parked) {
    wrapped += qualityBonus(toy)
    const bonus = products[toy.kind].deliveryBonus
    giftBonus += bonus
    // A big present adds two more copies of each packed toy's value.
    if (toy.present) bigPresentBonus += 2 * (1 + bonus + Number(!toy.forDay))
  }
  const earned = s.made + award + extra + wrapped + giftBonus + bigPresentBonus
  s.score += earned
  s.bank += earned
  const tally: Tally = {
    day: s.day,
    made: s.made,
    today: today.reduce((n, o) => n + o.done, 0),
    target: today.reduce((n, o) => n + o.qty, 0),
    makeup: s.parked.filter((t) => t.forDay && t.forDay !== s.day).length,
    extra,
    fancy: wrapped,
    giftBonus,
    ...(bigPresentBonus && { bigPresentBonus }),
    award,
    earned,
    missing: s.orders.filter((o) => o.done < o.qty).map((o) => ({ ...o })),
    score: s.score,
    bank: s.bank,
  }
  s.tally = tally
}
