import { crowPosition } from './crow-flight.ts'
import { hasBench } from './designs.ts'
import { clamp, forward, gap, type Vec } from './geometry.ts'
import { barrierGap } from './movement.ts'
import type { Elf } from './player.ts'
import { elevation } from './terrain.ts'
import { logRise } from './timber.ts'
import type { World, Barrel, Enemy, Crow } from './world.ts'
import { nearby, smallTrees } from './yard.ts'

export const drawTime = 1500
export const embedTime = 30000
export const gravity = 10
export const bowHeight = 1.14
export const bowOffset = 0.285
export const gripReach = 0.59
export const nockDistance = (power: number) => 0.127 + power * 0.47
export const shaftLength = 0.96
const tipReach = (a: Arrow) => gripReach + shaftLength - nockDistance(a.power)
export const minAngle = -0.84
export const maxAngle = 1.07
export const neutralAngle = -0.032
export type Point = Vec & { y: number }
export type Arrow = {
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
type Target = Elf | Enemy | Barrel | CrowTarget
export function draw(p: Pick<Elf, 'drawing'>, now: number) {
  return p.drawing ? clamp((now - p.drawing.at) / drawTime, 0, 1) : 0
}
// Early shots carry the visible movement of the hands. There is no hidden
// random cone or target selection on release.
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
  const aim = bowAim(p, now)
  const f = forward(aim.yaw)
  return {
    id: 0,
    owner: p.id,
    at: now,
    ...aim,
    from: {
      x: p.x - bowOffset * f.z,
      y: elevation(p.x, p.z) + p.y + (p.sled ? 0 : logRise(s, p)) + bowHeight,
      z: p.z + bowOffset * f.x,
    },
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
  const bodies: {
    q: Target
    center: Vec
    bottom: number
    top: number
    radius: number
    head: boolean
  }[] = []
  function body(q: Target, low: number, high: number, radius: number, offset = 0) {
    const base = elevation(q.x, q.z)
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
    const base = p.y + (p.sled ? 0 : logRise(s, p))
    body(p, base, base + 1.8, 0.38)
  }
  for (const b of s.barrels) {
    const base = b.carrier ? (s.players[b.carrier]?.y ?? 0) + 0.45 : 0
    body(b, base, base + 1.13, 0.49)
  }
  for (const c of s.crows) {
    const { x, y, z } = crowPosition(c, s.now)
    body({ id: c.id, crow: c, x, z, height: y }, y - 0.32, y + 0.32, 0.36)
  }
  function collision(pt: Point) {
    const h = pt.y - elevation(pt.x, pt.z)
    if (h <= 0) return true
    for (const b of nearby(pt.x, pt.z)) {
      if (h > b.h || gap(pt, b) > 0) continue
      if (b.site && (s.timber[b.site]?.fall || (s.patches[b.site] === 0 && smallTrees.has(b.site))))
        continue
      if (b.site === 'bench' && !hasBench(s)) continue
      return true
    }
    if (h < 1.7 && s.defenses.some((d) => d.hp && d.kind === 'barricade' && barrierGap(pt, d) <= 0))
      return true
    for (const body of bodies) {
      const { center, bottom, top, radius } = body
      if (
        pt.y >= bottom &&
        pt.y <= top &&
        (pt.x - center.x) ** 2 + (pt.z - center.z) ** 2 <= radius ** 2
      )
        return body
    }
  }
  // At most 12 cm between probes even after a stalled frame. Refine the
  // entry point so a grazing shot stops on the surface of the drift.
  const step = 120 / arrowSpeed(a)
  let lo = start || (-1000 * tipReach(a)) / arrowSpeed(a)
  while (lo < end) {
    let hi = Math.min(end, lo + step)
    const hit = collision(flight(a, hi))
    if (hit) {
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2
        if (collision(flight(a, mid))) hi = mid
        else lo = mid
      }
      const point = flight(a, hi)
      const first = collision(point) ?? hit
      const body = first === true ? undefined : first
      return { point, ms: Math.max(0, hi), target: body?.q, head: body?.head }
    }
    lo = hi
  }
}
export const maxFlight = 8500
