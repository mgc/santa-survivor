import { MathUtils } from 'three'
import { attached, seatCrew, type Mount } from '../game/cannon-body.ts'
import { diff, dist } from '../game/geometry.ts'
import { dodging } from '../game/duel.ts'
import { driver } from '../game/hauling.ts'
import { seatHorse } from '../game/horse.ts'
import { walk } from '../game/movement.ts'
import { playRecorder, type Control, type Elf, type Input } from '../game/player.ts'
import { tune } from '../game/rules.ts'
import { live, type World } from '../game/world.ts'

const tick = 1 / tune.hz

function changedSupport(p: Elf, q: Elf) {
  return (
    p.on !== q.on ||
    p.sled !== q.sled ||
    p.horse !== q.horse ||
    p.pushing !== q.pushing ||
    p.trap?.until !== q.trap?.until
  )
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

// Keep display poses separate from simulation coordinates. Track one
// remote pose per connected player, keyed by session ID.
export class Prediction {
  readonly local: Elf
  readonly remotes = new Map<string, Elf>()
  private pending: Input[] = []
  private world?: World
  private now = 0
  private runnerLag = 0
  private load?: Mount
  private horse?: Mount
  private people: Elf[] = []
  constructor(me: Elf) {
    this.local = { ...me }
  }

  sent(input: Input) {
    if (this.local.sled || this.local.horse || attached(this.world?.cannon, this.local.id)) return
    this.pending.push(input)
    if (this.pending.length > 18) this.pending.shift()
  }

  suspend() {
    // Never replay pending inputs across a break in the worker snapshots.
    this.pending.length = 0
    this.remotes.clear()
    this.people = []
    this.load = undefined
    this.horse = undefined
    this.world = undefined
  }

  reconcile(me: Elf, s: World) {
    const fresh = !this.world || this.world.round !== s.round
    this.world = s
    if (fresh) this.load = this.horse = undefined
    this.now = s.now
    const others = Object.values(s.players).filter((p) => p.connected && p.id !== me.id)
    for (const id of this.remotes.keys()) if (!s.players[id]?.connected) this.remotes.delete(id)
    for (const other of others)
      if (!this.remotes.has(other.id)) this.remotes.set(other.id, { ...other })
    this.people = [this.local, ...this.remotes.values()]
    this.pending = this.pending.filter((u) => u.seq > me.ack && u.round === s.round)
    const local = this.local
    if (me.sled) {
      // Carry any fraction of the preceding tick across an early packet.
      // A stall can add at most one tick of waiting before the newest step.
      this.runnerLag =
        fresh || changedSupport(local, me) ? tick : Math.min(2 * tick, this.runnerLag + tick)
    }
    if (me.sled || me.horse || me.on || attached(s.cannon, me.id)) {
      // Receive inventory and seating immediately. Move with the carrier
      // at render frequency below, so a fast descent never catches up in jumps.
      smooth(local, me, fresh ? 1 : 0)
      return
    }
    const corrected = { ...me }
    // A dodge has a committed direction. Replaying pending steering packets
    // at its initial speed would teleport the elf ahead on a slow link.
    if ((live(s) || (s.phase === 'waiting' && me.roaming)) && !dodging(me, s.now))
      for (const u of this.pending) {
        playRecorder(corrected, u.recorder, s.now)
        walk(corrected, u, 1 / tune.hz, others, s)
      }
    const blend = fresh || dist(local, corrected) > 1 || changedSupport(local, me) ? 1 : 0.28
    Object.assign(local, me, {
      x: MathUtils.lerp(local.x, corrected.x, blend),
      z: MathUtils.lerp(local.z, corrected.z, blend),
      vx: corrected.vx,
      vz: corrected.vz,
      slip: corrected.slip,
      iceSteps: corrected.iceSteps,
    })
  }

  // A local driver gets a measured displacement and yaw step every tick.
  // Spread that step across display frames before damping the camera and
  // model. Never extrapolate through a wall or replay a remote pose.
  drivingView(s: World): World {
    if (this.world !== s) return s
    if (this.horse && s.horse)
      s = { ...s, horse: { ...s.horse, motion: { ...s.horse.motion, ...this.horse } } }
    if (this.load && s.cannon)
      s = { ...s, cannon: { ...s.cannon, motion: { ...s.cannon.motion, ...this.load } } }
    const id = this.local.sled
    if (!id || !live(s)) return s
    const v = s.sleds.find((q) => q.id === id)
    const back = Math.min(tick, this.runnerLag)
    if (!v || driver(v) !== this.local.id || back <= 0 || !(v.vx || v.vz || v.turnRate)) return s
    const pose = {
      ...v,
      x: v.x - v.vx * back,
      z: v.z - v.vz * back,
      yaw: v.yaw - (v.turnRate ?? 0) * back,
    }
    return { ...s, sleds: s.sleds.map((q) => (q === v ? pose : q)) }
  }

  advance(control: Control, dt: number) {
    const s = this.world
    if (!s) return this.people
    const local = this.local
    // Keep the dash decelerating between snapshots, even if one arrives late.
    this.now += dt * 1000
    this.runnerLag = Math.max(0, this.runnerLag - dt)
    const walking = 1 - Math.exp(-dt * 19)
    const riding = 1 - Math.exp(-dt * 26) // Same rate as the runners in goods.ts.
    if (local.sled || local.horse || local.on || attached(s.cannon, local.id)) {
      smooth(local, s.players[local.id], local.sled ? riding : walking)
    }
    if (live(s) || (s.phase === 'waiting' && local.roaming)) {
      playRecorder(local, control.recorder, this.now)
      walk(local, control, dt, this.people.slice(1), s, this.now)
    }
    local.yaw = control.yaw
    for (const [id, remote] of this.remotes) {
      const next = s.players[id]
      smooth(remote, next, next.sled ? riding : walking)
    }
    // One interpolated frame drives the bed, rope pivots, boots and camera.
    // Never smooth two ends of a rigid load independently on a sharp turn.
    const c = s.cannon
    if (c && Object.keys(c.grips).length) {
      const m = c.motion
      const prev = this.load ?? m
      const f = dist(m, prev) > 2 ? 1 : walking
      this.load = {
        x: MathUtils.lerp(prev.x, m.x, f),
        z: MathUtils.lerp(prev.z, m.z, f),
        yaw: prev.yaw + diff(m.yaw, prev.yaw) * f,
      }
      const view = this.drivingView(s)
      seatCrew({ ...view, players: Object.fromEntries(this.people.map((p) => [p.id, p])) })
    } else this.load = undefined
    if (s.horse) {
      const m = s.horse.motion
      const prev = this.horse ?? m
      const f = dist(m, prev) > 2.1 ? 1 : riding
      this.horse = {
        x: MathUtils.lerp(prev.x, m.x, f),
        z: MathUtils.lerp(prev.z, m.z, f),
        yaw: prev.yaw + diff(m.yaw, prev.yaw) * f,
      }
      if (s.horse.riders.length)
        seatHorse({
          ...this.drivingView(s),
          players: Object.fromEntries(this.people.map((p) => [p.id, p])),
        })
    } else this.horse = undefined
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
