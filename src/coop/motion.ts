import type { Elf, Control } from '../game/player.ts'
import type { Enemy, World } from '../game/world.ts'
import type { Shift } from '../game/shift.ts'
import { tune } from '../game/rules.ts'

const cm = (v: number) => Math.round(v * 100) / 100
function pose(p: Elf, steer?: Control) {
  const {
    x,
    y,
    z,
    vx,
    vy,
    vz,
    yaw,
    face,
    aim,
    melee,
    guardAt,
    guardItem,
    dodgeAt,
    dodgeYaw,
    fireAt,
    swingAt,
    impactAt,
    useAt,
    chopAt,
    boostAt,
  } = p
  return {
    x: cm(x),
    y: cm(y),
    z: cm(z),
    vx: cm(vx),
    vy: cm(vy),
    vz: cm(vz),
    yaw,
    face,
    aim,
    melee,
    guardAt,
    guardItem,
    dodgeAt,
    dodgeYaw,
    fireAt,
    swingAt,
    impactAt,
    useAt,
    chopAt,
    boostAt,
    steer: p.sled && steer ? [steer.x, steer.z] : undefined,
  }
}
function enemyPose({ hp, maxHp, kind, ...e }: Enemy) {
  return { ...e, x: cm(e.x), z: cm(e.z) }
}
type Hit = Pick<
  Enemy,
  | 'id'
  | 'hitAt'
  | 'mitten'
  | 'stunUntil'
  | 'resistedUntil'
  | 'recoil'
  | 'readyAt'
  | 'opening'
  | 'attackAt'
> & { dx: number; dz: number }
export type Motion = {
  type: 'motion'
  id: string
  round: number
  tick: number
  time?: number
  pose?: ReturnType<typeof pose>
  enemies?: ReturnType<typeof enemyPose>[]
  sleds?: { id: number; x: number; z: number; vx: number; vz: number; yaw: number }[]
  hits?: Hit[]
  flashes?: World['flashes']
  spills?: World['blood']
  falls?: World['corpses']
  health?: Record<string, number>
}
export function beforeStep(s: World) {
  return {
    flash: s.flashes.at(-1),
    spill: s.blood.at(-1),
    round: s.round,
    enemies: s.enemies.map(({ id, x, z, hp }) => ({ id, x, z, hp })),
    bodies: s.corpses.at(-1),
  }
}
export class MotionStream {
  private sent = new Map<string, string>()
  private last = new Map<string, number>()
  // A pose can race the Automerge change that introduces its entity.
  private early = new Map<number, ReturnType<typeof enemyPose>>()
  hydrate(s: World) {
    for (const enemy of s.enemies) {
      const value = this.early.get(enemy.id)
      if (value) Object.assign(enemy, value)
      this.early.delete(enemy.id)
    }
  }
  private tick = 0
  private nextFull = 0
  refresh() {
    this.nextFull = 0
  }
  forget(id: string) {
    this.last.delete(id)
  }
  frame(game: Shift, id: string, before: ReturnType<typeof beforeStep>): Motion | undefined {
    const s = game.s,
      p = s.players[id]
    if (!p?.connected) return
    const full = s.now >= this.nextFull || s.round !== before.round
    if (full) {
      this.sent.clear()
      this.nextFull = s.now + 1500
    }
    const changed = (key: string, v: unknown) => {
      const encoded = JSON.stringify(v)
      if (this.sent.get(key) === encoded) return false
      this.sent.set(key, encoded)
      return true
    }
    const m: Partial<Motion> = {}
    const me = pose(p, game.pads.get(id))
    if (changed('me', me)) m.pose = me
    if (game.coordinator) {
      if (full) {
        m.time = s.now
        m.health = Object.fromEntries(Object.values(s.players).map((q) => [q.id, q.hp]))
      }
      for (const e of s.enemies) {
        const v = enemyPose(e)
        if (changed('e' + e.id, v)) (m.enemies ??= []).push(v)
      }
      for (const { id, x, z, vx, vz, yaw } of s.sleds) {
        const v = { id, x, z, vx, vz, yaw }
        if (changed('s' + id, v)) (m.sleds ??= []).push(v)
      }
    } else {
      // Forward the impulse once to the AI owner. Damage itself is reliable
      // and additive in the document, independent of ephemeral delivery.
      for (const old of before.enemies) {
        const e = s.enemies.find((q) => q.id === old.id)
        if (!e || e.hp >= old.hp) continue
        const { id, hitAt, mitten, stunUntil, resistedUntil, recoil, readyAt, opening, attackAt } =
          e
        ;(m.hits ??= []).push({
          id,
          dx: e.x - old.x,
          dz: e.z - old.z,
          hitAt,
          mitten,
          stunUntil,
          resistedUntil,
          recoil,
          readyAt,
          opening,
          attackAt,
        })
      }
    }
    const flashes = s.flashes.slice(before.flash ? s.flashes.indexOf(before.flash) + 1 : 0)
    const spills = s.blood.slice(before.spill ? s.blood.indexOf(before.spill) + 1 : 0)
    if (flashes.length) m.flashes = flashes
    if (spills.length) m.spills = spills
    if (s.corpses.length && before.bodies !== s.corpses.at(-1))
      m.falls = s.corpses.slice(before.bodies ? s.corpses.indexOf(before.bodies) + 1 : 0)
    if (!Object.keys(m).length) return
    return { type: 'motion', id, round: s.round, tick: ++this.tick, ...m }
  }
  receive(game: Shift, m: Motion, leader: string) {
    const s = game.s,
      p = s.players[m.id]
    if (!p?.connected || m.round !== s.round || m.tick <= (this.last.get(m.id) ?? 0)) return
    this.last.set(m.id, m.tick)
    if (m.pose) {
      const { steer, ...v } = m.pose
      Object.assign(p, v)
      const pad = game.pads.get(m.id)
      if (pad && steer) {
        pad.x = steer[0]
        pad.z = steer[1]
      }
    }
    if (m.id === leader) {
      for (const e of m.enemies ?? []) {
        const target = s.enemies.find((q) => q.id === e.id)
        if (target) Object.assign(target, e)
        else if (this.early.size < 64) this.early.set(e.id, e)
      }
      for (const v of m.sleds ?? []) {
        const sled = s.sleds.find((q) => q.id === v.id)
        if (sled) Object.assign(sled, v)
      }
      for (const [id, hp] of Object.entries(m.health ?? {})) {
        const q = s.players[id]
        if (q?.hp && hp > q.hp) q.hp = hp
      }
    } else if (game.coordinator) {
      for (const { dx, dz, ...hit } of m.hits ?? []) {
        const e = s.enemies.find((q) => q.id === hit.id)
        if (e) Object.assign(e, hit, { x: e.x + dx, z: e.z + dz })
      }
    }
    if (m.flashes) s.flashes = s.flashes.concat(m.flashes).slice(-tune.maxFlashes)
    if (m.spills) s.blood = s.blood.concat(m.spills).slice(-tune.maxSpills)
    if (m.falls)
      for (const body of m.falls)
        if (!s.corpses.some((b) => b.id === body.id))
          s.corpses = s.corpses.concat(body).slice(-tune.maxCorpses)
  }
}
