import {
  attached,
  breech,
  cannonGap,
  halfLength,
  carriedSaw,
  station,
  type Cannon,
  type Order,
} from './cannon-body.ts'
import { canStand, claim, foothold, letGo, park, settleGrips } from './carry.ts'
import { fireCannon } from './cannon-fire.ts'
import { dist } from './geometry.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'

export function cannonTarget(s: World, p: Elf) {
  const c = s.cannon
  if (!c) return
  const m = c.motion
  if (attached(c, p.id)) return { slot: c.grips[p.id].slot, fire: false }
  if (
    dist(p, m) > 4 ||
    carriedSaw(s, p.id) ||
    !canStand(s, p) ||
    cannonGap(p, m) > 1.94 ||
    !clear(p, m, undefined, s)
  )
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

function apply(s: World, c: Cannon, p: Elf, order: Order) {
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
  const q = cannonTarget(s, p)
  if (!q || p.hand || !canStand(s, p)) return
  if (action === 'fire') {
    if (q.fire && s.now >= c.readyAt) fireCannon(s, c, id)
    return
  }
  if (action === 'grab') claim(s, c, p, q.slot, order.at)
}

// Guests write only their own request. No per-frame changes or competing
// assignments to the same rope, shot or recharge clock enter Automerge.
export function requestCannon(s: World, p: Elf, action: Order['action'], coordinator: boolean) {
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

export function settleCannon(s: World) {
  const c = s.cannon
  if (!c) return
  for (const [id, order] of Object.entries(c.requests).sort(
    ([, a], [, b]) => a.at - b.at || a.id - b.id,
  )) {
    delete c.requests[id]
    apply(s, c, s.players[id], order)
  }
  settleGrips(s, c)
}
