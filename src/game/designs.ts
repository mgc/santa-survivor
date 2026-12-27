import { gearIds, gearNames, papers, type Finish, type Gear } from './items.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'
import { tune } from './rules.ts'

export type Family = 'Wrapping' | 'Toys' | 'Tools' | 'Weapons' | 'Defenses' | 'Mobility'
export type Design =
  | Finish
  | Gear
  | 'wooden'
  | 'mechanical'
  | 'electronic'
  | 'swiftMill'
  | 'bigChute'
  | 'walk'
  | 'shoes'
export type Plan = {
  family: Family
  name: string
  price: number
  effect: string
  requires: Design[]
  station?: 'mill' | 'bench' | 'wrap'
}
const bench = (
  family: Family,
  k: Gear,
  price: number,
  effect: string,
  ...requires: Design[]
): Plan => ({ family, name: gearNames[k], price, effect, requires, station: 'bench' })
const paper = (k: Finish, price: number, effect: string, ...requires: Design[]): Plan => ({
  family: 'Wrapping',
  name: papers[k],
  price,
  effect,
  requires,
  station: 'wrap',
})
const toy = (name: string, price: number, effect: string, ...requires: Design[]): Plan => ({
  family: 'Toys',
  name,
  price,
  effect,
  requires,
  station: 'mill',
})

// A requirement in the same family is the preceding node on the snowflake.
// Other requirements unlock the materials or recipes that a design uses.
export const designs: Record<Design, Plan> = {
  basic: paper('basic', 0, 'Wrap a loose toy with unlimited paper.'),
  fancy: paper('fancy', 4, 'Earn +1 per fancy parcel delivered.', 'basic'),
  ribbon: paper('ribbon', 5, 'Earn +1 per ribbon parcel with a quicker fold.', 'basic'),
  bag: paper('bag', 3, 'Finish a parcel in under one second. No quality bonus.', 'basic'),
  wooden: toy('Wooden toys', 0, 'Make cars, trains and pine birds.'),
  mechanical: toy(
    'Mechanical toys',
    3,
    'Make robots with wood and ore. Shorter orders from day 3.',
    'wooden',
    'pickaxe',
  ),
  electronic: toy(
    'Electronic toys',
    4,
    'Consoles. Requires a wisp · Wisp Fen at dusk. Fewer basic orders from day 3.',
    'mechanical',
  ),
  swiftMill: toy('Swift mill', 16, 'Shorten new production cycles by 25%.', 'wooden'),
  bigChute: toy('Long chute', 12, 'Hold six toys at the mill instead of three.', 'swiftMill'),
  axe: bench('Tools', 'axe', 0, 'Chop oaks for logs and smaller trees for sticks. Pick up with E.'),
  pickaxe: bench(
    'Tools',
    'pickaxe',
    2,
    'Mine one piece of ore per swing at Split Crown. Pick it up with E.',
    'axe',
  ),
  saw: bench('Tools', 'saw', 3, 'Click or press C to help with wooden toys.', 'axe'),
  scissors: bench(
    'Tools',
    'scissors',
    4,
    'Click or press C to snip folds faster at the wrapping table.',
    'pickaxe',
  ),
  screwdriver: bench(
    'Tools',
    'screwdriver',
    6,
    'Click or press C to tighten screws on a robot.',
    'axe',
    'mechanical',
  ),
  iron: bench('Tools', 'iron', 6, 'Click or press C to solder a console.', 'saw', 'electronic'),
  cane: bench('Weapons', 'cane', 1, 'Quick melee hits and strong knockback.'),
  sword: bench('Weapons', 'sword', 12, 'Cleave a group of nearby attackers.', 'cane', 'pickaxe'),
  bow: bench(
    'Weapons',
    'bow',
    10,
    'Hold to draw. Release at the gold ring for full power.',
    'cane',
  ),
  shotgun: bench('Weapons', 'shotgun', 24, 'A powerful short-range spread.', 'sword'),
  grenade: bench('Weapons', 'grenade', 9, 'Throw once. Blasts hurt friends too.', 'bow', 'pickaxe'),
  barricade: bench('Defenses', 'barricade', 1, 'Block a lane until attackers break through.'),
  trap: bench('Defenses', 'trap', 4, 'Stun a passing attacker. Resets after 12 s.', 'barricade'),
  turret: bench(
    'Defenses',
    'turret',
    26,
    'Shoot enemies in a forward arc. Aim before placing.',
    'barricade',
    'pickaxe',
  ),
  walk: {
    family: 'Mobility',
    name: 'Walk faster',
    price: 4,
    effect: 'All elves move ' + tune.walkGain * 100 + '% faster.',
    requires: [],
  },
  sled: bench('Mobility', 'sled', 2, 'Haul 16 items and two riders. Steer downhill.', 'walk'),
  shoes: {
    family: 'Mobility',
    name: 'Snow shoes',
    price: 13,
    effect: 'Gain another ' + tune.snowGain * 100 + '% of base speed on snow.',
    requires: ['walk'],
  },
}
export const designIds = Object.keys(designs) as Design[]
export function hasBench(s: World) {
  return s.owned.some((id) => gearIds.some((k) => k === id))
}
export function known(s: World, d: Design) {
  return s.owned.includes(d) || Object.hasOwn(s.chosen, d)
}
// Paid designs share a price schedule. Hold the original position of each
// purchase so an out-of-order undo never reprices somebody else's design.
// Reuse the earliest free position before charging for a later one.
export const pricing = [
  { until: 11, extra: 0 },
  { until: 17, extra: 6 },
  { until: 23, extra: 24 },
]
export function nextDesign(s: World) {
  const open = s.designOrder.indexOf(null)
  return open === -1 ? s.designOrder.length : open
}
export function premium(position: number) {
  return pricing.find((tier) => position < tier.until)?.extra ?? 0
}
export function price(s: World, d: Design) {
  const base = designs[d].price
  if (!base) return base
  const position = s.designOrder.indexOf(d)
  if (position < 0 && known(s, d)) return base
  return base + premium(position < 0 ? nextDesign(s) : position)
}
export function treeCost() {
  const paid = designIds.filter((k) => designs[k].price > 0)
  return paid.reduce((sum, d, i) => sum + designs[d].price + premium(i), 0)
}
export function buyBlock(s: World, d: Design) {
  if (s.owned.includes(d)) return 'Already owned'
  if (s.chosen[d]) return 'Chosen tonight by ' + s.chosen[d]
  const missing = designs[d].requires.filter((k) => !known(s, k))
  if (missing.length) return 'Requires ' + missing.map((k) => designs[k].name).join(' + ')
  const n = price(s, d) - s.bank
  return n > 0 ? 'Need ' + n + ' more point' + (n === 1 ? '' : 's') : undefined
}
export function undoBlock(s: World, d: Design) {
  if (!s.chosen[d]) return 'Only tonight’s choices can be undone'
  const children = designIds.filter((k) => s.chosen[k] && designs[k].requires.includes(d))
  return children.length
    ? 'Undo ' + children.map((k) => designs[k].name).join(' and ') + ' first'
    : undefined
}

function removeChoice(s: World, d: Design) {
  const position = s.designOrder.indexOf(d)
  if (position >= 0) s.designOrder[position] = null
  delete s.chosen[d]
}

// Two peers can each make a valid edit against the same window, one
// refunding a prerequisite while the other buys its child. Only the
// coordinator repairs the merged choices, before anyone can commit them.
export function refundInvalidChoices(s: World) {
  const orphan = () =>
    designIds.find((k) => s.chosen[k] && designs[k].requires.some((id) => !known(s, id)))
  let invalid = orphan()
  if (!invalid || !s.tally) return
  while (invalid) {
    removeChoice(s, invalid)
    invalid = orphan()
  }
  // Either peer's balance may have won the merge. Use the bank at the
  // bell and the original price slots of the remaining purchases.
  s.bank = s.tally.bank
  for (const k of designIds) if (s.chosen[k]) s.bank -= price(s, k)
  for (const p of Object.values(s.players)) p.ready = false
}

export function edit(s: World, p: Elf, choice: string | undefined, undo: boolean, quote?: number) {
  if (s.phase !== 'snowflake' || !choice || !Object.hasOwn(designs, choice))
    return 'Select a design on the Snowflake'
  const d = choice as Design
  const blocked = undo ? undoBlock(s, d) : buyBlock(s, d)
  if (blocked) return blocked
  const cost = price(s, d)
  if (undo) {
    removeChoice(s, d)
    s.bank += cost
  } else {
    // Another elf may have bought the last design at the displayed price.
    // A missing quote may only authorize the original list price.
    if ((quote ?? designs[d].price) !== cost) return 'Price changed · check the new total'
    s.designOrder[nextDesign(s)] = d
    s.chosen[d] = p.name
    s.bank -= cost
  }
  for (const q of Object.values(s.players)) q.ready = false
}
export function commit(s: World) {
  // Preserve purchase order, including an undo followed by a fresh purchase.
  // The last paper the crew actually unlocked is the table's new default.
  s.owned.push(...(Object.keys(s.chosen) as Design[]))
  s.chosen = {}
}

export function latestPaper(s: World): Finish {
  return s.owned.findLast((d): d is Finish => Object.hasOwn(papers, d)) ?? 'basic'
}
