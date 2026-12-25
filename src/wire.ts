import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'

// A single, reliable, ordered socket. A patch names only changed top-level
// fields. Player deltas keep movement independent of inventory and job volume.
// Seat changes, phase changes, reconnects and slow readers get a new baseline.
export type Patch = Partial<Omit<World, 'players'>> & { poses?: Record<string, Partial<Elf>> }
export function receive(world: World, { poses, ...fields }: Patch): World {
  const players = { ...world.players }
  if (poses)
    for (const [id, changes] of Object.entries(poses)) {
      if (players[id]) players[id] = { ...players[id], ...changes }
    }
  return { ...world, ...fields, players }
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
      if (key !== 'players' && diff(key, value)) Object.assign(frame, { [key]: value })
    }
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
