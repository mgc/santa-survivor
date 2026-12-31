import { animalHole } from './ice.ts'
import { credit } from './stats.ts'
import { flight, launch, trace, embedTime, maxFlight, type ShotTarget } from './bow.ts'
import { crowFall, crowPosition } from './crow-flight.ts'
import { canButcher, carcassTarget, chopCarcass } from './carcasses.ts'
import { awardCrown, loseSkis } from './wearables.ts'
import { shotgun, spread } from './shotgun.ts'
import { melee, quickBlade, recovery, swings, windup, combatNear, type Melee } from './duel.ts'
import { bearing, clamp, dist, forward, type Vec } from './geometry.ts'
import { lower, release } from './hauling.ts'
import { riderLanding } from './horse.ts'
import { blastOre, shakeCluster, spillRider } from './drops.ts'
import { hangingTargets, highIcicles } from './yard.ts'
import { releaseHand, putBarrel } from './inventory.ts'
import { clear, resolve } from './movement.ts'
import { tune } from './rules.ts'
import { actorRise, snowCover, snowDepth } from './snowpack.ts'
import { elevation } from './terrain.ts'
import { logRise } from './timber.ts'
import type { Weapon } from './items.ts'
import { playingRecorder, stopAt, type Elf } from './player.ts'
import {
  online,
  recordFall,
  type Barrel,
  type Corpse,
  type Enemy,
  type Flash,
  type Grenade,
  type Sled,
  type Snowball,
  type World,
} from './world.ts'

export type AttackItem = Weapon | 'axe' | 'pickaxe'
export function isToolWeapon(k: unknown): k is 'axe' | 'pickaxe' {
  return k === 'axe' || k === 'pickaxe'
}
// Fired shots keep their original strength through a weapon swap, a timer
// expiry or even a change of coordinator before they land.
function multiplier(boosted = false) {
  return boosted ? 1 + tune.cocktailGain : 1
}
const snowballAim = { range: 26, arc: 0.065 }
const quickStats = { range: 2.3, damage: 16, cooldown: 560, arc: 0.8 }
export const weaponStats: Record<
  AttackItem,
  { range: number; damage: number; cooldown: number; arc: number }
> = {
  axe: { range: 2.02, damage: 25, cooldown: 860, arc: 0.82 },
  pickaxe: { range: 2.16, damage: 22, cooldown: 900, arc: 0.68 },
  cane: quickStats,
  boneKnife: quickStats,
  sword: { range: 2.65, damage: 26, cooldown: 810, arc: 1.12 },
  bow: { range: 26, damage: 48, cooldown: 360, arc: 0 },
  shotgun,
  grenade: { range: 9, damage: 170, cooldown: 1000, arc: 0.4 },
  snowball: { ...snowballAim, damage: 1, cooldown: 380 },
}
// A full draw takes as much health from Santa as a close shotgun blast.
// The campaign keeps the full crew-scaled siege. Practice uses a fixed goal.
export const santaPracticeGoal = 20 * weaponStats.shotgun.damage
export const bodyRadius = (kind: Enemy['kind']) =>
  kind === 'santa' ? 0.94 : kind === 'bear' ? 0.68 : 0.41

// Foot-level obstacle traces alone miss the crest of a hill or the arched
// bridge. Trace the shallow arc between the two actors at hand height.
function arcFraction(a: Vec & { y?: number }, b: Vec & { y?: number; height?: number }) {
  const steps = Math.ceil(dist(a, b) * 3)
  const start = elevation(a.x, a.z) + (a.y ?? 0) + 1.04
  const end = elevation(b.x, b.z) + (b.height ?? (b.y ?? 0) + 1.04)
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const height = start + (end - start) * t + Math.sin(Math.PI * t) * 0.21
    if (height <= elevation(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return t
  }
  return 1
}
export function clearShot(a: Vec, b: Vec, s: World) {
  return clear(a, b, undefined, s) && arcFraction(a, b) === 1
}

export function flash(
  s: World,
  kind: Flash['kind'],
  at: Vec,
  from: Vec = at,
  details?: Pick<
    Flash,
    | 'damage'
    | 'shotPower'
    | 'spread'
    | 'victimId'
    | 'barrelId'
    | 'crowId'
    | 'height'
    | 'enemyKind'
    | 'enemyId'
    | 'weapon'
  >,
) {
  s.flashes.push({
    id: ++s.serial,
    at: s.now,
    kind,
    x: at.x,
    z: at.z,
    from: { x: from.x, z: from.z },
    ...details,
  })
}

function impactAngle(from: Vec, p: Elf | Enemy) {
  return from.x === p.x && from.z === p.z ? p.yaw + Math.PI : bearing(from, p)
}

function spill(s: World, p: Elf | Enemy, damage: number, from: Vec) {
  // All clients reconstruct the same arc without streaming the particles.
  s.blood.push([
    ++s.serial,
    s.now,
    Math.round(p.x * 100),
    Math.round(p.z * 100),
    'y' in p ? Math.round(p.y * 100) : 0,
    Math.round(impactAngle(from, p) * 100),
    damage,
  ])
  if (s.blood.length > tune.maxSpills) s.blood.shift()
}

export function vulnerable(p: Elf, now: number) {
  return p.hp > 0 && p.connected && (!p.healAt || now - p.healAt >= 2_000)
}

// Capture the contact before a knockout or a mitten knocks the instrument
// out of the musician's hands. Silent carriers and blocked hits stay quiet.
export function squeak(s: World, p: Elf) {
  if (playingRecorder(p)) flash(s, 'recorderSqueak', p, p, { victimId: p.id })
}

// Armor covers hostile attacks, including the damage that gets past a guard.
// Ice, crashes and friendly fire keep their own rules.
export function enemyHit(s: World, p: Elf, damage: number, from: Vec) {
  return hurt(s, p, p.armor ? damage * (1 - tune.armorReduction) : damage, from)
}

export function hurt(s: World, p: Elf, damage: number, from: Vec = p, spray = true) {
  if (damage <= 0 || !vulnerable(p, s.now)) return false
  squeak(s, p)
  if (spray) spill(s, p, damage, from)
  p.hp = Math.max(0, p.hp - damage)
  p.hitAt = s.now
  p.sleepRound = null
  if (!p.hp) {
    credit(s, p.id, 'nearDeaths')
    flash(s, 'down', p, from, { victimId: p.id })
    p.trap = null
    p.revive = null
    p.drawing = null
    p.impactAt = 0
    releaseHand(s, p)
    release(s, p)
  }
  return true
}

// Only the coordinator rolls, once per pass. Keep a safe entry with the
// player so a change of coordinator can't roll again under the same ice.
export function walkUnderIce(s: World, players: Elf[], roll: () => number) {
  for (const p of players) {
    if (p.underIcicle?.hitAt) continue
    const cluster = highIcicles.find((q) => s.patches[q.id] && dist(p, q) <= 0.86)
    if (!cluster) {
      p.underIcicle = null
      continue
    }
    if (p.underIcicle?.id === cluster.id) continue
    p.underIcicle = { id: cluster.id }
    if (p.on || p.horse || p.sled || p.y || !vulnerable(p, s.now) || roll() >= 0.6) continue
    // The leading tip reaches head height about one stride after the snap.
    // The rest of the cluster continues down to the snow.
    const hitAt = s.now + 180
    p.underIcicle.hitAt = hitAt
    flash(s, 'icicle', cluster, p, { height: cluster.height, victimId: p.id })
    shakeCluster(s, cluster, p, s.patches[cluster.id], hitAt)
  }
}

export function settleIcicle(s: World, p: Elf) {
  const pending = p.underIcicle
  if (!pending?.hitAt || s.now < pending.hitAt) return
  p.underIcicle = null
  hurt(s, p, tune.maxHealth, highIcicles.find((q) => q.id === pending.id))
}

// A lethal cut already has a full knockdown scream.
export function cutElf(s: World, p: Elf, damage: number, from: Vec, weapon?: Melee) {
  if (!hurt(s, p, damage, from)) return false
  if (p.hp) flash(s, 'cut', p, from, { victimId: p.id, weapon })
  return true
}

function knockLanding(s: World, p: Elf, push: Vec) {
  const to = { x: p.x, z: p.z }
  for (let i = 0; i < 12; i++) {
    const q = { x: to.x + push.x / 12, z: to.z + push.z / 12 }
    resolve(q, tune.radius, s)
    if (!clear(to, q, undefined, s)) break
    Object.assign(to, q)
  }
  return to
}

export function hurtRider(s: World, p: Elf, from: Vec, ride: 'skis' | 'sled' | 'horse') {
  const knockOut = ride !== 'skis' && s.difficulty !== 'easy'
  hurt(s, p, knockOut ? p.hp : tune.maxHealth * tune.crashDamage, from, false)
}

function throwOff(s: World, p: Elf, to: Vec, ride: 'skis' | 'sled') {
  const from = { x: p.x, y: p.y, z: p.z }
  lower(s, p)
  spillRider(s, p, to)
  p.sled = 0
  p.pushing = false
  stopAt(p, to)
  if (ride === 'skis') loseSkis(s, p, from)
  p.knock = { id: ++s.serial, at: s.now, from, to, cause: 'fall', ride }
  hurtRider(s, p, from, ride)
}

// The worker commits a crash once. Prediction only stops at the obstacle.
export function crashSkis(s: World, p: Elf, rebound: Vec) {
  const to = knockLanding(s, p, { x: rebound.x * 1.85, z: rebound.z * 1.85 })
  throwOff(s, p, to, 'skis')
}

export function crashSled(s: World, v: Sled) {
  const { riders, pusher } = v
  v.riders = []
  v.pusher = ''
  v.vx = v.vz = v.turnRate = 0
  v.gliding = false
  v.crashAt = s.now
  // Throw the riders off opposite sides and the pusher back from the
  // handles. Strapped cargo stays aboard even if a rider is knocked out.
  for (const [i, id] of riders.entries()) {
    const p = s.players[id]
    throwOff(s, p, riderLanding(s, p, v, i ? 1 : -1, true), 'sled')
  }
  if (pusher) {
    const p = s.players[pusher]
    const dir = forward(v.yaw)
    throwOff(s, p, knockLanding(s, p, { x: -dir.x * 1.85, z: -dir.z * 1.85 }), 'sled')
  }
}

// A falling trunk, a high-speed hit and a powder blast share a landing.
// hurt drops gear and unseats riders before we sweep the path past obstacles.
export function knockDown(s: World, p: Elf, id: number, push: Vec, source: Vec) {
  const from = { x: p.x, y: p.y + logRise(s, p), z: p.z }
  if (!hurt(s, p, p.hp, source)) return false
  const to = knockLanding(s, p, push)
  p.knock = { id, at: s.now, from, to }
  p.x = to.x
  p.z = to.z
  p.vx = p.vz = p.vy = p.y = 0
  return true
}

// Preserve the player behind a delayed blast. Environmental impacts and
// automatic defenses have no player to credit.
function attacker(from: Vec) {
  if ('id' in from && typeof from.id === 'string') return from.id
  if ('owner' in from && typeof from.owner === 'string') return from.owner
  if ('ignitedBy' in from && typeof from.ignitedBy === 'string') return from.ignitedBy
}

export function strike(
  s: World,
  e: Enemy,
  damage: number,
  from: Vec,
  push = 0,
  automatic = false,
  cue?:
    | { kind: 'counter' | 'cut' | 'chop'; weapon?: Melee }
    | { kind: 'glance' | 'teamSlap' | 'snow' | 'turret' },
  coordinator = true,
) {
  if (!e.hp) return
  // Defenses buy rescue time and clear minions. Santa must be driven over
  // the retreat mark by the elves rather than an unattended timer.
  const floor = e.kind === 'santa' ? s.retreat + Number(automatic) : 0
  const hp = e.hp
  e.hp = Math.max(Math.min(floor, e.hp), e.hp - damage)
  if (hp > e.hp && (cue?.kind === 'cut' || cue?.kind === 'counter' || cue?.kind === 'chop'))
    spill(s, e, hp - e.hp, from)
  const { x, z } = e
  e.hitAt = s.now
  const by = automatic ? undefined : attacker(from)
  // The coordinator may reconstruct the fall of an already removed
  // animal after merging two hits. Both hits were credited at impact.
  if (by && s.enemies.includes(e)) credit(s, by, 'damage', hp - e.hp)
  if (e.kind === 'bear') e.hitBy = by
  // Record HP actually lost, including the retreat floor. Snow has its
  // own contact flash, so it carries the number there instead.
  const santa = e.kind === 'santa' && hp > e.hp
  const wolfDeath = e.kind === 'wolf' && !e.hp
  // One turret cue drives the muzzle, ball and impact. A generic hit
  // here would put a second spray on the enemy before the ball lands.
  if (cue?.kind === 'turret') flash(s, 'turret', e, from, { enemyKind: e.kind, enemyId: e.id })
  if (wolfDeath || (cue?.kind !== 'snow' && cue?.kind !== 'turret'))
    flash(
      s,
      wolfDeath ? 'wolfDeath' : (cue?.kind ?? 'hit'),
      e,
      from,
      cue || santa
        ? {
            victimId: attacker(from),
            enemyKind: e.kind,
            ...(santa ? { damage: hp - e.hp } : {}),
            ...(cue && 'weapon' in cue ? { weapon: cue.weapon } : {}),
          }
        : undefined,
    )
  if (push > 0 && e.kind !== 'santa' && !animalHole(s, e.id)) {
    const aim = forward(bearing(from, e)),
      k = push / (e.kind === 'bear' ? 18 : 9)
    for (let i = 0; i < 9; i++) {
      e.x += aim.x * k
      e.z += aim.z * k
      resolve(e, bodyRadius(e.kind), s)
    }
    if (e.kind !== 'bear' || push >= 1.5) {
      e.stunUntil = Math.max(e.stunUntil, s.now + 270)
      e.attackAt = 0
      e.readyAt = Math.max(e.readyAt, s.now + 600)
    }
  }
  if (!e.hp && e.kind !== 'santa') {
    // Keep the new position reached by the normal obstacle-resolved push.
    // Reconstruct a side fall even if the final shot was head on.
    const lateral = Math.sin(bearing({ x, z }, from) - e.yaw)
    const body: Corpse = {
      ...(by ? { by } : {}),
      id: e.id,
      kind: e.kind,
      at: s.now,
      yaw: e.yaw,
      side: Math.abs(lateral) > 0.08 ? Math.sign(lateral) : e.id % 2 ? 1 : -1,
      x: e.x,
      z: e.z,
      dx: e.x - x,
      dz: e.z - z,
    }
    recordFall(s, body)
    // Guests show the fall immediately. Only the coordinator swaps the
    // finisher's hat so simultaneous kills cannot knock off two hats.
    if (body.kind === 'bear' && (coordinator || s.drill)) awardCrown(s, body)
  }
}
export const blastRadius = 4.45
export const throwWindup = 160
export const snowballWindup = 80
export const snowballRadius = 0.17
const snowballSpeed = 44
const snowballGravity = 16

// One arc for drawing, contact checks and trails on every client.
export function throwPoint(g: Grenade | Snowball, at: number, out: Vec & { y: number }, cover = 0) {
  const snow = 'landAt' in g
  const span = (snow ? g.landAt : g.explodeAt) - g.releaseAt
  const u = clamp((at - g.releaseAt) / span, 0, 1)
  const t = (span / 1000) * u
  out.x = g.from.x + (g.x - g.from.x) * u
  if (snow) out.y = g.from.y + t * (g.vy - 0.5 * snowballGravity * t)
  else {
    const endY = elevation(g.x, g.z) + snowDepth(g.x, g.z, cover) + 0.14
    out.y = g.from.y + (endY - g.from.y) * u + 25 * (span / 1000) ** 2 * u * (1 - u)
  }
  out.z = g.from.z + (g.z - g.from.z) * u
  return out
}

function snowContact(s: World, g: Snowball, previous: number) {
  if (s.now < g.releaseAt) return
  const end = Math.min(s.now, g.landAt)
  const start = clamp(previous, g.releaseAt, end)
  const damage = weaponStats.snowball.damage * multiplier(g.boosted)
  const cover = snowCover(s)
  const people = online(s).filter((p) => p.hp && p.id !== g.owner)
  // Sweep a slow tick in short segments so the ball can't skip a body.
  const steps = Math.max(1, Math.ceil(((end - start) * snowballSpeed) / (1000 * snowballRadius)))
  const pos: Vec & { y: number; santaDamage?: number } = throwPoint(g, start, { ...g.from })
  const last = { ...pos }
  for (let i = 0; i <= steps; i++) {
    const at = start + (end - start) * (i / steps)
    if (s.phase === 'working' && at >= s.deadline) return
    throwPoint(g, at, pos)
    const hit = (v: Elf | Enemy | Barrel, radius: number, height: number, base = 0) => {
      if (dist(pos, v) > radius + snowballRadius) return false
      const dy = pos.y - elevation(v.x, v.z) - actorRise(s, v, cover) - base
      return dy >= -snowballRadius && dy <= height + snowballRadius && clear(pos, v, undefined, s)
    }
    if (!clear(last, pos, undefined, s)) return last
    const elf = people.find((p) => hit(p, tune.radius, 1.83, p.y))
    if (elf) {
      hurt(s, elf, damage, g.from, false)
      return pos
    }
    const foe = s.enemies.find(
      (e) =>
        e.hp &&
        hit(e, bodyRadius(e.kind), e.kind === 'santa' ? 3.7 : e.kind === 'wolf' ? 1.1 : 1.75),
    )
    if (foe) {
      // The ball's endpoint is beyond the victim. Push from the throwing hand.
      const source = { ...g.from, owner: g.owner }
      const push = foe.kind === 'wolf' || foe.kind === 'bear' ? 1.6 : 0
      if (push) foe.slide = null
      const hp = foe.hp
      strike(s, foe, damage, source, push, false, { kind: 'snow' })
      if (foe.kind === 'santa' && hp > foe.hp) pos.santaDamage = hp - foe.hp
      return pos
    }
    if (
      s.barrels.some((b) => hit(b, 0.43, 1.2)) ||
      pos.y <= elevation(pos.x, pos.z) + snowDepth(pos.x, pos.z, cover) + snowballRadius ||
      at >= g.landAt
    )
      return pos
    Object.assign(last, pos)
  }
}

export function advanceSnowballs(s: World, previous: number) {
  for (let i = s.snowballs.length - 1; i >= 0; i--) {
    const g = s.snowballs[i]
    const pos = snowContact(s, g, previous)
    if (!pos) continue
    s.snowballs.splice(i, 1)
    flash(s, 'snow', pos, g.from, {
      height: pos.y - elevation(pos.x, pos.z),
      ...(pos.santaDamage ? { enemyKind: 'santa', damage: pos.santaDamage } : {}),
    })
  }
}

export const barrelRadius = 5.4
const blastReach = (at: Vec) => ('explosive' in at ? barrelRadius : blastRadius)
export function inBlast(s: World, at: Vec, q: Vec, radius = blastReach(at)) {
  return dist(q, at) < radius && clear(at, q, undefined, s)
}

// A second hit never restarts a burning fuse. The absolute deadline remains
// visible to anyone joining after the short ignition event has expired.
export function ignite(s: World, b: Barrel, from: Vec) {
  if (b.explodeAt !== undefined || !s.barrels.includes(b)) return
  if (b.carrier) putBarrel(s, b)
  const by = attacker(from)
  if (by) b.ignitedBy = by
  b.explodeAt = s.now + tune.barrelFuse
  flash(s, 'fuse', b, from, { barrelId: b.id })
}
export function detonate(s: World, b: Barrel) {
  const i = s.barrels.indexOf(b)
  if (i < 0) return
  if (b.carrier) putBarrel(s, b)
  s.barrels.splice(i, 1)
  blast(s, b)
}
export function detonateDue(s: World) {
  // Each throw owns a fixed landing spot. Check who is still inside it
  // when it lands, even if the thrower moved, fell or left the room.
  for (let i = s.grenades.length - 1; i >= 0; i--) {
    const g = s.grenades[i]
    if (g.explodeAt > s.now || (s.phase === 'working' && g.explodeAt >= s.deadline)) continue
    s.grenades.splice(i, 1)
    blast(s, g, weaponStats.grenade.damage, multiplier(g.boosted))
  }
  for (let i = s.barrels.length - 1; i >= 0; i--) {
    const b = s.barrels[i]
    if (b.explodeAt === undefined || b.explodeAt > s.now) continue
    if (s.phase === 'working' && b.explodeAt >= s.deadline) continue
    detonate(s, b)
  }
}
export function blast(s: World, at: Vec | Barrel, damage = 120, scale = 1) {
  const radius = blastReach(at)
  flash(s, 'blast', at, at, 'explosive' in at ? { barrelId: at.id } : undefined)
  // Check the whole stack before releasing anyone. Hit riders first so
  // stepping down from a carrier cannot move them out of the blast.
  const hit = online(s).filter((p) => p.hp && inBlast(s, at, p, radius))
  if ('explosive' in at) {
    blastOre(s, at, radius)
    // Unseat the passenger first so they don't move into the driver's seat mid-blast.
    hit.sort((a, b) => b.y - a.y || Number(b.horse === 'rear') - Number(a.horse === 'rear'))
    for (const p of hit) {
      const dir = forward(impactAngle(at, p))
      knockDown(s, p, at.id, { x: 2 * dir.x, z: 2 * dir.z }, at)
    }
  } else {
    for (const p of hit) hurt(s, p, Math.ceil(damage * 0.36) * scale, at)
  }
  for (const e of s.enemies) if (inBlast(s, at, e, radius)) strike(s, e, damage * scale, at, 2)
  // Cover shields everything behind it from this wave, even if destroyed
  // by the blast. Any barrel caught in the wave gets its own full warning.
  for (const b of s.barrels) if (inBlast(s, at, b, radius)) ignite(s, b, at)
  const exposed = s.defenses.filter(
    (v) => v.hp && dist(v, at) < radius && clear(at, v, undefined, s, v.id),
  )
  for (const v of exposed) {
    v.hp = Math.max(0, v.hp - 60)
    v.hitAt = s.now
  }
}

// Arc and target checks are read-only. The HUD uses these same functions
// to warn the shooter. An actual attack always resolves again in the room.
export function flightEnd(s: World, p: Elf, k: Weapon): Vec & { height?: number } {
  const cfg = weaponStats[k]
  // Aim at the first visible body's present location, never track it in flight.
  if (k === 'snowball') {
    const hit = shotTargets(s, p, k)[0]
    if (hit) {
      const rise = 'height' in hit ? 0 : actorRise(s, hit)
      const height = rise + ('y' in hit ? hit.y + 1.04 : 'kind' in hit && hit.kind === 'wolf' ? 0.72 : 1)
      // The near side of a target can be in range even when its centre isn't.
      const reach = Math.min(1, cfg.range / dist(p, hit))
      return { x: p.x + (hit.x - p.x) * reach, z: p.z + (hit.z - p.z) * reach, height }
    }
  }
  if (k === 'bow') {
    const a = launch(s, p, s.now)
    return trace(s, a, 0, maxFlight)?.point ?? flight(a, maxFlight)
  }
  const f = forward(p.yaw)
  const end = { x: p.x, z: p.z }
  // Resolve static cover in short segments. Grenades burst against cover.
  for (let i = 0; i < Math.ceil(cfg.range * 3); i++) {
    const d = Math.min((i + 1) / 3, cfg.range)
    const next = { x: p.x + f.x * d, z: p.z + f.z * d }
    if (!clear(end, next, undefined, s)) break
    Object.assign(end, next)
  }
  if (k !== 'grenade') {
    const t = arcFraction(p, end)
    end.x = p.x + (end.x - p.x) * t
    end.z = p.z + (end.z - p.z) * t
  }
  return end
}

// Aim through the visible target at chest height. Once the mitten lets go,
// the same initial velocity drives the drawn ball and the room's hit checks.
// If the target ducks away, continue down to the snow or the range limit.
function launchSnowball(s: World, p: Elf, toss: Omit<Snowball, 'landAt' | 'vy'>, height?: number) {
  const { from } = toss
  const distance = dist(p, toss)
  // If the extended mitten clips cover, use the same clear line as the bow.
  if (
    distance < dist(p, from) ||
    !clear(p, from, undefined, s) ||
    (height !== undefined && !clear(from, toss, undefined, s))
  )
    Object.assign(from, { x: p.x, z: p.z })
  const terrain = elevation(toss.x, toss.z)
  const ground = terrain + snowDepth(toss.x, toss.z, snowCover(s))
  const time = Math.max(0.015, dist(from, toss) / snowballSpeed)
  // Meet cover at chest height. Only an open miss aims down at the snow.
  const aimY = height === undefined
    ? ground + (distance < snowballAim.range - 0.01 ? 1.04 : snowballRadius)
    : terrain + height
  const vy = (aimY - from.y) / time + 0.5 * snowballGravity * time
  let duration = time
  if (height !== undefined) {
    const drop = from.y - ground - snowballRadius
    const landing =
      (vy + Math.sqrt(Math.max(0, vy * vy + 2 * snowballGravity * drop))) / snowballGravity
    const limit = time + (snowballAim.range - distance) / snowballSpeed
    duration = Math.min(landing, limit)
    toss.x = from.x + (toss.x - from.x) * (duration / time)
    toss.z = from.z + (toss.z - from.z) * (duration / time)
  }
  s.snowballs.push({ ...toss, vy, landAt: toss.releaseAt + duration * 1000 })
}

export function shotTargets(s: World, p: Elf, k: AttackItem) {
  if (k === 'grenade') return []
  if (k === 'bow') {
    const q = trace(s, launch(s, p, s.now), 0, maxFlight)?.target
    return q ? [q] : []
  }
  const cfg = weaponStats[k]
  const ranged = k === 'shotgun'
  const friends = isToolWeapon(k) ? [] : online(s).filter((q) => q.id !== p.id)
  const candidates: ShotTarget[] = [...s.enemies, ...friends, ...s.barrels]
  // The shotgun follows the height of birds and clusters. Each cluster
  // contributes one contact, regardless of the number of pellets.
  if (ranged) {
    for (const q of hangingTargets) if (s.patches[q.id]) candidates.push(q)
    for (const c of s.crows) {
      const { x, y, z } = crowPosition(c, s.now, s)
      candidates.push({ id: c.id, crow: c, x, z, height: y })
    }
  }
  const targets = candidates
    .filter((q) => {
      const r = 'kind' in q ? bodyRadius(q.kind) : 0.4
      const d = dist(p, q)
      return (
        (!('hp' in q) || q.hp > 0) &&
        d <= cfg.range + r &&
        Math.cos(bearing(p, q) - p.yaw) >= Math.cos(cfg.arc + Math.atan2(r, d)) &&
        (ranged || k === 'snowball' ? clearShot(p, q, s) : clear(p, q, undefined, s))
      )
    })
    .sort((a, b) => dist(a, p) - dist(b, p))
  return k === 'snowball' || quickBlade(k) || isToolWeapon(k) ? targets.slice(0, 1) : targets
}

export function readyAt(p: Elf, k: AttackItem) {
  if (!p.fireAt) return 0
  return p.fireAt + (p.melee ? recovery(p.melee) : weaponStats[k].cooldown)
}

export function meleeNear(s: World, p: Elf, k: Melee) {
  return combatNear(s, p) || (canButcher(k) && !!carcassTarget(s, p))
}

// Predict the same overhead chop on the local client as in the room.
// Lock onto an existing body so a killing blow cannot harvest it too.
export function beginSwing(s: World, p: Elf, k: Melee, now: number) {
  const body = canButcher(k) ? carcassTarget(s, p) : undefined
  if (!body && !combatNear(s, p)) return
  const m = windup(p, k, now, p.yaw)
  if (body && !shotTargets(s, p, k).length) m.carcass = body.id
  return m
}

export function fire(s: World, p: Elf, k: AttackItem, coordinator = true) {
  const cfg = weaponStats[k]
  if (s.now < readyAt(p, k)) return
  if (k === 'bow' && (!p.drawing || p.drawing.item !== p.hand?.id)) return
  p.melee = (melee(k) && beginSwing(s, p, k, s.now)) || null
  p.fireAt = s.now
  p.face = p.aim = p.yaw
  if (p.melee) return
  const boosted = p.cocktailUntil > s.now
  if (k === 'bow') {
    const a = launch(s, p, s.now)
    if (boosted) a.boosted = true
    a.id = ++s.serial
    s.arrows[a.id] = a
    p.shotPower = a.power
    p.drawing = null
    flash(s, 'bow', a.from, p, { victimId: p.id, shotPower: a.power })
    return
  }
  if (k === 'grenade' || k === 'snowball') {
    const landing = flightEnd(s, p, k)
    const releaseAt = s.now + (k === 'snowball' ? snowballWindup : throwWindup)
    const aim = forward(p.yaw)
    const toss = {
      ...(boosted && { boosted: true as const }),
      x: landing.x,
      z: landing.z,
      id: p.hand!.id,
      owner: p.id,
      from: {
        x: p.x + 0.39 * aim.x - 0.33 * aim.z,
        y: elevation(p.x, p.z) + actorRise(s, p) + p.y + 1.61,
        z: p.z + 0.39 * aim.z + 0.33 * aim.x,
      },
      releaseAt,
    }
    if (k === 'snowball') launchSnowball(s, p, toss, landing.height)
    else
      s.grenades.push({ ...toss, explodeAt: releaseAt + Math.round(300 + 46 * dist(p, landing)) })
    p.hand = null
    return
  }
  const targets = shotTargets(s, p, k)
  const spray = k === 'shotgun' ? spread(s, p, targets) : undefined
  const push = quickBlade(k) ? 2 : k === 'shotgun' ? 1.4 : isToolWeapon(k) ? 0.6 : 0
  for (const q of targets) {
    if ('kind' in q) {
      strike(s, q, cfg.damage * multiplier(boosted), p, push, false, undefined, coordinator)
    } else if ('patch' in q) {
      shakeCluster(s, q, p)
    } else if ('crow' in q) {
      s.crows = s.crows.filter((c) => c.id !== q.id)
      recordFall(s, { ...crowFall(s, q.crow, p), by: p.id })
      flash(s, 'crowDown', q, p, { crowId: q.id, height: q.height, victimId: p.id })
    } else if ('hp' in q) hurt(s, q, Math.ceil(cfg.damage * 0.45) * multiplier(boosted), p)
    else ignite(s, q, p)
  }
  if (spray) {
    const first = targets[0]
    flash(s, 'shotgun', spray.muzzle, p, {
      spread: spray,
      victimId: p.id,
      ...(first && 'crow' in first ? { height: first.height } : {}),
    })
  }
}

// Contact is evaluated once in the room, after the attacker has committed.
// The same sector used by the friendly-fire preview covers the whole swing.
export function contact(s: World, p: Elf, k: Melee, coordinator = true) {
  const m = p.melee!
  const cfg = swings[k]
  const scale = multiplier(p.cocktailUntil > m.at)
  const targets = shotTargets(s, { ...p, yaw: m.aim }, k)
  if (m.carcass !== undefined) {
    const body = carcassTarget(s, { ...p, yaw: m.aim })
    if (body?.id === m.carcass && !targets.length && canButcher(k)) {
      chopCarcass(s, p, body, coordinator)
      m.hit = s.now
    }
    return
  }
  for (const q of targets) {
    if ('kind' in q) {
      const open = (q.opening ?? 0) > s.now
      const heavy = k === 'sword' && m.combo === 3
      const stagger =
        (q.kind === 'wolf' || q.kind === 'minion') &&
        (heavy || quickBlade(k)) &&
        s.now >= (q.resistedUntil ?? 0)
      if (stagger) q.resistedUntil = s.now + 2050
      // Preserve the value of bringing workshop weapons to the long siege.
      const base = q.kind === 'santa' ? (quickBlade(k) ? 12 : weaponStats[k].damage) : cfg.damage
      const amount = base + (open ? cfg.counter - cfg.damage : 0) + (heavy ? 12 : 0)
      q.recoil = Math.sin(bearing(q, p) - q.yaw) >= 0 ? -1 : 1
      strike(
        s,
        q,
        amount * scale,
        p,
        stagger ? (heavy ? 0.85 : 1.35) : 0,
        false,
        { kind: open ? 'counter' : isToolWeapon(k) ? 'chop' : 'cut', weapon: k },
        coordinator,
      )
      q.opening = 0
      m.hit = s.now
    } else if ('hp' in q) cutElf(s, q, Math.ceil(weaponStats[k].damage * 0.45) * scale, p, k)
    else if ('explosive' in q) ignite(s, q, p)
  }
}

// Only the coordinator resolves collisions. Each peer renders from the
// immutable launch until the impact arrives. No per-tick document writes.
export function advanceArrows(s: World, times: Map<number, number>) {
  for (const id of times.keys()) if (!s.arrows[id]) times.delete(id)
  for (const a of Object.values(s.arrows)) {
    if (a.impact) {
      if (s.now - a.impact.at >= embedTime) delete s.arrows[a.id]
      continue
    }
    const end = Math.min(
      maxFlight,
      (s.phase === 'working' ? Math.min(s.now, s.deadline - 1) : s.now) - a.at,
    )
    const start = times.get(a.id) ?? 0
    if (end <= start) continue
    const hit = trace(s, a, start, end)
    if (!hit) {
      if (end >= maxFlight) delete s.arrows[a.id]
      else times.set(a.id, end)
      continue
    }
    times.delete(a.id)
    const { point, target: q } = hit
    const at = a.at + hit.ms
    a.impact = { ...point, at }
    const source = { ...a.from, owner: a.owner }
    const strength = 0.1 + 0.9 * a.power
    let damage = 0
    if (q && 'kind' in q) {
      // Store the contact relative to the victim before knockback.
      a.impact = {
        ...point,
        at,
        enemy: q.id,
        ...(hit.head ? { head: true as const } : {}),
        yaw: q.yaw,
        x: point.x - q.x,
        z: point.z - q.z,
        y: point.y - elevation(q.x, q.z) - actorRise(s, q),
      }
      const hp = q.hp
      const base = q.kind === 'santa' ? weaponStats.shotgun.damage : weaponStats.bow.damage
      const shot = Math.round(base * strength) * multiplier(a.boosted)
      strike(s, q, shot, source, a.power < 0.35 ? 0 : 1.85 * a.power ** 2)
      damage = hp - q.hp
    } else if (q && 'patch' in q) {
      shakeCluster(s, q, source)
      delete s.arrows[a.id]
    } else if (q && 'crow' in q) {
      s.crows = s.crows.filter((c) => c.id !== q.id)
      recordFall(s, { ...crowFall(s, q.crow, source, at), by: a.owner })
      a.impact.crow = q.id
      flash(s, 'crowDown', q, source, { crowId: q.id, height: q.height, victimId: a.owner })
    } else if (q && 'hp' in q) {
      const hp = q.hp
      hurt(s, q, Math.ceil(11 * strength) * multiplier(a.boosted), source)
      damage = hp - q.hp
      delete s.arrows[a.id]
    } else if (q) {
      ignite(s, q, source)
      delete s.arrows[a.id]
    }
    flash(s, 'arrowHit', point, source, {
      damage,
      ...(q && 'kind' in q && q.kind === 'santa' ? { enemyKind: q.kind } : {}),
      shotPower: a.power,
      height: point.y - elevation(point.x, point.z),
      victimId: a.owner,
    })
  }
}
