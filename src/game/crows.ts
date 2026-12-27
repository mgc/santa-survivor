import { defense } from './duel.ts'
import { flash, hurt } from './damage.ts'
import { difficultyRules, enemyDamage } from './difficulty.ts'
import { bearing, clamp, diff, dist, type Vec } from './geometry.ts'
import { clear, free } from './movement.ts'
import type { Elf } from './player.ts'
import { elevation, timber } from './terrain.ts'
import { online, type Crow, type World } from './world.ts'

// Heights throughout are body centres relative to the snow under the bird.
export const crowRoosts = [
  { x: 7.75, z: -85.98, y: 3.87, yaw: 2.56 },
  { x: 13.4, z: -84.69, y: 4.32, yaw: -2.93 },
  { x: 20.53, z: -83.65, y: 3.71, yaw: -2.44 },
] as const
export const crowRadius = 1.44
export const crowDamage = 15
export const crowDiveMs = 1200
const commitMs = 460
const climbMs = 1010
const turnMs = 7350
const takeoff = [0, 310, 560]
const ascent = [1520, 1250, 1380]

const mix = (a: number, b: number, k: number) => a + (b - a) * k
function smooth(t: number) {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}
const turn = (c: Crow, at: number) => ((at - c.epoch) * (c.speed ?? 1)) / turnMs + 7 / 12 - c.id / 3

function point(c: Crow, at: number) {
  const home = crowRoosts[c.id]
  if (c.mode === 'perch') return home
  const angle = turn(c, at) * 2 * Math.PI
  const x = 13.35 + 5.35 * Math.cos(angle)
  const z = -79.48 + 2.2 * Math.sin(angle)
  const y = 5.45 + 0.46 * Math.sin(2 * angle + c.id)
  if (c.mode === 'circle') return { x, y, z }
  if (c.mode === 'dive' && c.aim && c.hitAt !== undefined) {
    // Rejoin the moving orbit with matching position and velocity. Cross
    // the mark horizontally at the very bottom, without a midair stop.
    const dt = (at - c.hitAt) * (c.speed ?? 1)
    const t = clamp(dt / (dt < 0 ? crowDiveMs : climbMs), -1, 1)
    const w = smooth(1 - Math.abs(t))
    let yaw = turn(c, c.hitAt) * 2 * Math.PI + Math.PI
    const lead = Math.sin(Math.PI * t) * w * 1.35
    const lock = c.lockedAt === undefined ? 0 : smooth((at - c.lockedAt) / (c.hitAt - c.lockedAt))
    // Carry the low pass through the runner's path. Keeping the orbital
    // tangent here could turn a chasing bird away just before the hit.
    if (c.mark && lock) {
      const chase = smooth((dist(c.aim, c.mark) - 0.4) / 1.6)
      yaw += diff(bearing(c.aim, c.mark), yaw) * lock * chase
    }
    const tx = c.mark ? mix(c.aim.x, c.mark.x, lock) : c.aim.x
    const tz = c.mark ? mix(c.aim.z, c.mark.z, lock) : c.aim.z
    return {
      x: mix(x, tx, w) + lead * Math.sin(yaw),
      z: mix(z, tz, w) - lead * Math.cos(yaw),
      y: mix(y, 1.18, w),
    }
  }
  // Launch south through the gap between the logging trees. Only bank
  // into the orbit once the wings are clear of the tips of the boughs.
  const progress = clamp((at - c.start) / (c.end - c.start), 0, 1)
  const t = c.mode === 'rise' ? progress : 1 - progress
  const out = smooth(t / 0.57)
  const bank = smooth((t - 0.3) / 0.7)
  return {
    x: mix(home.x, x, bank),
    z: mix(home.z + 3.72 * out, z, bank),
    y: mix(home.y + 1.48 * out, y, bank) + 0.5 * c.id * Math.sin(Math.PI * t) ** 2,
  }
}

// Shared between the authoritative hit test and renderer. A client seeing a
// dive for the first time mid-flight can evaluate it at its interpolated time.
export function crowPose(c: Crow, at: number) {
  const home = crowRoosts[c.id]
  const p = point(c, at)
  const progress =
    c.mode === 'circle'
      ? turn(c, at) - Math.floor(turn(c, at))
      : c.end > c.start
        ? clamp((at - c.start) / (c.end - c.start), 0, 1)
        : 0
  const flying = c.mode === 'rise' ? progress : c.mode === 'return' ? 1 - progress : 1
  if (c.mode === 'perch' || !flying)
    return { ...home, pitch: 0, bank: 0, airborne: false, progress }
  const a = point(c, at - 18),
    b = point(c, at + 18)
  const fade = smooth(flying / 0.22)
  const yaw = home.yaw + diff(bearing(a, b), home.yaw) * fade
  const rise = b.y + elevation(b.x, b.z) - a.y - elevation(a.x, a.z)
  const pitch = clamp(Math.atan2(rise, dist(a, b)), -1.1, 1.1) * fade
  const bank = clamp(diff(bearing(p, b), bearing(a, p)) * 11, -0.68, 0.68) * fade
  return { x: p.x, y: p.y, z: p.z, yaw, pitch, bank, airborne: true, progress }
}

export const perched = (id: number): Crow => ({ id, mode: 'perch', epoch: 0, start: 0, end: 0 })

const inRange = (p: Vec) => p.z <= -70 && dist(p, timber) <= 13.7

function openFlight(leg: Crow, s: World) {
  // Don't aim through tree trunks, the trail sign or a placed barricade.
  // Give birds room to open their wings except at the low part of the pass.
  for (let t = leg.start; t <= leg.end; t += 75 / (leg.speed ?? 1)) {
    const q = point(leg, t)
    if (!free(q, q.y < 2 ? 0.32 : 0.75, s)) return false
    if (crowRoosts.some((r) => Math.abs(r.y - q.y) < 1 && dist(r, q) < 1.45)) return false
  }
  return true
}

function commit(c: Crow, p: Elf, s: World) {
  // Read the runner again before the final drop. After this course
  // correction a sharp cut, jump or retreat can still escape the beak.
  // A fast sled or both movement upgrades can outrun the last turn.
  const seconds = ((c.hitAt ?? s.now) - s.now) / 1000
  const leadTime = seconds * (4.75 / Math.max(4.75, Math.hypot(p.vx, p.vz)))
  for (const lead of [leadTime, 0]) {
    const mark = { x: p.x + lead * p.vx, z: p.z + lead * p.vz }
    const leg = { ...c, lockedAt: s.now, mark, targetId: p.id }
    if (inRange(mark) && openFlight(leg, s)) return leg
  }
}

function peck(s: World, c: Crow, nearby: Elf[]) {
  if (!c.mark || c.hitAt === undefined) return
  const at = point(c, c.hitAt)
  const from = point(c, c.hitAt - 150 / (c.speed ?? 1))
  const victim = nearby
    .filter((p) => p.hp && p.y < 0.85 && dist(p, at) <= crowRadius && clear(from, p, undefined, s))
    .sort((a, b) => dist(a, at) - dist(b, at))[0]
  const response = victim && defense(victim, c.hitAt)
  if (!victim || response === 'dodge') {
    flash(s, 'crowMiss', at, from, { crowId: c.id, victimId: c.targetId })
  } else if (response) {
    // Lift the weapon overhead to turn a dive from any direction.
    if (response === 'parry') victim.guardItem = 0
    flash(s, response, victim, from, { crowId: c.id, victimId: victim.id })
  } else if (hurt(s, victim, enemyDamage(s.difficulty, crowDamage), from)) {
    flash(s, 'crowHit', victim, from, { crowId: c.id, victimId: victim.id })
  }
}

export class Flock {
  private seed: number
  private wakeAt = 0
  private lastSeen = 0
  private nextDive = 0
  private lastPeck = 0
  private tracking = ''
  private bird = 0
  private pass = 0

  constructor(seed: number) {
    this.seed = seed >>> 0
  }

  dawn(day: number): Crow[] {
    this.wakeAt = this.lastSeen = this.nextDive = this.lastPeck = this.bird = this.pass = 0
    this.tracking = ''
    if (day < 2 || day > 4) return []
    // Independent SplitMix32 stream. Advance exactly once per eligible
    // morning, even if no elf ever visits the ridge. No order or dusk rolls.
    this.seed = (this.seed + 0x9e3779b9) >>> 0
    let n = this.seed
    n = Math.imul(n ^ (n >>> 16), 0x21f0aaad)
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97)
    const roll = ((n ^ (n >>> 15)) >>> 0) / 0x100000000
    // Keep existing flock days and leave the bottom 20% of rolls quiet.
    return roll >= 0.2 ? crowRoosts.map((_, i) => perched(i)) : []
  }

  update(s: World) {
    if (!s.crows.length || s.phase !== 'working' || s.now >= s.deadline) return
    const now = s.now
    // Accelerate the entire flight path, including the orbit, while keeping
    // the last committed 460 ms of each dive available for a dodge.
    const speed = 1 + difficultyRules[s.difficulty].speedPercent / 100
    const nearby = online(s).filter((p) => p.hp > 0 && !p.on && inRange(p))
    if (!this.wakeAt && s.crows.every((c) => c.mode === 'perch')) {
      if (!nearby.some((p) => crowRoosts.some((b) => dist(p, b) <= 10.2))) return
      this.wakeAt = now
      this.nextDive = now + 1990 / speed
    }
    if (nearby.length) this.lastSeen = now
    // Copy only on leg changes, never for a wingbeat or a frame of motion.
    const replace = (c: Crow) => {
      s.crows = s.crows.map((q) => (q.id === c.id ? c : q))
    }
    for (const c of s.crows) {
      const { id, epoch, mode, hitAt } = c
      if (mode === 'perch' && this.wakeAt && now >= this.wakeAt + takeoff[id] / speed) {
        replace({
          id,
          mode: 'rise',
          epoch: this.wakeAt + 1330 / speed,
          ...(speed > 1 ? { speed } : {}),
          start: now,
          end: now + ascent[id] / speed,
        })
        flash(s, 'caw', crowRoosts[id], undefined, { crowId: id })
      } else if (mode === 'return' && now >= c.end) {
        replace(perched(id))
      } else if (mode === 'dive' || mode === 'rise') {
        if (hitAt && now >= hitAt - commitMs && this.tracking) {
          const runner = nearby.find((p) => p.id === this.tracking)
          this.tracking = ''
          if (runner && hitAt - now > 280) {
            const locked = commit(c, runner, s)
            if (locked) replace(locked)
          }
        }
        if (hitAt && now >= hitAt && hitAt !== this.lastPeck) {
          this.lastPeck = hitAt
          if (now - hitAt < 180) peck(s, c, nearby)
        }
        if (now >= c.end)
          replace({
            id,
            epoch,
            mode: 'circle',
            start: c.end,
            end: 0,
            ...(speed > 1 ? { speed } : {}),
          })
      }
    }
    if (s.crows.some((c) => c.mode !== 'circle')) return
    if (!nearby.length) {
      if (now - this.lastSeen < 600) return
      this.wakeAt = 0
      s.crows = s.crows.map((c) => ({
        ...c,
        mode: 'return',
        start: now,
        end: now + (1780 + c.id * 165) / speed,
      }))
      return
    }
    if (now < this.nextDive) return
    // One pass at a time. Rotate the bird and intended target,
    // trying other angles when the nearest branches would obstruct a dive.
    this.nextDive = now + 380 / speed
    for (let i = 0; i < nearby.length; i++) {
      const target = nearby[(this.pass + i) % nearby.length]
      for (let j = 0; j < s.crows.length; j++) {
        const c = s.crows[(this.bird + j) % s.crows.length]
        const hitAt = now + crowDiveMs / speed
        const leg: Crow = {
          ...c,
          mode: 'dive',
          start: now,
          end: hitAt + climbMs / speed,
          hitAt,
          aim: { x: target.x, z: target.z },
        }
        if (!openFlight(leg, s)) continue
        replace(leg)
        flash(s, 'caw', point(c, now), undefined, { crowId: c.id })
        this.tracking = target.id
        this.bird = (c.id + 1) % s.crows.length
        this.pass++
        this.nextDive = now + 2310 / speed
        return
      }
    }
  }
}
