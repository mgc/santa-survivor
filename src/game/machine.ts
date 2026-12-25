import { ingredientIds, type Ingredient, type Stock, type Toy } from './items.ts'
import type { Recipe } from './recipes.ts'

export type Machine = {
  stock: Stock
  finish: number
  output: Toy | null
}

export function newMachine(): Machine {
  return { stock: { wood: 0, berry: 0 }, finish: 0, output: null }
}

export function shortage(machine: Machine, recipe: Recipe, item: Ingredient) {
  return Math.max(0, (recipe.inputs[item] ?? 0) - machine.stock[item])
}

// Only a stock change or clearing the output can make an idle machine runnable.
function start(machine: Machine, recipe: Recipe, now: number) {
  if (machine.finish || machine.output) return
  if (ingredientIds.some((item) => shortage(machine, recipe, item))) return
  for (const item of ingredientIds) machine.stock[item] -= recipe.inputs[item] ?? 0
  machine.finish = now + recipe.duration
}

export function unload(machine: Machine, recipe: Recipe, bag: Ingredient[], now: number) {
  for (const item of bag) machine.stock[item]++
  bag.length = 0
  start(machine, recipe, now)
}

export function takeOutput(machine: Machine, recipe: Recipe, now: number) {
  const toy = machine.output
  if (toy) {
    machine.output = null
    start(machine, recipe, now)
  }
  return toy
}

// A shift owns the serial counter, so identities are unique across machines.
export function finishJob(machine: Machine, recipe: Recipe, shift: { now: number; total: number }) {
  if (!machine.finish || shift.now < machine.finish) return
  machine.finish = 0
  machine.output = { kind: recipe.output, id: ++shift.total }
}
