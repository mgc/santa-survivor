import { clamp } from './geometry.ts'
import { use } from './interaction.ts'
import { ingredientIds } from './items.ts'
import { finishJob } from './machine.ts'
import { walk } from './movement.ts'
import { newElf, type Action, type Input } from './player.ts'
import { tune } from './rules.ts'
import { impact, swing } from './slap.ts'
import { newWorld, type World } from './world.ts'
import { spawn, stationIds, stations } from './yard.ts'

type Pad = Input & { at: number; lastPress: number }
function pad(round: number): Pad {
  return { round, seq: 0, x: 0, z: 0, yaw: 0, at: 0, lastPress: 0 }
}

export class Shift {
  slapEnabled = tune.slap
  s: World = newWorld()
  pads = new Map<string, Pad>()
  join(id: string) {
    const players = Object.values(this.s.players)
    const i = spawn.findIndex((_, slot) => !players.some((p) => p.i === slot))
    if (i < 0 || this.pads.has(id)) throw new Error('No free elf slot')
    this.s.players[id] = newElf(i)
    this.pads.set(id, pad(this.s.round))
  }
  leave(id: string, now: number) {
    this.pads.delete(id)
    delete this.s.players[id]
    this.reset(now, false)
  }
  ready(id: string, now: number) {
    const p = this.s.players[id]
    if (!p || p.ready) return
    p.ready = true
    if (this.pads.size === spawn.length && Object.values(this.s.players).every((x) => x.ready))
      this.reset(now, true)
  }
  reset(now: number, start: boolean) {
    const old = this.s
    const s = (this.s = newWorld(old.round + 1))
    for (const [id, p] of Object.entries(old.players)) {
      s.players[id] = { ...newElf(p.i), ready: p.ready }
      this.pads.set(id, pad(s.round))
    }
    s.now = now
    if (start) {
      s.phase = 'working'
      s.deadline = now + tune.duration
    }
  }
  accept(id: string, m: Input | Action) {
    return (
      m &&
      this.pads.has(id) &&
      m.round === this.s.round &&
      Number.isSafeInteger(m.seq) &&
      m.seq > 0 &&
      Number.isFinite(m.yaw) &&
      Math.abs(m.yaw) <= Math.PI + 0.01
    )
  }
  input(id: string, m: Input, now: number) {
    if (!this.accept(id, m) || !Number.isFinite(m.x) || !Number.isFinite(m.z)) return
    const u = this.pads.get(id)!
    if (m.seq <= u.seq) return
    u.at = now
    u.seq = m.seq
    u.yaw = m.yaw
    u.x = clamp(m.x, -1, 1)
    u.z = clamp(m.z, -1, 1)
  }

  end(won: boolean) {
    const s = this.s
    s.phase = won ? 'won' : 'lost'
    s.ended = won ? s.now : s.deadline
    for (const p of Object.values(s.players)) {
      p.vx = p.vz = 0
      p.impactAt = 0
    }
  }

  advance(now: number) {
    const s = this.s
    s.now = now
    if (s.phase !== 'working') return
    if (now >= s.deadline) {
      this.end(false)
      return
    }
    const players = Object.values(s.players)
    for (const p of players)
      if (p.impactAt && now >= p.impactAt)
        impact(
          p,
          players.find((o) => o !== p),
          s,
        )
    for (const item of ingredientIds) {
      const replenishing = s.patches[item]
      while (replenishing[0] <= now) replenishing.shift()
    }
    for (const id of stationIds) finishJob(s.machines[id], stations[id].recipe, s)
  }
  press(id: string, m: Action, now: number) {
    if (!this.accept(id, m)) return
    const u = this.pads.get(id)!
    if (m.seq <= u.lastPress) return
    u.lastPress = m.seq
    this.advance(now)
    const s = this.s,
      p = s.players[id]
    if (m.key === 'again') {
      if (s.phase === 'lost' || s.phase === 'won') this.reset(now, true)
      return
    }
    if (s.phase !== 'working' || p.impactAt) return
    p.yaw = m.yaw
    if (m.key === 'f') {
      if (this.slapEnabled)
        swing(
          p,
          Object.values(s.players).find((x) => x !== p),
          now,
        )
      return
    }
    if (m.key !== 'e') return
    const reason = use(p, s)
    if (s.parked.length === tune.quota) this.end(true)
    return reason
  }
  step(now: number) {
    this.advance(now)
    const s = this.s
    for (const [id, u] of this.pads) {
      const p = s.players[id]
      p.ack = u.seq
      if (s.phase !== 'working') continue
      if (now - u.at > tune.inputTimeout) {
        u.x = 0
        u.z = 0
      }
      walk(
        p,
        u,
        1 / tune.hz,
        Object.values(s.players).find((o) => o !== p),
      )
    }
  }
}
