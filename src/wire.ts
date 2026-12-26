import type { Elf } from './game/player.ts'
import { tune } from './game/rules.ts'
import type { Spill, World } from './game/world.ts'

// A single, reliable, ordered socket. A patch names only changed top-level
// fields. Player deltas keep movement independent of inventory and job volume.
// Seat changes, phase changes, reconnects and slow readers get a new baseline.
export type Patch = Partial<Omit<World, 'players' | 'blood'>> & {
  poses?: Record<string, Partial<Elf>>
  spills?: Spill[]
}
export function receive(world: World, { poses, spills, ...fields }: Patch): World {
  const players = { ...world.players }
  if (poses)
    for (const [id, changes] of Object.entries(poses)) {
      if (players[id]) players[id] = { ...players[id], ...changes }
    }
  const blood = spills ? world.blood.concat(spills).slice(-tune.maxSpills) : world.blood
  return { ...world, ...fields, players, blood }
}

type Version = string | number | boolean | null | undefined
function version(value: unknown): Version {
  return value && typeof value === 'object' ? JSON.stringify(value) : (value as Version)
}
export class Frames {
  private versions = new Map<string, Version>()
  private lastFull = -Infinity
  private previousRound = -1
  private roster = ''
  private lastSpill = 0
  next(s: World): Patch | null {
    const ids = Object.keys(s.players)
    const roster = ids.join('/')
    const full =
      s.round !== this.previousRound || s.now - this.lastFull >= 4000 || roster !== this.roster
    if (full) {
      this.versions.clear()
      this.lastFull = s.now
      this.roster = roster
      this.previousRound = s.round
    }
    const diff = (key: string, val: unknown) => {
      const v = version(val)
      if (this.versions.get(key) === v) return false
      this.versions.set(key, v)
      return true
    }
    const frame: Patch = {}
    for (const [key, value] of Object.entries(s)) {
      if (key !== 'players' && key !== 'blood' && diff(key, value))
        Object.assign(frame, { [key]: value })
    }
    // On this ordered stream, just append the new records. Phase changes
    // always send a baseline, including the fresh field at dawn.
    const newest = s.blood.at(-1)?.[0] ?? 0
    if (!full && newest !== this.lastSpill)
      frame.spills = s.blood.filter(([id]) => id > this.lastSpill)
    this.lastSpill = newest
    for (const id of ids) {
      for (const [key, val] of Object.entries(s.players[id])) {
        if (!diff(id + '.' + key, val)) continue
        const poses = (frame.poses ??= {})
        Object.assign((poses[id] ??= {}), { [key]: val })
      }
    }
    return full ? null : frame
  }
}
