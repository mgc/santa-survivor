import { splitMix } from '../random.ts'
import { credit } from './stats.ts'
import {
  carried,
  loadInWay,
  newRig,
  offset,
  presentCapacity,
  presentSlots,
  station,
  stationOffset,
  type BigPresent,
  type Mount,
  type Order,
} from './cannon-body.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { ice, iceEdge } from './ice.ts'
import { isToy } from './items.ts'
import { clear, free } from './movement.ts'
import { stage } from './orders.ts'
import { markUse, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { snowCover, snowDepth } from './snowpack.ts'
import { elevation, trailDistance, valley } from './terrain.ts'
import type { Valley } from './valley.ts'
import type { World } from './world.ts'
import { bench, patches, tree } from './yard.ts'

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

export function spawnPresent(s: World, spot: Mount): BigPresent {
  const id = ++s.serial
  return (s.presents[id] = { ...newRig(spot), id, toys: [] })
}

// Reserve the whole first pull, including both carriers leaning out on
// their ropes. A gap large enough for the box alone can still trap a crew.
function clearDeparture(s: World, v: Valley, spot: Mount, trail: Vec) {
  const width = stationOffset + tune.radius + 0.32
  if (
    !free(spot, width, s) ||
    !free(trail, width, s) ||
    !clear(spot, trail, undefined, s, undefined, width) ||
    patches.some((p) => dist(p, spot) < 3.5)
  )
    return false
  const length = dist(spot, trail)
  const steps = Math.ceil(length / 0.8)
  const cover = snowCover(s)
  const base = elevation(spot.x, spot.z)
  let previous = base
  for (let i = -2; i <= steps; i++) {
    const ahead = i < 0 ? i * 0.8 : (length * i) / steps
    const p = offset(spot, 0, ahead)
    const height = elevation(p.x, p.z)
    if (
      Math.abs(height - previous) > 0.35 ||
      iceEdge(p.x, p.z) < width + 0.5 ||
      v.river.bank(p.x, p.z) < width + 0.8 ||
      dist(p, v.pond) < v.pond.r + width + 0.5 ||
      loadInWay(s, p, width) ||
      s.barrels.some((b) => dist(p, b) < width + 0.5)
    )
      return false
    previous = height
    for (const side of [-stationOffset, 0, stationOffset]) {
      const q = offset(spot, side, ahead)
      const depthLimit = i !== 0 ? 0.95 : side ? 0.8 : 0.65
      if (
        Math.abs(elevation(q.x, q.z) - (i <= 2 ? base : height)) > 0.38 ||
        snowDepth(q.x, q.z, cover) > depthLimit
      )
        return false
    }
  }
  return true
}

// Search both sides of every trail. On snowier maps try a second, angled
// approach closer to the verge, keeping the same clearance requirements.
function hidingPlace(s: World, v: Valley, roll: () => number, retry: boolean) {
  const preferMeadow = !retry && roll() < 0.6
  const candidates = []
  for (const { path } of v.links)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      const t = retry ? roll() : 0.5
      const trail = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: bearing(a, b) }
      for (const side of [-1, 1]) {
        const distance = 4.2 + (retry ? 1.75 : 3.7) * roll()
        const p = offset(trail, side * distance, retry ? 3 * (roll() - 0.5) : 0)
        if (Math.abs(p.x) < 30 && p.z > -23 && p.z < 33) continue
        const meadow =
          preferMeadow &&
          v.meadows.some((m) => {
            const dx = p.x - m.x,
              dz = p.z - m.z,
              c = Math.cos(m.yaw),
              t = Math.sin(m.yaw)
            return ((dx * c + dz * t) / m.rx) ** 2 + ((dz * c - dx * t) / m.rz) ** 2 < 1
          })
        candidates.push({
          spot: { ...p, yaw: bearing(p, trail) },
          trail,
          weight: roll() + Number(meadow),
        })
      }
    }
  for (const { spot, trail } of candidates.sort((a, b) => b.weight - a.weight)) {
    // Between two branches the other trail can be closer. Keep the first
    // pull facing the near verge, allowing for a slightly angled approach.
    const gap = trailDistance(spot.x, spot.z)
    if (gap < 4 || dist(spot, trail) > gap + 0.3) continue
    if (clearDeparture(s, v, spot, trail)) return spot
  }
}

// One independent draw per generated map. Never spend a roll from the
// order, weather or wildlife streams.
export function hidePresent(s: World) {
  const v = valley
  if (!v || s.mapSeed !== v.seed) return
  const roll = splitMix(v.seed ^ 0x46726f73)
  if (roll() >= 0.25) return
  const spot = hidingPlace(s, v, roll, false) ?? hidingPlace(s, v, roll, true)
  if (!spot) return
  const box = spawnPresent(s, spot)
  box.unmarked = true
  // Both toys appear in the first orders, including in solo games.
  for (let i = 0; i < presentCapacity; i++)
    box.toys.push({ id: ++s.serial, kind: i % 2 ? 'car' : 'train' })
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
