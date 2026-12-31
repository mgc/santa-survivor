import { credit } from './stats.ts'
import { mittenDamage, mittenDelay } from './duel.ts'
import { bearing, dist } from './geometry.ts'
import { clear, near } from './movement.ts'
import { releaseHand } from './inventory.ts'
import { lower } from './hauling.ts'
import { bodyRadius, ignite, strike, flash, squeak } from './damage.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { online, type World, type Enemy, type Barrel } from './world.ts'
export { landing } from './inventory.ts'

type Victim = Elf | Enemy | Barrel
const reach = (q: Victim) => tune.slapRange + ('kind' in q ? bodyRadius(q.kind) : 0)
export function canSlap(p: Elf, q: Victim, now: number, s?: World) {
  const delay =
    s?.phase === 'waiting' ? tune.lobbySlapCooldown : 'kind' in q ? mittenDelay : tune.cooldown
  return (
    tune.slap &&
    p.hp > 0 &&
    !p.slip &&
    (!p.swingAt || now - p.swingAt >= delay) &&
    (!('hp' in q) || q.hp > 0) &&
    (!('explosive' in q) || (q.explodeAt === undefined && q.carrier !== p.id)) &&
    (!('y' in q) || Math.abs(q.y - p.y) < 1.9) &&
    (s?.phase === 'waiting'
      ? 'name' in q && dist(p, q) <= reach(q) && clear(p, q, undefined, s)
      : near(p, q, reach(q), undefined, s))
  )
}

export function slapTarget(p: Elf, s: World, now = s.now) {
  const score = (q: Victim) =>
    dist(p, q) - 1.52 * Math.cos(bearing(p, q) - p.yaw) - Number('kind' in q) * 0.5
  return [...online(s).filter((q) => q.id !== p.id), ...s.enemies, ...s.barrels]
    .filter((q) => canSlap(p, q, now, s))
    .sort((a, b) => score(a) - score(b))[0] as Victim | undefined
}
export function swing(p: Elf, s: World, expected?: number | string | null) {
  const lobby = s.phase === 'waiting'
  if (lobby && p.swingAt && s.now - p.swingAt < tune.lobbySlapCooldown) return
  const q = slapTarget(p, s)
  // A queued tap follows the original target. In the lobby a miss still
  // swings the mitten, even if the player is alone.
  if (!q || (expected !== undefined && q.id !== expected)) {
    if (lobby) {
      p.swingAt = s.now
      p.face = p.aim = p.yaw
    }
    return
  }
  p.swingAt = s.now
  p.aim = bearing(p, q)
  p.face = p.aim
  p.impactAt = s.now + (lobby ? tune.lobbySlapWindup : tune.windup)
  return q.id
}

// Recheck the same target at mitten contact. If it moved or vanished, the
// swing misses rather than being redirected to an innocent bystander.
export function impact(p: Elf, id: string | number | undefined, s: World, coordinator = true) {
  p.impactAt = 0
  const q =
    typeof id === 'string'
      ? s.players[id]
      : (s.enemies.find((e) => e.id === id) ?? s.barrels.find((b) => b.id === id))
  if (!q || !p.hp || dist(p, q) > reach(q) + 0.18 || !clear(p, q, undefined, s)) return
  if ('kind' in q) {
    if (!q.hp) return
    credit(s, p.id, 'slaps')
    const damage = mittenDamage(q.kind)
    const first = q.mitten
    if (
      (q.kind === 'wolf' || q.kind === 'minion') &&
      first &&
      first.by !== p.id &&
      s.now - first.at < 520
    ) {
      delete q.mitten
      strike(s, q, damage, p, 1.25, false, { kind: 'teamSlap' })
      q.readyAt = s.now + 1000
      return
    }
    // A slap can finish any wounded foe. Bears and Santa hold their ground.
    if (q.kind === 'santa' || q.kind === 'bear' || q.hp <= damage)
      return strike(s, q, damage, p, 0, false, { kind: 'glance' }, coordinator)
    q.hp -= damage
    credit(s, p.id, 'damage', damage)
    q.mitten = { at: s.now, by: p.id }
    flash(s, 'glance', q, p, { victimId: p.id })
  } else if ('hp' in q) {
    if (!q.connected || Math.abs(q.y - p.y) >= 1.9) return
    // Pass confirmed lobby contacts to the coordinator on the attacker's
    // motion stream so simultaneous hits add up on one health bar.
    if (s.phase === 'waiting') {
      if (!q.hp) return
      p.activity = { kind: 'slap', at: s.now, victim: q.id }
      return
    }
    credit(s, p.id, 'slaps')
    squeak(s, q)
    q.hitAt = s.now
    releaseHand(s, q, p)
    lower(s, q)
  } else if (q.carrier !== p.id && q.explodeAt === undefined) {
    credit(s, p.id, 'slaps')
    ignite(s, q, p)
  }
}
