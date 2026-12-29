import {
  attached,
  cannonGap,
  fallWithCannon,
  breech,
  halfLength,
  halfWidth,
  liftWindow,
  offset,
  resting,
  seatCrew,
  station,
  carried,
  loadInWay,
  presentCapacity,
  type Load,
  type BigPresent,
  type Drop,
  type Mount,
  type Order,
} from './cannon-body.ts'
import { deliverPresent, packToy, presentSlot } from './big-present.ts'
import { fireCannon } from './cannon-fire.ts'
import { pullRopes, type Steering } from './cannon-physics.ts'
import { diff, dist, type Vec } from './geometry.ts'
import { flash } from './damage.ts'
import { ice, iceStepLimit, onIce } from './ice.ts'
import { clear, free, resolve } from './movement.ts'
import { trapped, type Elf } from './player.ts'
import { stepLength, tune } from './rules.ts'
import type { World } from './world.ts'

const dt = 1 / tune.hz
const canStand = (s: World, p: Elf) =>
  p?.connected &&
  p.hp > 0 &&
  !p.sled &&
  !p.horse &&
  !p.on &&
  !p.slip &&
  !p.y &&
  !p.vy &&
  !p.revive &&
  (!p.knock || s.now >= p.knock.at + tune.knockTime) &&
  !trapped(p, s.now) &&
  !Object.values(s.players).some((q) => q.on === p.id)

export function cannonTarget(s: World, p: Elf) {
  const c = s.cannon
  if (!c) return
  const m = c.motion
  if (attached(c, p.id)) return { slot: c.grips[p.id].slot, fire: false }
  if (carried(s, p.id)) return
  if (dist(p, m) > 4 || !canStand(s, p) || cannonGap(p, m) > 1.94 || !clear(p, m, undefined, s))
    return
  let slot = -1,
    nearest = 1.83
  const grips = Object.values(c.grips)
  // E belongs to the touch hole only directly behind the back edge.
  // Both rear rope handles still behave exactly like the other four.
  if (!grips.length && dist(p, breech(m)) <= 1.55) {
    const dx = p.x - m.x,
      dz = p.z - m.z
    const sn = Math.sin(m.yaw),
      cs = Math.cos(m.yaw)
    if (dz * cs - dx * sn >= halfLength && Math.abs(dx * cs + dz * sn) < 1.17)
      return { slot: -1, fire: true }
  }
  for (let i = 0; i < 6; i++) {
    if (grips.some((g) => g.slot === i)) continue
    const spot = station(m, i)
    const d = dist(spot, p)
    if (d < nearest && foothold(s, spot) && clear(p, spot, undefined, s)) {
      slot = i
      nearest = d
    }
  }
  return { slot, fire: false }
}

function releaseFeet(s: World, id: string) {
  const p = s.players[id]
  if (p) p.vx = p.vz = p.iceSteps = 0
}
function park(s: World, c: Load, drop: Drop) {
  const { x, z, yaw } = c.motion
  c.parked = { x, z, yaw }
  const crew = Object.keys(c.grips)
  c.landing = crew.length ? { at: s.now, crew, ...drop } : null
  if (drop.cause === 'ice') c.slipped = true
  for (const id of crew) {
    releaseFeet(s, id)
    if (drop.cause === 'ice') fallWithCannon(s, s.players[id], c.landing)
  }
  if (crew.length)
    flash(s, 'cannonDrop', c.motion, c.motion, { shotPower: drop.cause === 'light' ? 0.54 : 1 })
  c.motion = resting(c.parked)
  c.grips = {}
  c.liftedAt = null
  c.revision++
}

function resetLoad(s: World, c: Load) {
  if (Object.keys(c.grips).length) park(s, c, { cause: 'set' })
  c.landing = null
  c.slipped = false
  c.requests = {}
}

export function parkPresents(s: World) {
  for (const k in s.presents) resetLoad(s, s.presents[k])
  s.presentCrafts = {}
}

export function resetLoads(s: World) {
  if (s.cannon) {
    resetLoad(s, s.cannon)
    s.cannon.shot = null
  }
  parkPresents(s)
}

export function letGo(s: World, id: string) {
  const c = carried(s, id)
  if (!c) return
  const rest = Object.keys(c.grips).filter((key) => key !== id)
  if (
    'toys' in c ||
    !rest.length ||
    (rest.length === 1 && !(s.players[rest[0]]?.strongUntil > s.now))
  )
    return park(s, c, { cause: c.liftedAt === null ? 'light' : 'set' })
  delete c.grips[id]
  delete c.motion.pulls[id]
  releaseFeet(s, id)
}

function apply(s: World, c: Load, p: Elf, order: Order) {
  if (!p?.connected || order.round !== s.round || Math.abs(s.now - order.at) > 1900) return
  const { action } = order
  const id = p.id
  if (action === 'leave') {
    if (attached(c, id)) letGo(s, id)
    return
  }
  if (action === 'lower') {
    if (attached(c, id)) park(s, c, { cause: 'set' })
    return
  }
  if (!canStand(s, p) || carried(s, id)) return
  let slot: number | undefined
  if ('toys' in c) {
    slot = presentSlot(s, p, c)
    if (slot === undefined) return
    if (action === 'pack' || action === 'unpack') return packToy(s, p, c, order)
  } else {
    const q = cannonTarget(s, p)
    if (!q || p.hand) return
    if (action === 'fire') {
      if (q.fire && s.now >= c.readyAt) fireCannon(s, c, id)
      return
    }
    slot = q.slot
  }
  if (p.hand) return
  const grips = Object.values(c.grips)
  // A simultaneous grab can claim our first choice. Re-evaluate nearby
  // free handles, never teleport a player to the opposite side.
  if (action !== 'grab' || c.grips[id] || slot < 0) return
  if (grips.length && c.liftedAt === null && Math.abs(order.at - grips[0].at) > liftWindow)
    park(s, c, { cause: 'light' })
  if (!Object.keys(c.grips).length) c.revision++
  c.grips[id] = { slot, at: Math.min(s.now, order.at) }
  if (
    c.liftedAt === null &&
    (Object.keys(c.grips).length >= 2 || ('shot' in c && p.strongUntil > s.now))
  )
    c.liftedAt = s.now
  c.landing = null
  seatCrew(s, c)
}

// Guests write only their own request. No per-frame changes or competing
// assignments to the same rope, shot or recharge clock enter Automerge.
export function requestCannon(
  s: World,
  p: Elf,
  action: 'grab' | 'leave' | 'lower' | 'fire',
  coordinator: boolean,
) {
  const c = s.cannon
  const q = cannonTarget(s, p)
  if (!c || !q) return
  if (c.requests[p.id]) return
  if (action === 'fire') {
    if (s.now < c.readyAt)
      return 'Cannon reloading · ' + Math.ceil((c.readyAt - s.now) / 1000) + 's'
    if (!q.fire) return
  }
  if (action === 'grab' && q.slot < 0) return 'Move to a free rope'
  const order = { id: ++s.serial, round: s.round, at: s.now, action }
  if (coordinator) apply(s, c, p, order)
  else c.requests[p.id] = order
}

export function requestPresent(
  s: World,
  p: Elf,
  box: BigPresent,
  action: 'grab' | 'leave' | 'lower' | 'pack' | 'unpack',
  coordinator: boolean,
) {
  if (box.requests[p.id]) return
  const slot = presentSlot(s, p, box)
  if (slot === undefined) return
  if (action === 'grab' && slot < 0) return 'Move to the other side'
  if (action === 'pack' && box.toys.length >= presentCapacity) return 'Big present full'
  const toy = action === 'pack' ? p.hand?.id : action === 'unpack' ? box.toys.at(-1)?.id : undefined
  const order = {
    id: ++s.serial,
    round: s.round,
    at: s.now,
    action,
    ...(toy !== undefined && { toy }),
  }
  if (coordinator) apply(s, box, p, order)
  else box.requests[p.id] = order
}

export function settleLoads(s: World) {
  if (s.cannon) settleLoad(s, s.cannon)
  for (const k in s.presents) settleLoad(s, s.presents[k])
}
function settleLoad(s: World, c: Load) {
  for (const [id, order] of Object.entries(c.requests).sort(
    ([, a], [, b]) => a.at - b.at || a.id - b.id,
  )) {
    delete c.requests[id]
    apply(s, c, s.players[id], order)
  }
  for (const id in c.grips) {
    const p = s.players[id]
    if (!canStand(s, p) || p.hand) letGo(s, id)
  }
  const ids = Object.keys(c.grips)
  if (ids.length !== 1) return
  const id = ids[0]
  if (c.liftedAt !== null) {
    if ('toys' in c || s.players[id].strongUntil <= s.now) park(s, c, { cause: 'heavy' })
  } else if (s.now - c.grips[id].at > liftWindow + 130) {
    // The extra four ticks cover a guest press still in transit. The
    // two press timestamps themselves must still be within one second.
    park(s, c, { cause: 'light' })
  }
}

function foothold(s: World, foot: Vec) {
  if (!free(foot, tune.radius, s)) return false
  for (const hole of Object.values(s.iceHoles))
    if (dist(foot, hole) < ice.holeRadius + tune.radius) return false
  return true
}

// Sweep three overlapping circles under the timbers plus the bodies of
// the actual carriers. There is room to turn a full crew at the east gate.
function footprint(c: Load) {
  return 'toys' in c ? [0] : [-0.98, 0, 0.98]
}
function fits(s: World, c: Load, m: Mount) {
  for (const ahead of footprint(c)) {
    const q = offset(m, 0, ahead)
    if (!free(q, halfWidth, s) || loadInWay(s, q, halfWidth, c)) return false
    for (const hole of Object.values(s.iceHoles)) {
      // A slip can open a hole under the edge of a timber. Let the
      // crew pull it back out, but never drive further over the rim.
      const d = dist(q, hole)
      if (d < ice.holeRadius + halfWidth && d < dist(offset(c.motion, 0, ahead), hole)) return false
    }
    if (s.barrels.some((b) => !b.carrier && dist(q, b) < halfWidth + 0.48)) return false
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
  for (const ahead of footprint(c)) nudge(offset(slid, 0, ahead), halfWidth)
  for (const id in c.grips) {
    const slot = c.grips[id].slot
    nudge(station(slid, slot), tune.radius)
    nudge(station(slid, slot, c.motion.pulls[id]), tune.radius)
  }
  return slid
}

export function moveLoad(s: World, c: Load, pads: Map<string, Steering>) {
  if (c.liftedAt === null) return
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
