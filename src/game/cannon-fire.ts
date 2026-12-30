import {
  bedding,
  boreHeight,
  borePitch,
  muzzleLength,
  reloadMs,
  type Cannon,
  type Mount,
  type Shot,
} from './cannon-body.ts'
import { crowFall, crowPosition } from './crow-flight.ts'
import { barrelRadius, bodyRadius, flash, ignite, strike } from './damage.ts'
import { dist, forward, gap, type Vec } from './geometry.ts'
import { barrierGap, isBarrier, solid } from './movement.ts'
import { tune } from './rules.ts'
import { actorRise, snowCover, snowDepth } from './snowpack.ts'
import { elevation, limits } from './terrain.ts'
import { recordFall, type World } from './world.ts'
import { nearby, smallTrees } from './yard.ts'

const speed = 56
export const ballRadius = 0.29
export function cannonDamage(difficulty: World['difficulty'], maxHp: number) {
  return Math.ceil(maxHp * { easy: 0.2, medium: 0.12, hard: 0.04 }[difficulty])
}

// Launch from the barrel's lip including the slope under the timber.
export function muzzle(m: Mount, cover = 0) {
  const bed = bedding(m, cover)
  const f = forward(m.yaw)
  const pitch = bed.pitch + borePitch
  const axisHeight = boreHeight * Math.cos(bed.roll)
  const ahead = muzzleLength * Math.cos(pitch) - axisHeight * Math.sin(bed.pitch)
  const across = -boreHeight * Math.sin(bed.roll)
  return {
    from: {
      x: m.x + f.x * ahead - f.z * across,
      z: m.z + f.z * ahead + f.x * across,
      y: bed.y + axisHeight * Math.cos(bed.pitch) + muzzleLength * Math.sin(pitch),
    },
    yaw: m.yaw,
    pitch,
  }
}
export function fireCannon(s: World, c: Cannon, owner: string) {
  const shot = (c.shot = { ...muzzle(c.motion, snowCover(s)), owner, id: ++s.serial, at: s.now })
  c.readyAt = s.now + reloadMs
  flash(s, 'cannon', shot.from, c.motion, {
    height: shot.from.y - elevation(shot.from.x, shot.from.z),
    victimId: owner,
  })
}
export function ballAt(shot: ReturnType<typeof muzzle>, ms: number) {
  const t = Math.max(0, ms) / 1000
  const d = speed * Math.cos(shot.pitch) * t
  return {
    x: shot.from.x + Math.sin(shot.yaw) * d,
    z: shot.from.z - Math.cos(shot.yaw) * d,
    y: shot.from.y + speed * Math.sin(shot.pitch) * t - 0.5 * tune.gravity * t * t,
  }
}

function collision(s: World, q: Vec & { y: number }, at: number) {
  const height = q.y - elevation(q.x, q.z)
  const cover = snowCover(s, at)
  const depth = snowDepth(q.x, q.z, cover)
  if (
    height <= ballRadius + depth ||
    q.x <= limits.left ||
    q.x >= limits.right ||
    q.z <= limits.north ||
    q.z >= limits.south
  )
    return true
  for (const b of nearby(q.x, q.z, ballRadius)) {
    if (height > b.h + ballRadius || gap(q, b) > ballRadius || !solid(b, s)) continue
    if (b.site && (s.timber[b.site]?.fall || (s.patches[b.site] === 0 && smallTrees.has(b.site))))
      continue
    return true
  }
  for (const b of s.defenses)
    if (isBarrier(b) && height <= 1.7 + depth + ballRadius && barrierGap(q, b) <= ballRadius) return true
  // A close pass through fur or a wing should count even between poses.
  for (const e of s.enemies) {
    if (!e.hp || dist(q, e) > bodyRadius(e.kind) + 0.61) continue
    const top = e.kind === 'santa' ? 4.9 : e.kind === 'wolf' ? 1.32 : e.kind === 'bear' ? 2.06 : 1.7
    if (q.y - elevation(e.x, e.z) - actorRise(s, e, cover) <= top + 0.61) return true
  }
  for (const b of s.barrels)
    if (dist(q, b) < 0.5 + ballRadius && height - actorRise(s, b, cover) < 1.2 + ballRadius + (b.carrier ? 0.6 : 0))
      return true
  for (const c of s.crows) {
    const bird = crowPosition(c, at, s)
    if (dist(q, bird) < 0.87 && Math.abs(q.y - elevation(bird.x, bird.z) - bird.y) < 0.83)
      return true
  }
  return false
}

function explode(s: World, shot: Shot, hit: NonNullable<Shot['impact']>) {
  shot.impact = hit
  const dir = forward(shot.yaw)
  const source = { ...shot.from, owner: shot.owner }
  flash(s, 'cannonHit', hit, source, { height: hit.y - elevation(hit.x, hit.z) })
  for (const e of s.enemies) {
    if (!e.hp || dist(e, hit) > barrelRadius) continue
    if (e.kind !== 'santa') {
      strike(s, e, e.hp, source, 1.85)
      continue
    }
    // A hit buys space and interrupts any attack, even on Hard.
    strike(s, e, cannonDamage(s.difficulty, e.maxHp), source)
    e.attackAt = 0
    delete e.attack
    e.stunUntil = Math.max(e.stunUntil, s.now + 1050)
    e.readyAt = Math.max(e.readyAt, e.stunUntil)
    e.shove = { vx: dir.x * 24, vz: dir.z * 24 }
  }
  s.crows = s.crows.filter((bird) => {
    const q = crowPosition(bird, hit.at, s)
    if (Math.hypot(dist(q, hit), q.y + elevation(q.x, q.z) - hit.y) > barrelRadius) return true
    recordFall(s, { ...crowFall(s, bird, source, hit.at), by: shot.owner })
    flash(s, 'crowDown', q, source, { crowId: bird.id, height: q.y, victimId: shot.owner })
    return false
  })
  for (const b of s.barrels) if (dist(b, hit) < barrelRadius) ignite(s, b, source)
}

export function advanceCannonball(s: World, previous: number) {
  const shot = s.cannon?.shot
  if (!shot || shot.impact) return
  // Sweep the interval rather than testing endpoints ~1.87 m apart.
  const end = Math.min(s.now, s.phase === 'working' ? s.deadline : Infinity, shot.at + 3200)
  for (let at = Math.max(previous, shot.at); at < end;) {
    at = Math.min(end, at + (1000 * 0.14) / speed)
    const q = ballAt(shot, at - shot.at)
    if (at === shot.at + 3200 || collision(s, q, at)) {
      explode(s, shot, { ...q, at })
      break
    }
  }
}
