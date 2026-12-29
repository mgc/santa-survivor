import { bearing, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'
import { tune } from './game/rules.ts'
import { spawn } from './game/yard.ts'

// A player leaves the lineup independently of their ready vote. Keep
// untouched seats facing the original lens when a friend runs past.
export function lobbyPortrait(people: Elf[], eye: Vec) {
  const [me, ...guests] = people
  guests.sort((a, b) => a.i - b.i)
  return [me, ...guests].map((p) => {
    if (p.roaming) return { ...p }
    const at = spawn[p.i]
    const face = bearing(at, eye)
    return { ...p, ...at, face, aim: face }
  })
}

// A short swing can already be halfway over when its first pose arrives.
// Give each viewer the windup from the frame they see it. Use the attacker's
// checked contact for the flinch and sound, without predicting damage.
export class LobbySlaps {
  private times = new Map<string, { id: string; source: number; shown: number }>()

  private firstFrame(p: Elf, event: string, source: number, now: number) {
    const key = event + p.i
    const last = this.times.get(key)
    // Keep the reaction even if the attacker leaves before HP arrives.
    // A new occupant of the same seat starts with a clean slate.
    if (last?.id === p.id && last.source >= source) return now - last.shown < 500 ? last.shown : 0
    if (!source || now - source > 500) return 0
    this.times.set(key, { id: p.id, source, shown: now })
    return now
  }

  // These are portrait copies. The worker and the health display keep
  // their authoritative timestamps and HP.
  update(actors: Elf[], now: number) {
    for (const p of actors) {
      const hit = p.activity
      if (hit?.kind !== 'slap') continue
      const friend = actors.find((q) => q.id === hit.victim)
      if (friend?.hp) friend.hitAt = Math.max(friend.hitAt, hit.at)
    }
    for (const p of actors) {
      const hit = p.activity
      p.hitAt = this.firstFrame(p, 'hit', p.hitAt, now)
      if (!p.swingAt) continue
      // Put the mitten at full reach on the same frame as the recoil,
      // including when a delayed swing and its contact arrive together.
      if (hit?.kind === 'slap' && hit.at >= p.swingAt) {
        const contact = this.firstFrame(p, 'contact', hit.at, now)
        p.swingAt = contact ? contact - tune.lobbySlapWindup : 0
      } else {
        p.swingAt = this.firstFrame(p, 'swing', p.swingAt, now)
        if (p.impactAt && p.swingAt) p.swingAt = Math.max(p.swingAt, now - tune.lobbySlapWindup)
      }
    }
  }
}

// Ease the center and distance together, even when a second guest joins
// halfway through the move. Integrate both stages for a consistent path at
// different frame rates.
class Glide {
  value = 0
  private guide?: number

  update(goal: number, step: number, decay: number) {
    if (this.guide === undefined || !decay) this.guide = this.value = goal
    const offset = this.guide - goal
    this.value = goal + (this.value - goal + step * offset) * decay
    this.guide = goal + offset * decay
    if (Math.abs(goal - this.value) + Math.abs(goal - this.guide) < 0.0001)
      this.guide = this.value = goal
  }
}

export class LobbyFrame {
  x = new Glide()
  z = new Glide()
  pull = new Glide()

  update(people: Elf[], dt: number, immediate: boolean) {
    // A held or vacated seat can leave a gap. Frame the occupied span
    // instead of counting bodies or closing up the line.
    let left = Infinity,
      right = -Infinity,
      front = -Infinity
    for (const p of people) {
      const { x, z } = spawn[p.i]
      left = Math.min(left, x)
      right = Math.max(right, x)
      front = Math.max(front, z)
    }
    const width = right - left
    const step = dt * 4.5
    const decay = immediate ? 0 : Math.exp(-step)
    this.x.update((left + right) / 2, step, decay)
    this.z.update(front, step, decay)
    this.pull.update(width * (0.25 + 0.046 * width), step, decay)
  }
}
