import {
  craftedHats,
  footwear,
  gearIds,
  materialText,
  stockText,
  type BenchMaterial,
  type Food,
  type KitchenSupply,
  type Product,
  type Stock,
  type Tool,
} from './items.ts'
import type { Design } from './designs.ts'

export type Cost = Readonly<Partial<Stock>>
export type Recipe = { inputs: Cost; duration: number; tool: Tool; requires: Design }
export const recipes: Record<Product, Recipe> = {
  car: { inputs: { wood: 2 }, duration: 11_000, tool: 'saw', requires: 'wooden' },
  train: { inputs: { wood: 2, berry: 1 }, duration: 12_000, tool: 'saw', requires: 'wooden' },
  bird: { inputs: { stick: 2, cone: 1 }, duration: 12_000, tool: 'saw', requires: 'wooden' },
  robot: {
    inputs: { wood: 1, ore: 1 },
    duration: 15_000,
    tool: 'wand',
    requires: 'mechanical',
  },
  console: { inputs: { ore: 2, wisp: 1 }, duration: 7_000, tool: 'wand', requires: 'electronic' },
  walkieTalkie: {
    inputs: { ore: 4, stick: 4, wisp: 1 },
    duration: 7_000,
    tool: 'wand',
    requires: 'electronic',
  },
}
// Snowballs and meat have their own serial numbers and live on the shelf.
export type FoodRecipe = { cost: Cost; extra?: KitchenSupply }
export const meals: Record<Food, FoodRecipe> = {
  popsicle: { cost: { berry: 1, ice: 1 } },
  iceCream: { cost: { cone: 1, berry: 4 }, extra: 'snowball' },
  hotdog: { cost: {}, extra: 'meat' },
  bearrito: { cost: { berry: 1 }, extra: 'bearMeat' },
  handJam: { cost: { wisp: 1, berry: 1 } },
  cocktail: { cost: { berry: 2, wisp: 4, ice: 2 } },
}
// Raw wood uses the same batch and supply rules as equipment, but is
// always available and stays a material rather than a belt item.
export const benchIds = [...gearIds, ...footwear, ...craftedHats, 'barrel', 'bigPresent', 'wood'] as const
export type BenchItem = (typeof benchIds)[number]
// Each hunting material has its own serial on the shelf, like a cut of meat.
export const crafts: Record<BenchItem, Cost & { extra?: BenchMaterial }> = {
  wood: { stick: 4 },
  bigPresent: { stick: 8 },
  axe: { stick: 2, stone: 1 },
  pickaxe: { stick: 1, stone: 2 },
  saw: { wood: 1, stone: 2 },
  scissors: { stick: 1, ore: 1 },
  wand: { stick: 1, ore: 1, wisp: 1 },
  sled: { wood: 3, stick: 1 },
  shoes: { stick: 3 },
  skis: { wood: 2, stick: 2 },
  barricade: { wood: 1, stick: 1 },
  recorder: { stick: 4 },
  armor: { stick: 8 },
  trap: { stick: 2, stone: 1 },
  turret: { wood: 2, ore: 2 },
  fountain: { stick: 8, cone: 4, ice: 4 },
  barrel: { ore: 2, stick: 8 },
  cane: { stick: 1, berry: 1 },
  boneKnife: { extra: 'bone' },
  wolfHat: { extra: 'wolfHead' },
  crowHat: { extra: 'crowBody' },
  sword: { wood: 1, ore: 1 },
  bow: { stick: 2, wood: 1 },
  shotgun: { wood: 2, ore: 3 },
  grenade: { ice: 1, ore: 1 },
}

export function benchDesign(kind: BenchItem): Design | undefined {
  if (kind === 'wood') return
  return kind === 'wolfHat' || kind === 'crowHat' ? 'millinery' : kind
}

export function benchCost(kind: BenchItem) {
  const cost = crafts[kind]
  return cost.extra ? materialText(cost.extra, 1) : stockText(cost)
}
