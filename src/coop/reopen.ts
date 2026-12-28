// Only a *new admission* can reopen a deserted room. Absence from the saved
// roster says nothing about liveness. Check-ins are wall time, independent of
// the game clock. Even an old room needs time for presence and an election.
export const checkInMs = 5_000
export const reservationSeconds = 30
export const reservationMs = reservationSeconds * 1000
const oldRoomMs = 5 * 60_000
const electionMs = 2_000

export class Reopen {
  private lastPoll: number
  private listenMs: number
  private quietUntil: number
  private protectedUntil: number
  private candidate = ''
  private electedAt = 0

  constructor(now: number, waiting: boolean, activeAt?: number) {
    this.lastPoll = now
    // Unknown or future timestamps (old builds, clock skew) earn a full grace
    // period. Allow for the time between the last check-in and a disconnect.
    const last =
      activeAt && activeAt > 0 && Number.isFinite(activeAt) ? Math.min(now, activeAt) : now
    this.listenMs = now - last > oldRoomMs ? electionMs : checkInMs
    this.quietUntil = now + this.listenMs
    this.protectedUntil = waiting ? 0 : last + reservationMs + checkInMs
  }

  // The caller permanently cancels this attempt on a seated peer, motion,
  // document change or lost connection. A sleeping tab hasn't been listening.
  poll(now: number, id: string, visitors: Set<string>, deferElection = false) {
    if (now - this.lastPoll >= electionMs) this.quietUntil = now + this.listenMs
    this.lastPoll = now
    // Simultaneous arrivals must agree on one writer. Give a changing set of
    // candidates time to settle before any of them replaces the roster.
    let first = id
    for (const key of visitors) if (key < first) first = key
    if (deferElection || this.candidate !== first) {
      this.candidate = first
      this.electedAt = now
    }
    const remaining =
      Math.max(this.protectedUntil, this.quietUntil, this.electedAt + electionMs) - now
    if (remaining > 0) return Math.ceil(remaining / 1000)
    return first === id ? 0 : 1
  }
}
