import { carried, offset, outsideLoads, type Mount } from './cannon-body.ts'
import { clearLanding, spillRider } from './drops.ts'
import { angle, bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { accelerate, holeRadius, ice, nearbyHole, onIce, type Velocity } from './ice.ts'
import { clear, free, near, resolve } from './movement.ts'
import type { Impacts } from './impacts.ts'
import { markUse, stopAt, trapped, type Control, type Elf, type HorseUse } from './player.ts'
import { tune } from './rules.ts'
import { credit } from './stats.ts'
import { holly } from './terrain.ts'
import { horseSlots, riderSlot, type HorseSlot } from './mounts.ts'
import { behindHorse, hitchedSled, hitchTarget, pullSled, setHitch } from './tow.ts'
import type { Sled, World } from './world.ts'

const dt = 1 / tune.hz
export function horseName(h: Horse) {
  return h.name ?? 'Horse'
}
export const gallop = 14
export const fullGallop = gallop * tune.fullSpeed
export const saddleHeight = 1.82
// Difference between a standing elf's hips and the seated stance.
// Apply it to the hands as well as the authoritative projectile origins.
export const saddleDrop = 0.601
export const seatOffset = (rear: boolean) => (rear ? -0.51 : 0.32)
const radius = 0.54
const pause = 3500

type Order = {
  at: number
  round: number
  action: HorseUse | 'spur'
  bundle?: number
  sled?: number
  revision?: number
}
export type HorseMotion = Mount &
  Velocity & {
    mode: 'graze' | 'walk' | 'stand' | 'flee' | 'ride' | 'bounce' | 'slide'
    until: number
    goal: Vec
    turnRate: number
    seed: number
  }
export type Horse = {
  name: string | null
  tamer: string | null
  tamedAt: number | null
  offering?: Vec
  riders: string[]
  requests: Record<string, Order>
  revision: number
  parked: Mount
  home?: Mount
  motion: HorseMotion
}

export function atRest(spot: Mount, now: number): HorseMotion {
  return {
    ...spot,
    vx: 0,
    vz: 0,
    turnRate: 0,
    mode: 'graze',
    until: now + 4700,
    goal: { x: spot.x, z: spot.z },
    seed: now >>> 0,
  }
}

// Foraging has its own stream so an idle walk never changes later
// weather, orders, or enemy rolls. The current pose carries it on handoff.
function random(m: HorseMotion) {
  m.seed = (Math.imul(m.seed, 1664525) + 1013904223) >>> 0
  return m.seed / 4294967296
}

export function newHorse(now: number, home?: Mount): Horse {
  const parked = home ? { ...home } : { ...holly, yaw: 1.93 }
  const motion = atRest(parked, now)
  if (home) {
    // Stagger the grazing cycle even when both horses wake up at dawn.
    motion.seed ^= 0x75a341ac
    motion.until += 1470
  }
  return {
    parked,
    name: null,
    tamer: null,
    tamedAt: null,
    riders: [],
    revision: 0,
    requests: {},
    motion,
    ...(home && { home }),
  }
}

// Only the ordered IDs are durable. Derive both riders from the same pose
// after a simulation step, an incoming motion packet or a driver handoff.
export function seatHorse(s: World, slot?: HorseSlot) {
  if (!slot) {
    seatHorse(s, 'horse')
    if (s.secondHorse) seatHorse(s, 'secondHorse')
    return
  }
  const h = s[slot]
  if (!h) return
  const m = h.motion
  for (const [i, id] of h.riders.entries()) {
    const p = s.players[id]
    if (!p?.hp || !p.connected) continue
    const q = offset(m, 0, seatOffset(i === 1))
    p.horse = i === 0 ? 'front' : 'rear'
    p.x = q.x
    p.z = q.z
    p.y = saddleHeight
    p.vx = m.vx
    p.vz = m.vz
    p.face = m.yaw
    p.vy = p.iceSteps = 0
    p.slip = null
  }
}

function checkpoint(h: Horse) {
  const { x, z, yaw } = h.motion
  h.parked = { x, z, yaw }
  h.revision++
}

function wait(h: Horse, now: number) {
  const m = h.motion
  // Leaving the last seat on ice doesn't stop a moving horse.
  if ((m.vx || m.vz) && onIce(m.x, m.z)) {
    m.mode = 'slide'
    m.turnRate = m.until = 0
    return
  }
  h.motion = { ...atRest(h.parked, now), mode: 'stand', until: now + pause }
}

export function resetHorse(s: World) {
  if (!s.horse) return
  for (const p of Object.values(s.players)) p.horse = null
  for (const slot of horseSlots) {
    const h = s[slot]
    if (!h) continue
    h.requests = {}
    h.riders = []
    if (h.tamedAt === null) s[slot] = newHorse(s.now, h.home)
    else {
      checkpoint(h)
      h.motion = atRest(h.parked, s.now)
      if (slot === 'secondHorse') h.motion.seed ^= 0x75a341ac
    }
  }
}

export function riderLanding(s: World, p: Elf, m: Mount, side: number, crash: boolean) {
  // Search along each rider's own side first, especially on a diagonal
  // approach to a fence. Switch sides only in a narrow space.
  for (const d of [side, -side]) {
    for (const width of crash ? [2.12, 1.47, 1.1] : [1.32, 1.08, 1.7]) {
      for (const ahead of crash ? [0.72, 0, -0.83, -1.52] : [0, -0.88, 0.88, -1.48]) {
        const q = offset(m, d * width, ahead)
        if (!clearLanding(s, q, tune.radius)) continue
        const other = s.secondHorse && (s.horse?.motion === m ? s.secondHorse : s.horse)
        if (other && dist(q, other.motion) < 1.45) continue
        if (!free(q, tune.radius, s) || !clear(p, q, undefined, s, undefined, tune.radius)) continue
        if (Object.values(s.players).some((e) => e !== p && e.connected && dist(e, q) < 0.76))
          continue
        return q
      }
    }
  }
  return { x: p.x, z: p.z }
}

function jumpOff(s: World, p: Elf, m: Mount, crash: boolean) {
  const from = { x: p.x, y: p.y, z: p.z }
  const to = riderLanding(s, p, m, p.horse === 'front' ? 1 : -1, crash)
  if (crash) spillRider(s, p, to)
  p.horse = null
  stopAt(p, to)
  if (p.connected && p.hp)
    p.knock = { id: ++s.serial, at: s.now, from, to, cause: crash ? 'fall' : 'dismount' }
}

export function leaveHorse(s: World, p: Elf) {
  const slot = riderSlot(s, p.id)
  const h = s[slot]
  if (!h || !p.horse) return
  jumpOff(s, p, h.motion, false)
  h.riders = h.riders.filter((id) => id !== p.id)
  checkpoint(h)
  if (h.riders.length) seatHorse(s, slot)
  else if (h.motion.mode !== 'bounce') wait(h, s.now)
}

export function horseTarget(s: World, p: Elf) {
  if (p.horse) return interaction(s, p, riderSlot(s, p.id))
  const first = interaction(s, p, 'horse')
  if (!s.secondHorse) return first
  const second = interaction(s, p, 'secondHorse')
  if (!first || !second) return first ?? second
  // When two horses stand together, look at the one you want. A sled
  // hitch remains reachable from the space between the team and the load.
  const score = (q: typeof first) =>
    dist(p, q.pos) -
    Math.cos(p.yaw - bearing(p, q.pos)) -
    (q.action === 'hitch' || q.action === 'unhitch' ? 2 : 0)
  return score(second) < score(first) ? second : first
}

function interaction(s: World, p: Elf, horseSlot: HorseSlot) {
  const h = s[horseSlot]
  if (!h) return
  const pos = h.motion
  const kind = 'horse' as const
  if (p.horse) return { kind, horseSlot, pos, label: 'Dismount', action: 'dismount' as const }
  if (
    (p.sled && !p.pushing) ||
    p.on ||
    p.y ||
    p.vy ||
    p.revive ||
    p.slip ||
    carried(s, p.id) ||
    !p.hp ||
    !p.connected ||
    trapped(p, s.now) ||
    (p.knock && s.now < p.knock.at + tune.knockTime) ||
    Object.values(s.players).some((q) => q.on === p.id) ||
    pos.mode === 'bounce'
  )
    return
  if (h.tamedAt !== null) {
    const link = hitchTarget(s, p, pos, horseName(h), horseSlot)
    if (link) return { ...link, horseSlot }
  }
  if (p.sled || !near(p, pos, 2.85, undefined, s)) return
  if (h.tamedAt === null) {
    const hasBerry = p.hand?.kind === 'bundle' && p.hand.items.includes('berry')
    return {
      kind,
      horseSlot,
      pos,
      label: 'Tame ' + horseName(h),
      action: 'tame' as const,
      blocked: hasBerry ? undefined : 'Bring a berry to tame ' + horseName(h),
    }
  }
  return {
    kind,
    horseSlot,
    pos,
    label: 'Ride ' + horseName(h),
    action: 'ride' as const,
    blocked: h.riders.length >= 2 ? 'Both seats taken' : undefined,
  }
}

// Two guests can offer the last berry or reach for the rear seat in the
// same tick. Only the room coordinator spends inventory and assigns seats.
function apply(s: World, h: Horse, p: Elf, order: Order) {
  if (!p?.connected || !p.hp || s.round !== order.round || Math.abs(s.now - order.at) > 1800) return
  if (order.action === 'spur') {
    if (h.riders[0] === p.id && s.now >= h.motion.until) h.motion.until = s.now + 410
    return
  }
  const target = horseTarget(s, p)
  if (!target || s[target.horseSlot] !== h || target.blocked || target.action !== order.action)
    return
  if (order.action === 'dismount') return leaveHorse(s, p)
  if (order.action === 'hitch' || order.action === 'unhitch') {
    if (!('sled' in target) || order.sled !== target.sled.id || order.revision !== h.revision)
      return
    setHitch(s, p, target.sled, order.action === 'hitch', target.horseSlot)
    checkpoint(h)
    if (!h.riders.length) wait(h, s.now)
    return
  }
  if (order.action === 'tame') {
    const bundle = p.hand
    if (bundle?.kind !== 'bundle' || bundle.id !== order.bundle) return
    const i = bundle.items.indexOf('berry')
    if (i < 0) return
    bundle.items.splice(i, 1)
    if (!bundle.items.length) p.hand = null
    p.aim = p.face = bearing(p, h.motion)
    markUse(p, s.now, 'handle')
    h.offering = offset({ x: p.x, z: p.z, yaw: p.aim }, 0.24, 0.48)
    h.tamedAt = s.now
    h.tamer = p.id
    checkpoint(h)
    wait(h, s.now)
    return
  }
  if (!h.riders.length) {
    const m = h.motion
    if (m.mode !== 'slide' && !onIce(m.x, m.z)) m.vx = m.vz = 0
    m.mode = 'ride'
    m.turnRate = m.until = 0
  }
  h.riders.push(p.id)
  credit(s, p.id, 'horseRides')
  checkpoint(h)
  seatHorse(s, target.horseSlot)
}

export function requestHorse(
  s: World,
  p: Elf,
  action: Order['action'],
  coordinator: boolean,
  sled?: number,
  slot: HorseSlot = riderSlot(s, p.id),
): undefined {
  const h = s[slot]
  if (!h) return
  if (s.secondHorse && s[slot === 'horse' ? 'secondHorse' : 'horse']?.requests[p.id]) return
  const pending = h.requests[p.id]
  if (pending && !(pending.action === 'spur' && action === 'dismount')) return
  const order: Order = { at: s.now, round: s.round, action }
  if (action === 'tame') order.bundle = p.hand?.id
  if (action === 'hitch' || action === 'unhitch') {
    order.sled = sled
    order.revision = h.revision
  }
  if (coordinator) apply(s, h, p, order)
  else h.requests[p.id] = order
}

export function settleHorse(s: World) {
  for (const slot of horseSlots) if (s[slot]) settleSaddle(s, slot)
}
function settleSaddle(s: World, slot: HorseSlot) {
  const h = s[slot]
  if (!h) return
  for (const id of [...h.riders]) {
    const p = s.players[id]
    if (!p || !p.hp || !p.connected || p.sled || p.on || trapped(p, s.now)) {
      if (p?.horse) leaveHorse(s, p)
      else {
        h.riders = h.riders.filter((key) => key !== id)
        checkpoint(h)
        if (!h.riders.length) wait(h, s.now)
      }
    }
  }
  for (const [id, order] of Object.entries(h.requests).sort(([, a], [, b]) => a.at - b.at)) {
    delete h.requests[id]
    apply(s, h, s.players[id], order)
  }
  seatHorse(s, slot)
}

function crash(s: World, h: Horse, rammedBarrel: boolean) {
  const m = h.motion
  m.mode = 'bounce'
  m.until = s.now + 430
  m.turnRate = 0
  m.vx *= -0.47
  m.vz *= -0.47
  // The blast knocks riders out of their seats and deals all the damage.
  if (rammedBarrel) return
  const thrown = h.riders
  for (const id of thrown) jumpOff(s, s.players[id], m, true)
  h.riders = []
  return thrown
}

// Three overlapping discs cover the chest, saddle and haunches. Correct
// the whole body so a slow brush with a post slides around its edge.
function move(s: World, h: Horse, slot: HorseSlot, impacts?: Impacts) {
  const m = h.motion
  const next = { x: m.x + m.vx * dt, z: m.z + m.vz * dt, yaw: m.yaw }
  const speed = Math.hypot(m.vx, m.vz)
  const fast = h.riders.length > 0 && speed >= fullGallop
  const crashSpeed = speed * 0.62
  let rammedBarrel = false
  let impact = 0
  for (const ahead of [0.78, 0, -0.68]) {
    const q = offset(next, 0, ahead)
    const at = { ...q }
    resolve(at, radius, s)
    outsideLoads(s, at, radius)
    const repel = (body: Vec, r: number) => {
      const d = dist(at, body)
      if (d < r) {
        const f = forward(bearing(body, at))
        at.x = body.x + f.x * r
        at.z = body.z + f.z * r
        return -(f.x * m.vx + f.z * m.vz)
      }
      return 0
    }
    for (const v of s.sleds) repel(v, radius + 0.8)
    const other = s.secondHorse && (slot === 'horse' ? s.secondHorse : s.horse)
    if (other && dist(at, other.motion) < 2.2)
      for (const along of [0.78, 0, -0.68]) repel(offset(other.motion, 0, along), 2 * radius)
    // Solid barrels stop the horse short of the swept path used by skis and sleds.
    for (const b of s.barrels) {
      if (b.carrier) continue
      const hit = repel(b, radius + 0.44)
      if (fast && hit > crashSpeed && impacts && clear(at, b, undefined, s)) {
        impacts.barrels.add(b)
        rammedBarrel = true
      }
    }
    const hole = nearbyHole(s, at)
    if (hole) repel(hole, radius + holeRadius(hole))
    const dx = at.x - q.x
    const dz = at.z - q.z
    const depth = Math.hypot(dx, dz)
    if (depth > 1e-6) {
      // Use velocity into the contact normal. Even the last millimetre
      // of a tick can hit a wall head-on, while a scrape can slide by.
      impact = Math.max(impact, -(dx * m.vx + dz * m.vz) / depth)
    }
    next.x += dx
    next.z += dz
  }
  const vx = (next.x - m.x) / dt
  const vz = (next.z - m.z) / dt
  if (fast)
    impacts?.sweep(s, offset(m, 0, 0.78), offset(next, 0, 0.78), radius, h.riders, true, false)
  m.x = next.x
  m.z = next.z
  if (fast && (rammedBarrel || impact > crashSpeed)) {
    // The runners finish this tick's tow before we eject their passengers.
    const sled = hitchedSled(s, slot)
    if (s.difficulty !== 'easy' && sled?.riders.length) impacts?.crashes.push(sled)
    return crash(s, h, rammedBarrel)
  }
  const ratio = Math.min(1, speed / (Math.hypot(vx, vz) || 1))
  m.vx = vx * ratio
  m.vz = vz * ratio
}

// Without a push, coast to a stop. Braking, turning and spurring on ice
// all draw on the same limited grip, even with snowshoes on the riders.
function setPace(m: HorseMotion, target: number, acceleration?: number) {
  const f = forward(m.yaw)
  if (onIce(m.x, m.z)) {
    const grip = acceleration === undefined ? ice.drag : ice.horseGrip
    return accelerate(m, f.x * target, f.z * target, grip, dt)
  }
  const along = m.vx * f.x + m.vz * f.z
  const slowing = Math.abs(target) < Math.abs(along) || target * along < 0
  const rate = acceleration === undefined ? 8.4 : slowing ? 21 : acceleration
  const next = along + clamp(target - along, -rate * dt, rate * dt)
  // Snow catches sideways drift quickly, even with the reins released.
  accelerate(m, next * f.x, next * f.z, tune.brake, dt)
}

function steer(m: HorseMotion, yaw: number, pace: number, acceleration: number, sled?: Sled) {
  const speed = Math.hypot(m.vx, m.vz)
  const error = diff(yaw, m.yaw)
  let limit = 4.1 - 2.59 * clamp(speed / gallop, 0, 1)
  if (sled) {
    // The outside trace resists turning tighter, especially when pivoting
    // from rest. Turning back into line should always be easy.
    const bend = Math.sign(error) * diff(m.yaw, bearing(sled, m))
    limit = Math.min(limit, 2.9 - 1.65 * clamp(bend, 0, 1))
  }
  m.turnRate += (clamp(9 * error, -limit, limit) - m.turnRate) * 0.53
  m.yaw = diff(m.yaw + m.turnRate * dt, 0)
  setPace(m, pace * clamp(1.32 * Math.cos(error), 0, 1), acceleration)
}

function drive(m: HorseMotion, now: number, u?: Control & { at: number }, sled?: Sled) {
  if (!u || now - u.at > tune.inputTimeout || Math.hypot(u.x, u.z) < 0.055) {
    m.turnRate = 0
    return setPace(m, 0)
  }
  // Same camera-relative steering and reverse as the sled. Holding forward
  // builds through the gaits. A spur shortens the run-up, not the stop.
  const f = forward(u.yaw)
  const backward = u.x * f.x + u.z * f.z < -0.001
  const sign = backward ? -1 : 1
  const throttle = Math.min(1, Math.hypot(u.x, u.z))
  const pace = backward ? -2.45 : gallop
  const gain = backward ? 7 : m.until > now ? 11.5 : Math.hypot(m.vx, m.vz) < 4 ? 7 : 3.85
  steer(m, angle(sign * u.x, sign * u.z), pace * throttle, gain, sled)
}

function path(s: World, from: Vec, to: Vec) {
  return free(to, radius + 0.12, s) && clear(from, to, undefined, s, undefined, radius)
}

function roam(s: World, h: Horse, hitched: boolean) {
  const m = h.motion
  // A parked sled can't wander away while the crew is unloading it.
  // A moving horse still has to finish its slide on ice.
  if (hitched && m.mode !== 'slide') {
    m.mode = 'graze'
    m.vx = m.vz = m.turnRate = 0
    return
  }
  let threat: Vec | undefined
  let range = hitched ? 0 : m.mode === 'flee' ? 12 : 8.5
  for (const e of s.enemies) {
    const d = dist(e, m)
    if (e.hp > 0 && d < range) {
      threat = e
      range = d
    }
  }
  if (threat) {
    // Fan out around the escape line. A wolf between the horse and the
    // bridge should send it down an open trail, never into the railing.
    if (m.mode !== 'flee' || m.until <= s.now || dist(m, m.goal) < 0.7) {
      const away = bearing(threat, m)
      let score = -Infinity
      for (const r of [4.8, 2.7, 1.4]) {
        for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
          const q = offset({ ...m, yaw: away + (k * Math.PI) / 7 }, 0, r)
          const value = dist(q, threat) + 0.43 * r
          if (value > score && path(s, m, q)) {
            score = value
            m.goal = q
          }
        }
      }
      m.mode = 'flee'
      m.until = s.now + 390
    }
    steer(m, bearing(m, m.goal), 8.7, 15)
    return
  }
  if (m.mode === 'slide') {
    setPace(m, 0)
    if (m.vx || m.vz) return
  }
  if (m.mode === 'flee' || m.mode === 'slide') {
    // Once safe, linger here. Wild horses return to their own pastures at dawn.
    checkpoint(h)
    wait(h, s.now)
    return
  }
  // Wait for the team to finish hitching, even if they're still choosing
  // a name. Resume ordinary grazing when they walk away from both ends.
  if (
    h.tamedAt !== null &&
    s.sleds.some(
      (v) =>
        behindHorse(m, v) &&
        (v.pusher || Object.values(s.players).some((p) => p.connected && dist(p, m) < 4.6)),
    )
  ) {
    m.mode = 'graze'
    m.vx = m.vz = m.turnRate = 0
    return
  }
  if (m.mode === 'stand' && m.until <= s.now) {
    m.mode = 'graze'
    m.until = s.now + 3150
  }
  if (m.mode === 'graze' && m.until <= s.now) {
    m.until = s.now + 1500
    for (let i = 0; i < 12; i++) {
      const yaw = m.yaw + (random(m) - 0.5) * Math.PI * 2
      const q = offset({ ...h.parked, yaw }, 0, 1.1 + random(m) * 2.75)
      if (dist(m, q) < 1.7 || !path(s, m, q)) continue
      m.goal = q
      m.mode = 'walk'
      m.until = s.now + 6500
      break
    }
  }
  if (m.mode === 'walk') {
    if (dist(m, m.goal) > 0.24 && s.now < m.until) {
      steer(m, bearing(m, m.goal), 1.32, 3)
      return
    }
    m.mode = 'graze'
    m.until = s.now + 3200 + random(m) * 4200
  }
  m.vx = m.vz = m.turnRate = 0
}

export function moveHorse(
  s: World,
  pads: Map<string, Control & { at: number }>,
  path: Vec[] = [],
  impacts?: Impacts,
  slot: HorseSlot = 'horse',
) {
  const h = s[slot]
  if (!h) return
  const m = h.motion
  const sled = hitchedSled(s, slot)
  const from = sled && { x: m.x, z: m.z, yaw: m.yaw }
  if (!sled) path.length = 0
  if (m.mode === 'bounce') {
    if (s.now >= m.until) {
      checkpoint(h)
      // A rider protected by a recent revive can stay in the saddle.
      if (h.riders.length) m.mode = 'ride'
      else wait(h, s.now)
    } else {
      m.vx *= 0.91
      m.vz *= 0.91
    }
  } else if (h.riders.length) drive(m, s.now, pads.get(h.riders[0]), sled)
  else roam(s, h, !!sled)
  const thrown =
    h.motion === m && (m.vx || m.vz || m.turnRate) ? move(s, h, slot, impacts) : undefined
  if (sled && from) pullSled(s, sled, from, h.motion, path)
  // A snag can correct the horse's position on the impact tick.
  if (thrown) checkpoint(h)
  seatHorse(s, slot)
  return thrown
}
