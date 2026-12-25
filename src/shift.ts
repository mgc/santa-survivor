import {
  newElf,
  newWorld,
  target,
  tune,
  walk,
  clamp,
  bearing,
  canSlap,
  clear,
  dist,
  free,
  forward,
  type Action,
  type Input,
  type Elf,
  type World,
} from './yard.ts'
type Pad = Input & { at: number; lastPress: number }
function pad(round: number): Pad {
  return { round, seq: 0, x: 0, z: 0, yaw: 0, at: 0, lastPress: 0 }
}

export function landing(p: Elf, q: Elf, s: World) {
  // Try either side of the impact first, then spiral in from every direction.
  for (const r of [1.14, 0.85, 0.58, 0.32, 0.15]) {
    for (let i = 0; i < 32; i++) {
      const dir = forward(p.aim + 1.67 + i * 2.39996)
      const spot = { x: q.x + dir.x * r, z: q.z + dir.z * r }
      if (free(spot, 0.49) && clear(q, spot) && s.dropped.every((c) => dist(c, spot) > 0.67))
        return spot
    }
  }
  return { x: q.x, z: q.z }
}

export class Shift {
  slapEnabled = tune.slap
  s: World = newWorld()
  pads = new Map<string, Pad>()
  join(id: string) {
    const i = Object.values(this.s.players).some((p) => !p.i) ? 1 : 0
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
    if (this.pads.size === 2 && Object.values(this.s.players).every((x) => x.ready))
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
  startJob() {
    const s = this.s,
      [w, b] = tune.recipe
    if (!s.finish && !s.output && s.stock[0] >= w && s.stock[1] >= b) {
      s.stock[0] -= w
      s.stock[1] -= b
      s.finish = s.now + tune.job
    }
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
  impact(p: Elf, q: Elf) {
    const s = this.s
    p.impactAt = 0
    if (!q || dist(p, q) > tune.slapRange + 0.18 || !clear(p, q)) return
    q.hitAt = s.now
    if (!q.car) return
    s.dropped.push({ ...landing(p, q, s), id: q.car, at: s.now, from: { x: q.x, z: q.z } })
    q.car = 0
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
        this.impact(
          p,
          players.find((o) => o !== p)!,
        )
    for (const k of ['wood', 'berry'] as const) while (s.patches[k][0] <= now) s.patches[k].shift()
    if (s.finish && now >= s.finish) {
      s.finish = 0
      s.output = ++s.total
    }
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
      const other = Object.values(s.players).find((x) => x !== p)
      if (!this.slapEnabled || !other || !canSlap(p, other, now)) return
      p.swingAt = now
      p.aim = bearing(p, other)
      p.face = p.aim
      p.impactAt = now + tune.windup
      return
    }
    if (m.key !== 'e' || now - p.useAt < tune.pickDelay) return
    const q = target(p, s)
    if (!q) return
    if (q.blocked) return q.blocked
    p.useAt = now
    p.aim = bearing(p, q.pos)
    p.face = p.aim
    switch (q.kind) {
      case 'wood':
      case 'berry':
        p.bag.push(q.kind)
        s.patches[q.kind].push(now + tune.replenish)
        break
      case 'mill':
        if (p.bag.length) {
          for (const item of p.bag) s.stock[item === 'wood' ? 0 : 1]++
          p.bag = []
        } else {
          p.car = s.output
          s.output = 0
        }
        this.startJob()
        break
      case 'tree':
        s.parked.push(p.car)
        p.car = 0
        if (s.parked.length === tune.quota) this.end(true)
        break
      case 'car':
        p.car = q.id!
        s.dropped = s.dropped.filter((c) => c.id !== p.car)
        break
    }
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
