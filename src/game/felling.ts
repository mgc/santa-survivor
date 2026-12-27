import { hurt } from './damage.ts'
import { harvestDrop } from './drops.ts'
import { bearing, clamp, dist, forward } from './geometry.ts'
import { aiming, resolve, clear } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { elevation } from './terrain.ts'
import {
  trunkSize,
  boleRadius,
  cutHeight,
  fell,
  logRise,
  timberById,
  timberLead,
  timberPose,
  timberStep,
  timberTarget,
  type AxeStroke,
  type Bole,
  type Fall,
  type Point,
} from './timber.ts'
import type { World } from './world.ts'
import type { Patch } from './yard.ts'

// A fallen log can run up against another trunk. The axe only needs
// an unobstructed path to the exposed bark, even if its centre is hidden.
export function canChop(p: Elf, site: Patch, s: World) {
  if (!s.timber[site.id]?.fall) return aiming(p, site, tune.reach.patch, tune.toolArc, site.id, s)
  const d = dist(p, site)
  if (d > tune.reach.patch || Math.cos(bearing(p, site) - p.yaw) < Math.cos(tune.toolArc))
    return false
  const k = Math.min(1, (site.radius ?? 0) / Math.max(0.001, d))
  const bark = { x: site.x + (p.x - site.x) * k, z: site.z + (p.z - site.z) * k }
  return clear(p, bark, site.id, s)
}

// A swing on a standing tree can drop a piece OR break the hinge. Serialize
// these decisions with log extraction on one worker. Each guest plays the
// swing immediately and leaves a short-lived, uniquely keyed request in the
// document. Consuming it and committing the result are one Automerge change.
export function chopTimber(s: World, p: Elf, site: Patch, coordinator: boolean) {
  const stroke: AxeStroke = {
    id: ++s.serial,
    site: site.id,
    by: p.id,
    round: s.round,
    aim: p.yaw,
    x: p.x,
    z: p.z,
    log: s.timber[site.id]?.fall?.id ?? 0,
  }
  if (coordinator) apply(s, stroke)
  else s.axeStrokes[stroke.id] = stroke
}

function apply(s: World, stroke: AxeStroke) {
  const site = timberById.get(stroke.site),
    p = s.players[stroke.by]
  if (
    !site ||
    stroke.round !== s.round ||
    s.patches[site.id] === 0 ||
    !p?.connected ||
    !p.hp ||
    p.hand?.kind !== 'axe' ||
    p.on ||
    p.sled
  )
    return
  const tree = s.timber[site.id]
  // A late hit aimed at an upright tree can never spend the fallen log.
  if ((tree?.fall?.id ?? 0) !== stroke.log) return
  const patch = timberTarget(s, site, stroke, stroke.aim)
  if (!patch || !canChop({ ...p, x: stroke.x, z: stroke.z, yaw: stroke.aim }, patch, s)) return
  const aim = bearing(stroke, patch),
    dir = forward(aim)
  const radius = patch.radius ?? 0.68
  const at = s.now + timberLead
  s.flashes.push({
    id: ++s.serial,
    kind: 'wood',
    timberId: site.id,
    at,
    x: patch.x - radius * dir.x,
    z: patch.z - radius * dir.z,
    from: { x: stroke.x, z: stroke.z },
    height: tree?.fall ? Math.max(0.32, 1.6 * radius) : cutHeight + 0.1,
  })
  if (tree && !tree.fall) {
    tree.fall = fell(site, tree, stroke.id, s.now)
    return
  }
  if (!tree) s.timber[site.id] = { notch: bearing(site, stroke), at }
  // Only touched stick trees have a count in the document.
  const left = (s.patches[site.id] ?? site.capacity) - 1
  s.patches[site.id] = left
  harvestDrop(s, { ...p, x: stroke.x, z: stroke.z, aim }, patch)
  // Hundreds of small trees can be spent. The zero count alone keeps
  // their stumps visible and prevents new cuts, even for late joiners.
  if (!left && site.item === 'stick') delete s.timber[site.id]
}

// Closest approach of a tapered trunk to an upright capsule. Project onto
// each rounded end and the vertical section. In particular the top can sweep
// over a crouched-looking elf long before the lowest point actually hits.
export function touches(base: Bole, fall: Fall, x: number, y: number, z: number) {
  const sx = Math.sin(fall.yaw),
    sz = -Math.cos(fall.yaw)
  const sin = Math.sin(base.tilt),
    cos = Math.cos(base.tilt)
  const dx = x - base.x,
    dz = z - base.z
  const d = dx * sx + dz * sz,
    side = dx * sz - dz * sx
  const size = trunkSize(fall.site)
  if (Math.abs(side) > size.radius + tune.radius || d < 0 || d > size.length + 0.43) return false
  const lo = y + tune.radius - base.y,
    hi = y + 1.42 - base.y
  const closest = d / Math.max(0.001, sin)
  const h = closest * cos
  const u = clamp(
    h < lo ? d * sin + lo * cos : h > hi ? d * sin + hi * cos : closest,
    0,
    size.length,
  )
  const rise = u * cos - clamp(u * cos, lo, hi)
  return (d - u * sin) ** 2 + side ** 2 + rise * rise <= (tune.radius + boleRadius(u, size)) ** 2
}

function knockDown(s: World, p: Elf, fall: Fall, base: Bole) {
  const dir = forward(fall.yaw)
  const from = { x: p.x, y: p.y + logRise(s, p), z: p.z }
  const side = (p.x - base.x) * dir.z - (p.z - base.z) * dir.x >= 0 ? 1 : -1
  const dx = dir.x * 1.72 + side * dir.z * 1.45
  const dz = dir.z * 1.72 - side * dir.x * 1.45
  if (!hurt(s, p, p.hp, { x: p.x - dx, z: p.z - dz })) return
  fall.hits.push(p.id)
  // hurt() drops gear and unseats riders first. Sweep the displacement so
  // a tree cannot push a friend through a fence or into an unreachable spot.
  const to = { x: p.x, z: p.z }
  for (let i = 0; i < 12; i++) {
    const q = { x: to.x + dx / 12, z: to.z + dz / 12 }
    resolve(q, tune.radius, s)
    if (!clear(to, q, undefined, s)) break
    Object.assign(to, q)
  }
  p.knock = { id: fall.id, at: s.now, from, to }
  p.x = to.x
  p.z = to.z
  p.vx = p.vz = p.vy = p.y = 0
}

type Sample = Point & { at: number }

// Keep the previous sweep cursor outside the shared world. A clock jump,
// coordinator handover or slow frame must not skip the fast end of a fall.
export class Felling {
  private checked = new Map<number, number>()
  private previous = new Map<string, Sample>()
  advance(s: World, bell: boolean) {
    for (const stroke of Object.values(s.axeStrokes).sort((a, b) => a.id - b.id)) {
      if (!bell) apply(s, stroke)
      delete s.axeStrokes[stroke.id]
    }
    const now = bell ? s.deadline : s.now
    let active = false
    for (const id in s.timber) {
      const fall = s.timber[id].fall
      if (!fall || fall.settled) continue
      active = true
      const site = timberById.get(id)!
      const { length } = trunkSize(id)
      const start = this.checked.get(fall.id) ?? fall.at
      const end = Math.min(now, fall.impact + 450)
      if (end > start) {
        const players = Object.values(s.players).filter(
          (p) => p.connected && p.hp && !fall.hits.includes(p.id) && dist(p, site) < length + 6,
        )
        // Subdivide the entire time interval. Even at the fastest downhill
        // tip the wood travels less than one elf radius per sample.
        for (let t = start; t < end && players.length;) {
          t = Math.min(end, t + timberStep)
          const pose = timberPose(site, fall, t)
          // The upright bole and its short settling motion are safe. On
          // a ridge the far end can still be descending after first contact.
          if (pose.tilt < 0.15) continue
          const prev = t > fall.impact ? timberPose(site, fall, t - timberStep) : undefined
          for (const p of players) {
            if (!p.hp) continue
            const old = this.previous.get(p.id)
            const k =
              old && old.at < now && now - old.at < 250
                ? clamp((now - t) / (now - old.at), 0, 1)
                : 0
            const x = p.x + ((old?.x ?? p.x) - p.x) * k,
              z = p.z + ((old?.z ?? p.z) - p.z) * k
            const y = elevation(x, z) + p.y + ((old?.y ?? p.y) - p.y) * k + logRise(s, { x, z })
            if (!touches(pose, fall, x, y, z)) continue
            if (prev) {
              const u = clamp(
                ((x - pose.x) * Math.sin(fall.yaw) - (z - pose.z) * Math.cos(fall.yaw)) /
                  Math.sin(pose.tilt),
                0,
                length,
              )
              const drop = prev.y - pose.y + u * (Math.cos(prev.tilt) - Math.cos(pose.tilt))
              if (drop < 0.001 * timberStep) continue
            }
            knockDown(s, p, fall, pose)
          }
        }
        this.checked.set(fall.id, end)
      }
      if (bell || now >= fall.end) {
        fall.settled = true
        this.checked.delete(fall.id)
      }
    }
    if (active) {
      for (const p of Object.values(s.players))
        this.previous.set(p.id, { at: now, x: p.x, y: p.y, z: p.z })
    } else if (this.previous.size) {
      this.previous.clear()
      this.checked.clear()
    }
  }
}
