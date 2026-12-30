import type { Difficulty } from './game/difficulty.ts'

// Wire format shared by the page and the D1 collector. Every field is allowlisted.
export const problems = {
  boot: 'Yard failed to load',
  webgl: 'WebGL unavailable',
  context: 'Graphics context lost',
  invite: 'Invalid invite',
  full: 'Room full',
  join: 'Room unavailable',
  disconnect: 'Connection lost',
  session: 'Session ended unexpectedly',
  script: 'Script error',
  promise: 'Unhandled rejection',
}

export type Problem = keyof typeof problems
export type Result = 'open' | 'vacation' | 'freedom' | 'defeat' | 'restart' | 'won' | 'lost'
export type Play = {
  type: 'play'
  player: string
  game: string
  days: 0 | 5 | 12
  level: Difficulty | 'practice'
  startCrew: number
  crew: number
  day: number
  night: number
  gift: boolean
  siege: boolean
  result: Result
  again: boolean
  trouble: boolean
}
export type Milestone =
  | Play
  | { type: 'visit'; stage: 0 | 1 | 2 }
  | { type: 'error'; code: Problem; stage: 'loading' | 'lobby' | 'game' | 'result' }

export type Packet = {
  v: 1
  visit: string
  build: string
  events: Milestone[]
}

export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
