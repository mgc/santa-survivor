import {
  attached,
  carried,
  loadInWay,
  offset,
  resting,
  sawSlots,
  seatLoad,
  station,
  type Mount,
  type Saw,
  type SawDirection,
  type SawOrder,
} from './cannon-body.ts'
import { canStand, claim, fits, foothold, letGo, park, settleGrips } from './carry.ts'
import { strikeTimber } from './felling.ts'
import { bearing, diff, dist, forward } from './geometry.ts'
import { boostMill } from './machine.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import { recipes } from './recipes.ts'
import { tune } from './rules.ts'
import { redwoodDepth, redwoodStrokes, timberById, timberTarget } from './timber.ts'
import type { World } from './world.ts'
import { mill, nearby, stickTrees, type Patch } from './yard.ts'

export const sawWindow = 360
export const sawDelay = tune.chopDelay
// Left and right belong to the blade, regardless of either camera's yaw.
export const pullingSide = (direction: SawDirection) => (direction === 'sawLeft' ? -1 : 1)

// Claim the near end only. Standing beside a partner must never reach
// through them and teleport an elf across the entire blade.
function handle(s: World, c: Saw, p: Elf) {
  if (c.liftedAt !== null || dist(p, c.motion) > 3.4) return
  const m = c.motion
  const [left, right] = sawSlots
  const slot = dist(p, station(m, left)) < dist(p, station(m, right)) ? left : right
  const spot = station(m, slot)
  if (dist(p, spot) > 1.76 || loadInWay(s, spot, tune.radius) || !clear(p, spot, undefined, s))
    return
  const taken = Object.values(c.grips).some((g) => g.slot === slot)
  return { saw: c, slot, spot, taken }
}

export function sawTarget(s: World, p: Elf) {
  let best: ReturnType<typeof handle>
  for (const id in s.saws) {
    const q = handle(s, s.saws[id], p)
    if (!q || (best && dist(p, best.spot) <= dist(p, q.spot))) continue
    best = q
  }
  if (!best || carried(s, p.id) || !canStand(s, p)) return
  const blocked = p.hand
    ? 'Empty your hands to lift the saw'
    : best.taken
      ? 'Take the other handle'
      : !foothold(s, best.spot)
        ? 'Clear the handle first'
        : undefined
  return { ...best, blocked }
}

// Both cameras may point anywhere. The blade itself selects the trunk.
// Include an identity for a fallen log or job, so a late tap cannot spend
// the first piece of a newly landed log or speed up the next toy.
export type SawWork =
  | { site: string; patch: Patch; kind: 'tree' | 'log' | 'trim' }
  | { site: string; job: number; kind: 'mill' }

export function sawWork(s: World, c: Saw): SawWork | undefined {
  if (c.liftedAt === null || Object.keys(c.grips).length !== 2) return
  if (c.stroke?.release) {
    const site = c.stroke.site
    return { site, patch: timberById.get(site)!, kind: 'tree' }
  }
  const m = c.motion
  const f = forward(m.yaw)
  let best: SawWork | undefined
  let score = Infinity
  function consider(patch: Patch) {
    const x = patch.x - m.x,
      z = patch.z - m.z
    const across = Math.abs(x * f.z - z * f.x)
    const gap = Math.abs(x * f.x + z * f.z) - (patch.radius ?? 0.68)
    const rank = gap + across * 0.6
    if (across > 0.94 || gap > 0.7 || rank >= score || !clear(m, patch, patch.id, s)) return
    const fall = s.timber[patch.id]?.fall
    if (patch.tool === 'saw' && !fall)
      for (const id in s.saws) {
        const stroke = s.saws[id].stroke
        if (stroke?.release && stroke.site === patch.id) return
      }
    score = rank
    best = {
      site: fall ? 'log-' + fall.id : patch.id,
      patch,
      kind: fall ? 'log' : timberById.has(patch.id) ? 'tree' : 'trim',
    }
  }
  for (const { site } of nearby(m.x, m.z)) {
    if (!site || s.timber[site]?.fall || s.patches[site] === 0) continue
    const tree = timberById.get(site) ?? stickTrees.get(site)
    if (tree) consider(tree)
  }
  for (const id in s.timber) {
    if (!s.timber[id].fall?.settled || !s.patches[id]) continue
    const log = timberTarget(s, timberById.get(id)!, m, undefined, tune.reach.patch)
    if (log) consider(log)
  }
  if (best) return best
  const job = s.mill.running
  if (
    s.phase === 'working' &&
    job &&
    recipes[job.kind].tool === 'saw' &&
    dist(m, mill) <= tune.reach.mill &&
    clear(m, mill, 'mill', s)
  )
    return { site: 'mill-' + job.id, job: job.id, kind: 'mill' }
}

// Square the blade to the trunk on contact, keeping each elf on their own
// side. Once the midpoint passes the trunk centre, the entry bearing still
// determines the next stroke and the direction in which the tree falls.
function crosscut(s: World, c: Saw, tree: Patch, id: number, stroke: NonNullable<Saw['stroke']>) {
  const previous = s.timber[tree.id]
  const count = (previous?.strokes ?? 0) + 1
  const angle = previous?.notch ?? bearing(tree, c.motion)
  const axis = { x: tree.x, z: tree.z, yaw: angle }
  const yaw = Math.cos(c.motion.yaw - angle) > 0 ? angle : diff(angle + Math.PI, 0)
  const at = (distance: number): Mount => ({ ...offset(axis, 0, distance), yaw })
  const radius = tree.radius!
  const entry = at(radius + 0.28)
  const exit = at(-radius - 0.28)
  const depth = redwoodDepth(radius, count)
  const next = count === redwoodStrokes ? exit : at(depth)
  const release = count * 2 <= redwoodStrokes ? entry : exit
  // Only the blade can pass through this trunk. The elves still need
  // clear footing and a safe spot to set the tool down if interrupted.
  if (!fits(s, c, next, tree.id) || !fits(s, c, release)) return park(s, c, { cause: 'set' })
  // The chips fly off the end being pulled, at the intersection of
  // the blade and the bark. Each pull changes sides.
  const edge = Math.sqrt(radius ** 2 - depth ** 2) * pullingSide(stroke.direction)
  strikeTimber(s, tree, entry, id, Object.keys(c.grips), offset(at(depth), edge, 0))
  c.parked = next
  c.motion = resting(next)
  c.stroke = { ...stroke, count }
  if (count < redwoodStrokes) c.stroke.release = release
  seatLoad(s, c)
}

function apply(s: World, c: Saw, p: Elf, order: SawOrder) {
  if (!p?.connected || order.round !== s.round || Math.abs(s.now - order.at) > 1900) return
  const { action, revision, at, site } = order
  if (action === 'grab') {
    // The first claim advances the revision. Allow a simultaneous request
    // made on the ground, never one from before the last landing.
    if (revision !== c.revision && !(revision + 1 === c.revision && Object.keys(c.grips).length))
      return
    const q = handle(s, c, p)
    if (q && !q.taken && foothold(s, q.spot)) claim(s, c, p, q.slot, at)
    return
  }
  if (revision !== c.revision || !attached(c, p.id)) return
  if (action === 'leave' || action === 'lower') return letGo(s, p.id)
  if (
    (action !== 'sawLeft' && action !== 'sawRight') ||
    !site ||
    c.liftedAt === null ||
    !Number.isFinite(at) ||
    at < c.liftedAt ||
    (c.stroke && at - (c.stroke.pairedAt ?? c.stroke.at) < sawDelay)
  )
    return
  for (const id in c.grips) if (!canStand(s, s.players[id]) || s.players[id].hand) return
  const work = sawWork(s, c)
  if (!work || work.site !== site) return
  const first = c.waiting
  // A late packet from a missed beat must not replace a fresher press.
  if (first?.site === site && at < first.at - sawWindow) return
  if (!first || first.site !== site || at - first.at > sawWindow) {
    c.waiting = { by: p.id, site, at, direction: action }
    return
  }
  if (first.by === p.id) return
  c.waiting = null
  // Consume both taps even on disagreement. Only a completed draw
  // changes the direction required on the next beat.
  if (first.direction !== action || (c.stroke?.site === site && c.stroke.direction === action))
    return
  const stroke: NonNullable<Saw['stroke']> = {
    site,
    direction: action,
    at: s.now,
    pairedAt: Math.max(at, first.at),
    count: (c.stroke?.count ?? 0) + 1,
  }
  if (work.kind === 'mill') {
    if (!boostMill(s, work.job, 2 * tune.clickGain)) return
  } else if (work.kind === 'tree' && work.patch.tool === 'saw') {
    return crosscut(s, c, work.patch, order.id, stroke)
  } else strikeTimber(s, work.patch, c.motion, order.id, Object.keys(c.grips))
  c.stroke = stroke
}

export function requestSaw(
  s: World,
  c: Saw,
  p: Elf,
  action: SawOrder['action'],
  coordinator: boolean,
  target?: string,
  at = s.now,
): undefined {
  const drawing = action === 'sawLeft' || action === 'sawRight'
  const site = drawing ? sawWork(s, c)?.site : undefined
  if (drawing) {
    if (!site || (target !== undefined && site !== target)) return
    // Show the tug even during cooldown or with a request in flight.
    // The gesture travels with the elf's pose and cannot advance the cut.
    p.activity = { kind: 'saw', at, site, direction: action }
  }
  if (c.requests[p.id] && action !== 'leave' && action !== 'lower') return
  const order: SawOrder = {
    id: ++s.serial,
    round: s.round,
    revision: c.revision,
    at,
    action,
    site,
  }
  if (coordinator) apply(s, c, p, order)
  else c.requests[p.id] = order
}

export function settleSaw(s: World, c: Saw) {
  if (c.waiting && (sawWork(s, c)?.site !== c.waiting.site || s.now - c.waiting.at > 1500))
    c.waiting = null
  for (const [id, order] of Object.entries(c.requests).sort(
    ([, a], [, b]) => a.at - b.at || a.id - b.id,
  )) {
    delete c.requests[id]
    apply(s, c, s.players[id], order)
  }
  // Settle after the arrivals, just like the cannon. A press in the
  // lift window can still be in flight when the local clock expires.
  settleGrips(s, c)
}
