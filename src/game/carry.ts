import {
  loadInWay,
  fallWithLoad,
  halfWidth,
  isSaw,
  liftWindow,
  carried,
  offset,
  resting,
  seatLoad,
  station,
  type Load,
  type Drop,
  type Mount,
} from './cannon-body.ts'
import { deliverPresent } from './big-present.ts'
import { pullRopes, type Steering } from './cannon-physics.ts'
import { diff, dist, type Vec } from './geometry.ts'
import { flash } from './damage.ts'
import { ice, iceStepLimit, onIce } from './ice.ts'
import { free, resolve } from './movement.ts'
import { trapped, type Elf } from './player.ts'
import { stepLength, tune } from './rules.ts'
import type { World } from './world.ts'

const dt = 1 / tune.hz
export const canStand = (s: World, p: Elf) =>
  p?.connected &&
  p.hp > 0 &&
  !p.sled &&
  !p.on &&
  !p.horse &&
  !p.slip &&
  !p.y &&
  !p.vy &&
  !p.revive &&
  (!p.knock || s.now >= p.knock.at + tune.knockTime) &&
  !trapped(p, s.now) &&
  !Object.values(s.players).some((q) => q.on === p.id)

function releaseFeet(s: World, id: string) {
  const p = s.players[id]
  if (p) p.vx = p.vz = p.iceSteps = 0
}
export function park(s: World, c: Load, drop: Drop) {
  const { x, z, yaw } = (isSaw(c) && c.stroke?.release) || c.motion
  c.parked = { x, z, yaw }
  const crew = Object.keys(c.grips)
  c.landing = crew.length ? { at: s.now, crew, ...drop } : null
  if (drop.cause === 'ice') c.slipped = true
  for (const id of crew) {
    releaseFeet(s, id)
    if (drop.cause === 'ice') fallWithLoad(s, s.players[id], c.landing)
  }
  if (crew.length)
    flash(s, 'cannonDrop', c.motion, c.motion, {
      shotPower: (drop.cause === 'light' ? 0.54 : 1) * (isSaw(c) ? 0.38 : 1),
    })
  if (isSaw(c)) c.waiting = c.stroke = null
  c.motion = resting(c.parked)
  c.grips = {}
  c.liftedAt = null
  c.revision++
}

export function resetLoads(s: World) {
  if (s.cannon) {
    resetLoad(s, s.cannon)
    s.cannon.shot = null
  }
  parkPresents(s)
  for (const k in s.saws) resetLoad(s, s.saws[k])
}

export function parkPresents(s: World) {
  for (const k in s.presents) resetLoad(s, s.presents[k])
  s.presentCrafts = {}
}
function resetLoad(s: World, c: Load) {
  if (Object.keys(c.grips).length) park(s, c, { cause: 'set' })
  c.landing = null
  c.slipped = false
  c.requests = {}
}

// Only a strong elf at a cannon can lift or keep a load up alone.
function canLiftAlone(s: World, c: Load, p: Elf) {
  return 'shot' in c && p?.strongUntil > s.now
}

export function letGo(s: World, id: string) {
  const c = carried(s, id)
  if (!c) return
  const rest = Object.keys(c.grips).filter((key) => key !== id)
  if (!rest.length || (rest.length === 1 && !canLiftAlone(s, c, s.players[rest[0]])))
    return park(s, c, { cause: c.liftedAt === null ? 'light' : 'set' })
  delete c.grips[id]
  delete c.motion.pulls[id]
  releaseFeet(s, id)
}

// The coordinator chooses the slot against the current claims. Two
// requests can arrive in either order, even on the same simulation tick.
export function claim(s: World, c: Load, p: Elf, slot: number, at: number) {
  const id = p.id
  if (slot < 0 || carried(s, id) || p.hand || !canStand(s, p)) return
  const first = Object.values(c.grips)[0]
  if (first && c.liftedAt === null && Math.abs(at - first.at) > liftWindow)
    park(s, c, { cause: 'light' })
  if (!Object.keys(c.grips).length) c.revision++
  c.grips[id] = { slot, at: Math.min(s.now, at) }
  if (c.liftedAt === null && (Object.keys(c.grips).length >= 2 || canLiftAlone(s, c, p)))
    c.liftedAt = s.now
  c.landing = null
  seatLoad(s, c)
}

export function settleGrips(s: World, c: Load) {
  for (const id in c.grips) {
    const p = s.players[id]
    if (!canStand(s, p) || p.hand) letGo(s, id)
  }
  const ids = Object.keys(c.grips)
  if (ids.length !== 1) return
  const id = ids[0]
  if (c.liftedAt !== null) {
    if (!canLiftAlone(s, c, s.players[id])) park(s, c, { cause: 'heavy' })
  } else if (s.now - c.grips[id].at > liftWindow + 130) {
    // The extra four ticks cover a guest press still in transit. The
    // two press timestamps themselves must still be within one second.
    park(s, c, { cause: 'light' })
  }
}

export function foothold(s: World, foot: Vec) {
  if (!free(foot, tune.radius, s)) return false
  for (const hole of Object.values(s.iceHoles))
    if (dist(foot, hole) < ice.holeRadius + tune.radius) return false
  return true
}

// Sweep the load and the boots of its carriers. Use the same shape
// for sliding so the thinner blade can pass between nearby trunks.
const bed = [-0.98, 0, 0.98].map((z) => ({ x: 0, z, r: halfWidth }))
const blade = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].map((x) => ({ x, z: 0, r: 0.21 }))
const parcel = [{ x: 0, z: 0, r: halfWidth }]
const shape = (c: Load) => (isSaw(c) ? blade : 'toys' in c ? parcel : bed)
export function fits(s: World, c: Load, m: Mount, through?: string) {
  for (const { x, z, r } of shape(c)) {
    const q = offset(m, x, z)
    if (!free(q, r, s, through) || loadInWay(s, q, r, c)) return false
    for (const hole of Object.values(s.iceHoles)) {
      // A slip can open a hole under the edge of a timber. Let the
      // crew pull it back out, but never drive further over the rim.
      const d = dist(q, hole)
      if (d < ice.holeRadius + r && d < dist(offset(c.motion, x, z), hole)) return false
    }
    if (s.barrels.some((b) => !b.carrier && dist(q, b) < r + 0.48)) return false
  }
  for (const id in c.grips) {
    const slot = c.grips[id].slot
    if (
      loadInWay(s, station(m, slot), tune.radius, c) ||
      !foothold(s, station(m, slot)) ||
      !foothold(s, station(m, slot, c.motion.pulls[id]))
    )
      return false
  }
  return true
}

// Remove only the part of the step that went into an obstacle. In
// particular a boot catching a round fence post can slide around it
// even when both the X and Z components separately would be blocked.
function slideAlong(s: World, c: Load, next: Mount) {
  const slid = { ...next }
  function nudge(at: Vec, r: number) {
    const q = { ...at }
    resolve(q, r + 0.00001, s)
    slid.x += q.x - at.x
    slid.z += q.z - at.z
  }
  for (const { x, z, r } of shape(c)) nudge(offset(slid, x, z), r)
  for (const id in c.grips) {
    const slot = c.grips[id].slot
    nudge(station(slid, slot), tune.radius)
    nudge(station(slid, slot, c.motion.pulls[id]), tune.radius)
  }
  return slid
}

export function moveLoad(s: World, c: Load, pads: Map<string, Steering>) {
  if (c.liftedAt === null || (isSaw(c) && c.stroke?.release)) return
  const m = c.motion
  pullRopes(c, pads, s)
  if (m.tension >= 1) return park(s, c, { cause: 'split' })
  const before = { x: m.x, z: m.z, yaw: m.yaw }
  advance(s, c)
  footing(s, c, before)
  if ('toys' in c && deliverPresent(s, c)) park(s, c, { cause: 'set' })
}

function advance(s: World, c: Load) {
  const m = c.motion
  // If a boot hits a tree before the bed does, take the slack out at
  // that station. Keeping the resting footprint clear lets us back out.
  for (const id in c.grips) {
    const p = m.pulls[id]
    const slot = c.grips[id].slot
    if (!foothold(s, station(m, slot, p))) {
      p.x = p.z = 0
      p.vx = m.vx
      p.vz = m.vz
    }
  }
  m.blocked = false
  if (m.spin) {
    const yaw = diff(m.yaw + m.spin * dt, 0)
    if (fits(s, c, { x: m.x, z: m.z, yaw })) m.yaw = yaw
    else m.spin = 0
  }
  if (!m.vx && !m.vz) return
  const next = { x: m.x + m.vx * dt, z: m.z + m.vz * dt, yaw: m.yaw }
  if (!fits(s, c, next)) {
    // Also try the two axes for sharp corners, barrels and broken ice.
    const xFirst = Math.abs(m.vx) >= Math.abs(m.vz)
    const sides = [
      { ...next, z: m.z },
      { ...next, x: m.x },
    ]
    const slide = [slideAlong(s, c, next), ...(xFirst ? sides : sides.reverse())].find(
      (q) => dist(m, q) > 0.0001 && dist(m, q) <= dist(m, next) + 0.00001 && fits(s, c, q),
    )
    if (!slide) {
      m.vx = m.vz = 0
      m.blocked = true
      return
    }
    m.vx = (slide.x - m.x) / dt
    m.vz = (slide.z - m.z) / dt
    m.blocked = Math.hypot(m.vx, m.vz) < 0.35
    Object.assign(next, slide)
  }
  Object.assign(m, next)
}

// Count the ground each occupied handle covers while its elf's boots
// are on ice. Stretching a rope against a stationary load costs no steps.
function footing(s: World, c: Load, before: Mount) {
  const m = c.motion
  let onSheet = onIce(m.x, m.z)
  for (const id in c.grips) {
    const slot = c.grips[id].slot
    const pull = m.pulls[id]
    const p = s.players[id]
    const foot = station(m, slot, pull)
    const icy = onIce(foot.x, foot.z)
    onSheet ||= icy
    const limit = icy && !c.slipped && onIce(p.x, p.z) ? iceStepLimit(s, foot) : Infinity
    if (limit === Infinity) {
      pull.iceSteps = 0
      continue
    }
    const d = dist(station(before, slot), station(m, slot))
    pull.iceSteps = (pull.iceSteps ?? 0) + d / stepLength(d / dt)
    if (pull.iceSteps < limit) continue
    const feet: Record<string, Vec> = {}
    for (const elf in c.grips) feet[elf] = station(m, c.grips[elf].slot, m.pulls[elf])
    // Let the crew skid a little without flinging helpers past the ropes.
    const k = Math.min(1, 1.05 / Math.hypot(m.vx, m.vz))
    return park(s, c, { cause: 'ice', first: id, feet, vx: m.vx * k, vz: m.vz * k })
  }
  // The same crossing gets one spill, including after a second lift.
  if (!onSheet) c.slipped = false
}
