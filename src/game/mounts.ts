import type { World } from './world.ts'

// Preserve the original horse and hitch keys in existing rooms. The
// optional horse has an independent pair of seats and its own tow line.
export const horseSlots = ['horse', 'secondHorse'] as const
export type HorseSlot = (typeof horseSlots)[number]

export function riderSlot(s: World, id: string): HorseSlot {
  return s.secondHorse?.riders.includes(id) ? 'secondHorse' : 'horse'
}

export function unnamedHorse(s: World, id: string) {
  return horseSlots.find((slot) => s[slot]?.tamer === id && !s[slot]?.name)
}
