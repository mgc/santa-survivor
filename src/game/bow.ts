import { crowPosition } from './crow-flight.ts'
import { bearing, clamp, diff, dist, forward, gap, type Vec } from './geometry.ts'
import { barrierGap, isBarrier, solid } from './movement.ts'
import type { Elf } from './player.ts'
import { actorRise, snowCover, snowDepth } from './snowpack.ts'
import { elevation } from './terrain.ts'
import { logRise } from './timber.ts'
import { saddleDrop } from './horse.ts'
import type { World, Barrel, Enemy, Crow } from './world.ts'
import { hangingTargets, nearby, smallTrees, type HangingTarget } from './yard.ts'

export const drawTime = 1500
export const followThrough = 300
export const embedTime = 30000
export const gravity = 10
export const bowHeight = 1.14
export const bowOffset = 0.285
export const gripReach = 0.59
export const nockDistance = (power: number) => 0.127 + power * 0.47
export const shaftLength = 0.96
const tipReach = (a: Arrow) => gripReach + shaftLength - nockDistance(a.power)
export const minAngle = -0.84
export const maxAngle = 1.27
export const neutralAngle = -0.032
export type Point = Vec & { y: number }
export type Arrow = {
  boosted?: true
  id: number
  at: number
  owner: string
  from: Point
  yaw: number
  angle: number
  power: number
  impact?: Point & {
    at: number
    angle: number
    enemy?: number
    head?: true
    yaw?: number
    crow?: number
  }
}
export type CrowTarget = Vec & { id: number; crow: Crow; height: number }
export type ShotTarget = Elf | Enemy | Barrel | CrowTarget | HangingTarget
export function draw(p: Pick<Elf, 'drawing'>, now: number) {
  return p.drawing ? clamp((now - p.drawing.at) / drawTime, 0, 1) : 0
}
// Early shots carry the visible movement of the hands.
export function bowAim(p: Elf, now: number) {
  const power = p.drawing ? draw(p, now) : 1
  const phase = p.drawing ? (now - p.drawing.at) * 0.006 : 0
  const sway = (1 - power) ** 2
  return {
    power,
    yaw: p.yaw + Math.sin(phase) * 0.044 * sway,
    angle: p.angle + Math.sin(phase * 1.43) * 0.031 * sway,
  }
}
export function launch(s: World, p: Elf, now: number): Arrow {
  return sight(s, p, now).arrow
}

// Keep the release aligned with the actual shot until the next arrow appears.
export function releasedArrow(s: World, p: Elf, now: number) {
  if (!p.fireAt || now - p.fireAt >= followThrough) return
  return Object.values(s.arrows).find((a) => a.owner === p.id && a.at === p.fireAt)
}

// A little more room to keep a moving bird than to acquire one. Remember
// the choice only for this draw. The projectile never tracks a target.
export function trackCrow(s: World, p: Elf) {
  if (!p.drawing) return
  const crow = s.crows.length ? sight(s, p, s.now).crow : undefined
  if (crow !== p.drawing.crow) {
    const { item, at } = p.drawing
    p.drawing = crow === undefined ? { item, at } : { item, at, crow }
  }
}

export function elfBase(s: World, p: Elf, cover: number) {
  const log = p.horse || p.sled ? 0 : logRise(s, p)
  return p.y + Math.max(log, actorRise(s, p, cover)) - (p.horse ? saddleDrop : 0)
}

function sight(s: World, p: Elf, now: number): { arrow: Arrow; crow?: number } {
  const aim = bowAim(p, now)
  const y = elevation(p.x, p.z) + elfBase(s, p, snowCover(s, now)) + bowHeight
  function shot(yaw: number, angle: number): Arrow {
    const f = forward(yaw)
    return {
      id: 0,
      owner: p.id,
      at: now,
      power: aim.power,
      yaw,
      angle,
      from: { x: p.x - bowOffset * f.z, y, z: p.z + bowOffset * f.x },
    }
  }
  const free = shot(aim.yaw, aim.angle)
  if (!p.drawing || aim.power < 0.25 || !s.crows.length) return { arrow: free }

  // Pick a bird close to the drawn shaft. Measure the miss perpendicular to
  // the shaft so aiming steeply up doesn't require a pixel-perfect yaw.
  const f = forward(aim.yaw)
  const speed = arrowSpeed(free)
  let closest = 1
  let result: { arrow: Arrow; crow?: number } = { arrow: free }
  for (const c of s.crows) {
    const q = crowPosition(c, now, s)
    const dx = q.x - free.from.x,
      dz = q.z - free.from.z
    const dy = q.y + elevation(q.x, q.z) - y
    const range = Math.hypot(dx, dy, dz)
    const ahead = dx * f.x + dz * f.z
    if (range > 18 || ahead <= 0) continue
    const across = dx * f.z - dz * f.x
    // Accept both a shaft pointed at the bird and a sight already raised
    // to compensate for drop on a weaker draw.
    const travel = Math.max(0, (range - tipReach(free)) / speed)
    const above = dy * Math.cos(aim.angle) - ahead * Math.sin(aim.angle)
    const drop = Math.min(1.5, (gravity * travel ** 2) / 2) * Math.cos(aim.angle)
    const vertical = above + clamp(-above, 0, drop)
    const held = p.drawing.crow === c.id
    const miss = Math.hypot(across, vertical) / (0.4 + (held ? 0.29 : 0.115) * range)
    if (miss >= closest) continue

    const lead = intercept(s, c, p, free, travel)
    if (!lead) continue
    const aimed = shot(lead.yaw, lead.angle)
    // Only promise a hit if the path is clear all the way to this bird.
    const first = trace(s, aimed, 0, lead.ms + 20)?.target
    if (first && 'crow' in first && first.id === c.id) {
      result = { arrow: aimed, crow: c.id }
      closest = miss
    }
  }
  return result
}

// Iterate to the time the arrow tip meets the moving body. The shoulder
// offset is perpendicular to the shot, and the tip starts past the grip.
function intercept(s: World, c: Crow, p: Vec, a: Arrow, t: number) {
  const speed = arrowSpeed(a)
  for (let i = 0; i < 6 && t <= 1.5; i++) {
    const at = crowPosition(c, a.at + t * 1000, s)
    const d = Math.max(bowOffset, dist(p, at))
    const horizontal = Math.sqrt(d * d - bowOffset ** 2)
    const rise = at.y + elevation(at.x, at.z) - a.from.y + (gravity * t * t) / 2
    const next = Math.max(0, (Math.hypot(horizontal, rise) - tipReach(a)) / speed)
    if (Math.abs(next - t) < 0.0005 || i === 5) {
      const yaw = bearing(p, at) - Math.asin(bowOffset / d)
      const angle = clamp(Math.atan2(rise, horizontal), minAngle, maxAngle)
      if (Math.abs(diff(yaw, a.yaw)) > 0.75 || Math.abs(angle - a.angle) > 0.42) return
      return { yaw, angle, ms: t * 1000 }
    }
    t = next
  }
}
export const arrowSpeed = (a: Pick<Arrow, 'power'>) => 8 + a.power * 26
export function flight(a: Arrow, ms: number) {
  const t = ms / 1000
  const airborne = Math.max(0, t)
  const v = arrowSpeed(a)
  const distance = tipReach(a) + t * v
  const d = distance * Math.cos(a.angle)
  return {
    x: a.from.x + Math.sin(a.yaw) * d,
    y: a.from.y + distance * Math.sin(a.angle) - (gravity * airborne ** 2) / 2,
    z: a.from.z - Math.cos(a.yaw) * d,
    angle: Math.atan2(v * Math.sin(a.angle) - gravity * airborne, v * Math.cos(a.angle)),
  }
}

// Check the path from the archer through the grip too, so standing
// flush with a wall can't put the arrow on the far side of it.
export function trace(s: World, a: Arrow, start: number, end: number) {
  const cover = snowCover(s)
  const bodies: {
    q: ShotTarget
    center: Vec
    bottom: number
    top: number
    radius: number
    head: boolean
  }[] = []
  function body(q: ShotTarget, low: number, high: number, radius: number, offset = 0) {
    const rise = 'kind' in q || 'explosive' in q ? actorRise(s, q, cover) : 0
    const base = elevation(q.x, q.z) + rise
    const f = forward('yaw' in q ? q.yaw : 0)
    const center = { x: q.x + f.x * offset, z: q.z + f.z * offset }
    bodies.push({ q, center, bottom: base + low, top: base + high, radius, head: offset !== 0 })
  }
  for (const e of s.enemies) {
    if (!e.hp) continue
    switch (e.kind) {
      case 'santa':
        body(e, 0, 4.9, 1.05)
        break
      case 'bear':
        body(e, 0, 1.94, 0.74)
        body(e, 0.83, 2.04, 0.57, 1.14)
        break
      case 'wolf':
        body(e, 0, 1.19, 0.43)
        body(e, 0.6, 1.32, 0.395, 0.89)
        break
      case 'minion':
        body(e, 0, 1.64, 0.42)
        break
    }
  }
  for (const p of Object.values(s.players)) {
    if (!p.hp || !p.connected || p.id === a.owner) continue
    const base = elfBase(s, p, cover)
    body(p, base, base + 1.8, 0.38)
  }
  for (const b of s.barrels) {
    const base = b.carrier ? (s.players[b.carrier]?.y ?? 0) + 0.45 : 0
    body(b, base, base + 1.13, 0.49)
  }
  // Gravity changes pitch only. Reject distant boughs off the flight
  // line before testing the swept arrow tip against the hanging cluster.
  const dir = forward(a.yaw)
  for (const q of hangingTargets) {
    if (!s.patches[q.id]) continue
    const across = (q.x - a.from.x) * dir.z - (q.z - a.from.z) * dir.x
    const radius = q.patch.item === 'ice' ? 0.76 : 0.59
    if (Math.abs(across) <= radius) body(q, q.height - 0.38, q.height + 0.38, radius)
  }
  function collision(ms: number) {
    const pt = flight(a, ms)
    const h = pt.y - elevation(pt.x, pt.z)
    const depth = snowDepth(pt.x, pt.z, cover)
    if (h <= depth) return true
    for (const b of nearby(pt.x, pt.z)) {
      if (h > b.h || gap(pt, b) > 0) continue
      if (b.site && (s.timber[b.site]?.fall || (s.patches[b.site] === 0 && smallTrees.has(b.site))))
        continue
      if (!solid(b, s)) continue
      return true
    }
    if (h < 1.7 + depth && s.defenses.some((d) => isBarrier(d) && barrierGap(pt, d) <= 0)) return true
    for (const body of bodies) {
      const { center, bottom, top, radius } = body
      if (
        pt.y >= bottom &&
        pt.y <= top &&
        (pt.x - center.x) ** 2 + (pt.z - center.z) ** 2 <= radius ** 2
      )
        return body
    }
    // Both the sight and the room sample the bird at the instant the
    // arrow crosses it. A slow frame must not freeze a bird at tick end.
    // Include the high central spray and the climb over the arch.
    if (h < 11)
      for (const c of s.crows) {
        const { x, y, z } = crowPosition(c, a.at + Math.max(0, ms), s)
        if ((pt.x - x) ** 2 + (pt.z - z) ** 2 > 0.36 ** 2) continue
        if (Math.abs(pt.y - elevation(x, z) - y) <= 0.32)
          return { q: { id: c.id, crow: c, x, z, height: y }, head: false }
      }
  }
  // At most 12 cm between probes even after a stalled frame. Refine the
  // entry point so a grazing shot stops on the surface of the drift.
  const step = 120 / arrowSpeed(a)
  let lo = start || (-1000 * tipReach(a)) / arrowSpeed(a)
  while (lo < end) {
    let hi = Math.min(end, lo + step)
    const hit = collision(hi)
    if (hit) {
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2
        if (collision(mid)) hi = mid
        else lo = mid
      }
      const point = flight(a, hi)
      const first = collision(hi) ?? hit
      const body = first === true ? undefined : first
      return { point, ms: Math.max(0, hi), target: body?.q, head: body?.head }
    }
    lo = hi
  }
}
export const maxFlight = 8500
