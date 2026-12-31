// Only serializable data crosses the room boundary. A toy is never converted to
// a stock number, even after wrapping. Its serial stays on the tag for life.
export const ingredients = {
  wood: { singular: 'wood', plural: 'wood' },
  berry: { singular: 'berry', plural: 'berries' },
  stick: { singular: 'stick', plural: 'sticks' },
  stone: { singular: 'stone', plural: 'stones' },
  cone: { singular: 'pinecone', plural: 'pinecones' },
  ice: { singular: 'icicle', plural: 'icicles' },
  ore: { singular: 'ore', plural: 'ore' },
  wisp: { singular: 'wisp', plural: 'wisps' },
} as const
export type Ingredient = keyof typeof ingredients
export const ingredientIds = Object.keys(ingredients) as Ingredient[]
export type Stock = Record<Ingredient, number>

export function emptyStock(): Stock {
  return { wood: 0, berry: 0, stick: 0, stone: 0, cone: 0, ice: 0, ore: 0, wisp: 0 }
}
// Standalone item labels use title case. Counts and prose use the common noun.
export function ingredientName(k: Ingredient) {
  const name = ingredients[k].singular
  return name[0].toUpperCase() + name.slice(1)
}
export function quantity(k: Ingredient, n: number) {
  return n + ' ' + ingredients[k][n === 1 ? 'singular' : 'plural']
}
export function stockText(cost: Readonly<Partial<Stock>>) {
  return ingredientIds.flatMap((k) => (cost[k] ? [quantity(k, cost[k]!)] : [])).join(' + ')
}

function product(name: string, short = name, deliveryBonus = 0) {
  return { name, short, order: short + 's', deliveryBonus } as const
}
export const products = {
  car: product('Wooden Car', 'Car'),
  train: product('Train'),
  bird: product('Pine Bird', 'Bird'),
  robot: product('Mechanical Robot', 'Robot', 1),
  console: product('Game Console', 'Console', 2),
  walkieTalkie: product('Walkie Talkie', undefined, 2),
} as const
export type Product = keyof typeof products
export const productIds = Object.keys(products) as Product[]
export const papers = {
  basic: 'Basic Paper',
  fancy: 'Fancy Paper',
  bag: 'Gift Bag',
} as const
export type Finish = keyof typeof papers
export const tools = ['axe', 'pickaxe', 'saw', 'scissors', 'wand'] as const
export const craftedWeapons = ['cane', 'boneKnife', 'sword', 'bow', 'shotgun', 'grenade'] as const
export const weapons = [...craftedWeapons, 'snowball'] as const
export const defenses = ['barricade', 'trap', 'turret', 'fountain'] as const
export const gearIds = [...tools, ...craftedWeapons, ...defenses, 'recorder', 'armor', 'sled'] as const
export type Tool = (typeof tools)[number]
export type Weapon = (typeof weapons)[number]
export type DefenseKind = (typeof defenses)[number]
export type Gear = (typeof gearIds)[number]
export const foods = ['popsicle', 'iceCream', 'hotdog', 'bearrito', 'handJam', 'cocktail'] as const
export type Food = (typeof foods)[number]
export function isFood(kind?: string): kind is Food {
  return foods.some((k) => k === kind)
}
export type KitchenSupply = 'snowball' | 'meat' | 'bearMeat'
export const benchMaterials = ['bone', 'wolfHead', 'crowBody'] as const
export type BenchMaterial = (typeof benchMaterials)[number]
export const craftedHats = ['wolfHat', 'crowHat'] as const
export type Hat = (typeof craftedHats)[number] | 'bearCrown'
export function isHat(kind: string): kind is Hat {
  return kind === 'wolfHat' || kind === 'crowHat' || kind === 'bearCrown'
}
export const footwear = ['shoes', 'skis'] as const
export type Footwear = (typeof footwear)[number]
export function isFootwear(kind: string): kind is Footwear {
  return kind === 'shoes' || kind === 'skis'
}
export type Wearable = Hat | Footwear | 'armor'
export function isWearable(kind: string): kind is Wearable {
  return isHat(kind) || isFootwear(kind) || kind === 'armor'
}
export function isBenchMaterial(kind?: string): kind is BenchMaterial {
  return benchMaterials.some((k) => kind === k)
}
export function materialText(kind: BenchMaterial, qty: number) {
  const noun =
    kind === 'crowBody' && qty !== 1
      ? 'crow bodies'
      : gearNames[kind].toLowerCase() + (qty === 1 ? '' : 's')
  return qty + ' ' + noun
}
// Keep these pickups visible and reachable among other nearby interactions.
export const priorityDrops = [
  ...footwear,
  'armor',
  'meat',
  'bearMeat',
  ...benchMaterials,
  ...craftedHats,
  'bearCrown',
] as const
export function isPriorityDrop(item: Item) {
  return priorityDrops.some((kind) => item.kind === kind)
}
export function supplyQuantity(k: KitchenSupply, n: number) {
  const unit = k === 'snowball' ? 'snowball' : 'block'
  return (
    n +
    ' ' +
    unit +
    (n === 1 ? '' : 's') +
    (k === 'snowball' ? '' : ' of ' + gearNames[k].toLowerCase())
  )
}

export const gearNames: Record<Gear | KitchenSupply | Food | BenchMaterial | Hat | Footwear, string> = {
  recorder: 'Recorder',
  armor: 'Wooden Armor',
  axe: 'Axe',
  pickaxe: 'Pickaxe',
  saw: 'Two-Handled Saw',
  scissors: 'Scissors',
  wand: 'Magic Wand',
  cane: 'Sharpened Candy Cane',
  boneKnife: 'Bone Knife',
  bone: 'Bone',
  wolfHead: 'Wolf Head',
  crowBody: 'Crow Body',
  wolfHat: 'Wolfskin Hat',
  crowHat: 'Fancy Crow Hat',
  bearCrown: 'Bear Crown',
  shoes: 'Snowshoes',
  skis: 'Cross-Country Skis',
  sword: 'Sword',
  bow: 'Bow',
  shotgun: 'Shotgun',
  grenade: 'Grenade',
  snowball: 'Snowball',
  popsicle: 'Berry Popsicle',
  iceCream: 'Ice Cream Cone',
  hotdog: 'Hotdog',
  bearrito: 'Bearrito',
  handJam: 'Hand Jam',
  cocktail: 'Wisp Cocktail',
  meat: 'Wolf Meat',
  bearMeat: 'Bear Meat',
  barricade: 'Barricade',
  trap: 'Trap',
  turret: 'Turret',
  fountain: 'Chocolate Fountain',
  sled: 'Sled',
}
// Old rooms can still contain green ribbon parcels. New bows decorate
// the original paper, so a parcel keeps its colour and its paper bonus.
export type Toy = { id: number; kind: Product; wrap?: Finish | 'ribbon'; bow?: true }
type UnwrappedRadio = Toy & { kind: 'walkieTalkie'; wrap?: undefined }
// Moving a defense never repairs it or gives a turret a free shot.
export type GearItem = {
  id: number
  kind: keyof typeof gearNames
  defenseHP?: number
  trapHP?: number // Recovered traps from older rooms.
  turretFiredAt?: number
}
export type BeltItem = GearItem | UnwrappedRadio
export type Bundle = { id: number; kind: 'bundle'; items: Ingredient[] }
// The hand holds a reference to the live barrel. Its position and fuse
// stay in the room's list of barrels throughout the carry.
export type Item = Bundle | Toy | GearItem | { kind: 'barrel'; id: number }

export function isToy(item?: Item | null): item is Toy {
  return !!item && Object.hasOwn(products, item.kind)
}
export function isUnwrappedRadio(item?: Item | null): item is UnwrappedRadio {
  return item?.kind === 'walkieTalkie' && !item.wrap
}
export function isGear(item?: Item | null): item is GearItem {
  return !!item && Object.hasOwn(gearNames, item.kind)
}
export function isDefense(item?: Item | null): item is GearItem & { kind: DefenseKind } {
  return !!item && defenses.some((k) => k === item.kind)
}
export function isPlaceable(item?: Item | null) {
  return item?.kind === 'sled' || item?.kind === 'barrel' || isDefense(item)
}
export function isHandheldGear(item?: Item | null): item is GearItem {
  return isGear(item) && !isWearable(item.kind) && !isPlaceable(item)
}
// A radio keeps its toy tag and upright model even when it can go on the belt.
export function canStow(item?: Item | null): item is BeltItem {
  return isHandheldGear(item) || isUnwrappedRadio(item)
}
export function hasBow(t: Toy) {
  return t.bow === true || t.wrap === 'ribbon'
}
export function qualityBonus(t: Toy) {
  return Number(t.wrap === 'fancy') + Number(hasBow(t))
}
export function fancy(t: Toy) {
  return qualityBonus(t) > 0
}
export function itemName(item: Item) {
  if (item.kind === 'barrel') return 'Barrel'
  if (isToy(item)) {
    const name = products[item.kind].name
    if (!item.wrap) return name
    if (item.wrap === 'ribbon') return name + ' · Ribbon'
    return name + ' · ' + papers[item.wrap] + (item.bow ? ' + bow' : '')
  }
  if (isGear(item)) return gearNames[item.kind]
  const stock = emptyStock()
  for (const k of item.items) stock[k]++
  return stockText(stock)
}
