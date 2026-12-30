import { dist } from './geometry.ts'
import type { Elf } from './player.ts'
import { live, type World } from './world.ts'

export const totals = [
  'presents',
  'wood',
  'resources',
  'damage',
  'slaps',
  'horseRides',
  'nearDeaths',
  'rescues',
] as const
export type Total = (typeof totals)[number]
export type Stats = Record<Total, number> & { i: number; ride: number }

export function emptyStats(i: number): Stats {
  return {
    i,
    presents: 0,
    wood: 0,
    resources: 0,
    damage: 0,
    slaps: 0,
    ride: 0,
    horseRides: 0,
    nearDeaths: 0,
    rescues: 0,
  }
}

// A seat's ID survives a new day. Its colour slot can later belong to a
// different elf, so keep the original row even after a reservation expires.
export function register(s: World, p: Elf) {
  s.stats[p.id] ??= emptyStats(p.i)
}

export function credit(s: World, id: string, key: Total, amount = 1) {
  if (!live(s) || s.drill || amount <= 0) return
  const row = s.stats[id]
  if (row) row[key] += amount
}

// Observe runner positions on every replica, including a passenger's and
// a possible successor's. Only the coordinator publishes a finished ride.
// Steering, coasting or changing drivers must not write per-frame history.
type Trip = { sled: number; x: number; z: number; pusher: string; metres: number }
export class SledRides {
  private trips = new Map<string, Trip>()
  private round = -1

  sample(s: World, coordinator: boolean, finish = false) {
    if (this.round !== s.round) {
      this.trips.clear()
      this.round = s.round
    }
    for (const [id, trip] of this.trips) {
      const p = s.players[id]
      if (!finish && p?.sled === trip.sled && !p.pushing && p.connected) continue
      const row = s.stats[id]
      if (coordinator && row) row.ride = Math.max(row.ride, Math.round(trip.metres * 10) / 10)
      this.trips.delete(id)
    }
    if (finish) return
    for (const v of s.sleds)
      for (const id of v.riders) {
        const trip = this.trips.get(id)
        if (trip) {
          // Taking the handles snaps the sled into place without riding it.
          if (!v.pusher || trip.pusher === v.pusher) trip.metres += dist(v, trip)
          trip.pusher = v.pusher
          trip.x = v.x
          trip.z = v.z
        } else this.trips.set(id, { sled: v.id, x: v.x, z: v.z, pusher: v.pusher, metres: 0 })
      }
  }
}
