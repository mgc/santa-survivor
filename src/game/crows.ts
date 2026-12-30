import { splitMix } from '../random.ts'
import {
  benchCrowId,
  climbMs,
  crowDiveMs,
  crowHome,
  crowPosition,
  crowRoosts,
  ridgeOrbit,
  roostCut,
} from './crow-flight.ts'
import { doorstep, entry, indoors } from './interior.ts'
import { defense } from './duel.ts'
import { flash, hurt } from './damage.ts'
import { rulesFor } from './tuning.ts'
import { enemyDamage } from './difficulty.ts'
import { dist, type Vec } from './geometry.ts'
import { clear, free, near } from './movement.ts'
import { hearsRecorder, recorderLure, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { timber } from './terrain.ts'
import { bench } from './yard.ts'
import { online, type Crow, type World } from './world.ts'

export { crowDiveMs, crowPose, crowRoosts } from './crow-flight.ts'

export const crowRadius = 1.44
export const crowDamage = 15
const commitMs = 460
const takeoff = [0, 310, 560]
const ascent = [1520, 1250, 1380]

export const perched = (id: number): Crow => ({ id, mode: 'perch', epoch: 0, start: 0, end: 0 })
function home(id: number, s?: World) {
  const c = perched(id)
  if (s && roostCut(s, id)) c.stump = true
  return c
}

const inRange = (p: Vec) => p.z <= -70 && dist(p, timber) <= 13.7

function openFlight(leg: Crow, s: World) {
  // Don't aim through tree trunks, the trail sign or a placed barricade.
  // Give birds room to open their wings except at the low part of the pass.
  for (let t = leg.start; t <= leg.end; t += 75 / (leg.speed ?? 1)) {
    const q = crowPosition(leg, t)
    if (leg.orbit && q.y > 2) continue
    if (!free(q, q.y < 2 ? 0.32 : 0.75, s)) return false
    if (crowRoosts.some((r, i) => Math.abs(r.y - q.y) < 1 && dist(r, q) < 1.45 && !roostCut(s, i)))
      return false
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
    if ((c.orbit || inRange(mark)) && openFlight(leg, s)) return leg
  }
}

// Move the whole flock's orbit at flight speed. Publish just the endpoints
// so remote clients can evaluate the same positions and arrow intercepts.
function relocate(s: World, c: Crow, player: Elf | undefined, speed: number): Crow {
  const from = crowPosition(c, s.now, s)
  const to = player ?? ridgeOrbit
  const crossing = indoors(from) !== indoors(to)
  const approach = indoors(from) ? entry : doorstep
  const exit = indoors(to) ? entry : doorstep
  const duration = (d: number) => Math.max(620, d * 90) / speed
  const viaDoor = crossing ? s.now + duration(dist(from, approach)) : 0
  const end = (viaDoor || s.now) + duration(dist(crossing ? exit : from, to))
  if (c.mode === 'perch') flash(s, 'caw', from, undefined, { crowId: c.id })
  return {
    id: c.id,
    mode: 'circle',
    epoch: s.now,
    start: s.now,
    end,
    speed,
    transit: { from, viaDoor },
    ...(player && { orbit: { x: player.x, z: player.z, player: player.id } }),
  }
}

function peck(s: World, c: Crow, nearby: Elf[]) {
  if (!c.mark || c.hitAt === undefined) return
  const at = crowPosition(c, c.hitAt)
  const from = crowPosition(c, c.hitAt - 150 / (c.speed ?? 1))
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
  } else if (hurt(s, victim, enemyDamage(s.difficulty, crowDamage, rulesFor(s)), from)) {
    flash(s, 'crowHit', victim, from, { crowId: c.id, victimId: victim.id })
  }
}

// One visitor makes a single pass. Its target, commitment and departure
// travel with the leg so a new coordinator can't restart the attack.
function workbench(s: World, crew: Elf[], speed: number, bird?: Crow): Crow | undefined {
  const now = s.now
  if (!bird) {
    if (!s.benchRaid || s.phase !== 'working') return
    const target = crew.find(
      (p) => p.hp && !p.on && !p.horse && !p.sled && near(p, bench, tune.reach.bench, 'bench', s),
    )
    if (!target) return
    s.benchRaid = false
    const leg: Crow = {
      id: benchCrowId,
      mode: 'circle',
      start: now,
      epoch: now,
      hitAt: now + 3000 / speed,
      end: now + 6000 / speed,
      speed,
      orbit: { ...bench, player: target.id },
      aim: { x: target.x, z: target.z },
    }
    return openFlight(leg, s) ? leg : undefined
  }
  if (now >= bird.end) return
  if (bird.mode === 'return') return bird
  const hit = bird.hitAt!
  if (now >= hit) {
    if (now - hit < 180) peck(s, bird, crew)
    return { ...bird, mode: 'return', start: hit }
  }
  if (bird.mode === 'circle' && now >= hit - crowDiveMs / bird.speed!) {
    flash(s, 'caw', crowPosition(bird, now), undefined, { crowId: bird.id })
    bird = { ...bird, mode: 'dive', start: now }
  }
  if (!bird.lockedAt && now >= hit - commitMs && hit - now > 280) {
    const runner = crew.find((p) => p.id === bird.orbit!.player && p.hp && dist(p, bench) < 4)
    return (runner && commit(bird, runner, s)) || { ...bird, lockedAt: now }
  }
  return bird
}

export class Flock {
  private ridgeRoll: () => number
  private benchRoll: () => number
  private wakeAt = 0
  private lastSeen = 0
  private nextDive = 0
  private lastPeck = 0
  private tracking = ''
  private bird = 0
  private pass = 0

  constructor(seed: number) {
    this.ridgeRoll = splitMix(seed)
    this.benchRoll = splitMix(seed ^ 0x85a308d3)
  }

  dawn(day: number, s?: World): Crow[] {
    this.wakeAt = this.lastSeen = this.nextDive = this.lastPeck = this.bird = this.pass = 0
    this.tracking = ''
    if (s)
      s.benchRaid =
        !s.drill &&
        day >= (s.days === 5 ? 4 : 9) &&
        day <= s.days &&
        this.benchRoll() < rulesFor(s).benchCrowChance / 100
    if (day < 2 || day >= (s?.days ?? 5)) return []
    // Keep existing flock days and leave the bottom 20% of rolls quiet.
    return this.ridgeRoll() >= (100 - (s ? rulesFor(s).crowChance : 80)) / 100
      ? crowRoosts.map((_, i) => home(i, s))
      : []
  }

  update(s: World) {
    if (
      (!s.crows.length && !s.benchRaid) ||
      (s.phase !== 'clearing' && (s.phase !== 'working' || s.now >= s.deadline))
    )
      return
    // Accelerate the entire flight path, including the orbit, while keeping
    // the last committed 460 ms of each dive available for a dodge.
    const speed = 1 + rulesFor(s).speedPercent / 100
    const crew = online(s)
    // Only the three ridge birds share a dive rotation and a recorder lure.
    // The independent visitor always occupies the last slot while in flight.
    const birds = s.crows
    const last = birds.at(-1)
    const visitor = last?.id === benchCrowId ? last : undefined
    const next = workbench(s, crew, speed, visitor)
    const ridge = visitor ? birds.slice(0, -1) : birds
    s.crows = ridge
    if (ridge.length) this.fly(s, crew, speed)
    if (next) s.crows = next === visitor && s.crows === ridge ? birds : [...s.crows, next]
  }

  private fly(s: World, crew: Elf[], speed: number) {
    const now = s.now
    const player = recorderLure(crew, now)
    // The flock takes off together as soon as one bird hears the instrument.
    const musician =
      player && s.crows.some((c) => hearsRecorder(crowPosition(c, now), player))
        ? player
        : undefined
    const nearby = musician ? [musician] : crew.filter((p) => p.hp > 0 && !p.on && inRange(p))
    const lead = s.crows[0]
    // Adjust the orbit between passes. Crossing the threshold or changing
    // musicians interrupts even a committed dive.
    const moved = musician && lead.orbit && dist(musician, lead.orbit) > 3.5
    const retarget = moved && now - lead.start > 850 && !s.crows.some((c) => c.mode === 'dive')
    if (
      lead.orbit?.player !== musician?.id ||
      retarget ||
      (musician && lead.orbit && indoors(musician) !== indoors(lead.orbit))
    ) {
      this.tracking = ''
      this.wakeAt = now
      s.crows = s.crows.map((c) => relocate(s, c, musician, speed))
      this.nextDive = Math.max(...s.crows.map((c) => c.end))
    }
    if (s.crows.some((c) => c.transit)) {
      if (s.crows.some((c) => c.end > now)) return
      s.crows = s.crows.map(({ transit, ...c }) => c)
    }
    // A felled roost becomes a lower landing spot, including on later days.
    if (
      s.crows.some(
        (c) => (c.mode === 'perch' || c.mode === 'return') && !c.stump && roostCut(s, c.id),
      )
    ) {
      s.crows = s.crows.map((c) => (roostCut(s, c.id) ? { ...c, stump: true } : c))
    }
    if (!this.wakeAt && s.crows.every((c) => c.mode === 'perch')) {
      if (!nearby.some((p) => s.crows.some((c) => dist(p, crowHome(c)) <= 10.2))) return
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
          ...c,
          mode: 'rise',
          epoch: this.wakeAt + 1330 / speed,
          ...(speed > 1 ? { speed } : {}),
          start: now,
          end: now + ascent[id] / speed,
        })
        flash(s, 'caw', crowHome(c), undefined, { crowId: id })
      } else if (mode === 'return' && now >= c.end) {
        replace(home(id, s))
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
            ...(c.orbit && { orbit: c.orbit }),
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
        ...(roostCut(s, c.id) ? { stump: true } : {}),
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
        const index = (this.bird + j) % s.crows.length
        const c = s.crows[index]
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
        flash(s, 'caw', crowPosition(c, now), undefined, { crowId: c.id })
        this.tracking = target.id
        this.bird = (index + 1) % s.crows.length
        this.pass++
        this.nextDive = now + 2310 / speed
        return
      }
    }
  }
}
