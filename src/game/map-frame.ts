import { splitMix } from '../random.ts'

export type SideGate = 'west' | 'east' | 'south'
export type MapFrame = {
  x: number
  z: number
  left: number
  right: number
  north: number
  south: number
  four: boolean
  closed?: SideGate
}

// The square keeps its own coordinate system. Slide the 144 m snow grid
// around it before fitting any landmark, so a failed layout never rerolls
// the gates or favours easier, more central positions.
export function frameForSeed(seed: number): MapFrame {
  const roll = splitMix(seed ^ 0x7ad7523)
  const four = roll() < 0.5
  const choice = roll()
  const closed = four ? undefined : choice < 1 / 3 ? 'west' : choice < 2 / 3 ? 'east' : 'south'
  // The side fences are 23 m from the middle, leaving at least 30 m
  // of playable ground on either flank. Leave 20–30 m behind an open
  // south gate, with more room for the northern ridge when it is shut.
  const x = Math.floor(roll() * 35) - 17
  const z = closed === 'south' ? -36 + Math.floor(roll() * 17) : -23 + Math.floor(roll() * 11)
  return { x, z, left: x - 70, right: x + 70, north: z - 64, south: z + 70, closed, four }
}
