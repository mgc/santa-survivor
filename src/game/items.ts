// Ingredient stacks share bag slots. Each finished toy occupies both hands
// and keeps its identity as it passes from machine to elf, snow and fir.
export const ingredients = {
  wood: { singular: 'wood', plural: 'wood' },
  berry: { singular: 'berry', plural: 'berries' },
} as const
export type Ingredient = keyof typeof ingredients
export const ingredientIds = Object.keys(ingredients) as Ingredient[]
export type Stock = Record<Ingredient, number>

export const products = {
  car: { name: 'car', order: 'Red cars' },
} as const
export type Product = keyof typeof products
export type Toy = { readonly id: number; readonly kind: Product }
