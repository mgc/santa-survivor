import { bearing, dist } from './geometry.ts'
import { clear, near } from './movement.ts'
import { releaseHand } from './inventory.ts'
import { lower } from './hauling.ts'
import { bodyRadius, ignite, strike } from './damage.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { online, type World, type Enemy, type Barrel } from './world.ts'
export { landing } from './inventory.ts'

type Victim = Elf | Enemy | Barrel
const reach = (q: Victim) => tune.slapRange + ('kind' in q ? bodyRadius(q.kind) : 0)
export function canSlap(p: Elf, q: Victim, now: number, s?: World) {
  return (
    tune.slap &&
    p.hp > 0 &&
    (!p.swingAt || now - p.swingAt >= tune.cooldown) &&
    (!('hp' in q) || q.hp > 0) &&
    (!('explosive' in q) || (q.explodeAt === undefined && q.carrier !== p.id)) &&
    (!('y' in q) || Math.abs(q.y - p.y) < 1.9) &&
    near(p, q, reach(q), undefined, s)
  )
}

export function slapTarget(p: Elf, s: World) {
  const score = (q: Victim) =>
    dist(p, q) - 1.52 * Math.cos(bearing(p, q) - p.yaw) - Number('kind' in q) * 0.5
  return [...online(s).filter((q) => q.id !== p.id), ...s.enemies, ...s.barrels]
    .filter((q) => canSlap(p, q, s.now, s))
    .sort((a, b) => score(a) - score(b))[0] as Victim | undefined
}
export function swing(p: Elf, s: World) {
  const q = slapTarget(p, s)
  if (!q) return
  p.swingAt = s.now
  p.aim = bearing(p, q)
  p.face = p.aim
  p.impactAt = s.now + tune.windup
  return q.id
}

// Recheck the same target at mitten contact. If it moved or vanished, the
// swing misses rather than being redirected to an innocent bystander.
export function impact(p: Elf, id: string | number | undefined, s: World) {
  p.impactAt = 0
  const q =
    typeof id === 'string'
      ? s.players[id]
      : (s.enemies.find((e) => e.id === id) ?? s.barrels.find((b) => b.id === id))
  if (!q || !p.hp || dist(p, q) > reach(q) + 0.18 || !clear(p, q, undefined, s)) return
  if ('kind' in q) {
    // One mitten cannot interrupt a wolf. A second elf following up in
    // quick succession can still knock it away and rescue the first.
    const stagger = q.kind !== 'wolf' || (q.hitAt > 0 && s.now - q.hitAt < 520)
    strike(s, q, 18, p, stagger ? 1.25 : 0)
  } else if ('hp' in q) {
    if (!q.connected || Math.abs(q.y - p.y) >= 1.9) return
    q.hitAt = s.now
    releaseHand(s, q, p)
    lower(s, q)
  } else if (q.carrier !== p.id) ignite(s, q, p)
}
