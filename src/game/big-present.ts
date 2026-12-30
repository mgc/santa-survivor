import { credit } from './stats.ts'
import {
  carried,
  loadInWay,
  newRig,
  presentCapacity,
  presentSlots,
  station,
  stationOffset,
  type BigPresent,
  type Mount,
  type Order,
} from './cannon-body.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { ice } from './ice.ts'
import { isToy } from './items.ts'
import { clear, free } from './movement.ts'
import { stage } from './orders.ts'
import { markUse, type Elf } from './player.ts'
import { tune } from './rules.ts'
import type { World } from './world.ts'
import { bench, tree } from './yard.ts'

// Start facing the delivery tree. Leave a lane between the box and porch
// so the mill, chest and workbench can still be approached from the yard.
export function presentSpots(s: World, count: number) {
  const spots: Mount[] = []
  const saws = Object.values(s.saws)
  function open(p: Vec, r: number) {
    return (
      free(p, r, s) &&
      !loadInWay(s, p, r + 0.15) &&
      // A saw lies flat, but its handles still need room on both sides.
      !saws.some((saw) => dist(saw.motion, p) < r + stationOffset) &&
      !s.barrels.some((b) => !b.carrier && dist(b, p) < r + 0.5) &&
      !s.dropped.some((d) => dist(d, p) < r + 0.3) &&
      !s.sleds.some((v) => dist(v, p) < r + 1.5) &&
      !s.defenses.some((d) => d.hp > 0 && dist(d, p) < r + 0.75) &&
      !Object.values(s.iceHoles).some((h) => dist(h, p) < r + ice.holeRadius)
    )
  }
  for (const z of [-1.15, 3.35, 7.85]) {
    for (const dx of [0, -3.2, -6.4, 3.2, 6.4]) {
      const p = {
        x: bench.x + dx,
        z,
        yaw: z < 0 ? Math.PI / 2 : bearing({ x: bench.x + dx, z }, tree),
      }
      if (!open(p, 1.38) || !presentSlots.every((slot) => open(station(p, slot), tune.radius)))
        continue
      if (Object.values(s.players).some((q) => q.connected && dist(q, p) < 1.6)) continue
      spots.push(p)
      if (spots.length === count) return spots
    }
  }
}

export function spawnPresent(s: World, spot: Mount) {
  const id = ++s.serial
  s.presents[id] = { ...newRig(spot), id, toys: [] }
}

export function presentSlot(s: World, p: Elf, box: BigPresent) {
  const m = box.motion
  if (
    s.phase !== 'working' ||
    s.now >= s.deadline ||
    dist(p, m) > 2.55 ||
    !clear(p, m, undefined, s)
  )
    return
  if (box.grips[p.id]) return box.grips[p.id].slot
  if (carried(s, p.id)) return
  let slot = -1,
    best = 1.65
  for (const i of presentSlots) {
    if (Object.values(box.grips).some((g) => g.slot === i)) continue
    const at = station(m, i)
    const d = dist(at, p)
    if (
      d < best &&
      free(at, tune.radius, s) &&
      !loadInWay(s, at, tune.radius, box) &&
      !Object.values(s.iceHoles).some((h) => dist(h, at) < ice.holeRadius + tune.radius) &&
      clear(p, at, undefined, s)
    ) {
      best = d
      slot = i
    }
  }
  return slot
}

export function presentTarget(s: World, p: Elf) {
  if (p.sled || p.horse || p.on || p.vy || p.y) return
  let best = Infinity
  let result
  for (const id in s.presents) {
    const box = s.presents[id]
    const score = dist(p, box.motion) - 1.2 * Math.cos(bearing(p, box.motion) - p.yaw)
    if (score >= best) continue
    const slot = presentSlot(s, p, box)
    if (slot === undefined) continue
    best = score
    result = { box, slot }
  }
  return result
}

// Only the coordinator transfers a serial. A second guest racing for the
// last space keeps their toy, even when both saw the same 3/4 preview.
export function packToy(s: World, p: Elf, box: BigPresent, order: Order) {
  if (Object.keys(box.grips).length || carried(s, p.id)) return
  if (order.action === 'pack') {
    if (
      !isToy(p.hand) ||
      p.hand.wrap ||
      p.hand.id !== order.toy ||
      box.toys.length >= presentCapacity
    )
      return
    box.toys.push(p.hand)
    p.hand = null
  } else {
    if (p.hand || !box.toys.length || box.toys.at(-1)?.id !== order.toy) return
    p.hand = box.toys.pop()!
  }
  markUse(p, s.now, 'wrap')
}

// Match the lowest garland. The box centre must cross the marked edge
// by another 40 cm, putting roughly two thirds of its footprint inside.
export const presentRing = 3.15
export const deliveryRadius = presentRing - 0.4
export function deliverPresent(s: World, box: BigPresent) {
  if (
    s.phase !== 'working' ||
    s.now >= s.deadline ||
    s.presents[box.id] !== box ||
    box.liftedAt === null ||
    Object.keys(box.grips).length !== presentSlots.length ||
    box.toys.length !== presentCapacity ||
    dist(box.motion, tree) > deliveryRadius
  )
    return false
  for (const toy of box.toys) stage(s, toy, box.id)
  for (const id in box.grips) {
    credit(s, id, 'presents', box.toys.length)
    s.players[id].activity = { at: s.now, kind: 'deliver' }
  }
  delete s.presents[box.id]
  return true
}
