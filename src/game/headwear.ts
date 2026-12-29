import { clearLanding, flightTime, landing, limitBundle } from './drops.ts'
import { bearing, dist } from './geometry.ts'
import { isHat } from './items.ts'
import { clear } from './movement.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { crownFor, type Crown, type World } from './world.ts'

// Bear kills and loose hats share one slot. Keep the ordinary elf cap as
// the default. Only the previous trophy falls off when another replaces it.
export function wear(s: World, id: number, award: Crown) {
  const p = s.players[award.by]
  const old = crownFor(s, p)
  if (old) {
    for (const key in s.crowns) {
      const previous = s.crowns[key]
      if (previous.by !== p.id) continue
      delete s.crowns[key]
      // Older rooms kept a history. Only drop what the elf was wearing.
      if (previous !== old) continue
      // The bear's own serial follows its meat. Give the crown an independent
      // serial the first time it becomes a pickup. Preserve it on future swaps.
      const serial = old.kind && Number.isSafeInteger(Number(key)) ? Number(key) : ++s.serial
      const from = { x: p.x, z: p.z }
      s.dropped.push({
        ...landing(p, p, s, (q) => clearLanding(s, q, 0.35) && clear(p, q, undefined, s)),
        at: s.now,
        from,
        height: 0.65 + p.y,
        item: { kind: old.kind ?? 'bearCrown', id: serial },
      })
    }
  }
  s.crowns[id] = award
  limitBundle(s, p)
}

// Resolve both halves of a swap in the same coordinator tick. A second elf
// reaching for the same hat keeps their own, even after a delayed request.
export function settleHat(s: World, p: Elf) {
  const request = p.tryOn
  p.tryOn = null
  if (!request || request.round !== s.round || !p.connected || !p.hp) return
  const i = s.dropped.findIndex((d) => d.item.id === request.id && d.at === request.droppedAt)
  const drop = s.dropped[i]
  if (
    !drop || !isHat(drop.item.kind) ||
    s.now < drop.at + flightTime(drop) ||
    dist(request, drop) > tune.reach.drop || !clear(request, drop, undefined, s)
  ) return
  s.dropped.splice(i, 1)
  wear(s, drop.item.id, {
    by: p.id, at: s.now, kind: drop.item.kind,
    x: drop.x, z: drop.z, yaw: bearing(request, drop),
  })
}
