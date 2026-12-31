import { horseSlots } from './mounts.ts'
import { indoors, floor, furniture } from './interior.ts'
import { carried, outsideLoads } from './cannon-body.ts'
import { dodging, dodgeTime, guarding, locked, swings } from './duel.ts'
import {
  angle,
  bearing,
  clamp,
  diff,
  dist,
  forward,
  gap,
  type Vec,
  type Obstacle,
} from './geometry.ts'
import { playingRecorder, trapped, type Control, type Elf } from './player.ts'
import { type Defense, type World } from './world.ts'
import { hasBench } from './designs.ts'
import { stepLength, tune } from './rules.ts'
import { snowAngel } from './snow-angel.ts'
import { walkingDrag } from './snowpack.ts'
import type { SnowPaths } from './snow-paths.ts'
import { limits, nearby, smallTrees } from './yard.ts'
import { downhill, onBridge, onDeck } from './terrain.ts'
import {
  accelerate,
  holeRadius,
  ice,
  inOpening,
  intactIce,
  nearbyHole,
  onIce,
  startSlip,
  stepOnIce,
  type Velocity,
} from './ice.ts'

// Adjacent posts approximate a two-and-a-half metre barricade. This keeps
// placement, steering, projectile traces and enemy navigation in agreement.
export function posts(b: Vec & { yaw: number }): Vec[] {
  const dx = 0.86 * Math.cos(b.yaw),
    dz = 0.86 * Math.sin(b.yaw)
  return [{ x: b.x - dx, z: b.z - dz }, b, { x: b.x + dx, z: b.z + dz }]
}
export function isBarrier(b: Defense) {
  return b.hp > 0 && (b.kind === 'barricade' || b.kind === 'fountain')
}
export function barrierGap(p: Vec, b: Defense) {
  if (b.kind === 'fountain') return dist(p, b) - tune.fountainRadius
  return Math.min(...posts(b).map((v) => dist(p, v))) - 0.48
}
export function solid(b: Obstacle, s?: World) {
  if (b.site === 'snowballs' && s?.drill) return false
  return b.site !== 'bench' || !s || hasBench(s)
}

export function free(p: Vec, r: number, s?: World, through?: string) {
  const bounds = indoors(p) ? floor : limits
  return (
    p.x > bounds.left + r &&
    p.x < bounds.right - r &&
    p.z > bounds.north + r &&
    p.z < bounds.south - r &&
    (bounds === floor ? furniture : nearby(p.x, p.z, r)).every(
      (b) => (through && b.site === through) || !solid(b, s) || gap(p, b) > r,
    ) &&
    !s?.defenses.some((b) => isBarrier(b) && barrierGap(p, b) <= r)
  )
}

function repel(p: Vec, dx: number, dz: number, min: number) {
  const d2 = dx * dx + dz * dz
  if (d2 >= min * min) return
  if (!d2) {
    p.x += min
    return
  }
  const k = min / Math.sqrt(d2) - 1
  p.x += dx * k
  p.z += dz * k
}

export function resolve(p: Vec, r: number = tune.radius, s?: World, sliding?: Velocity) {
  const bounds = indoors(p) ? floor : limits
  const x0 = p.x,
    z0 = p.z
  for (let pass = 0; pass < 2; pass++) {
    for (const b of bounds === floor ? furniture : nearby(p.x, p.z, r)) {
      const dx = p.x - b.x,
        dz = p.z - b.z
      if (Math.abs(dx) > b.w + r || Math.abs(dz) > b.d + r || !solid(b, s)) continue
      if (b.round) {
        repel(p, dx, dz, r + b.w)
        continue
      }
      const x = dx - clamp(dx, -b.w, b.w),
        z = dz - clamp(dz, -b.d, b.d)
      if (x || z) repel(p, x, z, r)
      else if (b.w - Math.abs(dx) < b.d - Math.abs(dz)) p.x = b.x + (Math.sign(dx) || 1) * (b.w + r)
      else p.z = b.z + (Math.sign(dz) || 1) * (b.d + r)
    }
    if (s)
      for (const b of s.defenses) {
        if (!isBarrier(b) || Math.abs(p.x - b.x) > r + 1.4 || Math.abs(p.z - b.z) > r + 1.4)
          continue
        if (b.kind === 'fountain') repel(p, p.x - b.x, p.z - b.z, r + tune.fountainRadius)
        else for (const v of posts(b)) repel(p, p.x - v.x, p.z - v.z, r + 0.48)
      }
    p.x = clamp(p.x, bounds.left + r, bounds.right - r)
    p.z = clamp(p.z, bounds.north + r, bounds.south - r)
  }
  if (sliding) {
    // Kill only the speed into the obstacle. A glancing blow should
    // slide along it, and a head-on stop should allow a fresh push off.
    const dx = p.x - x0,
      dz = p.z - z0
    const dot = sliding.vx * dx + sliding.vz * dz
    if (dot < 0) {
      const k = dot / (dx * dx + dz * dz)
      sliding.vx -= k * dx
      sliding.vz -= k * dz
    }
  }
}

export function onSnow(p: Vec) {
  return !indoors(p) && !onDeck(p.x, p.z) && !onBridge(p.x, p.z) && !onIce(p.x, p.z)
}

// The crew learns Nimbleness together. Snow support belongs to the
// wearer, including at the handles of a sled or a shared load.
export function walkingMultiplier(s: World, at: Vec, p: Elf, now = s.now, packed = 0) {
  let k = 1
  if (s.owned.includes('walk')) k += tune.walkGain
  if (p.footwear && onSnow(at)) k += tune.snowGain
  else if (!p.pushing) k *= walkingDrag(s, at, now, packed)
  return k
}

export function speed(p: Elf, s?: World, now = s?.now ?? 0, packed = 0) {
  if (!p.hp) return 0.96
  let k = s ? walkingMultiplier(s, p, p, now, packed) : 1
  if (s && Object.values(s.players).some((q) => q.on === p.id)) k *= 0.8
  if (now < p.swiftUntil) k *= 1 + tune.popsicleGain
  if (p.hand?.kind === 'barrel') k *= 0.87
  else if (p.hand?.kind === 'bundle') k *= 1 - 0.033 * Math.min(p.hand.items.length, tune.capacity)
  else if (playingRecorder(p)) k *= tune.recorderWalk
  return tune.speed * k * (p.drawing ? 0.65 : 1)
}

// A kick reaches the same pace as snowshoes. Between kicks the skis
// carry momentum, losing speed on the flat and running out sooner uphill.
function ski(p: Elf, u: Control, len: number, pace: number, dt: number) {
  const v = Math.hypot(p.vx, p.vz)
  const coasting = len < 0.08 || u.coast
  if (coasting && v <= tune.skiGlideMin) {
    p.vx = p.vz = 0
    return
  }
  const heading = angle(p.vx, p.vz)
  let dir = coasting ? forward(heading) : { x: u.x / len, z: u.z / len }
  if (coasting && u.coast) {
    // After releasing forward, steer with the camera and trim with A/D.
    const look = forward(u.yaw)
    const aim = angle(look.x + u.x * tune.sledTrim, look.z + u.z * tune.sledTrim)
    const turn = (28 / Math.max(8, v)) * dt
    dir = forward(heading + clamp(diff(aim, heading), -turn, turn))
  }
  const { slope, slide } = downhill(p, dir, v > pace)
  const roll = Math.min(tune.skiTopSpeed, 7.4 + 68 * slope)
  if (coasting) {
    const drag = 10.5 + 42 * Math.max(0, -slope)
    const gravity = clamp((roll - v) * 5, -5, 16)
    const next = Math.max(0, v + dt * (slide * gravity - (1 - slide) * drag))
    p.vx = dir.x * next
    p.vz = dir.z * next
  } else {
    // Reversing the push digs in the edges even on a steep descent.
    const braking = p.vx * dir.x + p.vz * dir.z < -0.6 * v
    const target = Math.min(1, len) * (pace + slide * Math.max(0, roll - pace))
    if (braking) accelerate(p, 0, 0, tune.brake, dt)
    else accelerate(p, dir.x * target, dir.z * target, v < pace ? tune.acceleration : 18, dt)
  }
  const next = Math.hypot(p.vx, p.vz)
  if (next > 0.4) p.face = angle(p.vx, p.vz)
  p.skiGlide = !!coasting || next > pace + 0.1
}

// At full speed a single tick can cross an entire fence post. Resolve
// short segments and use the velocity lost along the contact normal,
// so a glancing turn can scrape past a tree without throwing the riders.
export function fastRun(p: Vec & Velocity, dt: number, radius: number, s?: World) {
  const speed = Math.hypot(p.vx, p.vz)
  const steps = Math.ceil((speed * dt) / radius)
  for (let i = 0; i < steps; i++) {
    const { vx, vz } = p
    p.x += (vx * dt) / steps
    p.z += (vz * dt) / steps
    resolve(p, radius, s, p)
    const dx = p.vx - vx
    const dz = p.vz - vz
    const impact = Math.hypot(dx, dz)
    if (impact > speed * 0.62) {
      p.vx = p.vz = 0
      return { x: dx / impact, z: dz / impact }
    }
  }
}

function slide(p: Elf, moving: boolean, slippery: boolean, dt: number, now: number) {
  const slip = p.slip
  if (!slip) return false
  const age = now - slip.at
  if (slip.riseAt !== undefined && now >= slip.riseAt + ice.riseTime) {
    p.slip = null
    return false
  }
  // Held input counts too. Replace the pose instead of mutating a
  // snapshot shared with the renderer and pending prediction replays.
  if (slip.riseAt === undefined && moving && age >= ice.fallTime) p.slip = { ...slip, riseAt: now }
  // Let the boots shoot out before the coat makes contact.
  accelerate(p, 0, 0, !slippery ? 18 : age < ice.landing ? ice.drag : ice.coatDrag, dt)
  return true
}

// Shared by prediction and the worker simulation. The sled moves
// everyone attached to it, including the elf at the handles.
export function walk(
  p: Elf,
  u: Control,
  dt: number,
  others: Elf[] = [],
  s?: World,
  now = s?.now ?? 0,
  paths?: SnowPaths,
) {
  p.yaw = u.yaw
  const skiJump = p.skiGlide && p.footwear?.kind === 'skis' && p.hp > 0 && (p.y > 0 || !!p.vy)
  p.skiGlide = false
  if (snowAngel(p, now)) return
  if (trapped(p, now) || (p.knock && now < p.knock.at + tune.knockTime)) return
  if (!p.connected || p.sleepRound || p.on || p.sled || p.horse || carried(s, p.id)) return
  const hole = s && nearbyHole(s, p)
  if (hole?.victim) {
    if (hole.victim === p.id) return
    // A rescuer can plant their feet at the rim while holding E.
    if (p.revive?.id === hole.victim && !p.y && !p.vy) {
      p.vx = p.vz = 0
      return
    }
  }
  const len = Math.hypot(u.x, u.z)
  const groundedOnIce = !!p.hp && !p.y && !p.vy && onIce(p.x, p.z)
  const slippery = groundedOnIce && p.footwear?.kind !== 'shoes'
  const skiing =
    p.footwear?.kind === 'skis' &&
    p.hp > 0 &&
    !p.y &&
    !p.vy &&
    onSnow(p) &&
    !p.drawing &&
    !p.revive &&
    !locked(p, now) &&
    !guarding(p, now) &&
    !dodging(p, now)
  const thin = groundedOnIce && s && intactIce(s, p)
  const bracing = thin && !dodging(p, now) && (!len || u.x * p.vx + u.z * p.vz < 0)
  const fallen = slide(p, len > 0.08, slippery, dt, now)
  if (!fallen && skiJump) {
    // Carry the takeoff velocity through the arc. Steering, grade and
    // braking require the edges to be back in contact with the snow.
    p.skiGlide = true
  } else if (!fallen && skiing) {
    ski(p, u, len, speed(p, s, now), dt)
  } else if (!fallen && bracing && slippery) {
    accelerate(p, 0, 0, ice.thinBrake, dt)
  } else if (!fallen) {
    if (len > 0.08) p.face = angle(u.x, u.z)
    const m = p.melee
    const planted = s && locked(p, now)
    const packed = paths?.ahead(p, u)
    const k =
      (speed(p, s, now, packed) / Math.max(1, len)) *
      (planted ? 0.21 : s && guarding(p, now) ? 0.44 : 1)
    const step = planted && m && Math.abs(now - m.at - swings[m.kind].contact + 35) < 64 ? 1.85 : 0
    const slowing = thin && len * k <= ice.carefulSpeed && Math.hypot(p.vx, p.vz) > ice.carefulSpeed
    const grip = !slippery ? tune.acceleration : slowing ? ice.thinBrake : ice.grip
    const brake = slippery ? ice.drag : tune.brake
    accelerate(
      p,
      u.x * k + Math.sin(p.aim) * step,
      u.z * k - Math.cos(p.aim) * step,
      len ? grip : brake,
      dt,
    )
  }
  if (p.hp && s && dodging(p, now)) {
    // Burst from the planted foot, then ease back to running speed so the
    // player can immediately steer or brake at the end of the dodge.
    const progress = (now - p.dodgeAt) / dodgeTime
    const rush = tune.speed + 9.4 * (1 - progress * progress * (3 - 2 * progress))
    p.vx = Math.sin(p.dodgeYaw) * rush
    p.vz = -Math.cos(p.dodgeYaw) * rush
  }
  const x = p.x,
    z = p.z
  if ((skiing || skiJump) && Math.hypot(p.vx, p.vz) >= tune.crashSpeed) {
    const rebound = fastRun(p, dt, tune.radius, s)
    if (rebound) {
      p.skiGlide = false
      return rebound
    }
  } else {
    p.x += p.vx * dt
    p.z += p.vz * dt
  }
  if (p.y || p.vy) {
    p.vy -= tune.gravity * dt
    p.y += p.vy * dt
    if (p.y <= 0) p.y = p.vy = 0
  }
  for (const other of others) {
    if (
      other === p ||
      other.i === p.i ||
      other.sleepRound ||
      other.on ||
      other.sled ||
      other.horse ||
      !other.connected ||
      !other.hp
    )
      continue
    const d = dist(p, other)
    if (d > 0 && d < 0.7) {
      const push = Math.min(1, dt * 13) * (0.7 / d - 1)
      p.x += (p.x - other.x) * push
      p.z += (p.z - other.z) * push
    }
  }
  if (s && p.hp && !p.y)
    for (const q of s.enemies)
      if (q.hp && q.kind !== 'santa') {
        const gap = q.kind === 'bear' ? 1.52 : q.kind === 'wolf' ? 1.09 : 0.83
        if (dist(p, q) < gap) repel(p, p.x - q.x, p.z - q.z, gap)
      }
  if ((hole?.victim || hole?.animal) && !p.y)
    repel(p, p.x - hole.x, p.z - hole.z, holeRadius(hole) + 0.22)
  if (s && p.y < 1.9) outsideLoads(s, p, tune.radius)
  if (s?.horse && p.y < 1.6)
    for (const slot of horseSlots) {
      const m = s[slot]?.motion
      if (!m) continue
      for (const ahead of [0.67, 0, -0.67]) {
        repel(p, p.x - m.x - Math.sin(m.yaw) * ahead, p.z - m.z + Math.cos(m.yaw) * ahead, 0.8)
      }
    }
  resolve(p, tune.radius, s, slippery || skiing || skiJump ? p : undefined)
  if (p.skiGlide && Math.hypot(p.vx, p.vz) <= tune.skiGlideMin) p.skiGlide = false
  // Keep a fast guest slide in the opening until the coordinator sees
  // the contact, even if several movement packets arrive together.
  if (hole && !hole.victim && inOpening(p, hole)) {
    p.x = hole.x
    p.z = hole.z
    p.vx = p.vz = 0
    return
  }
  // Keep partial strides across a pause. A glide with heels planted
  // doesn't add footfalls on thin ice. Solid ice still counts coasting.
  if (!groundedOnIce || fallen || !onIce(p.x, p.z)) {
    p.iceSteps = 0
    return
  }
  if (bracing) return
  const pace = Math.hypot(p.vx, p.vz)
  const strides = Math.min(pace * dt, Math.hypot(p.x - x, p.z - z)) / stepLength(pace)
  const fall = stepOnIce(s, p, p, strides, pace, p)
  if (fall === 'break' || (fall === 'slip' && !dodging(p, now))) startSlip(p, now, fall === 'break')
}

function disk(a: Vec, dx: number, dz: number, b: Vec, r: number) {
  const x = b.x - a.x,
    z = b.z - a.z
  const t = clamp((x * dx + z * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return (dx * t - x) ** 2 + (dz * t - z) ** 2 < r * r
}
export function crossesBarrier(a: Vec, b: Vec, barrier: Defense, pad: number) {
  if (barrier.kind === 'fountain')
    return disk(a, b.x - a.x, b.z - a.z, barrier, tune.fountainRadius + pad)
  return posts(barrier).some((v) => disk(a, b.x - a.x, b.z - a.z, v, 0.48 + pad))
}
// Exact segment checks avoid missing thin posts on long ranged attacks.
export function crossesBox(a: Vec, b: Vec, o: Obstacle, pad: number) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    x = o.x - a.x,
    z = o.z - a.z,
    w = o.w + pad,
    d = o.d + pad
  if ((!dx && Math.abs(x) >= w) || (!dz && Math.abs(z) >= d)) return false
  const x0 = dx ? (x - Math.sign(dx) * w) / dx : 0,
    x1 = dx ? (x + Math.sign(dx) * w) / dx : 1
  const z0 = dz ? (z - Math.sign(dz) * d) / dz : 0,
    z1 = dz ? (z + Math.sign(dz) * d) / dz : 1
  return Math.max(x0, z0, 0) < Math.min(x1, z1, 1)
}

export function clear(a: Vec, b: Vec, ignore?: string, s?: World, ignoreDefense?: number, pad = 0) {
  if (indoors(a) !== indoors(b)) return false
  const dx = b.x - a.x,
    dz = b.z - a.z
  // Beyond six metres nearby() returns the whole valley. Reject bounds
  // disjoint from the padded segment before looking up a tree's state.
  // Leave grazing contacts and floating-point ties to the exact tests.
  const x = a.x + dx / 2,
    z = a.z + dz / 2,
    w = Math.abs(dx) / 2 + pad + 1e-7,
    d = Math.abs(dz) / 2 + pad + 1e-7
  const obstacles = indoors(a)
    ? furniture
    : nearby(a.x, a.z, Math.max(Math.abs(dx), Math.abs(dz)) + pad)
  for (const o of obstacles) {
    if (Math.abs(o.x - x) > o.w + w || Math.abs(o.z - z) > o.d + d) continue
    if (
      !pad &&
      o.site &&
      (s?.timber[o.site]?.fall || (s?.patches[o.site] === 0 && smallTrees.has(o.site)))
    )
      continue
    if ((ignore && o.site === ignore) || !solid(o, s)) continue
    if (o.round) {
      if (disk(a, dx, dz, o, o.w + pad)) return false
      continue
    }
    if (crossesBox(a, b, o, pad)) return false
  }
  if (s)
    for (const d of s.defenses) {
      if (d.id === ignoreDefense || !isBarrier(d)) continue
      if (crossesBarrier(a, b, d, pad)) return false
    }
  return true
}

export function near(p: Elf, q: Vec, r: number, site?: string, s?: World) {
  const d = dist(p, q)
  if (d > r) return false
  const a = bearing(p, q)
  return (
    (Math.cos(a - p.yaw) > -0.12 || Math.cos(a - p.face) > 0.05 || d < 0.89) && clear(p, q, site, s)
  )
}
export function aiming(p: Elf, q: Vec, r: number, arc: number, site?: string, s?: World) {
  return dist(p, q) <= r && Math.cos(bearing(p, q) - p.yaw) >= Math.cos(arc) && clear(p, q, site, s)
}
