import { dist, forward, type Vec } from './geometry.ts'
import { canStow, type Item } from './items.ts'
import { clear, free, resolve } from './movement.ts'
import { capacity, type Elf } from './player.ts'
import { logRise } from './timber.ts'
import { tune } from './rules.ts'
import type { Barrel, Drop, World } from './world.ts'
import type { Patch } from './yard.ts'

// Scatter the first few pieces on both sides of the strike, in easy
// reach of the cutter. Never place a piece inside the trunk or vein.
export function harvestDrop(s: World, p: Elf, patch: Patch) {
  const dir = forward(p.aim)
  const radius = patch.radius ?? (patch.item === 'wood' ? 0.68 : 1.05)
  const from = { x: patch.x - radius * dir.x, z: patch.z - radius * dir.z }
  const item = { kind: 'bundle' as const, id: ++s.serial, items: [patch.item] }
  const piece = { from, item, at: s.now, source: patch.id }
  const clearOfLog = (pos: Vec) => logRise(s, pos) < 0.045
  // The first piece needs to clear the future landing as well as the
  // standing tree, even when its collector moves round the stump.
  const first = s.timber[patch.id] && !s.timber[patch.id].fall
  const spread = first ? [1.14, -1.14, 1.54, -1.54] : [0.76, -0.76, 1.46, -1.46]
  const reach = Math.max(0.12, Math.min(0.78, dist(p, patch) - radius - 0.28))
  for (const depth of [reach, reach + 0.7, -0.54]) {
    for (const side of depth < 0 ? [0.54, -0.54] : spread) {
      const pos = {
        x: p.x + depth * dir.x - side * dir.z,
        z: p.z + depth * dir.z + side * dir.x,
      }
      if (
        free(pos, 0.35, s) &&
        clearOfLog(pos) &&
        clear(p, pos, undefined, s) &&
        clear(patch, pos, patch.id, s) &&
        s.dropped.every((d) => dist(d, pos) > 0.67) &&
        s.sleds.every((sled) => dist(sled, pos) > 1)
      ) {
        s.dropped.push({ ...piece, ...pos })
        return
      }
    }
  }
  s.dropped.push({ ...piece, ...landing(p, p, s, clearOfLog) })
}

export function landing(
  p: Pick<Elf, 'aim'>,
  q: Vec,
  s: World,
  allowed?: (spot: Vec) => boolean,
  radii = [1.14, 0.85, 0.58, 0.32, 0.15],
) {
  for (const r of radii) {
    for (let i = 0; i < 32; i++) {
      const dir = forward(p.aim + 1.67 + i * 2.39996)
      const spot = { x: q.x + dir.x * r, z: q.z + dir.z * r }
      if (
        (!allowed || allowed(spot)) &&
        free(spot, 0.44, s) &&
        clear(q, spot, undefined, s) &&
        s.dropped.every((c) => dist(c, spot) > 0.67)
      )
        return spot
    }
  }
  return { x: q.x, z: q.z }
}
// The ordinary handoff keeps its short bounce. A jump, a rider or a high
// stack adds the time needed to fall from the carrier's release height.
// Use exactly the same landing instant for rendering and pickup eligibility.
export function flightTime(d: Drop) {
  return d.height
    ? Math.ceil(Math.hypot(tune.flight, 1000 * Math.sqrt((2 * d.height) / tune.gravity)))
    : tune.flight
}
// A held barrel is still a target. Keep its hit position at the carrier's
// mittens, pulled in at solid cover. Never create a second loose item.
export function syncBarrels(s: World) {
  for (const b of s.barrels) {
    if (!b.carrier) continue
    const p = s.players[b.carrier]
    const f = forward(p.yaw)
    b.x = p.x + f.x * 0.65
    b.z = p.z + f.z * 0.65
    if (!free(b, 0.4, s) || !clear(p, b, undefined, s)) {
      b.x = p.x
      b.z = p.z
    }
  }
}
export function takeBarrel(s: World, p: Elf, b: Barrel) {
  if (b.carrier || b.explodeAt !== undefined || !preparePickup(s, p)) return
  b.carrier = p.id
  p.hand = { id: b.id, kind: 'barrel' }
  syncBarrels(s)
}
export function putBarrel(s: World, b: Barrel, pos: Vec = b) {
  if (b.carrier) {
    const p = s.players[b.carrier]
    if (p.hand?.id === b.id) p.hand = null
    delete b.carrier
  }
  b.x = pos.x
  b.z = pos.z
}
export function drop(s: World, p: Elf, item: Item, by?: Elf) {
  if (item.kind === 'barrel') {
    const b = s.barrels.find((q) => q.id === item.id)
    if (b) putBarrel(s, b, by ? landing(by, p, s) : b)
    return
  }
  const from = { x: p.x, z: p.z }
  const pos = by ? landing(by, p, s) : { ...from }
  if (!free(pos, 0.14, s)) resolve(pos, 0.34, s)
  const d: Drop = { ...pos, item, at: s.now, from }
  if (p.y > 0) {
    d.height = p.y
    const reach = forward(p.face)
    from.x += reach.x * 0.86
    from.z += reach.z * 0.86
  }
  s.dropped.push(d)
}
// After dawn, loose gear must still be accessible from the deck or snow.
export function recover(s: World) {
  for (const d of s.dropped) {
    if (free(d, 0.14, s)) continue
    resolve(d, 0.42, s)
    d.from = { x: d.x, z: d.z }
  }
}
// Expiry or a handoff to an elf without the bonus must never erase supplies.
// Leave the excess as an ordinary bundle which anyone can pick up.
export function limitBundle(s: World, p: Elf) {
  const hand = p.hand
  if (hand?.kind !== 'bundle') return
  const limit = capacity(p, s.now)
  if (hand.items.length > limit)
    drop(s, p, { id: ++s.serial, kind: 'bundle', items: hand.items.splice(limit) }, p)
}

export function releaseHand(s: World, p: Elf, by?: Elf) {
  p.playingRecorder = false
  if (p.hand) drop(s, p, p.hand, by)
  p.hand = null
}

// Only call after validating the pickup. A stale request or an empty
// shelf must never cause a tool to be dropped.
export function preparePickup(s: World, p: Elf, preferred?: number) {
  if (!p.hand) return true
  if (!canStow(p.hand)) return false
  const slot =
    preferred !== undefined && p.pack[preferred] === null ? preferred : p.pack.indexOf(null)
  if (slot < 0) releaseHand(s, p, p)
  else {
    p.pack[slot] = p.hand
    p.hand = null
  }
  return true
}
