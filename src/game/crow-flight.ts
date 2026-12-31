import { bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { clear } from './movement.ts'
import { doorstep, entry, indoors } from './interior.ts'
import { tune } from './rules.ts'
import { elfSupport, snowCover, snowDepth } from './snowpack.ts'
import { elevation } from './terrain.ts'
import { arch, bench, obstacles, onYard, worktop } from './yard.ts'
import type { Crow, FallenCrow, World } from './world.ts'

// Top of the two snowy shoulders and the central spray on SpruceGate.
// The pivot is 37 cm above the claws. The arch has one level base even
// when the terrain directly under a bird slopes away.
const seats = [
  { dx: -2.2, dz: 0.1, top: 6.27, yaw: 2.48 },
  { dx: 0.06, dz: 0.2, top: 8.04, yaw: -2.94 },
  { dx: 2.2, dz: 0.1, top: 6.27, yaw: -2.43 },
]
export const timberRadius = 12
export let crowRoosts: (Vec & { y: number; yaw: number })[]
// The two flocks can be in flight at the same time. Each bird keeps its
// own ID for hits, arrows, dropped bodies and the client-side model.
export const benchEntries = [-1, 0, 1].map((lane) => ({
  x: bench.x + lane * 7,
  y: 8 + lane,
  z: 30,
  yaw: 0,
}))
export const benchCrow = (c: Crow) => c.id >= crowRoosts.length
export const crowSlots = seats.length + benchEntries.length
export let ridgeOrbit: Vec
let trunks: typeof obstacles
onYard(() => {
  ridgeOrbit = { x: arch.x, z: arch.z }
  const base = elevation(arch.x, arch.z)
  crowRoosts = seats.map(({ dx, dz, top, yaw }) => {
    const x = arch.x + dx
    const z = arch.z + dz
    return { x, z, y: base + top + 0.37 - elevation(x, z), yaw }
  })
  trunks = obstacles.filter((b) => b.site !== 'arch' && b.h > 4 && dist(arch, b) < 9)
})
export function crowHome(c: Crow) {
  return benchCrow(c) ? benchEntries[c.id - crowRoosts.length] : crowRoosts[c.id]
}
export const crowDiveMs = 1200
export const climbMs = 1010

const turnMs = 7350

const mix = (a: number, b: number, k: number) => a + (b - a) * k
function smooth(t: number) {
  const k = clamp(t, 0, 1)
  return k * k * (3 - 2 * k)
}
const turn = (c: Crow, at: number) => ((at - c.epoch) * (c.speed ?? 1)) / turnMs + 7 / 12 - c.id / 3

// Enter below the eaves between the porch posts. A retreat starts at
// the current position even if the last elf left during a dive.
function porchFlight(c: Crow, at: number, orbit: Vec & { y: number }) {
  const leaving = c.mode === 'return'
  const near = leaving ? c.transit!.from : orbit
  const far = crowHome(c)
  const t = clamp((at - c.start) / (c.end - c.start), 0, 1)
  const out = leaving ? t : 1 - t
  const gate = bench.x - 1.65 + (c.id - crowRoosts.length - 1) * 0.95
  const lane = near.z < -3.72 ? smooth(out / 0.12) : 0
  return {
    x: mix(mix(near.x, gate, lane), far.x, smooth(out)),
    z: mix(near.z, far.z, out * smooth(out / 0.14)),
    y: mix(mix(near.y, 3.1, lane), far.y, smooth((out - 0.2) / 0.8)),
  }
}

export function crowPosition(c: Crow, at: number, s?: World) {
  const home = crowHome(c)
  if (c.mode === 'perch') return home
  const angle = turn(c, at) * 2 * Math.PI
  const center = c.orbit ?? ridgeOrbit
  const inside = indoors(center)
  const workshop = benchCrow(c)
  const dx = (workshop ? 2.35 : inside ? 1.95 : c.orbit ? 5.35 : 5.9) * Math.cos(angle)
  const dz = (workshop ? 1.55 : inside ? 0.92 : c.orbit ? 2.2 : 5.1) * Math.sin(angle)
  let scale = 1
  if (!c.orbit) {
    // Bank inside the nearest trunks. Ease in early so the wings never
    // snap to a different side of a tree as the clock advances.
    const lane = { x: center.x + dx, z: center.z + dz }
    const radius = Math.hypot(dx, dz)
    for (const b of trunks) {
      const inner = Math.max(2.65, dist(center, b) - b.w - 1.45)
      const ease = smooth((dist(lane, b) - 1.05) / 2.5)
      scale = Math.min(scale, mix(inner / radius, 1, ease))
    }
  }
  const x = center.x + scale * dx
  const z = center.z + scale * dz
  const y =
    (inside || workshop ? 3.12 : c.orbit ? 5.45 : 6.7) +
    (workshop ? 0.22 : 0.46) * Math.sin(2 * angle + c.id)
  if (workshop && c.transit) return porchFlight(c, at, { x, y, z })
  if (c.transit && at < c.end) {
    const { from, viaDoor } = c.transit
    if (viaDoor && at < viaDoor) {
      const door = inside ? doorstep : entry
      const t = clamp((at - c.start) / (viaDoor - c.start), 0, 1)
      return { x: mix(from.x, door.x, t), z: mix(from.z, door.z, t), y: mix(from.y, 1.9, t ** 5) }
    }
    const start = viaDoor ? { ...(inside ? entry : doorstep), y: 1.9 } : from
    const t = clamp((at - (viaDoor || c.start)) / (c.end - (viaDoor || c.start)), 0, 1)
    return { x: mix(start.x, x, t), z: mix(start.z, z, t), y: mix(start.y, y, smooth(t * 3)) }
  }
  if (c.mode === 'circle') return { x, y, z }
  if (c.mode === 'dive' && c.aim && c.hitAt !== undefined) {
    // Rejoin the moving orbit with matching position and velocity. Cross
    // the mark horizontally at the very bottom, without a midair stop.
    const dt = (at - c.hitAt) * (c.speed ?? 1)
    const t = clamp(dt / (dt < 0 ? crowDiveMs : climbMs), -1, 1)
    // Stay above the counter until the last moment, then skim along
    // its nearest edge. Elves can craft on all four sides.
    const w = smooth((1 - Math.abs(t)) / (workshop ? 0.78 : 1))
    let yaw = turn(c, c.hitAt) * 2 * Math.PI + Math.PI
    const lead = Math.sin(Math.PI * t) * w * (workshop ? 0.72 : 1.35)
    const lock = c.lockedAt === undefined ? 0 : smooth((at - c.lockedAt) / (c.hitAt - c.lockedAt))
    // Carry the low pass through the runner's path. Keeping the orbital
    // tangent here could turn a chasing bird away just before the hit.
    if (workshop) {
      const dx = c.aim.x - bench.x
      const dz = c.aim.z - bench.z
      yaw = Math.atan2(dz - clamp(dz, -worktop.d, worktop.d), dx - clamp(dx, -worktop.w, worktop.w))
    } else if (c.mark && lock) {
      const chase = smooth((dist(c.aim, c.mark) - 0.4) / 1.6)
      yaw += diff(bearing(c.aim, c.mark), yaw) * lock * chase
    }
    const tx = c.mark ? mix(c.aim.x, c.mark.x, lock) : c.aim.x
    const tz = c.mark ? mix(c.aim.z, c.mark.z, lock) : c.aim.z
    // A detour peaks halfway to the mark. Its velocity also goes to
    // zero at both ends, preserving a smooth intercept and climb.
    const bow = c.bend ? c.bend[t < 0 ? 0 : 1] * Math.sin(Math.PI * t) ** 2 : 0
    const course = bow ? bearing(center, c.aim) : 0
    const px = mix(x, tx, w) + lead * Math.sin(yaw) + bow * Math.cos(course)
    const pz = mix(z, tz, w) - lead * Math.cos(yaw) + bow * Math.sin(course)
    // Use the snow at the locked time even for a predicted intercept.
    // Aim at the braced elf, keeping the claws clear of an intervening crest.
    const cover = s && !inside ? snowCover(s, c.hitAt) : 0
    const id = c.targetId ?? c.orbit?.player
    const rise = cover ? snowDepth(tx, tz, cover * elfSupport(!!(id && s?.players[id]?.footwear))) : 0
    const low = mix(y, 1.18 + rise, workshop ? smooth(1 - Math.abs(t) / 0.32) : w)
    return { x: px, z: pz, y: Math.max(low, snowDepth(px, pz, cover) + 0.34) }
  }
  // Lift clear of the arch before banking across its crown. Reverse the
  // same curve to flare the wings and settle on the original footing.
  const progress = clamp((at - c.start) / (c.end - c.start), 0, 1)
  const t = c.mode === 'rise' ? progress : 1 - progress
  const out = smooth(t / 0.46)
  const bank = smooth((t - 0.22) / 0.78)
  return {
    x: mix(home.x, x, bank),
    z: mix(home.z + 1.72 * out, z, bank),
    y: mix(mix(home.y, 9.8, out), y, bank),
  }
}

// Shared between the authoritative hit test and renderer. A client seeing a
// dive for the first time mid-flight can evaluate it at its interpolated time.
export function crowPose(c: Crow, at: number, s?: World) {
  const home = crowHome(c)
  const p = crowPosition(c, at, s)
  const progress =
    c.mode === 'circle'
      ? turn(c, at) - Math.floor(turn(c, at))
      : c.end > c.start
        ? clamp((at - c.start) / (c.end - c.start), 0, 1)
        : 0
  const flying =
    c.mode === 'rise' ? progress : c.mode === 'return' && !benchCrow(c) ? 1 - progress : 1
  if (c.mode === 'perch' || !flying)
    return { ...home, pitch: 0, bank: 0, airborne: false, progress }
  const a = crowPosition(c, at - 18, s),
    b = crowPosition(c, at + 18, s)
  const fade = smooth(flying / 0.22)
  const yaw = home.yaw + diff(bearing(a, b), home.yaw) * fade
  const rise = b.y + elevation(b.x, b.z) - a.y - elevation(a.x, a.z)
  const pitch = clamp(Math.atan2(rise, dist(a, b)), -1.1, 1.1) * fade
  const bank = clamp(diff(bearing(p, b), bearing(a, p)) * 11, -0.68, 0.68) * fade
  return { x: p.x, y: p.y, z: p.z, yaw, pitch, bank, airborne: true, progress }
}

// Centre of the breast with one folded wing resting in the snow.
export const restingHeight = 0.26

export function crowFall(s: World, c: Crow, from: Vec, at = s.now): FallenCrow {
  const p = crowPosition(c, at, s)
  const prev = crowPosition(c, at - 40, s)
  const cover = snowCover(s, at)
  const push = forward(bearing(from, p))
  // Keep some flight momentum under the drag of the wings. Settle short
  // of tree trunks and use the snow at the landing point on a slope.
  const momentum = 0.5 / 0.04
  const vx = push.x + clamp((p.x - prev.x) * momentum, -2, 2)
  const vz = push.z + clamp((p.z - prev.z) * momentum, -2, 2)
  const vy = clamp((p.y - prev.y) * momentum, -4, 1)
  const start = elevation(p.x, p.z) + p.y
  let x = p.x,
    z = p.z,
    duration = 0
  for (let i = 0; i < 3; i++) {
    const ground = elevation(x, z) + snowDepth(x, z, cover)
    const drop = Math.max(0, start - ground - restingHeight)
    duration = (vy + Math.sqrt(vy * vy + 2 * tune.gravity * drop)) / tune.gravity
    x = p.x + vx * duration
    z = p.z + vz * duration
    if (!clear(p, { x, z }, undefined, s, undefined, 0.18)) {
      x = p.x
      z = p.z
      break
    }
  }
  return { kind: 'crow', id: c.id, at, flight: c, x, z, duration: duration * 1000 }
}
