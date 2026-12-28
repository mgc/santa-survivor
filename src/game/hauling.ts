import { bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { near, free, clear, resolve } from './movement.ts'
import type { Control, Elf } from './player.ts'
import { tune } from './rules.ts'
import { elevation } from './terrain.ts'
import { accelerate, ice, onIce } from './ice.ts'
import type { Barrel, World, Sled } from './world.ts'

export const above = (s: World, p: Elf) =>
  Object.values(s.players).find((q) => q.connected && q.on === p.id)

export function closestElf(
  s: World,
  p: Elf,
  accept: (q: Elf) => boolean,
  r: number = tune.reach.elf,
) {
  const score = (q: Elf) => dist(p, q) - 0.84 * Math.cos(bearing(p, q) - p.yaw)
  return Object.values(s.players)
    .filter((q) => q.id !== p.id && q.connected && accept(q) && near(p, q, r, undefined, s))
    .sort((a, b) => score(a) - score(b))[0]
}

export function dismount(s: World, p: Elf) {
  const sled = s.sleds.find((v) => v.id === p.sled)
  if (sled) {
    sled.riders = sled.riders.filter((id) => id !== p.id)
    if (sled.pusher === p.id) sled.pusher = ''
  }
  p.sled = 0
  p.pushing = false
  if (!sled || !p.hp || !p.connected || !onIce(p.x, p.z)) p.vx = p.vz = 0
  p.y = p.vy = 0
  resolve(p, tune.radius, s)
}

// The carrier and the rider can both end the lift. Use the same landing
// rule for both and for a lost connection. The usual soft push between
// elves has no direction when their coordinates are identical.
function stepDown(s: World, q: Elf, support: Elf) {
  q.on = ''
  q.y = q.vy = q.vx = q.vz = 0
  // Step sideways in both cameras. Bisect the two right axes modulo
  // half a turn so that looking in opposite directions works as well.
  const side = support.yaw + Math.PI / 2 + diff(2 * q.yaw, 2 * support.yaw) / 4
  for (const radius of [1, 1.47, 0.73, 1.86]) {
    for (const j of [0, 6, 1, 7, -1, 5, 2, 8, -2, 4, 3, 9]) {
      const f = forward(side + (j * Math.PI) / 6)
      const spot = { x: support.x + f.x * radius, z: support.z + f.z * radius }
      if (!free(spot, tune.radius, s) || !clear(support, spot, undefined, s)) continue
      if (
        Object.values(s.players).some((p) => p !== q && p.connected && !p.on && dist(spot, p) < 0.7)
      )
        continue
      q.x = spot.x
      q.z = spot.z
      return
    }
  }
}

// A slap breaks only the stack above its point of impact.
export function lower(s: World, p: Elf) {
  let q = above(s, p),
    i = 0
  while (q && i < 6) {
    stepDown(s, q, p)
    i++
    q = above(s, q)
  }
}
export function release(s: World, p: Elf) {
  p.iceSteps = 0
  p.slip = null
  lower(s, p)
  if (p.on) stepDown(s, p, s.players[p.on])
  dismount(s, p)
}

export function lift(s: World, p: Elf) {
  if (above(s, p)) {
    lower(s, p)
    return
  }
  if (p.on) {
    stepDown(s, p, s.players[p.on])
    return
  }
  if (p.hand || p.sled || p.y) return 'Empty your hands and stand on the ground to lift'
  const q = closestElf(s, p, (e) => !e.sled && e.hp > 0 && !e.on && !e.slip && e.y === 0)
  if (!q) return 'Face a standing elf'
  p.face = bearing(p, q)
  q.on = p.id
  q.iceSteps = 0
  syncStacks(s)
}
export function syncStacks(s: World) {
  const players = Object.values(s.players)
  for (const p of players) {
    if (!p.on) continue
    let root = p,
      n = 0
    while (root.on && n < 6) {
      root = s.players[root.on]
      n++
    }
    p.x = root.x
    p.z = root.z
    p.y = root.y + n * tune.liftHeight
    p.vx = root.vx
    p.vz = root.vz
    p.vy = 0
    p.face = p.yaw
  }
}

export function nearestSled(s: World, p: Elf) {
  if (p.sled) return s.sleds.find((v) => v.id === p.sled)
  return s.sleds
    .filter((v) => near(p, v, tune.reach.sled, undefined, s))
    .sort((a, b) => dist(p, a) - dist(p, b))[0]
}
export function cargoSize(v: Sled) {
  return v.cargo.reduce((n, t) => n + (t.kind === 'bundle' ? t.items.length : 1), 0)
}
export function board(s: World, p: Elf, push: boolean) {
  if (p.sled) {
    dismount(s, p)
    return
  }
  if (p.on || above(s, p) || p.y) return 'Stand on the ground first'
  const sled = nearestSled(s, p)
  if (!sled) return 'Move closer to the sled'
  if (push) {
    if (sled.pusher) return 'Someone is pushing'
    if (p.hand) return 'Load or stow your item first'
    // Attaching can move the runners farther in one tick than steering.
    // Check the whole path before placing the handles in the elf's hands.
    const yaw = bearing(p, sled)
    const dir = forward(yaw)
    const start = { x: p.x + dir.x * handle, z: p.z + dir.z * handle }
    if (
      !free(start, radius - 0.002, s) ||
      !clear(sled, start, undefined, s, undefined, radius - 0.002)
    )
      return 'Push from another side · Runners blocked'
    sled.pusher = p.id
    sled.yaw = yaw
    p.pushing = true
  } else {
    if (sled.riders.length >= 2) return 'Both seats taken'
    sled.riders.push(p.id)
  }
  p.sled = sled.id
  p.iceSteps = 0
  // Catching moving handles on ice transfers the runners' momentum.
  if (push && onIce(sled.x, sled.z)) {
    p.vx = sled.vx
    p.vz = sled.vz
  } else p.vx = p.vz = 0
}

const dt = 1 / tune.hz
const radius = 0.79
const handle = 1.45
function move(s: World, v: Sled, pusher: Elf | undefined, rider: Control | undefined) {
  const x = v.x,
    z = v.z
  const slippery = onIce(x, z)
  if (pusher) {
    // Maintain contact while turning. The runners carry some weight but
    // cannot tow their pusher through an obstacle or cross a fence.
    if (Math.hypot(pusher.vx, pusher.vz) > 0.16) {
      const yaw = Math.atan2(pusher.vx, -pusher.vz)
      const limit = (6 - (1.6 * cargoSize(v)) / tune.sledCapacity) * dt
      v.yaw = diff(v.yaw + clamp(diff(yaw, v.yaw), -limit, limit), 0)
    }
    pusher.face = v.yaw
    const f = forward(v.yaw)
    v.x = pusher.x + f.x * handle
    v.z = pusher.z + f.z * handle
    resolve(v, radius, s, slippery ? pusher : undefined)
    const k = dist(v, pusher)
    if (k < 1.43 || k > 1.65) {
      pusher.x = v.x - f.x * handle
      pusher.z = v.z - f.z * handle
      resolve(pusher, tune.radius, s)
    }
    // Grasping the handles aligns the runners. This correction alone
    // must not impart momentum or count as ramming a barrel.
    const moving = Math.hypot(pusher.vx, pusher.vz) > 0.16
    v.vx = slippery ? pusher.vx : moving ? clamp((v.x - x) / dt, -9, 9) : 0
    v.vz = slippery ? pusher.vz : moving ? clamp((v.z - z) / dt, -9, 9) : 0
    return
  }
  const len = Math.hypot(rider?.x ?? 0, rider?.z ?? 0)
  if (len > 0 && rider) {
    const u = rider.x / len,
      w = rider.z / len
    const grade = elevation(x - u, z - w) - elevation(x + u, z + w)
    const speed = clamp(6.85 + 13 * grade, 2.35, 13.5)
    const load = cargoSize(v) / tune.sledCapacity
    if (slippery) accelerate(v, u * speed, w * speed, ice.sledGrip * (1 - 0.25 * load), dt)
    else {
      const steering = dt * (7.8 - 2 * load)
      v.vx += (u * speed - v.vx) * steering
      v.vz += (w * speed - v.vz) * steering
    }
    v.yaw = Math.atan2(v.vx, -v.vz)
  } else {
    if (slippery) accelerate(v, 0, 0, ice.sledDrag, dt)
    else {
      const brake = 1 - dt * (v.riders.length ? 4 : 10)
      v.vx *= brake
      v.vz *= brake
    }
    if (Math.hypot(v.vx, v.vz) < 0.04) {
      v.vx = v.vz = 0
      return
    }
  }
  v.x += v.vx * dt
  v.z += v.vz * dt
  resolve(v, radius, s)
  v.vx = (v.x - x) / dt
  v.vz = (v.z - z) / dt
}
export function seatRiders(s: World, v: Sled) {
  const f = forward(v.yaw)
  for (let i = 0; i < v.riders.length; i++) {
    const p = s.players[v.riders[i]]
    const side = i ? 0.4 : -0.4
    const offset: Vec = { x: -side * f.z - 0.55 * f.x, z: side * f.x - 0.55 * f.z }
    p.x = v.x + offset.x
    p.z = v.z + offset.z
    p.face = v.yaw
    p.y = 0.57
    p.vx = v.vx
    p.vz = v.vz
  }
}
// A pushed sled and its handles must be integrated by the same worker.
export function driver(v: Sled) {
  return v.pusher || v.riders[0]
}
export function moveSleds(
  s: World,
  input: Map<string, Control>,
  localSeat?: string,
  coordinator = true,
) {
  let impacts: Set<Barrel> | undefined
  for (const v of s.sleds) {
    const owner = driver(v)
    if (localSeat && (owner ? owner !== localSeat : !coordinator)) {
      seatRiders(s, v)
      continue
    }
    const pusher = s.players[v.pusher]
    const x = v.x,
      z = v.z
    move(s, v, pusher, input.get(v.riders[0]))
    seatRiders(s, v)
    // Sweep the runners between ticks. Require real motion into the
    // barrel, not an idling pusher, a parked sled or a glancing retreat.
    const dx = v.x - x,
      dz = v.z - z
    const travel = dx * dx + dz * dz
    const source = pusher ?? v
    if (
      !s.barrels.length ||
      travel < (tune.ramSpeed * dt) ** 2 ||
      Math.hypot(source.vx, source.vz) < tune.ramSpeed
    )
      continue
    for (const b of s.barrels) {
      if (b.carrier && v.riders.includes(b.carrier)) continue
      const t = Math.min(1, ((b.x - x) * dx + (b.z - z) * dz) / travel)
      if (t <= 0) continue
      const nearest = { x: x + dx * t, z: z + dz * t }
      if (dist(nearest, b) <= radius + 0.4 && clear(nearest, b, undefined, s))
        (impacts ??= new Set()).add(b)
    }
  }
  return impacts
}
