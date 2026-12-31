import { loadInWay, offset, outsideLoads, type Mount } from './cannon-body.ts'
import { bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import type { HorseMotion } from './horse.ts'
import { horseSlots, type HorseSlot } from './mounts.ts'
import { holeRadius, nearbyHole, onIce } from './ice.ts'
import { clear, free, near, resolve } from './movement.ts'
import { markUse, type Elf } from './player.ts'
import { tune } from './rules.ts'
import type { Sled, World } from './world.ts'

const hitchID = (slot: HorseSlot) => (slot === 'horse' ? true : slot)
export const hitchedSled = (s: World, slot: HorseSlot = 'horse') =>
  s.sleds.find((v) => v.hitched === hitchID(slot))
export const runnerRadius = 0.79
const dt = 1 / tune.hz
const reach = 4.5
const slack = 3.75

// Measure from the saddle, so a player can push in from a slight angle
// or park the horse in front of a loaded sled facing either way.
export function behindHorse(m: Mount, v: Vec) {
  const f = forward(m.yaw)
  const dx = m.x - v.x
  const dz = m.z - v.z
  const back = dx * f.x + dz * f.z
  return (
    back >= 1.95 &&
    dist(m, v) <= reach &&
    Math.abs(dx * f.z - dz * f.x) <= Math.min(1.35, back * 0.5)
  )
}

// Catch a sustained push in the hitching window. A player can still
// back away or steer off to the side without releasing the handles.
export function approachHorse(s: World, v: Sled, from: Vec) {
  for (const slot of horseSlots) {
    const h = s[slot]
    if (!h || h.tamedAt === null || !behindHorse(h.motion, from)) continue
    const m = h.motion
    const stop = Math.min(3.2, dist(m, from))
    if (dist(m, v) >= stop || Math.hypot(m.vx, m.vz) > 0.65 || hitchedSled(s, slot)) continue
    const dir = forward(bearing(m, v))
    v.x = m.x + dir.x * stop
    v.z = m.z + dir.z * stop
    return
  }
}

export function hitchTarget(
  s: World,
  p: Elf,
  m: HorseMotion,
  name: string,
  slot: HorseSlot = 'horse',
) {
  if (p.hand) return
  const linked = hitchedSled(s, slot)
  const candidates = linked ? [linked] : s.sleds.filter((v) => !v.hitched && behindHorse(m, v))
  for (const sled of candidates) {
    if ((sled.pusher && sled.pusher !== p.id) || (p.sled && sled.pusher !== p.id)) continue
    const pos = { x: (sled.x + m.x) / 2, z: (sled.z + m.z) / 2 }
    // At the handles E can finish the job in one gesture. On foot keep
    // the saddle and the cargo bed available from their respective sides.
    if (
      !p.pushing &&
      (!near(p, pos, 1.9, undefined, s) || dist(p, pos) > Math.min(dist(p, m), dist(p, sled)))
    )
      continue
    if (!linked && (loadInWay(s, pos, 0.48) || !clear(sled, m, undefined, s, undefined, 0.48)))
      continue
    return {
      kind: 'horse' as const,
      action: linked ? ('unhitch' as const) : ('hitch' as const),
      label: linked ? 'Unhitch sled' : 'Hitch sled to ' + name,
      blocked:
        Math.hypot(m.vx, m.vz) > 0.65 || (!p.pushing && Math.hypot(sled.vx, sled.vz) > 1.2)
          ? 'Stop the horse and sled first'
          : undefined,
      sled,
      pos,
    }
  }
}

export function setHitch(s: World, p: Elf, v: Sled, hitch: boolean, slot: HorseSlot = 'horse') {
  if (hitch) {
    if (v.pusher === p.id) {
      p.sled = 0
      p.pushing = false
      p.vx = p.vz = 0
      v.pusher = ''
    }
    v.hitched = hitchID(slot)
    v.yaw = bearing(v, s[slot]!.motion)
  } else delete v.hitched
  v.vx = v.vz = v.turnRate = 0
  v.gliding = false
  markUse(p, s.now, 'handle')
}

// Walk a rope length back over the last few metres of hoofprints. Use
// distance instead of elapsed ticks so a stop doesn't reel in the sled.
// Only the coordinator keeps this short trail. On a handoff the endpoints
// give us the straight segment to start from again.
function follow(path: Vec[], v: Sled, from: Mount, m: Mount) {
  const travel = dist(from, m)
  const toward = bearing(v, m)
  const reverse = (m.x - from.x) * (m.x - v.x) + (m.z - from.z) * (m.z - v.z) < -0.001
  if (reverse || Math.abs(diff(m.yaw, toward)) > 0.87) {
    path.length = 0
    if (reverse) return
  }
  if (!path.length || dist(path[0], from) > 0.7)
    path.splice(0, path.length, from, { x: v.x, z: v.z })
  else if (dist(path[0], from) > 0.09) path.unshift(from)
  let ahead: Vec = m
  let left = slack
  for (const [i, point] of path.entries()) {
    const length = dist(ahead, point)
    if (length >= left) {
      path.length = i + 1
      const x = (ahead.x - point.x) / length
      const z = (ahead.z - point.z) / length
      return {
        x: ahead.x - left * x,
        z: ahead.z - left * z,
        vx: (travel / dt) * x,
        vz: (travel / dt) * z,
      }
    }
    left -= length
    ahead = point
  }
}

// When a rope brushes a corner, let the runners slip sideways a few
// centimetres on the clear side. Otherwise, even steering away from a
// bridge rail can pin the horse until the driver backs up.
function slidePastCorner(next: Vec, m: Mount, s: World) {
  const open = (p: Vec) => {
    outsideLoads(s, p, runnerRadius)
    return clear(p, m, undefined, s, undefined, 0.37)
  }
  if (open(next)) return true
  const line = { ...next, yaw: bearing(next, m) }
  for (const side of [-1, 1]) {
    const q = offset(line, side * 1.5 * dt, 0)
    if (open(q)) {
      next.x = q.x
      next.z = q.z
      return true
    }
  }
  return false
}

export function pullSled(s: World, v: Sled, from: Mount, m: HorseMotion, path: Vec[]) {
  if (m.mode === 'stand' || m.mode === 'graze') {
    v.vx = v.vz = v.turnRate = 0
    path.length = 0
    return
  }
  const goal = follow(path, v, from, m)
  // A damped pull takes up slack progressively. The load can run on
  // after braking, especially on the frozen creek.
  const response = onIce(v.x, v.z) ? 4.2 : 7.5
  const spring = response * response * dt
  const drag = 2 * response * dt
  v.vx += ((goal?.x ?? v.x) - v.x) * spring + ((goal?.vx ?? 0) - v.vx) * drag
  v.vz += ((goal?.z ?? v.z) - v.z) * spring + ((goal?.vz ?? 0) - v.vz) * drag
  // Take up lateral tension progressively in a hairpin. One taut rope
  // starts the runners swinging before the joint reaches its limit.
  const line = bearing(v, m)
  const turn = diff(m.yaw, line)
  const pull = (turn - clamp(turn, -0.58, 0.58)) * 15 * drag
  v.vx -= Math.cos(line) * pull
  v.vz -= Math.sin(line) * pull
  const next = { x: v.x + v.vx * dt, z: v.z + v.vz * dt }
  // Limit both extension and articulation. When backing or turning on
  // the spot, keep the nose behind the haunches instead of folding under.
  const gap = dist(next, m)
  const bend = diff(bearing(next, m), m.yaw)
  const min = Math.min(2.55, dist(from, v) + 0.05)
  if (gap > reach || gap < min || Math.abs(bend) > 1.05) {
    const f = forward(m.yaw + clamp(bend, -1.05, 1.05))
    const r = clamp(gap, min, reach)
    next.x = m.x - f.x * r
    next.z = m.z - f.z * r
    path.length = 0
  }
  resolve(next, runnerRadius, s)
  const clearRopes = slidePastCorner(next, m, s)
  const hole = nearbyHole(s, next)
  // The runners can slide along a wall. Once the ropes go taut, a
  // snag stops both ends of the rig instead of stretching through cover.
  if (
    !free(next, runnerRadius - 0.002, s) ||
    !clearRopes ||
    dist(next, m) > reach + 0.001 ||
    dist(next, m) < min - 0.05 ||
    (hole && dist(next, hole) < holeRadius(hole) + runnerRadius) ||
    s.sleds.some((q) => q !== v && dist(next, q) < runnerRadius * 2 && dist(next, q) < dist(v, q))
  ) {
    Object.assign(m, from)
    m.vx = m.vz = m.turnRate = v.vx = v.vz = v.turnRate = 0
    path.length = 0
    return
  }
  v.vx = (next.x - v.x) / dt
  v.vz = (next.z - v.z) / dt
  v.x = next.x
  v.z = next.z
  const aim = bearing(v, offset(m, 0, -0.68))
  v.turnRate = clamp(diff(aim, v.yaw) * 12, -4.5, 4.5)
  v.yaw = diff(v.yaw + v.turnRate * dt, 0)
}
