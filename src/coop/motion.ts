import { driver, seatRiders } from '../game/hauling.ts'
import { carried, isSaw, seatLoad, type LoadMotion } from '../game/cannon-body.ts'
import { seatHorse, type HorseMotion } from '../game/horse.ts'
import { horseSlots, riderSlot, type HorseSlot } from '../game/mounts.ts'
import { hitchedSled } from '../game/tow.ts'
import { icePose } from '../game/ice.ts'
import { trapped, type Elf } from '../game/player.ts'
import { healthScale, recordFall, type Enemy, type Sled, type World } from '../game/world.ts'
import type { Shift } from '../game/shift.ts'
import { tune } from '../game/rules.ts'

const refreshMs = 1500
const cm = (v: number) => Math.round(v * 100) / 100
function runner({ id, x, z, vx, vz, yaw, turnRate, gliding }: Sled) {
  return { id, x, z, vx, vz, yaw, turnRate, gliding }
}
type Runner = ReturnType<typeof runner>
type HorsePose = { revision: number; motion: HorseMotion; sled?: Runner }

// Stay within the existing pose1 layout. The original saddle retains its
// numeric revision, even when both mounts have the same checkpoint number.
function saddle(s: World, p: Elf) {
  if (!p.horse) return
  const slot = riderSlot(s, p.id)
  const revision = s[slot]?.revision
  return slot === 'horse' ? revision : slot + ':' + revision
}

function pose(p: Elf, s: World, sled?: Sled) {
  const now = s.now
  const load = carried(s, p.id)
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
    drawing,
    angle,
    shotPower,
    fireAt,
    swingAt,
    impactAt,
    useAt,
    useCue,
    chopAt,
    boostAt,
  } = p
  return {
    // A reloaded tab can reuse a roaming seat. Explicitly return that elf
    // to the lineup on peers that still have its previous pose.
    ...(s.phase === 'waiting' && { roaming: !!p.roaming }),
    // Every peer derives the passengers from the same runner transform.
    ...((p.sled && !p.pushing) || p.horse || load
      ? {}
      : {
          x: cm(x),
          y: cm(y),
          z: cm(z),
          vx: cm(vx),
          vy: cm(vy),
          vz: cm(vz),
          face,
        }),
    knockId: p.knock?.id,
    support: load?.revision,
    present: load && 'toys' in load ? load.id : undefined,
    saw: load && isSaw(load) ? load.id : undefined,
    saddle: saddle(s, p),
    iceAt: icePose(s, p)?.at,
    trapUntil: p.trap?.until,
    revive: p.revive,
    slip: p.slip ?? undefined,
    iceSteps: p.iceSteps && !load ? cm(p.iceSteps) : undefined,
    yaw,
    aim,
    melee,
    guardAt,
    guardItem,
    dodgeAt,
    dodgeYaw,
    drawing,
    playingRecorder: p.playingRecorder,
    angle,
    shotPower,
    fireAt,
    swingAt,
    impactAt,
    useAt,
    useCue,
    chopAt,
    boostAt,
    ...(p.activity && now - p.activity.at < 2_000 ? { activity: p.activity } : {}),
    driving: sled ? runner(sled) : undefined,
  }
}
function enemyPose({ hp, maxHp, kind, raider, slide, ...e }: Enemy) {
  return { ...e, x: cm(e.x), z: cm(e.z), slide: slide && { vx: cm(slide.vx), vz: cm(slide.vz) } }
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
  skiGlide?: true
  pull?: { present?: number; saw?: number; revision: number; x: number; z: number; sent?: number }
  load?: { revision: number; motion: LoadMotion }
  presents?: { id: number; revision: number; motion: LoadMotion }[]
  saws?: { id: number; revision: number; motion: LoadMotion }[]
  reins?: { revision: number; x: number; z: number; yaw: number; slot?: 'secondHorse' }
  horse?: HorsePose
  secondHorse?: HorsePose
  enemies?: ReturnType<typeof enemyPose>[]
  sleds?: Runner[]
  hits?: Hit[]
  flashes?: World['flashes']
  spills?: World['blood']
  falls?: World['corpses']
  health?: Record<string, number>
}
// Harvestable bodies live in the document. Track only cosmetic falls here
// so removing a carcass cannot cause old guard deaths to be sent again.
function lastFall(s: World) {
  return s.drill ? s.corpses.at(-1) : s.corpses.findLast((b) => b.kind === 'minion')
}

export function beforeStep(s: World) {
  return {
    flash: s.flashes.at(-1),
    spill: s.blood.at(-1),
    round: s.round,
    enemies: s.enemies.map(({ id, x, z, hp }) => ({ id, x, z, hp })),
    bodies: lastFall(s),
  }
}

function receiveHorse(s: World, slot: HorseSlot, pose: HorsePose) {
  s[slot]!.motion = pose.motion
  seatHorse(s, slot)
  if (!pose.sled) return
  const v = hitchedSled(s, slot)
  if (v?.id !== pose.sled.id) return
  Object.assign(v, pose.sled)
  seatRiders(s, v)
}

export class MotionStream {
  private sent = new Map<string, string>()
  private last = new Map<string, number>()
  // A pose can race the Automerge change that introduces its entity.
  private early = new Map<number, ReturnType<typeof enemyPose>>()
  private earlyDrivers = new Map<string, { round: number; expires: number; pose: Runner }>()
  private earlyLoads = new Map<number, { round: number; load: NonNullable<Motion['load']> }>()
  private nextPull = 0
  private nextReins = 0
  private earlyHorses = new Map<HorseSlot, { round: number; leader: string; horse: HorsePose }>()
  private drive(s: World, id: string, pose: Runner) {
    const sled = s.sleds.find((v) => v.id === pose.id)
    // Discard the last packet from the handles even if a rider has
    // stayed aboard and will take over again after unhitching.
    if (sled?.hitched) return true
    if (!sled || driver(sled) !== id) return false
    Object.assign(sled, pose)
    seatRiders(s, sled)
    return true
  }
  hydrate(s: World, leader?: string) {
    for (const [slot, early] of this.earlyHorses) {
      const current = s[slot]
      if (early.round === s.round && (!leader || leader === early.leader)) {
        if (!current || early.horse.revision > current.revision) continue
        if (early.horse.revision === current.revision) receiveHorse(s, slot, early.horse)
      }
      this.earlyHorses.delete(slot)
    }
    for (const [id, { round, load }] of this.earlyLoads) {
      const c = id ? (s.saws[id] ?? s.presents[id]) : s.cannon
      if (round !== s.round || (c && load.revision <= c.revision)) {
        if (round === s.round && load.revision === c?.revision) {
          c.motion = load.motion
          seatLoad(s, c)
        }
        this.earlyLoads.delete(id)
      }
    }
    for (const [id, { round, expires, pose }] of this.earlyDrivers) {
      if (
        round !== s.round ||
        expires <= s.now ||
        !s.players[id]?.connected ||
        this.drive(s, id, pose)
      )
        this.earlyDrivers.delete(id)
    }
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
    this.earlyDrivers.delete(id)
  }
  frame(game: Shift, id: string, before: ReturnType<typeof beforeStep>): Motion | undefined {
    const s = game.s,
      p = s.players[id]
    if (!p?.connected) return
    const full = s.now >= this.nextFull || s.round !== before.round
    if (full) {
      this.sent.clear()
      this.nextFull = s.now + refreshMs
    }
    const changed = (key: string, v: unknown) => {
      const encoded = JSON.stringify(v)
      if (this.sent.get(key) === encoded) return false
      this.sent.set(key, encoded)
      return true
    }
    const m: Partial<Motion> = {}
    const me = pose(p, s, p.sled ? s.sleds.find((v) => driver(v) === id) : undefined)
    if (changed('me', me)) {
      m.pose = me
      // Keep the fixed pose1 wire layout and ordinary walking packets unchanged.
      if (p.skiGlide) m.skiGlide = true
    }
    for (const slot of horseSlots) {
      const h = s[slot]
      if (!h) continue
      if (game.coordinator) {
        const sled = hitchedSled(s, slot)
        const horse = { revision: h.revision, motion: h.motion, sled: sled && runner(sled) }
        if (changed(slot, horse)) m[slot] = horse
      } else if (h.riders[0] === id) {
        const { x, z, yaw } = game.pads.get(id)!
        const reins = { revision: h.revision, x, z, yaw, ...(slot === 'secondHorse' && { slot }) }
        if (changed('reins', reins) || s.now >= this.nextReins) {
          m.reins = reins
          this.nextReins = s.now + 90
        }
      }
    }
    const c = s.cannon
    const rig = carried(s, id)
    if (rig && !game.coordinator) {
      const pad = game.pads.get(id)!
      const pull = {
        revision: rig.revision,
        ...('toys' in rig && { present: rig.id }),
        ...(isSaw(rig) && { saw: rig.id }),
        x: pad.x,
        z: pad.z,
      }
      // Refresh held controls before the input timeout, including a lost stop.
      if (changed('pull', pull) || s.now >= this.nextPull) {
        m.pull = pull
        this.nextPull = s.now + 110
      }
    }
    if (game.coordinator) {
      if (c && Object.keys(c.grips).length) {
        const load = { revision: c.revision, motion: c.motion }
        if (changed('load', load)) m.load = load
      }
      for (const group of ['presents', 'saws'] as const)
        for (const key in s[group]) {
          const { id, revision, grips, motion } = s[group][key]
          if (!Object.keys(grips).length) continue
          const load = { id, revision, motion }
          if (changed(group + key, load)) (m[group] ??= []).push(load)
        }
      if (full) {
        m.time = s.now
        // Only live shifts regenerate health. An older pose should never
        // heal damage already received through the lobby document.
        // Send base-health units. A pose can cross a hat change in the document.
        if (s.phase !== 'waiting')
          m.health = Object.fromEntries(
            Object.values(s.players).map((q) => [q.id, q.hp / healthScale(s, q)]),
          )
      }
      for (const e of s.enemies) {
        const v = enemyPose(e)
        if (changed('e' + e.id, v)) (m.enemies ??= []).push(v)
      }
      // Only unoccupied sleds coast on the coordinator. Publish again on
      // release even if they return to their old position.
      for (const v of s.sleds) {
        const key = 's' + v.id
        if (v.hitched || driver(v)) this.sent.delete(key)
        else {
          const value = runner(v)
          if (changed(key, value)) (m.sleds ??= []).push(value)
        }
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
    const latest = lastFall(s)
    if (latest && before.bodies !== latest) {
      const falls = s.corpses
        .slice(before.bodies ? s.corpses.indexOf(before.bodies) + 1 : 0)
        .filter((b) => s.drill || b.kind === 'minion')
      if (falls.length) m.falls = falls
    }
    if (!Object.keys(m).length) return
    return { type: 'motion', id, round: s.round, tick: ++this.tick, ...m }
  }
  receive(game: Shift, m: Motion, leader: string) {
    const s = game.s,
      p = s.players[m.id]
    if (!p?.connected || m.round !== s.round || m.tick <= (this.last.get(m.id) ?? 0)) return
    this.last.set(m.id, m.tick)
    if (m.id === leader) {
      for (const slot of horseSlots) {
        const horse = m[slot]
        if (!horse) continue
        const current = s[slot]
        if (!current || horse.revision > current.revision)
          this.earlyHorses.set(slot, { round: s.round, leader, horse })
        else if (horse.revision === current.revision) {
          this.earlyHorses.delete(slot)
          receiveHorse(s, slot, horse)
        }
      }
    }
    const h = m.reins?.slot === 'secondHorse' ? s.secondHorse : s.horse
    if (game.coordinator && h && m.reins?.revision === h.revision && h.riders[0] === m.id) {
      const pad = game.pads.get(m.id)
      const { x, z, yaw } = m.reins
      if (pad && [x, z, yaw].every(Number.isFinite) && Math.hypot(x, z) <= 1.415)
        Object.assign(pad, { x, z, yaw, at: s.now })
    }
    if (m.id === leader) {
      const receiveLoad = (id: number, load: NonNullable<Motion['load']>) => {
        const c = id ? (s.saws[id] ?? s.presents[id]) : s.cannon
        if (c && load.revision === c.revision) {
          c.motion = load.motion
          seatLoad(s, c)
          this.earlyLoads.delete(id)
        } else if (!c || load.revision > c.revision)
          this.earlyLoads.set(id, { round: s.round, load })
      }
      if (m.load) receiveLoad(0, m.load)
      for (const saw of m.saws ?? []) receiveLoad(saw.id, saw)
      for (const box of m.presents ?? []) if (s.presents[box.id]) receiveLoad(box.id, box)
    }
    const rig = carried(s, m.id)
    const boxId = rig && 'toys' in rig ? rig.id : undefined
    const sawId = rig && isSaw(rig) ? rig.id : undefined
    if (
      game.coordinator &&
      rig &&
      m.pull?.revision === rig.revision &&
      m.pull.present === boxId &&
      m.pull.saw === sawId
    ) {
      const pad = game.pads.get(m.id)
      const { x, z } = m.pull
      if (pad && [x, z].every(Number.isFinite)) Object.assign(pad, { x, z, at: s.now })
    }
    if (
      m.pose &&
      !p.sleepRound &&
      m.pose.support === rig?.revision &&
      m.pose.present === boxId &&
      m.pose.saw === sawId &&
      m.pose.saddle === saddle(s, p) &&
      m.pose.knockId === p.knock?.id &&
      m.pose.trapUntil === p.trap?.until &&
      m.pose.iceAt === icePose(s, p)?.at
    ) {
      const {
        driving,
        knockId,
        trapUntil,
        iceAt,
        slip,
        iceSteps,
        support,
        present,
        saw,
        saddle,
        ...v
      } = m.pose
      Object.assign(p, v)
      // A pose can arrive after the reliable knockout, lift or boarding.
      // An ordinary walking pose also clears the last slip on this peer.
      const walking = p.hp && !p.on && !p.sled && !p.horse && !trapped(p, s.now)
      p.slip = walking && slip ? slip : null
      p.skiGlide = !!walking && !!m.skiGlide
      if (support === undefined) p.iceSteps = walking && iceSteps ? iceSteps : 0
      // If boarding is still in flight, keep only that player's latest
      // transform and never carry it past the next full pose refresh.
      this.earlyDrivers.delete(m.id)
      if (driving && !this.drive(s, m.id, driving))
        this.earlyDrivers.set(m.id, { round: m.round, expires: s.now + refreshMs, pose: driving })
    }
    if (m.id === leader) {
      for (const e of m.enemies ?? []) {
        const target = s.enemies.find((q) => q.id === e.id)
        if (target) Object.assign(target, e)
        else if (this.early.size < 64) this.early.set(e.id, e)
      }
      for (const v of m.sleds ?? []) {
        const sled = s.sleds.find((q) => q.id === v.id)
        if (sled && !sled.hitched && !driver(sled)) Object.assign(sled, v)
      }
      for (const [id, hp] of Object.entries(m.health ?? {})) {
        const q = s.players[id]
        if (!q?.hp) continue
        q.hp = Math.max(q.hp, Math.min(tune.maxHealth, hp) * healthScale(s, q))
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
        if (
          (s.drill || body.kind === 'minion') &&
          !s.corpses.some((b) => b.kind === body.kind && b.id === body.id)
        )
          recordFall(s, body)
  }
}
