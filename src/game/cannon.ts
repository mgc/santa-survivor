import {
  attached,
  breech,
  cannonGap,
  carried,
  halfLength,
  presentCapacity,
  station,
  type BigPresent,
  type Cannon,
  type Order,
} from './cannon-body.ts'
import { packToy, presentSlot } from './big-present.ts'
import { fireCannon } from './cannon-fire.ts'
import { canStand, claim, foothold, letGo, park, settleGrips } from './carry.ts'
import { dist } from './geometry.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import { settleSaw } from './saw.ts'
import type { World } from './world.ts'

export function cannonTarget(s: World, p: Elf) {
  const c = s.cannon
  if (!c) return
  const m = c.motion
  if (attached(c, p.id)) return { slot: c.grips[p.id].slot, fire: false }
  if (carried(s, p.id)) return
  if (dist(p, m) > 4 || !canStand(s, p) || cannonGap(p, m) > 1.94 || !clear(p, m, undefined, s))
    return
  let slot = -1,
    nearest = 1.83
  const grips = Object.values(c.grips)
  // E belongs to the touch hole only directly behind the back edge.
  // Both rear rope handles still behave exactly like the other four.
  if (!grips.length && dist(p, breech(m)) <= 1.55) {
    const dx = p.x - m.x,
      dz = p.z - m.z
    const sn = Math.sin(m.yaw),
      cs = Math.cos(m.yaw)
    if (dz * cs - dx * sn >= halfLength && Math.abs(dx * cs + dz * sn) < 1.17)
      return { slot: -1, fire: true }
  }
  for (let i = 0; i < 6; i++) {
    if (grips.some((g) => g.slot === i)) continue
    const spot = station(m, i)
    const d = dist(spot, p)
    if (d < nearest && foothold(s, spot) && clear(p, spot, undefined, s)) {
      slot = i
      nearest = d
    }
  }
  return { slot, fire: false }
}

function apply(s: World, c: Cannon | BigPresent, p: Elf, order: Order) {
  if (!p?.connected || order.round !== s.round || Math.abs(s.now - order.at) > 1900) return
  const { action } = order
  const id = p.id
  if (action === 'leave') {
    if (attached(c, id)) letGo(s, id)
    return
  }
  if (action === 'lower') {
    if (attached(c, id)) park(s, c, { cause: 'set' })
    return
  }
  if (!canStand(s, p) || carried(s, id)) return
  let slot: number | undefined
  if ('toys' in c) {
    slot = presentSlot(s, p, c)
    if (slot === undefined) return
    if (action === 'pack' || action === 'unpack') return packToy(s, p, c, order)
  } else {
    const q = cannonTarget(s, p)
    if (!q || p.hand) return
    if (action === 'fire') {
      if (q.fire && s.now >= c.readyAt) fireCannon(s, c, id)
      return
    }
    slot = q.slot
  }
  if (action === 'grab') claim(s, c, p, slot, order.at)
}

// Guests write only their own request. No per-frame changes or competing
// assignments to the same rope, shot or recharge clock enter Automerge.
export function requestCannon(
  s: World,
  p: Elf,
  action: 'grab' | 'leave' | 'lower' | 'fire',
  coordinator: boolean,
) {
  const c = s.cannon
  const q = cannonTarget(s, p)
  if (!c || !q) return
  if (c.requests[p.id]) return
  if (action === 'fire') {
    if (s.now < c.readyAt)
      return 'Cannon reloading · ' + Math.ceil((c.readyAt - s.now) / 1000) + 's'
    if (!q.fire) return
  }
  if (action === 'grab' && q.slot < 0) return 'Move to a free rope'
  const order = { id: ++s.serial, round: s.round, at: s.now, action }
  if (coordinator) apply(s, c, p, order)
  else c.requests[p.id] = order
}

export function requestPresent(
  s: World,
  p: Elf,
  box: BigPresent,
  action: 'grab' | 'leave' | 'lower' | 'pack' | 'unpack',
  coordinator: boolean,
) {
  if (box.requests[p.id]) return
  const slot = presentSlot(s, p, box)
  if (slot === undefined) return
  if (action === 'grab' && slot < 0) return 'Move to the other side'
  if (action === 'pack' && box.toys.length >= presentCapacity) return 'Big present full'
  const toy = action === 'pack' ? p.hand?.id : action === 'unpack' ? box.toys.at(-1)?.id : undefined
  const order = {
    id: ++s.serial,
    round: s.round,
    at: s.now,
    action,
    ...(toy !== undefined && { toy }),
  }
  if (coordinator) apply(s, box, p, order)
  else box.requests[p.id] = order
}

export function settleLoads(s: World) {
  if (s.cannon) settleLoad(s, s.cannon)
  for (const k in s.presents) settleLoad(s, s.presents[k])
  for (const k in s.saws) settleSaw(s, s.saws[k])
}
function settleLoad(s: World, c: Cannon | BigPresent) {
  for (const [id, order] of Object.entries(c.requests).sort(
    ([, a], [, b]) => a.at - b.at || a.id - b.id,
  )) {
    delete c.requests[id]
    apply(s, c, s.players[id], order)
  }
  settleGrips(s, c)
}
