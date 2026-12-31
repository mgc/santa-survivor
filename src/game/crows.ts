import { splitMix } from '../random.ts'
import {
  benchCrow,
  benchEntries,
  climbMs,
  crowDiveMs,
  crowHome,
  crowPosition,
  crowRoosts,
  ridgeOrbit,
  timberRadius,
  underWorkshop,
  yardOrbit,
} from './crow-flight.ts'
import { doorstep, entry, indoors } from './interior.ts'
import { defense } from './duel.ts'
import { flash, enemyHit } from './damage.ts'
import { rulesFor } from './tuning.ts'
import { enemyDamage } from './difficulty.ts'
import { dist, type Vec } from './geometry.ts'
import { stationAt } from './interaction.ts'
import { clear, free } from './movement.ts'
import { hearsRecorder, recorderLure, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { elevation } from './terrain.ts'
import { arch, bench, inSquare } from './yard.ts'
import { online, type Crow, type World } from './world.ts'

export { crowDiveMs, crowPose, crowRoosts } from './crow-flight.ts'

export const crowRadius = 1.44
export const crowDamage = 15
const commitMs = 460
const takeoff = [0, 310, 560]
const ascent = [1520, 1250, 1380]

export const perched = (id: number): Crow => ({ id, mode: 'perch', epoch: 0, start: 0, end: 0 })

const inRange = (p: Vec) => dist(p, arch) <= timberRadius

function openFlight(leg: Crow, s: World, start = leg.start, end = leg.end) {
  // Don't aim through tree trunks, the trail sign or a placed barricade.
  // Give birds room to open their wings except at the low part of the pass.
  for (let t = start; t <= end; t += 75 / (leg.speed ?? 1)) {
    const q = crowPosition(leg, t)
    if (benchCrow(leg) && underWorkshop(q)) return false
    if (leg.orbit && q.y > 2) continue
    if (!free(q, q.y < 2 ? 0.32 : 0.75, s, 'arch')) return false
    // The trunks bend toward one another. A clear line on the ground
    // can still go through the timber high above the middle of the trail.
    if (Math.abs(q.z - arch.z) < 1.2) {
      const height = q.y + elevation(q.x, q.z) - elevation(arch.x, arch.z)
      const side = Math.abs(q.x - arch.x)
      if (height > 4.8 && side < 3.6) return false
      const span = arch.halfSpan - Math.max(0, height - 2.7) * 0.46
      if (Math.hypot(side - span, q.z - arch.z) < 1.23) return false
    }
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
    if (benchCrow(c) && underWorkshop(mark)) continue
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
  } else if (enemyHit(s, victim, enemyDamage(s.difficulty, crowDamage, rulesFor(s)), from)) {
    flash(s, 'crowHit', victim, from, { crowId: c.id, victimId: victim.id })
  }
}

// Independent rotations let both flocks hunt at once. A bird that is
// shot during its dive disappears from the rotation before the next tick.
class Dives {
  nextDive = 0
  tracking = ''
  private lastPeck = 0
  private bird = 0
  private pass = 0

  update(s: World, birds: Crow[], nearby: Elf[], speed: number) {
    const now = s.now
    const replace = (c: Crow) => {
      birds = birds.map((q) => (q.id === c.id ? c : q))
    }
    for (const c of birds) {
      const { id, epoch, mode, hitAt } = c
      if (mode === 'dive' || mode === 'rise') {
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
    if (!nearby.length || birds.some((c) => c.mode !== 'circle')) return birds
    if (now < this.nextDive) return birds
    // One pass at a time. Rotate the bird and intended target,
    // trying other angles when the nearest branches would obstruct a dive.
    this.nextDive = now + 380 / speed
    for (let i = 0; i < nearby.length; i++) {
      const target = nearby[(this.pass + i) % nearby.length]
      if (benchCrow(birds[0]) && birds[0].orbit) {
        const orbit = yardOrbit(target)
        const distance = dist(birds[0].orbit, orbit)
        if (distance > 7) {
          // Cross the yard at flight speed before diving at a distant elf.
          this.pass += i
          this.nextDive = now + (distance * 95) / speed
          return birds.map((c) => ({
            ...c,
            orbit,
            start: now,
            end: this.nextDive,
            transit: { from: crowPosition(c, now, s), viaDoor: 0 },
          }))
        }
      }
      for (let j = 0; j < birds.length; j++) {
        const index = (this.bird + j) % birds.length
        const c = birds[index]
        const hitAt = now + crowDiveMs / speed
        const leg: Crow = {
          ...c,
          mode: 'dive',
          start: now,
          end: hitAt + climbMs / speed,
          hitAt,
          aim: { x: target.x, z: target.z },
        }
        if (!openFlight(leg, s)) {
          if (c.orbit) continue
          // Entry and exit can need different sides of a trunk. Sample
          // each independently, and send only the two offsets to peers.
          const bends = [0, 2, -2, 3.6, -3.6, 5, -5]
          const approach = bends.find((n) => openFlight({ ...leg, bend: [n, 0] }, s, now, hitAt))
          if (approach === undefined) continue
          const exit = bends.find((n) => openFlight({ ...leg, bend: [0, n] }, s, hitAt, leg.end))
          if (exit === undefined) continue
          leg.bend = [approach, exit]
        }
        replace(leg)
        flash(s, 'caw', crowPosition(c, now), undefined, { crowId: c.id })
        this.tracking = target.id
        this.bird = (index + 1) % birds.length
        this.pass++
        this.nextDive = now + 2310 / speed
        return birds
      }
    }
    return birds
  }
}

export function yardFlock(now: number, speed = 1): Crow[] {
  return benchEntries.map((from, i) => ({
    id: crowRoosts.length + i,
    mode: 'circle',
    speed,
    start: now,
    end: now + (1850 + 150 * i) / speed,
    epoch: now,
    orbit: yardOrbit(),
    transit: { from: { ...from }, viaDoor: 0 },
  }))
}

export class Flock {
  private ridgeRoll: () => number
  private benchRoll: () => number
  private wakeAt = 0
  private lastSeen = 0
  private ridge = new Dives()
  private workshop = new Dives()

  constructor(seed: number) {
    this.ridgeRoll = splitMix(seed)
    this.benchRoll = splitMix(seed ^ 0x85a308d3)
  }

  dawn(day: number, s?: World): Crow[] {
    this.wakeAt = this.lastSeen = 0
    this.ridge = new Dives()
    this.workshop = new Dives()
    if (s && s.benchRaid !== 'spent') {
      const late = day >= (s.days === 5 ? 4 : 9) && day <= s.days
      s.benchRaid =
        !s.drill && late && this.benchRoll() < rulesFor(s).benchCrowChance / 100
          ? 'pending'
          : 'quiet'
    }
    if (day < 2 || day >= (s?.days ?? 5)) return []
    // Keep existing flock days and leave the bottom 20% of rolls quiet.
    return this.ridgeRoll() >= (100 - (s ? rulesFor(s).crowChance : 80)) / 100
      ? crowRoosts.map((_, i) => perched(i))
      : []
  }

  update(s: World) {
    if (
      (!s.crows.length && s.benchRaid !== 'pending') ||
      (s.phase !== 'clearing' && (s.phase !== 'working' || s.now >= s.deadline))
    )
      return
    // Accelerate the entire flight path while keeping the last committed
    // 460 ms of each dive available for a dodge.
    const speed = 1 + rulesFor(s).speedPercent / 100
    const crew = online(s)
    // Keep the shared list stable between changes of leg. Shooting a bird
    // removes a row but never changes the order of the surviving IDs.
    const start = s.crows.findIndex(benchCrow)
    const ridge = start < 0 ? s.crows : s.crows.slice(0, start)
    const visitors = start < 0 ? [] : s.crows.slice(start)
    const trees = ridge.length ? this.timberRun(s, ridge, crew, speed) : ridge
    const bench = this.workbench(s, visitors, crew, speed)
    if (trees !== ridge || bench !== visitors) s.crows = bench.length ? [...trees, ...bench] : trees
  }

  private workbench(s: World, birds: Crow[], crew: Elf[], speed: number): Crow[] {
    const now = s.now
    if (!birds.length) {
      if (s.benchRaid !== 'pending' || s.phase !== 'working') return birds
      if (!crew.some((p) => dist(p, bench) <= tune.reach.bench && stationAt(p, s) === 'bench'))
        return birds
      // Spend the encounter on arrival, not on a morning roll nobody saw.
      s.benchRaid = 'spent'
      return yardFlock(now, speed)
    }
    if (birds[0].mode === 'return') return now >= birds[0].end ? [] : birds
    // An elf under the roof keeps the raid alive but cannot be targeted
    // or hit. Practice keeps the birds available if everyone steps out.
    const yard = crew.filter((p) => p.hp > 0 && inSquare(p))
    if (!yard.length && !s.drill)
      return birds.map((c) => ({
        id: c.id,
        mode: 'return',
        epoch: c.epoch,
        speed,
        start: now,
        end: now + 2150 / speed,
        orbit: c.orbit,
        transit: { from: crowPosition(c, now, s), viaDoor: 0 },
      }))
    if (birds[0].transit) {
      if (birds.some((c) => c.end > now)) return birds
      birds = birds.map(({ transit, ...c }) => c)
    }
    const exposed = yard.filter((p) => !p.on && !underWorkshop(p))
    return this.workshop.update(s, birds, exposed, speed)
  }

  private timberRun(s: World, birds: Crow[], crew: Elf[], speed: number) {
    const now = s.now
    const player = recorderLure(crew, now)
    // The flock takes off together as soon as one bird hears the instrument.
    const musician =
      player && birds.some((c) => hearsRecorder(crowPosition(c, now), player))
        ? player
        : undefined
    const nearby = musician ? [musician] : crew.filter((p) => p.hp > 0 && !p.on && inRange(p))
    const lead = birds[0]
    // Adjust the orbit between passes. Crossing the threshold or changing
    // musicians interrupts even a committed dive.
    const moved = musician && lead.orbit && dist(musician, lead.orbit) > 3.5
    const retarget = moved && now - lead.start > 850 && !birds.some((c) => c.mode === 'dive')
    if (
      lead.orbit?.player !== musician?.id ||
      retarget ||
      (musician && lead.orbit && indoors(musician) !== indoors(lead.orbit))
    ) {
      this.ridge.tracking = ''
      this.wakeAt = now
      birds = birds.map((c) => relocate(s, c, musician, speed))
      this.ridge.nextDive = Math.max(...birds.map((c) => c.end))
    }
    if (birds.some((c) => c.transit)) {
      if (birds.some((c) => c.end > now)) return birds
      birds = birds.map(({ transit, ...c }) => c)
    }
    if (!this.wakeAt && birds.every((c) => c.mode === 'perch')) {
      if (!nearby.length) return birds
      this.wakeAt = now
      this.ridge.nextDive = now + 1990 / speed
    }
    if (nearby.length) this.lastSeen = now
    // Copy only on leg changes, never for a wingbeat or a frame of motion.
    const replace = (c: Crow) => {
      birds = birds.map((q) => (q.id === c.id ? c : q))
    }
    for (const c of birds) {
      const { id, mode } = c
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
        replace(perched(id))
      }
    }
    birds = this.ridge.update(s, birds, nearby, speed)
    if (!nearby.length && now - this.lastSeen >= 600 && birds.every((c) => c.mode === 'circle')) {
      this.wakeAt = 0
      return birds.map((c): Crow => ({
        ...c,
        mode: 'return',
        start: now,
        end: now + (1780 + c.id * 165) / speed,
      }))
    }
    return birds
  }
}
