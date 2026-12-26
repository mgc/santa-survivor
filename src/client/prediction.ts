import { MathUtils } from 'three'
import { diff, dist } from '../game/geometry.ts'
import { dodging } from '../game/duel.ts'
import { walk } from '../game/movement.ts'
import type { Control, Elf, Input } from '../game/player.ts'
import { tune } from '../game/rules.ts'
import { live, type World } from '../game/world.ts'

function passenger(p: Elf) {
  return !!p.sled && !p.pushing
}
function changedSupport(p: Elf, q: Elf) {
  return p.on !== q.on || p.sled !== q.sled || p.pushing !== q.pushing
}
function smooth(p: Elf, next: Elf, weight: number) {
  if (changedSupport(p, next) || dist(p, next) > 2.1) weight = 1
  Object.assign(p, next, {
    x: MathUtils.lerp(p.x, next.x, weight),
    z: MathUtils.lerp(p.z, next.z, weight),
    y: MathUtils.lerp(p.y, next.y, weight),
    face: p.face + diff(next.face, p.face) * weight,
  })
}

// Display poses never alias mutable authoritative coordinates. Keep exactly
// one remote pose per connected seat, keyed by session rather than slot.
export class Prediction {
  readonly local: Elf
  readonly remotes = new Map<string, Elf>()
  private pending: Input[] = []
  private world?: World
  private now = 0
  private people: Elf[] = []
  constructor(me: Elf) {
    this.local = { ...me }
  }

  sent(input: Input) {
    this.pending.push(input)
    if (this.pending.length > 18) this.pending.shift()
  }

  suspend() {
    // The room forgets the old socket's inputs and starts acknowledgements
    // at zero on rejoin, even if the same workday is still in progress.
    this.pending.length = 0
    this.remotes.clear()
    this.people = []
    this.world = undefined
  }

  reconcile(me: Elf, s: World) {
    const fresh = !this.world || this.world.round !== s.round
    this.world = s
    this.now = s.now
    const others = Object.values(s.players).filter((p) => p.connected && p.id !== me.id)
    for (const id of this.remotes.keys()) if (!s.players[id]?.connected) this.remotes.delete(id)
    for (const other of others)
      if (!this.remotes.has(other.id)) this.remotes.set(other.id, { ...other })
    this.people = [this.local, ...this.remotes.values()]
    this.pending = this.pending.filter((u) => u.seq > me.ack && u.round === s.round)
    const local = this.local
    if (passenger(me) || me.on) {
      // Receive inventory and seating immediately. Move with the carrier
      // at render frequency below, so a fast descent never catches up in jumps.
      smooth(local, me, fresh ? 1 : 0)
      return
    }
    const corrected = { ...me }
    // A dodge has a committed direction. Replaying pending steering packets
    // at its initial speed would teleport the elf ahead on a slow link.
    if (live(s) && !dodging(me, s.now))
      for (const u of this.pending) walk(corrected, u, 1 / tune.hz, others, s)
    const blend = fresh || dist(local, corrected) > 1 || changedSupport(local, me) ? 1 : 0.28
    Object.assign(local, me, {
      x: MathUtils.lerp(local.x, corrected.x, blend),
      z: MathUtils.lerp(local.z, corrected.z, blend),
      vx: corrected.vx,
      vz: corrected.vz,
    })
  }

  advance(control: Control, dt: number) {
    const s = this.world
    if (!s) return this.people
    const local = this.local
    // Keep the dash decelerating between snapshots, even if one arrives late.
    this.now += dt * 1000
    const walking = 1 - Math.exp(-dt * 19)
    const riding = 1 - Math.exp(-dt * 26) // Same rate as the runners in goods.ts.
    if (passenger(local) || local.on) {
      smooth(local, s.players[local.id], passenger(local) ? riding : walking)
    } else if (live(s)) walk(local, control, dt, this.people.slice(1), s, this.now)
    local.yaw = control.yaw
    for (const [id, remote] of this.remotes) {
      const next = s.players[id]
      smooth(remote, next, passenger(next) ? riding : walking)
    }
    // A carried elf shares the rendered base position, including a local
    // carrier's movement between packets. The room supplies the stack height.
    for (const p of this.people) {
      if (!p.on) continue
      let base = p
      for (let depth = 0; base.on && depth < this.people.length; depth++) {
        const below = base.on === local.id ? local : this.remotes.get(base.on)
        if (!below) break
        base = below
      }
      p.x = base.x
      p.z = base.z
      p.y = base.y + (s.players[p.id].y - s.players[base.id].y)
    }
    return this.people
  }
}
