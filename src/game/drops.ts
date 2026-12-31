import { horseSlots } from './mounts.ts'
import { random } from '../random.ts'
import { bearing, dist, forward, type Vec } from './geometry.ts'
import { loadInWay, offset } from './cannon-body.ts'
import { holeRadius, nearbyHole } from './ice.ts'
import { canStow, isFood, isToy, type Item } from './items.ts'
import { clear, free, resolve } from './movement.ts'
import { capacity, type Elf } from './player.ts'
import { isRedwood, logRise } from './timber.ts'
import { tune } from './rules.ts'
import type { Barrel, Drop, World } from './world.ts'
import { oreRadius, oreVeins, type HangingTarget, type Patch } from './yard.ts'

// The room records one extraction per unique loose item, even when a whole
// vein breaks in a single tick. Keep the source after the rock is spent.
function loosePiece(s: World, patch: Patch, from: Vec) {
  const item = { kind: 'bundle' as const, id: ++s.serial, items: [patch.item] }
  return { from, item, at: s.now, source: patch.id }
}

// A shot loosens one piece. A collapsing icicle cluster sheds its entire
// remaining supply. Each piece gets a serial, just like blasted ore.
export function shakeCluster(s: World, q: HangingTarget, from: Vec, count = 1, hitAt?: number) {
  const aim = bearing(from, q)
  const rings = count > 1 ? [0.57, 1.05, 1.48, 1.9] : [0.57, 1.05, 1.48]
  for (let i = 0; i < count && s.patches[q.id]; i++) {
    const index = --s.patches[q.id]
    const spot = landing(
      { aim: aim + i * goldenAngle },
      q,
      s,
      (p) => clearLanding(s, p, 0.32),
      rings,
    )
    s.dropped.push({
      ...loosePiece(s, q.patch, { x: q.x, z: q.z }),
      ...spot,
      height: q.height,
      ...(q.patch.iceMount && { shard: index === 0 && hitAt ? { index, hitAt } : { index } }),
    })
  }
}

// Scatter the first few pieces on both sides of the strike, in easy
// reach of the cutter. Never place a piece inside the trunk or vein.
export function harvestDrop(s: World, p: Pick<Elf, 'x' | 'z' | 'aim'>, patch: Patch) {
  const dir = forward(p.aim)
  const radius = patch.radius ?? (patch.item === 'wood' ? 0.68 : oreRadius)
  const from = { x: patch.x - radius * dir.x, z: patch.z - radius * dir.z }
  const piece = loosePiece(s, patch, from)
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
  // Crews can buck a whole redwood from one station. Fan the later
  // blocks out into the clearing instead of hiding dozens in one spot.
  const rings = isRedwood(patch) ? [1.2, 1.92, 2.64, 3.36, 4.08, 4.8] : undefined
  s.dropped.push({ ...piece, ...landing(p, p, s, clearOfLog, rings) })
}

const goldenAngle = 2.39996

// Find space for the entire heap on the exposed side of the rock. Try
// progressively tighter heaps on a crowded trail before sharing a spot.
function pileSite(s: World, vein: Patch, barrel: Barrel, roll: () => number) {
  const facing = bearing(vein, barrel)
  for (const spread of [0.63, 0.43, 0.21, 0]) {
    for (let i = 0; i < 32; i++) {
      // Favour the side visible from the blast before searching behind it.
      const angle = i < 4 ? (roll() - 0.5) * 2.4 : i * goldenAngle
      const dir = forward(facing + angle)
      const r = oreRadius + 0.65 + spread
      const pos = { x: vein.x + dir.x * r, z: vein.z + dir.z * r }
      if (!free(pos, spread + tune.radius, s) || !clear(vein, pos, vein.id, s, undefined, spread))
        continue
      if (
        spread &&
        (!clearLanding(s, pos, spread + tune.radius) ||
          horseSlots.some((slot) => s[slot] && dist(s[slot].motion, pos) < spread + 1.48) ||
          s.dropped.some((d) => dist(d, pos) < spread + 0.45) ||
          logRise(s, pos) > 0.045)
      )
        continue
      return { ...pos, spread }
    }
  }
  // The barrel itself occupied open ground along the clear blast path.
  return { x: barrel.x, z: barrel.z, spread: 0 }
}

export function blastOre(s: World, barrel: Barrel, radius: number) {
  const roll = random(s.now ^ barrel.id ^ s.serial)
  for (const vein of oreVeins) {
    const count = s.patches[vein.id] ?? vein.capacity
    // The warning ring only has to reach the near face of the rock. Ignore
    // that rock in the trace, but keep intervening cliffs and barricades.
    if (!count || dist(barrel, vein) >= radius + oreRadius || !clear(barrel, vein, vein.id, s))
      continue
    const heap = pileSite(s, vein, barrel, roll)
    const spin = roll() * Math.PI * 2
    s.patches[vein.id] = 0
    // Scatter a base outwards in a spiral, then fill in towards the centre.
    // Keep the last pieces over the base even for a partly mined vein.
    const base = Math.ceil(count * 0.56)
    for (let i = 0; i < count; i++) {
      const dir = forward(spin + i * goldenAngle + (roll() - 0.5) * 0.34)
      const ring = i < base ? i + roll() : (count - i - roll()) * 0.53
      const r = heap.spread * Math.sqrt(ring / base)
      const from = { x: vein.x + dir.x * 0.46, z: vein.z + dir.z * 0.46 }
      s.dropped.push({
        ...loosePiece(s, vein, from),
        x: heap.x + dir.x * r,
        z: heap.z + dir.z * r,
      })
    }
  }
}

export function landing(
  p: Pick<Elf, 'aim'>,
  q: Vec,
  s: World,
  allowed?: (spot: Vec) => boolean,
  radii = [1.14, 0.85, 0.58, 0.32, 0.15],
) {
  // An animal can leave a wider opening than the usual drop distance.
  const hole = nearbyHole(s, q)
  if (hole?.radius && dist(q, hole) < holeRadius(hole)) {
    const rim = holeRadius(hole)
    radii = [rim + 0.38, rim + 0.78, rim + 1.22, rim + 1.68]
  }
  for (const r of radii) {
    for (let i = 0; i < 32; i++) {
      const dir = forward(p.aim + 1.67 + i * goldenAngle)
      const spot = { x: q.x + dir.x * r, z: q.z + dir.z * r }
      if (
        (!hole || dist(spot, hole) > holeRadius(hole)) &&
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
  if (d.source && d.height) return Math.ceil(1000 * Math.sqrt((2 * d.height) / tune.gravity))
  return d.height
    ? Math.ceil(Math.hypot(tune.flight, 1000 * Math.sqrt((2 * d.height) / tune.gravity)))
    : tune.flight
}
// Held cargo follows the outside thigh. The throw, barrel hit position
// and both clients' arm rigs all start from this same local anchor.
export function saddleLoad(item: Item, rear: boolean) {
  const side = rear ? -1 : 1
  const pose = (x: number, y: number, size: number, tilt: number) => ({
    x: x * side,
    y,
    z: -0.128,
    size,
    side,
    roll: -tilt * side,
  })
  if (item.kind === 'barrel') return pose(0.641, 0.313, 0.76, 0.066)
  // Turn a Bearrito-sized bundle on its side. Four rows stacked
  // vertically would come up past the rider's eyes.
  if (item.kind === 'bundle' && item.items.length > 4) return pose(0.464, 0.24, 0.809, 1.406)
  if (isToy(item)) return pose(0.591, 0.128, 0.805, 0.22)
  if (isFood(item.kind)) return pose(0.527, 0.19, 0.78, 0.37)
  // Keep the dominant hand free to swing a tool past the other rider.
  if (canStow(item)) return { x: 0.517, y: 0.24, z: -0.16, size: 1, side: 1, roll: -0.51 }
  return pose(0.569, 0.209, 0.92, 0.095)
}

function onSaddle(p: Elf, item: Item) {
  const anchor = saddleLoad(item, p.horse === 'rear')
  return offset({ x: p.x, z: p.z, yaw: p.face }, anchor.x, -anchor.z)
}

export function spawnBarrel(s: World, { x, z }: Vec) {
  const barrel: Barrel = { x, z, id: ++s.serial, explosive: true }
  s.barrels.push(barrel)
  return barrel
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
    if (p.horse && p.hand) Object.assign(b, onSaddle(p, p.hand))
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
  const limit = capacity(p, s)
  if (hand.items.length > limit)
    drop(s, p, { id: ++s.serial, kind: 'bundle', items: hand.items.splice(limit) }, p)
}

export function releaseHand(s: World, p: Elf, by?: Elf) {
  p.playingRecorder = null
  if (p.hand) drop(s, p, p.hand, by)
  p.hand = null
}

// Both riders and their cargo must clear the moving props as well as
// the permanent terrain checked by free().
export function clearLanding(s: World, q: Vec, r: number) {
  const hole = nearbyHole(s, q)
  return (
    (!hole || dist(q, hole) > holeRadius(hole) + r) &&
    !loadInWay(s, q, r) &&
    s.sleds.every((v) => dist(q, v) > 0.8 + r) &&
    s.barrels.every((b) => b.carrier || dist(q, b) > 0.47 + r)
  )
}

// Throw just the contents of the rider's or skier's hands. Reuse the item's serial
// (including a barrel's live fuse) so a crash cannot clone the cargo.
export function spillRider(s: World, p: Elf, to: Vec) {
  const item = p.hand
  if (!item) return
  const pos = landing(
    { aim: p.face },
    to,
    s,
    (q) =>
      clearLanding(s, q, 0.47) &&
      horseSlots.every((slot) => !s[slot] || dist(q, s[slot].motion) > 1.48),
    [0.79, 0.62, 0.43, 0.24],
  )
  if (item.kind === 'barrel') {
    const b = s.barrels.find((b) => b.id === item.id)
    if (b) putBarrel(s, b, pos)
  } else {
    const from = p.horse ? onSaddle(p, item) : { x: p.x, z: p.z }
    s.dropped.push({ ...pos, item, at: s.now, from, height: p.horse ? p.y : 0.9, thrown: true })
  }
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
