import { bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { clear } from './movement.ts'
import { doorstep, entry, indoors } from './interior.ts'
import { tune } from './rules.ts'
import { elfSupport, snowCover, snowDepth } from './snowpack.ts'
import { elevation, timber, valley } from './terrain.ts'
import { bench, onYard, forest, worktop } from './yard.ts'
import { cutHeight } from './timber.ts'
import type { Crow, FallenCrow, World } from './world.ts'

// Heights throughout are body centres relative to the snow under the bird.
const originalRoosts = [
  { x: 7.75, z: -85.98, y: 3.87, yaw: 2.56 },
  { x: 13.4, z: -84.69, y: 4.32, yaw: -2.93 },
  { x: 20.53, z: -83.65, y: 3.71, yaw: -2.44 },
]
export let crowRoosts = originalRoosts
// The two flocks can be in flight at the same time. Each bird keeps its
// own ID for hits, arrows, dropped bodies and the client-side model.
export const benchEntries = [-1, 0, 1].map((lane) => ({
  x: bench.x + lane * 7,
  y: 8 + lane,
  z: 30,
  yaw: 0,
}))
export const benchCrow = (c: Crow) => c.id >= crowRoosts.length
export const crowSlots = crowRoosts.length + benchEntries.length
// Each painted roost starts inside one of these three spruces (grove.py).
export let roostTrees: typeof forest
export let ridgeOrbit: Vec
let stumps: typeof originalRoosts
onYard(() => {
  ridgeOrbit = { x: timber.x + 1.35, z: timber.z - 0.48 }
  roostTrees = valley ? forest.slice(0, 3) : [forest[123], forest[195], forest[47]]
  // Keep each painted branch embedded in its own tree. Its origin is
  // the bird's position, which is relative to the snow under the tip.
  crowRoosts = !valley
    ? originalRoosts
    : roostTrees.map((tree, i) => {
        const x = tree.x + [0.033, 0.414, 1.142][i]
        const z = tree.z + [4.926, 4.738, 4.914][i]
        const p = originalRoosts[i]
        return { x, z, y: p.y + elevation(tree.x, tree.z) - elevation(x, z), yaw: p.yaw }
      })
  stumps = roostTrees.map(({ x, z }, i) => ({ x, z, y: cutHeight + 0.37, yaw: crowRoosts[i].yaw }))
})
export function roostCut(s: World, i: number, now = s.now) {
  const { id } = roostTrees[i]
  const fall = s.timber[id]?.fall
  return s.patches[id] === 0 || (!!fall && (fall.settled || now >= fall.at))
}
export function crowHome(c: Crow) {
  if (benchCrow(c)) return benchEntries[c.id - crowRoosts.length]
  return c.stump ? stumps[c.id] : crowRoosts[c.id]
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
  const x = center.x + (workshop ? 2.35 : inside ? 1.95 : 5.35) * Math.cos(angle)
  const z = center.z + (workshop ? 1.55 : inside ? 0.92 : 2.2) * Math.sin(angle)
  const y = (inside || workshop ? 3.12 : 5.45) + (workshop ? 0.22 : 0.46) * Math.sin(2 * angle + c.id)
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
    const px = mix(x, tx, w) + lead * Math.sin(yaw)
    const pz = mix(z, tz, w) - lead * Math.cos(yaw)
    // Use the snow at the locked time even for a predicted intercept.
    // Aim at the braced elf, keeping the claws clear of an intervening crest.
    const cover = s && !inside ? snowCover(s, c.hitAt) : 0
    const id = c.targetId ?? c.orbit?.player
    const rise = cover ? snowDepth(tx, tz, cover * elfSupport(!!(id && s?.players[id]?.footwear))) : 0
    const low = mix(y, 1.18 + rise, workshop ? smooth(1 - Math.abs(t) / 0.32) : w)
    return { x: px, z: pz, y: Math.max(low, snowDepth(px, pz, cover) + 0.34) }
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
