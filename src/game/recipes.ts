import type { Product, Stock } from './items.ts'

export type Recipe = {
  readonly inputs: Readonly<Partial<Stock>>
  readonly duration: number
  readonly output: Product
}

export const roadster: Recipe = {
  inputs: { wood: 2, berry: 1 },
  duration: 12_000,
  output: 'car',
}
