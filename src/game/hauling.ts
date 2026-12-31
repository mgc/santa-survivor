import { angle, bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { carried } from './cannon-body.ts'
import { leaveHorse } from './horse.ts'
import { near, free, clear, fastRun, resolve, speed } from './movement.ts'
import { trapped, type Control, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { spawn } from './yard.ts'
import { downhill } from './terrain.ts'
import { freshPowder } from './snowpack.ts'
import { approachHorse, runnerRadius as radius } from './tow.ts'
import { accelerate, ice, onIce } from './ice.ts'
import { Impacts } from './impacts.ts'
import type { World, Sled } from './world.ts'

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
    .filter(
      (q) =>
        q.id !== p.id && q.connected && !q.sleepRound && accept(q) && near(p, q, r, undefined, s),
    )
    .sort((a, b) => score(a) - score(b))[0]
}

export function dismount(s: World, p: Elf) {
  if (p.horse) return leaveHorse(s, p)
  const sled = s.sleds.find((v) => v.id === p.sled)
  if (sled) {
    sled.riders = sled.riders.filter((id) => id !== p.id)
    if (sled.pusher === p.id) sled.pusher = ''
  }
  p.sled = 0
  p.pushing = false
  // Keep the runners' momentum, without the sideways swing of the handles.
  if (sled && p.hp && p.connected && p.footwear?.kind !== 'shoes' && onIce(p.x, p.z)) {
    p.vx = sled.vx
    p.vz = sled.vz
  } else p.vx = p.vz = 0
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
  while (q && i < spawn.length) {
    stepDown(s, q, p)
    i++
    q = above(s, q)
  }
}
export function release(s: World, p: Elf) {
  p.iceSteps = 0
  p.slip = null
  p.skiGlide = false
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
  const q = closestElf(
    s,
    p,
    (e) =>
      !e.sled &&
      !carried(s, e.id) &&
      e.hp > 0 &&
      !e.on &&
      !e.slip &&
      e.y === 0 &&
      !trapped(e, s.now),
  )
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
    while (root.on && n < players.length) {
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
  if (p.horse) return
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
    if (sled.hitched) return 'Unhitch the sled first'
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
    // Align before measuring travel. Grabbing the handles adds no speed
    // and can't count as a ram, even with a movement key already held.
    sled.x = start.x
    sled.z = start.z
    sled.pusher = p.id
    sled.yaw = p.face = yaw
    sled.turnRate = 0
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
const handle = 1.45

// The runner centre owns translation and yaw. A pusher walks the arc
// behind it. Turning on the spot must never launch the load sideways.
function behind(v: Vec, yaw: number) {
  const f = forward(yaw)
  return { x: v.x - f.x * handle, z: v.z - f.z * handle }
}

function steer(s: World, v: Sled, target: number, load: number, powder: number) {
  const error = diff(target, v.yaw)
  const speed = Math.hypot(v.vx, v.vz)
  // Track small mouse corrections closely. Big key steps take a few
  // ticks to develop, with a wider turning circle at downhill speeds.
  const limit = (3.8 - 0.7 * load) * clamp(1.35 - speed * 0.05, 0.68, 1) * (1 + 0.23 * powder)
  const desired = limit * Math.tanh((error * (12 - 2 * load)) / limit)
  const rate = v.turnRate ?? 0
  v.turnRate = rate + (desired - rate) * (1 - Math.exp(-36 * dt))
  const delta = v.turnRate * dt
  if (v.pusher && !free(behind(v, v.yaw + delta), tune.radius - 0.002, s)) {
    // The outside of the turn is against a tree or fence. Keep the
    // runners still during this correction, then try to drive clear.
    v.turnRate = 0
    return
  }
  v.yaw = diff(v.yaw + delta, 0)
}

// Measure the fall along the runners. Cross-slope travel gets no
// downhill assistance, even when the handles are on a bank.
function drive(s: World, v: Sled, pusher: Elf | undefined, control: Control | undefined) {
  const throttle = control ? Math.min(1, Math.hypot(control.x, control.z)) : 0
  const f = forward(v.yaw)
  const along = v.vx * f.x + v.vz * f.z
  const coast = control?.coast && v.gliding && along > 0.4
  const slippery = onIce(v.x, v.z)
  if (!control || (!throttle && !coast)) {
    v.turnRate = 0
    if (slippery) {
      accelerate(v, 0, 0, ice.sledDrag, dt)
      v.gliding = Math.hypot(v.vx, v.vz) > 0.4
      return
    }
    v.gliding = false
    const pace = Math.hypot(v.vx, v.vz)
    const brake = pusher
      ? Math.max(0, 1 - (tune.brake * dt) / (pace || 1))
      : 1 - dt * (v.riders.length ? 4 : 10)
    v.vx *= brake
    v.vz *= brake
    if (pace * brake < 0.04) v.vx = v.vz = 0
    return
  }
  const load = cargoSize(v) / tune.sledCapacity
  // S brakes through zero into reverse without flipping the seats.
  // Pure A/D has zero forward component in the camera's frame.
  const look = forward(control.yaw)
  const sign = control.x * look.x + control.z * look.z < -0.001 ? -1 : 1
  // While coasting, A/D still trims the downhill line as if W were held.
  const target = coast
    ? angle(look.x + tune.sledTrim * control.x, look.z + tune.sledTrim * control.z)
    : angle(sign * control.x, sign * control.z)
  const powder = slippery ? 0 : freshPowder(s, v)
  steer(s, v, target, load, powder)
  const dir = forward(v.yaw)
  const { slope, slide } = downhill(v, { x: sign * dir.x, z: sign * dir.z }, !!v.gliding)
  // Keep the old pace on gentle grades. Steeper runs have room to
  // gather speed without sending a loaded sled racing over every bump.
  const steep = Math.max(0, slope - 0.17)
  const roll = Math.min(tune.sledTopSpeed, 6.85 + 26 * slope + 145 * steep)
  const powered = pusher
    ? speed(pusher, s) * clamp(1.14 + slope * 1.88, 0.86, 1.14)
    : clamp(2.5 + 12 * slope, 0.75, 2.5)
  if (slippery) {
    // The runners can turn faster than the load can change direction.
    // Preserve entry speed even when a rider takes over from a pusher.
    const glide = Math.max(0, Math.hypot(v.vx, v.vz) - ice.sledDrag * dt)
    const targetSpeed = sign * (coast ? glide : Math.max(glide, throttle * powered))
    accelerate(v, dir.x * targetSpeed, dir.z * targetSpeed, ice.sledGrip * (1 - 0.25 * load), dt)
    v.gliding = Math.hypot(v.vx, v.vz) > 0.4
    return
  }
  // Fresh powder carries the runners across the banks. Keep the slope
  // calculation on the firm bed so ripples can't launch a parked sled.
  const pace =
    (coast ? roll * slide : throttle * (powered + (roll - powered) * slide)) *
    (1 + (0.28 - 0.12 * slide) * powder)
  const alignment = clamp(1.4 * Math.cos(target - v.yaw), 0, 1)
  const response = (7.8 - 2 * load) * (1 + 0.22 * powder) * dt
  const gain = pusher ? 1 + (response - 1) * slide : response
  const change = (Math.min(tune.sledTopSpeed, pace) * alignment - sign * along) * gain
  // Carry speed over brief flats, but give an intentional reverse or
  // a tight turn the full braking force.
  const rolling = v.gliding && sign * along > 0 && alignment === 1
  // Keep the initial push responsive. Once the runners take over,
  // build speed gradually and give a heavy load a longer run-up.
  const downhillGain = slide * clamp((sign * along - 5) / 4, 0, 1)
  const acceleration = tune.acceleration * (1 - downhillGain) + (16 - 4 * load) * downhillGain
  const next =
    sign * along +
    clamp(change, -(rolling ? 7 : tune.brake) * dt, acceleration * (1 + 0.24 * powder) * dt)
  const braking = v.gliding && next < -0.4
  const carry = rolling && (coast || next > powered + 0.05)
  v.gliding = braking || (next > 0.4 && (slide === 1 || carry))
  v.vx = dir.x * sign * next
  v.vz = dir.z * sign * next
}

function move(s: World, v: Sled, pusher: Elf | undefined, control: Control | undefined) {
  const x = v.x,
    z = v.z
  drive(s, v, pusher, control)
  const speed = Math.hypot(v.vx, v.vz)
  let crashed = false
  if (speed >= tune.crashSpeed) crashed = !!fastRun(v, dt, radius, s)
  else {
    v.x += v.vx * dt
    v.z += v.vz * dt
    resolve(v, radius, s)
  }
  if (pusher) {
    if (s.horse) approachHorse(s, v, { x, z })
    const at = behind(v, v.yaw)
    const feet = { ...at }
    // In reverse, the elf on the handles can hit the fence first.
    const { vx, vz } = v
    resolve(feet, tune.radius, s, v)
    if (speed >= tune.crashSpeed && Math.hypot(vx - v.vx, vz - v.vz) > speed * 0.62) crashed = true
    // Slide as one unit when the handles reach a wall first. If both
    // ends are pinned, stay at the last valid centre.
    v.x += feet.x - at.x
    v.z += feet.z - at.z
    if (!free(v, radius - 0.002, s) || !free(feet, tune.radius - 0.002, s)) {
      v.x = x
      v.z = z
    }
    const next = behind(v, v.yaw)
    pusher.vx = (next.x - pusher.x) / dt
    pusher.vz = (next.z - pusher.z) / dt
    pusher.x = next.x
    pusher.z = next.z
    pusher.face = v.yaw
  }
  v.vx = (v.x - x) / dt
  v.vz = (v.z - z) / dt
  if (Math.hypot(v.vx, v.vz) < 0.4) v.gliding = false
  return crashed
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
  return v.hitched ? '' : v.pusher || v.riders[0]
}

export function moveSleds(
  s: World,
  input: Map<string, Control>,
  localSeat?: string,
  coordinator = true,
  impacts = new Impacts(),
) {
  for (const v of s.sleds) {
    const owner = driver(v)
    if (localSeat && (owner ? owner !== localSeat : !coordinator)) {
      seatRiders(s, v)
      continue
    }
    // The horse already advanced a hitched sled on this same tick.
    const crashed = !v.hitched && move(s, v, s.players[v.pusher], input.get(owner))
    seatRiders(s, v)
    const from = { x: v.x - v.vx * dt, z: v.z - v.vz * dt }
    const crew = v.pusher ? [...v.riders, v.pusher] : v.riders
    const fast = !v.hitched && Math.hypot(v.vx, v.vz) >= tune.sledTopSpeed * tune.fullSpeed
    const rammed = impacts.sweep(s, from, v, radius, crew, fast)
    if (crashed && !rammed && owner) impacts.crashes.push(v)
  }
}
