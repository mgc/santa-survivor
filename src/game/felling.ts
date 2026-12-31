import { credit } from './stats.ts'
import { knockDown } from './damage.ts'
import { harvestDrop, shakeCluster } from './drops.ts'
import { bearing, clamp, dist, forward, type Vec } from './geometry.ts'
import { aiming, clear } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { elevation } from './terrain.ts'
import {
  trunkSize,
  blocksPerCut,
  boleRadius,
  cutHeight,
  fell,
  logRise,
  redwoodStrokes,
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
import { hangingTargets, onYard, type HangingTarget, type Patch } from './yard.ts'

let icyBranches: HangingTarget[]
onYard(() => {
  icyBranches = hangingTargets.filter((q) => q.patch.iceMount && q.patch.trunk)
})

// A fallen log can run up against another trunk. The axe only needs
// an unobstructed path to the exposed bark, even if its centre is hidden.
export function canChop(p: Elf, site: Patch, s: World) {
  if (site.tool !== 'axe') return false
  const fall = s.timber[site.id]?.fall
  if (!fall) return aiming(p, site, tune.reach.patch, tune.toolArc, site.id, s)
  if (!fall.settled) return false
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
    p.horse ||
    p.sled
  )
    return
  const tree = s.timber[site.id]
  // A late hit aimed at an upright tree can never spend the fallen log.
  if ((tree?.fall?.id ?? 0) !== stroke.log) return
  const patch = timberTarget(s, site, stroke, stroke.aim)
  if (!patch || !canChop({ ...p, x: stroke.x, z: stroke.z, yaw: stroke.aim }, patch, s)) return
  strikeTimber(s, patch, stroke, stroke.id, [stroke.by])
}

// The cut belongs to the tree. A pair can lower the saw or change
// partners without losing the work already done on a redwood.
export function strikeTimber(
  s: World,
  patch: Patch,
  stroke: Vec,
  id: number,
  cutters: string[],
  edge?: Vec,
) {
  const site = timberById.get(patch.id) ?? patch
  const tree = s.timber[site.id]
  const aim = bearing(stroke, patch),
    dir = forward(aim)
  const radius = patch.radius ?? 0.68
  const at = s.now + timberLead
  s.flashes.push({
    id: ++s.serial,
    kind: 'wood',
    timberId: site.id,
    at,
    x: edge?.x ?? patch.x - radius * dir.x,
    z: edge?.z ?? patch.z - radius * dir.z,
    from: { x: stroke.x, z: stroke.z },
    height: edge
      ? cutHeight + elevation(site.x, site.z) - elevation(edge.x, edge.z)
      : tree?.fall
        ? Math.max(0.32, 1.6 * radius)
        : cutHeight + 0.1,
  })
  if (site.tool === 'saw' && !tree?.fall) {
    const trunk = (s.timber[site.id] ??= { notch: bearing(site, stroke), at })
    trunk.strokes = (trunk.strokes ?? 0) + 1
    if (trunk.strokes < redwoodStrokes) return
    trunk.fall = fell(site, trunk, id, s.now)
  } else if (tree && !tree.fall) {
    tree.fall = fell(site, tree, id, s.now)
    return
  } else if (!tree && timberById.has(site.id)) {
    s.timber[site.id] = { notch: bearing(site, stroke), at }
  }
  // Only touched stick trees have a count in the document.
  const available = s.patches[site.id] ?? site.capacity
  const pieces = Math.min(available, blocksPerCut(site))
  if (site.item === 'wood') for (const id of cutters) credit(s, id, 'wood', pieces)
  const left = available - pieces
  s.patches[site.id] = left
  for (let i = 0; i < pieces; i++) harvestDrop(s, { x: stroke.x, z: stroke.z, aim }, patch)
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

function trunkHit(s: World, p: Elf, fall: Fall, base: Bole) {
  const dir = forward(fall.yaw)
  const side = (p.x - base.x) * dir.z - (p.z - base.z) * dir.x >= 0 ? 1 : -1
  const dx = dir.x * 1.72 + side * dir.z * 1.45
  const dz = dir.z * 1.72 - side * dir.x * 1.45
  if (knockDown(s, p, fall.id, { x: dx, z: dz }, { x: p.x - dx, z: p.z - dz })) fall.hits.push(p.id)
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
    // Shed the ice as the birch leaves its upright pose. A room saved
    // before the icicles moved may already have a stump here.
    for (const q of icyBranches) {
      if (!s.patches[q.id]) continue
      const trunk = q.patch.trunk!
      const fall = s.timber[trunk.id]?.fall
      if (s.patches[trunk.id] === 0 || (fall && (bell || now >= fall.at)))
        shakeCluster(s, q, trunk, s.patches[q.id])
    }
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
            trunkHit(s, p, fall, pose)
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
