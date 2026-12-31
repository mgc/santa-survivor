import { carried } from './cannon-body.ts'
import { above } from './hauling.ts'
import { ice } from './ice.ts'
import { clearLanding, flightTime, landing, limitBundle } from './drops.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { isFootwear, isWearable, type Wearable } from './items.ts'
import { clear } from './movement.ts'
import { trapped, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { crownFor, maxHealth, type Corpse, type Crown, type World } from './world.ts'

// The first landing is close enough to pick up without turning away from
// the bench. Spread additional pieces around the elf when making a batch.
export function dropWearable(
  s: World,
  p: Elf,
  item: { kind: Wearable; id: number },
  from?: Vec,
) {
  s.dropped.push({
    ...landing(p, p, s, (q) => clearLanding(s, q, 0.35), [0.85, 1.14, 1.75, 2.2, 0.32]),
    ...(from ? { from } : { from: { x: p.x, z: p.z }, height: 0.65 + p.y }),
    at: s.now,
    item,
  })
}

export function canUnstrap(s: World, p: Elf) {
  return (
    !!p.footwear &&
    p.hp > 0 &&
    !p.sleepRound &&
    !p.tryOn &&
    !p.slip &&
    !trapped(p, s.now) &&
    !p.sled &&
    !p.horse &&
    !p.y &&
    !p.vy &&
    !p.on &&
    !above(s, p) &&
    !carried(s, p.id)
  )
}

export function unstrap(s: World, p: Elf) {
  if (!p.footwear || !canUnstrap(s, p)) return
  dropWearable(s, p, p.footwear)
  p.footwear = null
  p.skiGlide = false
  // Plant the boots before sitting down so the elf stays near the pair
  // even at downhill speed. Share the ordinary slip pose and stand unaided.
  const brake = Math.min(1, tune.speed / Math.hypot(p.vx, p.vz))
  p.vx *= brake
  p.vz *= brake
  p.iceSteps = 0
  p.slip = { at: s.now, riseAt: s.now + ice.landing + 100 }
}

// Release the bindings at impact. Aim for clear snow beside the fallen
// skier, within pickup reach even when their hand cargo lands there too.
export function loseSkis(s: World, p: Elf, from: Vec) {
  if (p.footwear?.kind !== 'skis') return
  s.dropped.push({
    ...landing(p, p, s, (q) => clearLanding(s, q, 0.35)),
    from: { x: from.x, z: from.z },
    at: s.now,
    item: p.footwear,
    thrown: true,
  })
  p.footwear = null
  p.skiGlide = false
}

// The crown leaves the bear's head at impact, before any final knockback.
export function awardCrown(s: World, body: Corpse) {
  const { id, by, at, yaw, x, z, dx, dz } = body
  if (by && s.players[by] && !s.crowns[id]) wear(s, id, { by, at, x: x - dx, z: z - dz, yaw })
}

// Bear kills and loose hats share one slot. Keep the ordinary elf cap as
// the default. Only the previous trophy falls off when another replaces it.
function wear(s: World, id: number, award: Crown) {
  const p = s.players[award.by]
  const before = maxHealth(s, p)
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
      dropWearable(s, p, { kind: old.kind ?? 'bearCrown', id: serial })
    }
  }
  s.crowns[id] = award
  // Preserve the fraction left, including 0 HP, on every swap and trophy award.
  p.hp *= maxHealth(s, p) / before
  limitBundle(s, p)
}

// Resolve both halves of a swap in the same coordinator tick. A second elf
// reaching for the same item keeps their own, even after a delayed request.
export function settleWearable(s: World, p: Elf) {
  const request = p.tryOn
  p.tryOn = null
  if (!request || request.round !== s.round || !p.connected || !p.hp) return
  const i = s.dropped.findIndex((d) => d.item.id === request.id && d.at === request.droppedAt)
  const drop = s.dropped[i]
  if (
    !drop ||
    !isWearable(drop.item.kind) ||
    s.now < drop.at + flightTime(drop) ||
    dist(request, drop) > tune.reach.drop ||
    !clear(request, drop, undefined, s)
  )
    return
  s.dropped.splice(i, 1)
  if (drop.item.kind === 'armor') {
    if (p.armor) dropWearable(s, p, p.armor)
    p.armor = { id: drop.item.id, kind: 'armor' }
    return
  }
  if (isFootwear(drop.item.kind)) {
    if (p.footwear) dropWearable(s, p, p.footwear)
    p.footwear = { id: drop.item.id, kind: drop.item.kind }
    return
  }
  wear(s, drop.item.id, {
    by: p.id,
    at: s.now,
    kind: drop.item.kind,
    x: drop.x,
    z: drop.z,
    yaw: bearing(request, drop),
  })
}
