import { dist, forward, type Vec } from './geometry.ts'
import { canStow, isDefense, type Item } from './items.ts'
import { closestElf, above } from './hauling.ts'
import { clear, free, posts, resolve } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { deck, elevation } from './terrain.ts'
import { patches, spawn, tree } from './yard.ts'
import { online, type Barrel, type Drop, type World } from './world.ts'
import { start } from './machine.ts'

export function landing(p: Pick<Elf, 'aim'>, q: Vec, s: World) {
  for (const r of [1.14, 0.85, 0.58, 0.32, 0.15]) {
    for (let i = 0; i < 32; i++) {
      const dir = forward(p.aim + 1.67 + i * 2.39996)
      const spot = { x: q.x + dir.x * r, z: q.z + dir.z * r }
      if (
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
  if (p.hand || b.carrier || b.explodeAt !== undefined) return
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
// Installing the Workbench must not entomb anything left in its empty bay.
export function recover(s: World) {
  for (const d of s.dropped) {
    if (free(d, 0.14, s)) continue
    resolve(d, 0.42, s)
    d.from = { x: d.x, z: d.z }
  }
}
export function releaseHand(s: World, p: Elf, by?: Elf) {
  if (p.hand) drop(s, p, p.hand, by)
  p.hand = null
}
export function equip(p: Elf, qty = 0) {
  if (p.pushing) return 'Release the sled first'
  if (!Number.isInteger(qty) || qty < 1 || qty > p.pack.length) return 'Choose a pack slot'
  if (p.hand && !canStow(p.hand)) return 'Only tools and weapons fit in a belt slot'
  const old = p.pack[qty - 1]
  p.pack[qty - 1] = p.hand
  p.hand = old
}

export function snatch(s: World, p: Elf) {
  if (p.hand || above(s, p) || p.pushing) return 'Empty your hands first'
  const q = closestElf(s, p, (q) => !!q.hand && Math.abs(q.y - p.y) < 1.9)
  if (!q) return 'Face a carrier in reach'
  if (q.hand?.kind === 'barrel') {
    const b = s.barrels.find((v) => v.carrier === q.id)
    if (!b) return
    b.carrier = p.id
    syncBarrels(s)
  }
  p.hand = q.hand
  q.hand = null
  p.useAt = q.hitAt = s.now
}

export function deposit(s: World, item: Item) {
  if (item.kind === 'barrel') return 'Set the barrel down outside'
  if (item.kind === 'bundle') {
    for (const k of item.items) s.stock[k]++
    start(s)
  } else {
    if (s.shelf.length >= tune.shelf) return 'Chest shelf full'
    s.shelf.push(item)
  }
}
export function store(s: World, p: Elf) {
  if (!p.hand) return 'Nothing in hand'
  const reason = deposit(s, p.hand)
  if (reason) return reason
  p.hand = null
  p.useAt = s.now
}
export function take(s: World, p: Elf, id?: number) {
  if (p.hand) return 'Empty your hands first'
  const i = s.shelf.findIndex((t) => t.id === id)
  if (i < 0) return 'Item already taken'
  p.hand = s.shelf.splice(i, 1)[0]
  p.useAt = s.now
}

export type Placement = Vec & { yaw: number; blocked?: string }
function overlapsDeck(v: Vec, radius: number) {
  const dx = Math.max(deck.left - v.x, 0, v.x - deck.right)
  const dz = Math.max(deck.north - v.z, 0, v.z - deck.south)
  return dx * dx + dz * dz <= radius * radius
}
export function placement(p: Elf, s: World): Placement | undefined {
  if (!isDefense(p.hand) && p.hand?.kind !== 'sled' && p.hand?.kind !== 'barrel') return
  const kind = p.hand.kind
  const dir = forward(p.yaw)
  const pos = { x: p.x + dir.x * 2.28, z: p.z + dir.z * 2.28, yaw: p.yaw }
  const parts = kind === 'barricade' ? posts(pos) : [pos]
  const r = kind === 'sled' ? 0.92 : kind === 'trap' ? 0.48 : 0.63
  let blocked: string | undefined
  if (p.y || p.sled || p.on) blocked = 'Stand on the ground'
  else if (s.defenses.length >= 36 && isDefense(p.hand)) blocked = 'Defense limit reached'
  else if (s.sleds.length >= 6 && kind === 'sled') blocked = 'Sled limit reached'
  else if (parts.some((v) => !free(v, r, s) || !clear(p, v, undefined, s)))
    blocked = 'Blocked · find open snow'
  else if (
    parts.some(
      (v) => overlapsDeck(v, r) || dist(v, tree) < 3.4 || spawn.some((q) => dist(v, q) < 1),
    )
  )
    blocked = 'Keep the workshop, fir and starting area clear'
  else if (parts.some((v) => Math.abs(elevation(v.x, v.z) - elevation(p.x, p.z)) > 1.12))
    blocked = 'Ground too steep'
  else if (
    parts.some(
      (v) =>
        online(s).some((q) => q.id !== p.id && dist(q, v) < r + tune.radius + 0.12) ||
        s.enemies.some((q) => dist(q, v) < r + 0.8),
    )
  )
    blocked = 'Someone is in the way'
  else if (
    parts.some(
      (v) =>
        s.defenses.some((q) => q.hp > 0 && dist(q, v) < r + 0.72) ||
        s.sleds.some((q) => dist(q, v) < r + 1.2) ||
        s.barrels.some((q) => q.carrier !== p.id && dist(q, v) < r + 0.56) ||
        s.dropped.some((q) => dist(q, v) < r + 0.48) ||
        patches.some((q) => dist(q, v) < r + 0.45),
    )
  )
    blocked = 'Keep equipment and supplies clear'
  return { ...pos, blocked }
}
export function place(s: World, p: Elf) {
  const pos = placement(p, s)
  if (!pos || !p.hand) return 'Choose a kit'
  if (pos.blocked) return pos.blocked
  const { id, kind } = p.hand
  const { x, z, yaw } = pos
  if (kind === 'barrel') {
    const b = s.barrels.find((q) => q.id === id && q.carrier === p.id)
    if (!b) return 'Barrel unavailable'
    putBarrel(s, b, pos)
  } else if (kind === 'sled')
    s.sleds.push({ id, x, z, yaw, cargo: [], vx: 0, vz: 0, riders: [], pusher: '' })
  else if (isDefense(p.hand))
    s.defenses.push({
      id,
      kind: p.hand.kind,
      x,
      z,
      yaw,
      hp: tune.defenseHP[p.hand.kind],
      fireAt: 0,
      hitAt: 0,
    })
  else return 'Choose a kit'
  p.hand = null
}
