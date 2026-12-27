import { clamp, dist, forward, type Vec } from './geometry.ts'
import { tune } from './rules.ts'
import { elevation } from './terrain.ts'
import { patches, type Patch } from './yard.ts'
import type { World } from './world.ts'

// Metres, Y up. Match the bole in landmarks.py at the 1.13 world scale.
// Lightweight needles extend farther than the dangerous, load-bearing wood.
export const cutHeight = 0.6
export const boleLength = 13.36
export const timberSites = patches.filter((p) => p.item === 'wood' && p.tool === 'axe')
export const timberById = new Map(timberSites.map((p) => [p.id, p]))
export const timberStep = 1000 / 120
export const boleRadius = (u: number) => 0.707 - u * 0.047
export const timberLead = 145
export type Point = Vec & { y: number }
export type Bole = Point & { tilt: number }
export type Fall = {
  id: number
  at: number
  yaw: number
  impact: number
  contact: number
  end: number
  rest: Bole
  hits: string[]
  settled: boolean
}
export type Timber = { notch: number; at: number; fall?: Fall }
export type AxeStroke = Vec & {
  id: number
  round: number
  by: string
  site: string
  aim: number
  log: number
}

export function alongBole(base: Bole, yaw: number, u: number): Point {
  const d = Math.sin(base.tilt) * u
  return {
    x: base.x + Math.sin(yaw) * d,
    y: base.y + Math.cos(base.tilt) * u,
    z: base.z - Math.cos(yaw) * d,
  }
}

type Path = { frames: Bole[]; touch: number; contact: number }
const paths = new Map<string, Path>()

// A rigid rod moving in the vertical plane of the cut. Sample the terrain
// once, so the cost of solving contacts is independent of the heightfield.
// Only the start, impact and rest pose are network state. The fixed-step
// path is an immutable local cache for both swept hits and rendering.
function trajectory(site: Patch, yaw: number): Path {
  const key = site.id + '/' + yaw
  const cached = paths.get(key)
  if (cached) return cached
  const dir = forward(yaw)
  const root = elevation(site.x, site.z)
  const terrain = new Float64Array(241)
  for (let i = 0; i < terrain.length; i++) {
    const d = (i - 40) * 0.125
    terrain[i] = elevation(site.x + d * dir.x, site.z + d * dir.z) - root
  }
  function floor(d: number) {
    const t = clamp(d * 8 + 40, 0, terrain.length - 1.001)
    const k = Math.floor(t)
    return terrain[k] + (t - k) * (terrain[k + 1] - terrain[k])
  }
  const frames: Bole[] = []
  const L = boleLength,
    half = L / 2,
    radius = boleRadius(0),
    invI = 12 / (L * L)
  const dt = timberStep / 1000,
    g = tune.gravity
  // The last fibres bend around the forward lip of the stump.
  let tilt = 0,
    omega = 0.235,
    x = 0,
    y = half + cutHeight,
    vx = 0,
    vy = 0
  let touch = 0,
    contact = 0
  for (let i = 0; i < 480; i++) {
    const sin = Math.sin(tilt),
      cos = Math.cos(tilt)
    const butt = x - half * sin
    frames.push({
      x: site.x + dir.x * butt,
      y: root + y - half * cos,
      z: site.z + dir.z * butt,
      tilt,
    })
    if (touch && i - touch >= 96) break
    if (tilt < 0.88 && !touch) {
      omega += ((1.5 * g) / L) * sin * dt
      tilt += omega * dt
      const s = Math.sin(tilt),
        c = Math.cos(tilt)
      x = radius * (1 - c) + half * s
      y = cutHeight + radius * s + half * c
      vx = (radius * s + half * c) * omega
      vy = (radius * c - half * s) * omega
      continue
    }
    // After the break, integrate the centre of mass and angular momentum
    // independently. A butt strike can precede the main impact by several
    // tenths of a second on a downhill slope.
    vy -= g * dt
    x += vx * dt
    y += vy * dt
    tilt += omega * dt
    for (let pass = 0; pass < 3; pass++) {
      const s = Math.sin(tilt),
        c = Math.cos(tilt)
      let depth = 0,
        u = 0
      for (let j = 0; j <= 28; j++) {
        const t = (L * j) / 28
        const h = floor(x + (t - half) * s) + boleRadius(t) - (y + (t - half) * c)
        if (h > depth) {
          depth = h
          u = t
        }
      }
      if (!depth) break
      const dx = (u - half) * s,
        dy = (u - half) * c
      const slope = (floor(x + dx + 0.1) - floor(x + dx - 0.1)) * 5
      const ny = 1 / Math.sqrt(1 + slope * slope),
        nx = -slope * ny
      const lever = nx * dy - ny * dx
      const speed = vx * nx + vy * ny + omega * lever
      const mass = 1 / (1 + lever * lever * invI)
      if (!touch && u > 2 && speed < 0) {
        touch = i + 1
        contact = u
        // Back up to the collision within this tick. At full speed the
        // tip can travel 20 cm in one tick. Treating this as penetration
        // can impart a large, spurious kick to the opposite end.
        const rewind = Math.min(dt, (depth * ny) / -speed)
        // Deep snow absorbs most of the incident motion. A wide contact
        // near the centre has much less leverage for a glancing slide.
        const retain = 0.072 + 0.19 * clamp((2 * u) / L - 1, 0, 1) ** 2
        x -= rewind * vx * (1 - retain)
        y -= rewind * vy * (1 - retain)
        tilt -= rewind * omega * (1 - retain)
        vx *= retain
        vy *= retain
        omega *= retain
        continue
      }
      const fix = depth * ny * mass
      y += fix * ny
      x += fix * nx
      tilt += fix * lever * invI
      if (speed >= 0) continue
      const impulse = -(1 + (speed < -2 ? 0.2 : 0)) * speed * mass
      vx += nx * impulse
      vy += ny * impulse
      omega += lever * impulse * invI
      // Coulomb friction at the contact patch. Snow damps rolling too.
      const arm = ny * (dy - boleRadius(u)) + nx * dx
      const slide = (vx * ny - vy * nx + arm * omega) / (1 + arm * arm * invI)
      const drag = clamp(slide, -0.8 * impulse, 0.8 * impulse)
      vx -= ny * drag
      vy += nx * drag
      omega -= arm * drag * invI
    }
    if (touch) {
      vx *= 0.961
      omega *= 0.954
    }
  }
  // Find the lowest stable centre of mass supported on both sides of
  // the midpoint. A single contact on a ridge may otherwise leave a
  // long lever rocking, especially when the downhill end hits first.
  const last = frames.length - 1
  const offset = Math.max(1.16, dist(site, frames[touch + 40]))
  let low = 0.9,
    high = 2.3,
    h = 0
  for (let k = 0; k < 16; k++) {
    tilt = (low + high) / 2
    const s = Math.sin(tilt),
      c = Math.cos(tilt)
    let back = -Infinity,
      tip = -Infinity
    for (let j = 0; j <= 48; j++) {
      const u = (L * j) / 48
      const base = floor(offset + u * s) + boleRadius(u) - u * c
      if (j <= 24) back = Math.max(back, base)
      if (j >= 24) tip = Math.max(tip, base)
    }
    h = Math.max(back, tip)
    if (tip > back) high = tilt
    else low = tilt
  }
  for (let i = touch + 33; i <= last; i++) {
    const t = (i - touch - 32) / (last - touch - 32)
    const w = t * t * (3 - 2 * t)
    const pose = frames[i]
    pose.x += (site.x + offset * dir.x - pose.x) * w
    pose.z += (site.z + offset * dir.z - pose.z) * w
    pose.y += (root + h - pose.y) * w
    pose.tilt += (tilt - pose.tilt) * w
  }
  const path = { frames, touch, contact }
  if (paths.size >= 16) paths.delete(paths.keys().next().value!)
  paths.set(key, path)
  return path
}

// The exposed wedge is the hinge direction. The second cutter can
// stand anywhere in reach without changing the first cutter's bearing.
export function fell(site: Patch, tree: Timber, id: number, now: number): Fall {
  const yaw = tree.notch
  const { frames, touch, contact } = trajectory(site, yaw)
  const at = now + timberLead
  return {
    id,
    at,
    yaw,
    impact: at + touch * timberStep,
    contact,
    end: at + (frames.length - 1) * timberStep,
    rest: frames.at(-1)!,
    hits: [],
    settled: false,
  }
}

export function timberPose(site: Patch, fall: Fall, now: number): Bole {
  if (now >= fall.end || fall.settled) return fall.rest
  const path = trajectory(site, fall.yaw).frames
  const tick = clamp((now - fall.at) / timberStep, 0, path.length - 1)
  const i = Math.floor(tick),
    k = tick - i
  const a = path[i],
    b = path[i + 1]
  if (!b || !k) return a
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    tilt: a.tilt + (b.tilt - a.tilt) * k,
  }
}

// The spindly leader breaks off in the snow. Each stroke
// bucks another section off the narrow end, keeping the butt accessible.
export const logLength = (left: number) => (left ? 2.8 + 0.58 * left : 0)

// Return a patch at the actual strike point. Keep the original source ID
// for cooldowns, counts, loose pickups and contested last pieces.
export function logPatch(site: Patch, fall: Fall, left: number, p: Vec, yaw?: number): Patch {
  const { rest } = fall
  const f = forward(fall.yaw)
  const scale = Math.sin(rest.tilt)
  let u = ((p.x - rest.x) * f.x + (p.z - rest.z) * f.z) / scale
  if (yaw !== undefined) {
    // Standing astride the trunk, target a little ahead of the boots.
    const d = forward(yaw)
    const near = dist(p, alongBole(rest, fall.yaw, clamp(u, 0, logLength(left))))
    u += (Math.sqrt(Math.max(0, 1.32 ** 2 - near ** 2)) * (d.x * f.x + d.z * f.z)) / scale
  }
  u = clamp(u, 0, logLength(left))
  const at = alongBole(rest, fall.yaw, u)
  return { ...site, x: at.x, z: at.z, radius: boleRadius(u) }
}

// The snow and wet boughs give way, but put boots on top of the solid
// wood. Leave the trail traversable, even across a narrow switchback.
export function logRise(s: World, p: Vec) {
  let up = 0
  for (const id in s.timber) {
    const fall = s.timber[id].fall
    if (!fall?.settled || !s.patches[id] || dist(p, fall.rest) > boleLength + 1) continue
    const { rest, yaw } = fall
    const along = (p.x - rest.x) * Math.sin(yaw) - (p.z - rest.z) * Math.cos(yaw)
    const u = clamp(along / Math.sin(rest.tilt), 0, logLength(s.patches[id]))
    const center = alongBole(rest, yaw, u)
    const d = dist(center, p),
      r = boleRadius(u)
    if (d >= r + 0.52) continue
    const lift = center.y - elevation(p.x, p.z)
    if (lift - r > 1.68) continue
    const w = clamp((r + 0.52 - d) / 0.82, 0, 1)
    up = Math.max(up, (lift + r) * w * w * (3 - 2 * w))
  }
  return up
}

export function timberTarget(s: World, site: Patch, p: Vec, yaw?: number) {
  const fall = s.timber[site.id]?.fall
  if (!fall) return site
  if (fall.settled && s.patches[site.id]) return logPatch(site, fall, s.patches[site.id], p, yaw)
}

// Vibrations travel along the trunk. Use the nearest point of the landing
// footprint, so a cutter at the butt also feels the crown strike.
export function footprint(f: Fall, p: Vec) {
  const a = f.rest
  const d = ((p.x - a.x) * Math.sin(f.yaw) - (p.z - a.z) * Math.cos(f.yaw)) / Math.sin(a.tilt)
  return alongBole(a, f.yaw, clamp(d, 0, boleLength))
}

export function timberShock(s: World, p: Vec, now: number) {
  let pulse = 0
  for (const id in s.timber) {
    const f = s.timber[id].fall
    if (!f) continue
    const ms = now - f.impact
    if (ms < 0 || ms >= 460) continue
    const near = clamp((25 - dist(p, footprint(f, p))) / 20, 0, 1)
    const amp = near * near * (3 - 2 * near) * (1 - ms / 460) ** 2
    pulse += amp * (Math.sin(ms * 0.055) + 0.41 * Math.sin(ms * 0.126))
  }
  return clamp(pulse, -1.3, 1.3)
}
