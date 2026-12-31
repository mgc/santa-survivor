import { gearNames, papers, products, type Finish, type Footwear, type Gear } from './items.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'
import { rulesFor } from './tuning.ts'
import { tune } from './rules.ts'

// The Dream tree and the tuning chart show the same branches in the same order.
export const designFamilies = ['Wrapping', 'Toys', 'Tools', 'Weapons', 'Defenses', 'Mobility'] as const
export type Family = (typeof designFamilies)[number]
export type Design =
  | Finish
  | 'ribbon'
  | Gear
  | 'millinery'
  | 'bigPresent'
  | 'barrel'
  | 'wooden'
  | 'mechanical'
  | 'electronic'
  | 'swiftMill'
  | 'bigChute'
  | 'walk'
  | Footwear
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
  k: Gear | Footwear,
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
  fancy: paper('fancy', 4, 'Earn +1 for each gift delivered in Fancy Paper.', 'basic'),
  ribbon: {
    family: 'Wrapping',
    name: 'Ribbon Bows',
    price: 5,
    effect:
      'Add a bow station to the table. Tie a bow on a wrapped gift for +1, even on Fancy Paper.',
    requires: ['basic'],
    station: 'wrap',
  },
  bag: paper('bag', 3, 'Finish a parcel in under one second. No quality bonus.', 'basic'),
  bigPresent: {
    family: 'Wrapping',
    name: 'Big Present',
    price: 6,
    effect: 'Pack 4 loose toys. Carry it under the tree with a friend for 3× their value.',
    requires: ['basic'],
    station: 'bench',
  },
  wooden: toy('Wooden Toys', 0, 'Make cars, trains and pine birds.'),
  mechanical: toy(
    'Mechanical Toys',
    3,
    'Make robots with wood and ore.',
    'wooden',
    'pickaxe',
  ),
  electronic: toy(
    'Electronic Toys',
    4,
    `Make consoles and ${products.walkieTalkie.order}.`,
    'mechanical',
  ),
  swiftMill: toy('Swift Mill', 16, 'Shorten new production cycles by 25%.', 'wooden'),
  bigChute: toy('Long Chute', 12, 'Hold six toys at the mill instead of three.', 'swiftMill'),
  axe: bench('Tools', 'axe', 0, 'Chop oaks for logs and smaller trees for sticks. Pick up with E.'),
  pickaxe: bench(
    'Tools',
    'pickaxe',
    2,
    'Mine one piece of ore per swing at Split Crown. Pick it up with E.',
    'axe',
  ),
  saw: bench(
    'Tools',
    'saw',
    3,
    'Lift with a friend. Alternate A/D together to cut redwoods or speed up wooden toys.',
    'axe',
  ),
  scissors: bench(
    'Tools',
    'scissors',
    4,
    'Click or press C to snip folds faster at the wrapping table.',
    'pickaxe',
  ),
  wand: bench(
    'Tools',
    'wand',
    6,
    'Stand by the mill. Tap or hold left mouse or C to make any toy 30% faster.',
    'pickaxe',
  ),
  cane: bench('Weapons', 'cane', 1, 'Quick melee hits and strong knockback.'),
  boneKnife: bench(
    'Weapons',
    'boneKnife',
    2,
    'Carve a bone into a knife. Same quick hits and knockback as the sharpened candy cane.',
    'cane',
  ),
  sword: bench(
    'Weapons',
    'sword',
    12,
    'Cleave a group of nearby attackers.',
    'boneKnife',
    'pickaxe',
  ),
  bow: bench(
    'Weapons',
    'bow',
    10,
    'Hold to draw. Release at the gold ring for full power.',
    'cane',
  ),
  shotgun: bench('Weapons', 'shotgun', 24, 'A powerful short-range spread.', 'bow', 'pickaxe'),
  grenade: bench(
    'Weapons',
    'grenade',
    9,
    'Throw once. Blasts hurt friends too.',
    'cane',
    'pickaxe',
  ),
  barricade: bench('Defenses', 'barricade', 1, 'Block a lane until attackers break through.'),
  recorder: bench(
    'Defenses',
    'recorder',
    2,
    'Hold left mouse or C to lure nearby enemies.',
    'barricade',
  ),
  armor: bench(
    'Defenses',
    'armor',
    4,
    `Pick up with E to wear. Take ${tune.armorReduction * 100}% less damage from enemies.`,
    'barricade',
  ),
  trap: bench(
    'Defenses',
    'trap',
    4,
    'Pin elves for 10 s or until rescued. Stun foes. Resets after 12 s.',
    'barricade',
  ),
  barrel: {
    family: 'Defenses',
    name: 'Explosive Barrel',
    price: 24,
    effect: `E sets it down. Hit it to light the ${tune.barrelFuse / 1000} s fuse. Blasts ore and foes.`,
    requires: ['trap', 'pickaxe'],
    station: 'bench',
  },
  turret: bench(
    'Defenses',
    'turret',
    26,
    'Shoot enemies in a forward arc. Aim before placing.',
    'armor',
    'pickaxe',
  ),
  fountain: bench(
    'Defenses',
    'fountain',
    4,
    'CHOCOLATE RAIN · Drink for full health. One drink per fountain every ' +
      tune.fountainReset / 1000 +
      's.',
    'recorder',
  ),
  walk: {
    family: 'Mobility',
    name: 'Nimbleness',
    price: 4,
    effect: 'All elves move ' + tune.walkGain * 100 + '% faster.',
    requires: [],
  },
  sled: bench(
    'Mobility',
    'sled',
    2,
    'Haul 16 items and two riders. Faster in fresh snow. Hitch to a tame horse with E.',
    'walk',
  ),
  shoes: bench(
    'Mobility',
    'shoes',
    4,
    `Pick up with E. +${tune.snowGain * 100}% speed on snow. Float over drifts, grip solid ice and halve the risk of breaking thin ice.`,
    'walk',
  ),
  skis: bench(
    'Mobility',
    'skis',
    6,
    `Pick up with E. +${tune.snowGain * 100}% speed on snow. Glide over drifts and downhill. Pull back to brake. Halve the risk of breaking thin ice. Hard crashes cost ${tune.maxHealth * tune.crashDamage} HP.`,
    'walk',
  ),
  millinery: {
    family: 'Mobility',
    name: 'Millinery',
    price: 4,
    effect: `Make a wolfskin hat from a wolf head to double your health. A fancy crow hat made from a crow body lets you jump for pinecones on middle branches.`,
    requires: ['skis'],
    station: 'bench',
  },
}
export const designIds = Object.keys(designs) as Design[]
export function hasBench(s: World) {
  return s.owned.some((id) => designs[id]?.station === 'bench')
}
export function known(s: World, d: Design) {
  return s.owned.includes(d) || Object.hasOwn(s.chosen, d)
}
export function upgradePrice(d: Design, percent: number, crew = 2) {
  // A shared pattern, then three sticks per wearer. Use the dawn roster
  // so reconnecting or joining during the vote cannot change the quote.
  const size = d !== 'shoes' ? 0 : crew === 1 ? -1 : crew >= 5 ? 1 : 0
  const base = designs[d].price + size
  return base ? Math.max(1, Math.round((base * percent) / 100)) : 0
}

export function priceFor(s: World, d: Design) {
  // A late price change can affect new purchases, never the refund for
  // a design already chosen. Legacy votes always paid the base price.
  if (s.chosen[d]) return s.chosenPrices[d] ?? designs[d].price
  return upgradePrice(d, rulesFor(s).upgradeCostPercent, s.dayCrew)
}

export function treeCost(percent = 100, crew = 2) {
  return designIds.reduce((sum, id) => sum + upgradePrice(id, percent, crew), 0)
}
export function buyBlock(s: World, d: Design) {
  if (s.owned.includes(d)) return 'Already owned'
  if (s.chosen[d]) return 'Chosen tonight by ' + s.chosen[d]
  const missing = designs[d].requires.filter((k) => !known(s, k))
  if (missing.length) return 'Requires ' + missing.map((k) => designs[k].name).join(' + ')
  const n = priceFor(s, d) - s.bank
  return n > 0 ? 'Need ' + n + ' more point' + (n === 1 ? '' : 's') : undefined
}
export function undoBlock(s: World, d: Design) {
  if (!s.chosen[d]) return 'Only tonight’s choices can be undone'
  const children = designIds.filter((k) => s.chosen[k] && designs[k].requires.includes(d))
  return children.length
    ? 'Undo ' + children.map((k) => designs[k].name).join(' and ') + ' first'
    : undefined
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
    delete s.chosen[invalid]
    delete s.chosenPrices[invalid]
    invalid = orphan()
  }
  // Either peer's balance may have won the merge. Use the bank at the
  // bell and subtract the remaining purchases.
  s.bank = s.tally.bank
  for (const k of designIds) if (s.chosen[k]) s.bank -= priceFor(s, k)
}

export function edit(s: World, p: Elf, choice: string | undefined, undo: boolean, quote?: number) {
  if (s.phase !== 'snowflake' || !choice || !Object.hasOwn(designs, choice))
    return 'Select a design on the Snowflake'
  const d = choice as Design
  const blocked = undo ? undoBlock(s, d) : buyBlock(s, d)
  if (blocked) return blocked
  const cost = priceFor(s, d)
  if (undo) {
    delete s.chosen[d]
    delete s.chosenPrices[d]
    s.bank += cost
  } else {
    if (quote !== undefined && quote !== cost) return 'Price changed · check the new total'
    s.chosen[d] = p.name
    s.chosenPrices[d] = cost
    s.bank -= cost
  }
}
export function commit(s: World) {
  // Preserve purchase order, including an undo followed by a fresh purchase.
  // The last paper the crew actually unlocked is the table's new default.
  s.owned.push(...(Object.keys(s.chosen) as Design[]))
  s.chosen = {}
  s.chosenPrices = {}
}

export function latestPaper(s: World): Finish {
  return s.owned.findLast((d): d is Finish => Object.hasOwn(papers, d)) ?? 'basic'
}
