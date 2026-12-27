import type { Swing } from './duel.ts'
import type { Vec } from './geometry.ts'
import type { GearItem, Item } from './items.ts'
import { spawn } from './yard.ts'

export const names = ['Red', 'Blue', 'Green', 'Gold', 'Violet', 'Teal'] as const

export type Elf = Vec & {
  id: string
  i: number
  name: string
  connected: boolean
  ready: boolean
  ack: number
  vx: number
  vz: number
  y: number // height above terrain, including stack / jump
  vy: number
  yaw: number
  face: number
  hand: Item | null
  pack: (GearItem | null)[]
  hp: number
  on: string // id of lower elf, '' if on own feet
  sled: number // id of sled riding/pushing, 0 otherwise
  pushing: boolean
  // Short-lived cues follow player motion and never affect an interaction timer.
  activity?: { at: number; kind: 'deliver' | 'work' | 'blocked' }
  useAt: number
  swingAt: number
  hitAt: number
  knock: { id: number; at: number; from: Vec & { y: number }; to: Vec } | null
  impactAt: number
  aim: number
  melee: Swing | null
  guardAt: number
  guardItem: number
  dodgeAt: number
  dodgeYaw: number
  fireAt: number
  boostAt: number
  chopAt: number
  healAt: number
}

export type Control = Vec & { yaw: number }
export type Input = Control & { round: number; seq: number }
export const keys = [
  'ready',
  'solo',
  'difficulty',
  'buy',
  'undo',
  'e',
  'f',
  'x',
  'jump',
  'snatch',
  'lift',
  'ride',
  'push',
  'equip',
  'click',
  'guard',
  'dodge',
  'unqueue',
  'queue',
  'craft',
  'store',
  'take',
  'cancel',
  'wrap',
] as const
export type Action = {
  key: (typeof keys)[number]
  round: number
  seq: number
  yaw: number
  choice?: string
  price?: number
  qty?: number
  id?: number
}

export function newElf(i: number, id = String(i)): Elf {
  // Center the open bay and keep the gold star clear of the clock.
  const focus = 2.91 + 0.224 * (spawn[i].x - spawn[0].x)
  const yaw = Math.atan2(focus - spawn[i].x, spawn[i].z + 6)
  return {
    ...spawn[i],
    id,
    i,
    name: names[i],
    connected: true,
    ready: false,
    ack: 0,
    vx: 0,
    vz: 0,
    y: 0,
    vy: 0,
    yaw,
    face: yaw,
    hand: null,
    pack: [null, null, null],
    hp: 100,
    on: '',
    sled: 0,
    pushing: false,
    useAt: 0,
    swingAt: 0,
    hitAt: 0,
    knock: null,
    impactAt: 0,
    aim: 0,
    melee: null,
    guardAt: 0,
    guardItem: 0,
    dodgeAt: 0,
    dodgeYaw: 0,
    fireAt: 0,
    boostAt: 0,
    chopAt: 0,
    healAt: 0,
  }
}
