// Only a *new admission* can reopen a deserted room. Absence from the saved
// roster says nothing about liveness. Listen for longer than the presence TTL
// even for a lobby that looks years old, and respect the reconnect reservation
// throughout a campaign. Check-ins are wall time, independent of the game clock.
export const checkInMs = 5_000
export const reservationMs = 60_000
const listenMs = 7_000

export class Reopen {
  private lastPoll: number
  private quietUntil: number
  private protectedUntil: number
  private candidate = ''
  private electedAt = 0

  constructor(now: number, waiting: boolean, activeAt?: number) {
    this.lastPoll = now
    this.quietUntil = now + listenMs
    // Unknown or future timestamps (old builds, clock skew) earn a full grace
    // period. Allow for the time between the last check-in and a disconnect.
    const last = activeAt && Number.isFinite(activeAt) ? Math.min(now, activeAt) : now
    this.protectedUntil = waiting ? 0 : last + reservationMs + checkInMs
  }

  // The caller permanently cancels this attempt on a seated peer, motion,
  // document change or lost connection. A sleeping tab hasn't been listening.
  poll(now: number, id: string, visitors: Set<string>) {
    if (now - this.lastPoll > 2_000) this.quietUntil = now + listenMs
    this.lastPoll = now
    // Simultaneous arrivals must agree on one writer. Give a changing set of
    // candidates time to settle before any of them replaces the roster.
    let first = id
    for (const key of visitors) if (key < first) first = key
    if (this.candidate !== first) {
      this.candidate = first
      this.electedAt = now
    }
    const remaining = Math.max(this.protectedUntil, this.quietUntil, this.electedAt + 2_000) - now
    if (remaining > 0) return Math.ceil(remaining / 1000)
    return first === id ? 0 : 1
  }
}
