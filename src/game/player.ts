import type { Vec } from './geometry.ts'
import type { Ingredient, Toy } from './items.ts'
import { spawn } from './yard.ts'

export type Elf = Vec & {
  i: number
  vx: number
  vz: number
  yaw: number
  face: number
  bag: Ingredient[]
  toy: Toy | null
  ready: boolean
  ack: number
  useAt: number
  swingAt: number
  hitAt: number
  impactAt: number
  aim: number
}

export type Control = Vec & { yaw: number }
export type Input = Control & { round: number; seq: number }
export type Action = { key: 'e' | 'f' | 'again'; round: number; seq: number; yaw: number }
export function newElf(i: number): Elf {
  return {
    ...spawn[i],
    i,
    vx: 0,
    vz: 0,
    yaw: 0,
    face: 0,
    bag: [],
    toy: null,
    ready: false,
    ack: 0,
    useAt: 0,
    swingAt: 0,
    hitAt: 0,
    impactAt: 0,
    aim: 0,
  }
}
