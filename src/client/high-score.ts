import { victory, type World } from '../game/world.ts'

const key = 'santa-survivor:high-score'
const lastWin = key + ':last-win'

function valid(value: unknown): value is number {
  return Number.isSafeInteger(value) && Number(value) >= 0
}

// Capture the old record once, before raising this browser's best. A reload
// of the same victory should still tell the crew which record it broke.
export class HighScore {
  private round = -1
  private best = 0

  finish(s: World, room: string, id: string) {
    if (!victory(s) || !s.stats[id] || this.round === s.round) return
    this.round = s.round
    try {
      const stored = Number(localStorage.getItem(key))
      if (valid(stored)) this.best = Math.max(this.best, stored)
    } catch {
      // A blocked storage area still permits a personal best in this tab.
    }
    const win = JSON.stringify([room, id, s.round, s.started])
    let score = this.best
    try {
      const last = JSON.parse(sessionStorage.getItem(lastWin) ?? 'null')
      if (last?.win === win && valid(last.score)) score = last.score
      else sessionStorage.setItem(lastWin, JSON.stringify({ win, score }))
    } catch {
      // Without session storage, the in-memory round still prevents repeats.
    }
    if (s.score > this.best) {
      this.best = s.score
      try {
        localStorage.setItem(key, String(this.best))
      } catch {
        // Saving is optional. Share the previous best even if the write failed.
      }
    }
    return { round: s.round, score }
  }
}
