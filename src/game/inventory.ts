import { indoors, doorstep } from './interior.ts'
import { loadInWay } from './cannon-body.ts'
import { dist, forward, type Vec } from './geometry.ts'
import { canStow, isDefense, isPlaceable, type Item } from './items.ts'
import { closestElf, above } from './hauling.ts'
import { clear, free, posts } from './movement.ts'
import { markUse, pickupCue, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { deck, elevation } from './terrain.ts'
import { laterSpawn, patches, spawn, tree } from './yard.ts'
import { online, type World } from './world.ts'
import { start } from './machine.ts'
import { preparePickup, putBarrel, syncBarrels } from './drops.ts'
export {
  drop,
  flightTime,
  landing,
  putBarrel,
  recover,
  releaseHand,
  syncBarrels,
  takeBarrel,
} from './drops.ts'

export function equip(p: Elf, qty = 0) {
  if (p.pushing) return 'Release the sled first'
  if (!Number.isInteger(qty) || qty < 1 || qty > p.pack.length) return 'Choose a pack slot'
  if (p.hand && !canStow(p.hand)) return 'Only gear, food and unwrapped radios fit in a belt slot'
  const old = p.pack[qty - 1]
  p.pack[qty - 1] = p.hand
  p.hand = old
}

export function snatch(s: World, p: Elf) {
  if ((p.hand && !canStow(p.hand)) || above(s, p) || p.pushing) return 'Empty your hands first'
  const q = closestElf(s, p, (q) => !!q.hand && Math.abs(q.y - p.y) < 1.9)
  if (!q) return 'Face a carrier in reach'
  const barrel = q.hand?.kind === 'barrel' ? s.barrels.find((v) => v.carrier === q.id) : undefined
  if (q.hand?.kind === 'barrel' && !barrel) return
  if (!preparePickup(s, p)) return 'Empty your hands first'
  if (barrel) {
    barrel.carrier = p.id
    syncBarrels(s)
  }
  p.hand = q.hand
  q.hand = null
  q.hitAt = s.now
  markUse(p, s.now, null)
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
  const item = p.hand
  p.hand = null
  const reason = deposit(s, item)
  if (reason) {
    p.hand = item
    return reason
  }
  markUse(p, s.now, 'handle')
}
export function take(s: World, p: Elf, id?: number) {
  const i = s.shelf.findIndex((t) => t.id === id)
  if (i < 0) return 'Item already taken'
  if (!preparePickup(s, p)) return 'Empty your hands first'
  p.hand = s.shelf.splice(i, 1)[0]
  markUse(p, s.now, pickupCue(p.hand))
}

export type Placement = Vec & { yaw: number; blocked?: string }
function overlapsDeck(v: Vec, radius: number) {
  const dx = Math.max(deck.left - v.x, 0, v.x - deck.right)
  const dz = Math.max(deck.north - v.z, 0, v.z - deck.south)
  return dx * dx + dz * dz <= radius * radius
}
export function placement(p: Elf, s: World): Placement | undefined {
  if (p.slip || p.horse || indoors(p)) return
  if (!p.hand || !isPlaceable(p.hand)) return
  const kind = p.hand.kind
  const dir = forward(p.yaw)
  const pos = { x: p.x + dir.x * 2.28, z: p.z + dir.z * 2.28, yaw: p.yaw }
  const parts = kind === 'barricade' ? posts(pos) : [pos]
  const r =
    kind === 'sled'
      ? 0.92
      : kind === 'trap'
        ? 0.48
        : kind === 'fountain'
          ? tune.fountainRadius
          : 0.63
  let blocked: string | undefined
  if (p.y || p.sled || p.on) blocked = 'Stand on the ground'
  else if (s.defenses.length >= 36 && isDefense(p.hand)) blocked = 'Defense limit reached'
  else if (s.sleds.length >= 6 && kind === 'sled') blocked = 'Sled limit reached'
  else if (parts.some((v) => dist(v, doorstep) < r + 1.35))
    blocked = 'Keep the cabin entrance clear'
  else if (parts.some((v) => !free(v, r, s) || !clear(p, v, undefined, s)))
    blocked = 'Blocked · find open snow'
  else if (
    parts.some(
      (v) =>
        overlapsDeck(v, r) ||
        dist(v, tree) < 3.4 ||
        laterSpawn.some((q) => dist(v, q) < 1) ||
        (s.day === 1 && spawn.some((q) => dist(v, q) < 1)),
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
        loadInWay(s, v, r + 0.4) ||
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
      hp: p.hand.defenseHP ?? p.hand.trapHP ?? tune.defenseHP[p.hand.kind],
      fireAt: p.hand.turretFiredAt ?? 0,
      hitAt: 0,
    })
  else return 'Choose a kit'
  p.hand = null
}
