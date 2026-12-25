import type { Vec } from './geometry.ts'
import type { Ingredient, Toy } from './items.ts'
import { newMachine, type Machine } from './machine.ts'
import type { Elf } from './player.ts'
import type { Station } from './yard.ts'

export type Drop = Vec & { toy: Toy; at: number; from: Vec }
export type Phase = 'waiting' | 'working' | 'won' | 'lost'

// Plain snapshot data. Each room and replay gets its own mutable state.
export type World = {
  players: Record<string, Elf>
  round: number
  phase: Phase
  now: number
  deadline: number
  ended: number
  patches: Record<Ingredient, number[]>
  machines: Record<Station, Machine>
  total: number
  parked: Toy[]
  dropped: Drop[]
}

export function newWorld(round = 0): World {
  return {
    round,
    players: {},
    phase: 'waiting',
    now: 0,
    deadline: 0,
    ended: 0,
    patches: { wood: [], berry: [] },
    machines: { mill: newMachine() },
    total: 0,
    parked: [],
    dropped: [],
  }
}
