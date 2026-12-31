import {
  fen,
  holly,
  timber,
  split,
  fork,
  routes,
  onTerrain,
  valley,
  limits,
  outsideGate,
} from './terrain.ts'
import { alongTrail, east, west, southGate } from './valley.ts'
import { approach, entrances, openGates, type Entrance } from './trail-network.ts'
import { splitMix } from '../random.ts'
import { doorstep, entry, indoors } from './interior.ts'
import { crowPosition } from './crow-flight.ts'
import { defense } from './duel.ts'
import { bearing, clamp, dist, forward, type Vec } from './geometry.ts'
import {
  bodyRadius,
  clearShot,
  cutElf,
  enemyHit,
  strike,
  flash,
  ignite,
  santaPracticeGoal,
  vulnerable,
} from './damage.ts'
import { dismount } from './hauling.ts'
import { barrierGap, clear, crossesBarrier, free, isBarrier, resolve } from './movement.ts'
import { Pursuit } from './navigation.ts'
import { animalStep } from './ice-rescue.ts'
import { accelerate, animalHole, ice, onIce, type Velocity } from './ice.ts'
import { hearsRecorder, pin, recorderLure, trapped, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { reinforcements, rulesFor, santaHit, santaStats } from './tuning.ts'
import { enemyDamage, gatePackSize } from './difficulty.ts'
import { deck, inSquare, lane, spawn } from './yard.ts'
import { maxHealth, online, type World, type Enemy, type EnemyKind, type Defense } from './world.ts'

// Compress the attack sequence and its animation together, leaving the
// approach, other enemies, revive window and powder fuses on room time.
export const santaTempo = 2
export const lungeReach = 0.84

export const creature = {
  wolf: { hp: 92, speed: 6.05, reach: 1.75, windup: 440, recover: 760, radius: 1.82, damage: 36 },
  bear: { hp: 144, speed: 3.05, reach: 2.3, windup: 1150, recover: 1450, radius: 2.58, damage: 52 },
  minion: { hp: 48, speed: 3.55, reach: 1.7, windup: 480, recover: 700, radius: 1.7, damage: 24 },
  santa: {
    hp: tune.santaPair,
    speed: 2.72,
    reach: 3.22,
    windup: 1050 / santaTempo,
    recover: 1170 / santaTempo,
    radius: 3.1,
    damage: tune.santaDamage,
    structureDamage: 88,
  },
} as const

export const coalFlight = 700 / santaTempo // final part of the tell, in milliseconds
const stomp = {
  ...creature.santa,
  windup: 1400 / santaTempo,
  radius: 4.7,
  reach: 4.7,
  structureDamage: 94,
  recover: 1100 / santaTempo,
}
const coal = {
  ...creature.santa,
  windup: 1570 / santaTempo,
  radius: 3.8,
  reach: 22,
  structureDamage: 80,
  recover: 980 / santaTempo,
}

export function attackSpec(e: Pick<Enemy, 'kind' | 'attack' | 'quick'>) {
  if (e.kind === 'bear' && e.quick) return { ...creature.bear, windup: 865 }
  if (e.kind === 'wolf' && e.quick) return { ...creature.wolf, windup: 365 }
  if (e.kind === 'santa') {
    if (e.attack === 'stomp') return stomp
    if (e.attack === 'coal') return coal
  }
  return creature[e.kind]
}

function cancel(e: Enemy) {
  e.attackAt = 0
  delete e.attack
}
export function cancelAttacks(s: World) {
  for (const e of s.enemies) cancel(e)
}

const crewSize = (s: World) => s.dayCrew || online(s).length

export function spawnEnemy(s: World, kind: EnemyKind, pos: Vec, delay = 1700) {
  const radius = bodyRadius(kind)
  // A clearing can lie on either margin. Start the search for patrol
  // space on playable snow, even if its usual offset reaches the trees.
  if (!indoors(pos)) {
    const pad = radius + 1.5
    pos = {
      x: clamp(pos.x, limits.left + pad, limits.right - pad),
      z: clamp(pos.z, limits.north + pad, limits.south - pad),
    }
  }
  const spot = { x: pos.x, z: pos.z }
  for (let i = 0; i < 48; i++) {
    if (free(spot, radius, s) && s.enemies.every((q) => dist(q, spot) > 1.5)) break
    const f = forward(i * 2.39996),
      r = 1 + i * 0.12
    spot.x = pos.x + f.x * r
    spot.z = pos.z + f.z * r
  }
  const maxHp =
    kind === 'santa'
      ? Math.max(s.drill ? santaPracticeGoal : 0, santaStats(rulesFor(s), crewSize(s)).maxHp)
      : creature[kind].hp
  const e: Enemy = {
    ...spot,
    id: ++s.serial,
    kind,
    maxHp,
    hp: maxHp,
    yaw: Math.PI,
    hitAt: 0,
    attackAt: 0,
    readyAt: s.now + delay,
    stunUntil: 0,
    attackPos: { ...spot },
  }
  s.enemies.push(e)
  return e
}

// Only live threats inside the courtyard count. A recorder can bring
// a flock down from the ridge, so use its actual position over the snow.
export function squareThreats(s: World) {
  const threats: (Vec & { kind: EnemyKind | 'crow' })[] = s.enemies.filter(
    (e) => e.hp > 0 && inSquare(e),
  )
  for (const c of s.crows) {
    const pos = crowPosition(c, s.now)
    if (inSquare(pos)) threats.push({ ...pos, kind: 'crow' })
  }
  return threats
}

function nearSite(site: Vec, u: number, v: number) {
  return { x: site.x + u, z: site.z + v }
}
export const fenWolves: Vec[] = []
onTerrain(() => {
  fenWolves[0] = nearSite(fen, -12, -6)
  fenWolves[1] = nearSite(fen, 8, 4)
})

function attackGate(s: World, gate: 'east' | 'north') {
  for (let i = 0; i < s.gateWolves; i++) {
    // File in from the trail, giving the crew a chance to parry each bite.
    const pos = gate === 'east' ? outsideGate('east', 2 + 2 * i) : { x: lane.x, z: -17 - 2 * i }
    const wolf = spawnEnemy(s, 'wolf', pos, (gate === 'east' ? 3000 : 2000) + i * 1000)
    wolf.raider = true
    if (i === 0) flash(s, 'wolfHowl', wolf)
  }
}

// Keep gate raids independent of the trail animals and tomorrow's weather.
export function gateRolls(seed: number) {
  return splitMix(seed ^ 0x13198a2e)
}

export function wildlife(s: World, roll: () => number, gateRoll = roll) {
  const nearStones = roll() < 0.5
  spawnEnemy(s, 'wolf', fenWolves[nearStones ? 0 : 1], 3800)
  const rules = rulesFor(s)
  const bearChance = (s.day >= 4 ? rules.lateBear : rules.earlyBear) / 100
  spawnEnemy(
    s,
    roll() < bearChance ? 'bear' : 'wolf',
    roll() < 0.5 ? nearSite(timber, -9, 7) : nearSite(timber, 11, 4),
  )
  if (s.day >= 2) spawnEnemy(s, 'bear', nearSite(holly, -4, -20))
  if (s.day >= 3 || crewSize(s) >= 4) spawnEnemy(s, 'wolf', nearSite(holly, 3, 3))
  if (crewSize(s) >= 5) spawnEnemy(s, 'wolf', valley.nodes.grove)
  const { extraEnemies } = rules
  if (extraEnemies >= 1) spawnEnemy(s, 'wolf', nearSite(fork, -5.5, -10))
  // Save the pack size even on a quiet night. A coordinator change or
  // killing the first wave must never reroll the second gate.
  s.gateWolves =
    rules.gateWaves && gateRoll() < rules.gateChance / 100
      ? gatePackSize(s.difficulty, crewSize(s), rules)
      : 0
  attackGate(s, 'east')
  if (extraEnemies >= 3) spawnEnemy(s, 'bear', nearSite(holly, -7 * Math.sign(holly.x), -12))
  if (s.day < 3) return

  // A new hunter above the mine. The other either patrols a return
  // trail or joins one of three wolves, approaching from a different
  // angle with a slight delay so the two bites don't land as one.
  spawnEnemy(s, 'wolf', nearSite(split, 5, 3))
  const route = roll()
  if (route < 0.5)
    spawnEnemy(s, 'wolf', alongTrail(route < 0.25 ? routes.split : routes.timber, 22))
  else if (route < 2 / 3) spawnEnemy(s, 'wolf', nearSite(split, 10, 7), 2430)
  else if (route < 5 / 6) spawnEnemy(s, 'wolf', nearSite(holly, 0, -2), 2430)
  else spawnEnemy(s, 'wolf', nearStones ? nearSite(fen, -9, -2) : nearSite(fen, 4, 0), 4530)
}

// The second attack uses the shared clock so a host handoff cannot repeat it.
export function northRaid(s: World) {
  if (!s.gateWolves || s.northWolfAt || rulesFor(s).gateWaves < 2) return
  s.northWolfAt = s.now
  attackGate(s, 'north')
}

// Run straight until the trailing glove clears the posts. The narrow
// approach from the north also needs to clear the porch before turning.
const squareEntrance = { x: lane.x, z: 1 }
function throughGate(e: Vec, target: Vec) {
  if (Math.abs(e.x - lane.x) < 1 && target.z >= deck.south && e.z < Math.min(1, target.z))
    return squareEntrance
  if (!inSquare(target)) return target
  if (e.x > 18 && Math.abs(e.z - east.z) < 1.2 && target.x < e.x) return approach('east', -5)
  if (e.x < -18 && Math.abs(e.z - west.z) < 1.2 && target.x > e.x) return approach('west', -5)
  if (e.z > southGate.z - 5 && Math.abs(e.x) < 1.2 && target.z < e.z) return approach('south', -5)
  return target
}

export function arrive(s: World, roll: () => number) {
  s.enemies = []
  const gates = openGates(valley)
  const entrance = gates[Math.floor(roll() * gates.length)]
  const santa = spawnEnemy(s, 'santa', approach(entrance, 4.35), 2600)
  if (entrance !== 'lane') santa.yaw = bearing(santa, entrances[entrance])
  s.retreat = santaStats(rulesFor(s), crewSize(s)).retreat

  // Send the first two guards through the other openings, so Santa's
  // charge is clear. A lone elf cannot revive and faces one guard.
  const order: Entrance[] = ['east', 'west', 'south', 'lane']
  const [first, second] = order.filter((g) => g !== entrance && gates.includes(g))
  const solo = crewSize(s) === 1
  spawnEnemy(s, 'minion', approach(first, 0), 1550)
  if (!solo) spawnEnemy(s, 'minion', approach(second, 0), 1950)
  const { extraEnemies } = rulesFor(s)
  if (extraEnemies >= 1) spawnEnemy(s, 'minion', { x: -10.6, z: -19.8 }, 3500)
  if (!solo && extraEnemies >= 2) spawnEnemy(s, 'minion', { x: -2.1, z: -20.4 }, 4300)
  if (extraEnemies >= 3) spawnEnemy(s, 'minion', approach(first, 3), 6800)
  if (!solo && extraEnemies >= 4) spawnEnemy(s, 'minion', approach(second, 3), 7900)
}

function spring(s: World, v: Defense, elves: Elf[]) {
  // One set of jaws catches one body. Only feet on the snow can trip it.
  let caught: Enemy | Elf | undefined
  let nearest = Infinity
  for (const e of s.enemies) {
    const d = dist(v, e)
    if (e.hp && d < nearest && d < 0.84 + bodyRadius(e.kind) && clear(v, e, undefined, s)) {
      caught = e
      nearest = d
    }
  }
  for (const p of elves) {
    if (p.on || (p.sled && !p.pushing) || p.y || p.vy || trapped(p, s.now) || !vulnerable(p, s.now))
      continue
    const d = dist(v, p)
    if (d < nearest && d < 0.48 + tune.radius && clear(v, p, undefined, s)) {
      caught = p
      nearest = d
    }
  }
  if (!caught) return
  v.fireAt = s.now
  if ('kind' in caught) {
    strike(s, caught, tune.trapDamage, v, 0, true, { kind: 'cut' })
    caught.stunUntil = s.now + (caught.kind === 'santa' ? 1150 : tune.enemyTrapHold)
    caught.slide = null
    cancel(caught)
  } else {
    cutElf(s, caught, tune.trapDamage, v)
    if (!caught.hp) return
    if (caught.pushing) dismount(s, caught)
    pin(caught, { id: v.id, x: caught.x, z: caught.z, until: s.now + tune.trapHold })
  }
}

function defend(s: World, elves: Elf[]) {
  for (const v of s.defenses) {
    if (v.hp <= 0 || (v.kind !== 'trap' && v.kind !== 'turret')) continue
    const trap = v.kind === 'trap'
    if (v.fireAt && s.now - v.fireAt < (trap ? tune.trapReset : tune.turretDelay)) continue
    if (trap) {
      spring(s, v, elves)
      continue
    }
    const q = s.enemies
      .filter(
        (e) =>
          e.hp > 0 &&
          dist(v, e) < 15 &&
          Math.cos(v.yaw - bearing(v, e)) > 0.5 &&
          clearShot(v, e, s),
      )
      .sort((a, b) => dist(a, v) - dist(b, v))[0]
    if (!q) continue
    v.fireAt = s.now
    strike(s, q, tune.turretDamage, v, 0, true)
    flash(s, 'turret', q, v)
  }
}

// A stack jumps together. Standing on a teammate or sitting on a sled
// alone never clears the ground shock.
function jumping(s: World, p: Elf) {
  for (let i = 0; p.on && i < spawn.length; i++) p = s.players[p.on]
  return !p.sled && !p.horse && p.y > 0.22
}

// The mark never follows its target. A wall built across the shot after
// lock-on intercepts it on the near side, before it can reach the mark.
export function coalImpact(s: World, e: Enemy) {
  const end = e.attackPos
  if (clear(e, end, undefined, s)) return end
  const point = (t: number) => ({ x: e.x + (end.x - e.x) * t, z: e.z + (end.z - e.z) * t })
  let lo = 0,
    hi = 1
  for (let i = 0; i < 12; i++) {
    const t = (lo + hi) * 0.5
    if (clear(e, point(t), undefined, s)) lo = t
    else hi = t
  }
  return point(lo)
}

function openingTime(e: Enemy, parried: boolean) {
  if (e.kind === 'bear') return parried ? 1100 : 880
  if (e.kind === 'santa') return parried ? 650 : 510
  return parried ? 720 : 530
}
function hit(s: World, e: Enemy) {
  const cfg = attackSpec(e)
  const thrown = e.attack === 'coal'
  const center = thrown ? coalImpact(s, e) : e.attackPos
  const origin = thrown ? center : e
  const connects = (q: Vec) =>
    dist(q, center) <= cfg.radius &&
    (thrown || dist(q, e) <= cfg.reach + lungeReach) &&
    clear(origin, q, undefined, s)
  // Resolve the footprint once. A collapsing stack or breaking wall must
  // not change who else is struck by the same attack.
  const victims = online(s).filter(
    (p) => p.hp && connects(p) && (e.attack !== 'stomp' || !jumping(s, p)),
  )
  const defenses = s.defenses.filter(
    (b) =>
      b.hp &&
      b.kind !== 'trap' &&
      dist(b, center) <= cfg.radius &&
      clear(origin, b, undefined, s, b.id),
  )
  const rules = rulesFor(s)
  const damage = enemyDamage(
    s.difficulty,
    e.kind === 'santa' ? santaHit(rules, crewSize(s)) : cfg.damage,
    rules,
  )
  let playerHit = false
  for (const p of victims) {
    const at = { x: p.x, z: p.z } // A fatal hit can dismount an elf.
    // A shield cannot stop a ground shock or burning coal. Jump the
    // stomp or leave the blast. Other strikes can be evaded or turned.
    const response =
      e.attack === 'stomp' || e.attack === 'coal' ? undefined : defense(p, e.attackAt, e)
    if (response === 'dodge') continue
    if (response) {
      flash(s, response, at, e, { victimId: p.id })
      playerHit = true
      if (response === 'parry') {
        if (e.kind !== 'santa') e.stunUntil = s.now + 515
        e.hitAt = s.now
        e.opening = s.now + openingTime(e, true)
        p.guardItem = 0
      } else {
        enemyHit(s, p, Math.ceil(damage * (p.hand?.kind === 'sword' ? 0.38 : 0.68)), origin)
      }
      continue
    }
    if (!enemyHit(s, p, damage, origin)) continue
    playerHit = true
    if (e.attack !== 'stomp' && e.attack !== 'coal') {
      const cue = {
        wolf: 'wolfBite',
        bear: 'bearBite',
        minion: 'guardHit',
        santa: 'sweep',
      } as const
      flash(s, cue[e.kind], at, e, { victimId: p.id })
    }
  }
  // Lure an attacker into the powder and dodge during the wind-up. Its
  // strike lands at the originally telegraphed spot even if everyone moved.
  for (const b of s.barrels) if (connects(b)) ignite(s, b, origin)
  // A lethal blow to an elf still takes the usual bite out of a barricade.
  const structureDamage = 'structureDamage' in cfg ? cfg.structureDamage : cfg.damage
  for (const b of defenses) {
    b.hitAt = s.now
    b.hp = Math.max(0, b.hp - enemyDamage(s.difficulty, structureDamage, rules))
  }
  if (e.attack === 'stomp' || e.attack === 'coal') flash(s, e.attack, center, e)
  else if (!playerHit) flash(s, e.kind === 'wolf' ? 'wolfMiss' : 'miss', center, e)
  if (!playerHit && !defenses.length) e.opening = s.now + openingTime(e, false)
  // A missed bite leaves a punishable opening. The wolf then recovers
  // faster for a follow-up, so walking backwards in a loop is risky.
  if (e.kind === 'wolf') e.quick = !playerHit && !defenses.length && e.hp <= e.maxHp * 0.6
  cancel(e)
  e.readyAt = s.now + (e.kind === 'wolf' && e.quick ? 540 : cfg.recover)
}

// Capture the actual entry velocity at the snow line. Even while aiming
// a bite or recovering from a miss, a creature can skid past its mark.
function moveEnemy(s: World, e: Enemy, desired?: Velocity) {
  const { x, z } = e
  advanceEnemy(s, e, desired)
  animalStep(s, e, Math.hypot(e.x - x, e.z - z))
}

function advanceEnemy(s: World, e: Enemy, desired?: Velocity) {
  if (e.shove) {
    // The cannon interrupts even a committed stomp. Resolve the impulse
    // against cover on each tick, then return to ordinary AI movement.
    const v = e.shove
    e.slide = null
    e.x += v.vx / tune.hz
    e.z += v.vz / tune.hz
    resolve(e, bodyRadius(e.kind), s, v)
    accelerate(v, 0, 0, 52, 1 / tune.hz)
    if (!v.vx && !v.vz) e.shove = undefined
    return
  }
  if (!desired && !e.slide) return
  const r = bodyRadius(e.kind)
  const dt = 1 / tune.hz
  if (onIce(e.x, e.z)) {
    e.slide ??= { vx: 0, vz: 0 }
    accelerate(
      e.slide,
      desired?.vx ?? 0,
      desired?.vz ?? 0,
      desired ? ice.enemyGrip : ice.enemyDrag,
      dt,
    )
  } else if (e.slide) e.slide = null
  const v = e.slide ?? desired
  if (!v) return
  e.x += v.vx / tune.hz
  e.z += v.vz / tune.hz
  if (desired) {
    for (const q of s.enemies) {
      const gap = dist(e, q)
      if (!gap || gap >= bodyRadius(q.kind) + r) continue
      e.x += ((e.x - q.x) / gap) * 0.021
      e.z += ((e.z - q.z) / gap) * 0.021
    }
  }
  // Crowd separation moves bodies without building up speed. Only
  // steering and contact with a wall change their slide velocity.
  resolve(e, r, s, v)
  if (onIce(e.x, e.z)) e.slide = v
  else if (e.slide) e.slide = null
}

export class Battle {
  pursuit = new Pursuit()
  private lures = new Map<number, string>()
  waveAt = 0
  // One Santa per siege. The sequence belongs to the room, while clients
  // need only the current attack, its fixed centre and the impact deadline.
  private melee = 0
  private sinceCoal = 0
  private nextCoal = 0

  private opening(s: World) {
    return s.now - s.started < 20_000 && !this.melee
  }

  private windup(s: World, e: Enemy, elves: Elf[], goal: Vec, close: boolean) {
    if (e.kind === 'santa') {
      // Give the opening charge time to reach the yard. Later, pressure a
      // retreating party and the archers beyond the close fight.
      const opening = this.opening(s)
      // Give a nearby runner one last chance to draw a sweep. Staying in
      // the narrow gap just outside its reach cannot stop throws forever.
      const pursuit = s.now - Math.max(e.readyAt, s.started + 20_000)
      const kiting = !close && !opening && (dist(e, goal) > 6.5 || pursuit >= 2400 / santaTempo)
      if ((this.sinceCoal >= 2 || kiting) && s.now >= this.nextCoal) {
        const mark = elves
          .filter((p) => p.hp && dist(e, p) <= coal.reach && clearShot(e, p, s))
          .sort((a, b) => dist(e, b) - dist(e, a))[0]
        if (mark) {
          e.attack = 'coal'
          this.nextCoal = s.now + 6_400 / santaTempo
          this.sinceCoal = 0
          goal = mark
        }
      }
      if (e.attack !== 'coal' && close) {
        e.attack = this.melee++ % 2 === 0 ? 'swing' : 'stomp'
        this.sinceCoal++
      }
    }
    if (!close && e.attack !== 'coal') return false
    e.yaw = bearing(e, goal)
    const at = e.attack === 'stomp' ? e : goal
    e.attackPos = { x: at.x, z: at.z }
    if (e.kind === 'bear') e.quick = e.hp <= e.maxHp / 2
    e.attackAt = s.now + attackSpec(e).windup
    return true
  }

  update(s: World, keepDefeated = false) {
    const crew = online(s)
    const player = recorderLure(crew, s.now)
    const hunt = s.recorderHunt
    if (hunt && !hunt.wolf) {
      // Use a gate trail with a clear first bend before the river crossing.
      const wolf = spawnEnemy(
        s,
        'wolf',
        outsideGate(valley.side < 0 ? 'east' : 'west', 18),
        tune.recorderDelay,
      )
      hunt.wolf = wolf.id
      flash(s, 'wolfHowl', wolf)
    }
    const quarry = hunt && crew.find((p) => p.id === hunt.player && p.hp > 0)
    const elves = crew.filter((q) => q.hp > 0 && !indoors(q))
    if (!elves.length && !player && !s.enemies.some((e) => indoors(e) || e.id === hunt?.wolf)) {
      if (this.lures.size) this.pursuit = new Pursuit()
      this.lures.clear()
      if (!keepDefeated) s.enemies = s.enemies.filter((e) => e.hp > 0)
      return cancelAttacks(s)
    }
    for (const p of elves) {
      const cap = maxHealth(s, p)
      if (p.hp < cap && s.now - Math.max(p.hitAt, p.healAt) > 12_000)
        p.hp = Math.min(cap, p.hp + 2 / tune.hz)
    }
    defend(s, elves)
    const rules = rulesFor(s)
    const { speedPercent } = rules
    const siege = s.phase === 'siege'
    if (siege && elves.length && !s.drill && s.now >= this.waveAt) {
      // Keep the morning ceiling even as new helpers arrive. A smaller
      // standing crew still gets the usual breathing space for rescues.
      const crew = Math.min(crewSize(s), elves.length)
      const count = s.enemies.filter((e) => e.kind === 'minion').length
      const wave = reinforcements(rules, crew, crewSize(s))
      if (count < wave.cap) {
        const side = Math.floor((s.now - s.started) / 1000) % 3 === 0 ? 'west' : 'east'
        spawnEnemy(s, 'minion', outsideGate(side))
      }
      this.waveAt = s.now + wave.interval
    }
    for (const e of s.enemies) {
      if (!e.hp || animalHole(s, e.id)) continue
      const hunter = e.id === hunt?.wolf
      // The trail wolf returns to the first musician when the tune ends.
      const musician =
        player?.hp && hearsRecorder(e, player) ? player : hunter && quarry?.hp ? quarry : undefined
      const inside = !!musician && indoors(musician)
      const lure = musician && musician.id + (inside ? ':cabin' : ':yard')
      // Only interrupt attacks and paths for creatures whose target changed.
      if (this.lures.get(e.id) !== lure) {
        cancel(e)
        this.pursuit.paths.delete(e)
        if (lure) this.lures.set(e.id, lure)
        else this.lures.delete(e.id)
      }
      const inCabin = indoors(e)
      if (s.now < e.stunUntil || (s.now < e.readyAt && (hunter || (!musician && !inCabin)))) {
        moveEnemy(s, e)
        continue
      }
      const cfg = creature[e.kind]
      if (e.attackAt) {
        moveEnemy(s, e)
        if (e.attackAt && s.now >= e.attackAt) hit(s, e)
        continue
      }
      // The loft is a separate walkable island. Use the elves' entrance
      // in either direction whenever the target is on the other side.
      const door = inCabin === inside ? undefined : inCabin ? entry : doorstep
      if (door && dist(e, door) <= 1.12) {
        Object.assign(e, inCabin ? doorstep : entry)
        e.slide = null
        this.pursuit.paths.delete(e)
        continue
      }
      const target =
        door ?? musician ?? elves.filter((q) => q.hp > 0).sort((a, b) => dist(a, e) - dist(b, e))[0]
      if (!target) continue
      const d = dist(e, target)
      // Gate wolves can see the whole courtyard, including the far side
      // of the workshop. Wild hunters still need someone on their trail.
      if (!musician && !siege && d > 25 && !(e.raider && inSquare(target))) {
        moveEnemy(s, e)
        continue
      }
      const r = bodyRadius(e.kind)
      // Ignore emplacements while lured, except a wall across the actual path.
      const next = musician ? this.pursuit.next(e, target, r, s.now) : undefined
      const obstruction = s.defenses.find(
        (b) =>
          isBarrier(b) &&
          barrierGap(e, b) < cfg.reach - 0.6 &&
          (!next || crossesBarrier(e, next, b, r)) &&
          clear(e, b, undefined, s, b.id),
      )
      const defense =
        obstruction ??
        (!musician &&
          s.defenses.find(
            (b) =>
              b.kind === 'turret' &&
              b.hp > 0 &&
              dist(e, b) < cfg.reach &&
              clear(e, b, undefined, s, b.id),
          ))
      const goal = defense || target
      const close = !!defense || (!door && d <= cfg.reach && clear(e, target, undefined, s))
      const canAttack = s.now >= e.readyAt && (!door || defense)
      if ((canAttack && this.windup(s, e, musician ? [musician] : elves, goal, close)) || close) {
        moveEnemy(s, e)
        continue
      }
      const destination =
        siege && e.kind === 'santa' && this.opening(s) && !musician
          ? throughGate(e, target)
          : target
      e.yaw = bearing(e, next ?? this.pursuit.next(e, destination, r, s.now))
      const dir = forward(e.yaw)
      const pace = cfg.speed * (1 + speedPercent / 100)
      moveEnemy(s, e, { vx: dir.x * pace, vz: dir.z * pace })
    }
    // Co-op publishes the final damage before removing the local instance.
    if (!keepDefeated) s.enemies = s.enemies.filter((e) => e.hp > 0)
    // Keep broken barricades as scenery. They are no longer solid.
    s.defenses = s.defenses.filter((b) => b.hp > 0 || b.kind === 'barricade')
  }
}
