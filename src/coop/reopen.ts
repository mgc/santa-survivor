import type { CampaignDays } from '../game/campaign.ts'
import type { Difficulty } from '../game/difficulty.ts'
import { spawn } from '../game/yard.ts'
import type { GameDoc } from './state.ts'

// Check-ins and seat reservations use wall time, independent of the game clock.
export const checkInMs = 5_000
export const reservationSeconds = 30
export const reservationMs = reservationSeconds * 1000
const oldRoomMs = 5 * 60_000
const electionMs = 2_000

export type RoomCheck = {
  mode: 'lobby' | 'resume' | 'full' | 'joining' | 'checking'
  provisionalMap?: boolean
  day: number
  days: CampaignDays
  difficulty: Difficulty
  seconds: number
}

export function heldUntil(doc: GameDoc | undefined, id: string) {
  const end = doc?.reservedUntil?.[id]
  if (end && Number.isFinite(end) && end > 0) return end
}

// A quick reload can resume its connected seat directly. A restored tab
// the next day can still have an obsolete "connected" seat in the save.
export function checkRoom(doc: GameDoc, id: string, now: number) {
  const { players, trial, phase } = doc.world
  const stale = doc.activeAt !== undefined && now - doc.activeAt >= reservationMs + checkInMs
  if (trial || (players[id]?.connected && !stale)) return
  const roster = Object.values(players)
  // A returning elf already has a place. When all seats are taken a
  // visitor needs one of the existing reservations to expire first.
  const seatAt =
    players[id] || roster.length < spawn.length
      ? 0
      : Math.min(
          ...roster.map((p) => (p.connected ? Infinity : (heldUntil(doc, p.id) ?? Infinity))),
        )
  return new Reopen(now, phase === 'waiting', doc.activeAt, seatAt)
}

export class Reopen {
  private lastPoll: number
  private listenMs: number
  private quietUntil: number
  readonly protectedUntil: number
  private seatAt?: number
  private candidate = ''
  private electedAt = 0

  constructor(now: number, waiting: boolean, activeAt?: number, seatAt = 0) {
    this.lastPoll = now
    // Allow for a disconnect just before the next check-in. Without a usable
    // timestamp we can't establish that this is a recent, resumable game.
    const dated = activeAt !== undefined && activeAt > 0 && activeAt <= now
    const last = dated ? activeAt : now
    this.listenMs = now - last > oldRoomMs ? electionMs : checkInMs
    this.quietUntil = now + this.listenMs
    this.protectedUntil = waiting ? 0 : last + reservationMs + checkInMs
    if (dated) this.seatAt = seatAt
  }

  // A visitor can keep the campaign running while its seats are protected.
  // Only a deserted lobby or an expired campaign may be replaced.
  get mode(): RoomCheck['mode'] {
    if (Math.max(this.lastPoll, this.quietUntil) >= this.protectedUntil) return 'lobby'
    if (this.seatAt === undefined) return 'checking'
    return this.lastPoll >= this.seatAt ? 'resume' : 'full'
  }

  // The caller permanently cancels this attempt on a seated peer, motion,
  // document change or lost connection. A sleeping tab hasn't been listening.
  poll(now: number, id: string, visitors: Set<string>, deferElection = false) {
    if (now - this.lastPoll >= electionMs) this.quietUntil = now + this.listenMs
    this.lastPoll = now
    // Simultaneous arrivals must agree on one writer. Give a changing set of
    // candidates time to settle before any of them replaces the roster.
    let first = ''
    for (const key of visitors) if (!first || key < first) first = key
    if (deferElection || this.candidate !== first) {
      this.candidate = first
      this.electedAt = now
    }
    const available = Math.min(this.seatAt ?? Infinity, this.protectedUntil)
    const remaining = Math.max(available, this.quietUntil, this.electedAt + electionMs) - now
    if (remaining > 0) return Math.ceil(remaining / 1000)
    return first === id ? 0 : 1
  }
}
