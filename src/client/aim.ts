import { flightEnd, inBlast, shotTargets, type AttackItem } from '../game/damage.ts'
import type { Vec } from '../game/geometry.ts'
import type { Elf } from '../game/player.ts'
import { online, type World } from '../game/world.ts'

// Preview the possible friendly hits, including a chain of barrels. A
// prediction is advice only. Movement and cover can still change the shot.
export function exposed(s: World, p: Elf, k: AttackItem, hits = shotTargets(s, p, k)) {
  const atRisk = new Set<string>()
  const centres = new Set<Vec>()
  if (k === 'grenade') centres.add(flightEnd(s, p, k))
  for (const q of hits) {
    if ('name' in q) atRisk.add(q.id)
    else if ('explosive' in q && k !== 'snowball') centres.add(q)
  }
  // A Set visits new centres as they are added, once each.
  for (const at of centres) {
    for (const ally of online(s)) {
      if (ally.hp && inBlast(s, at, ally.id === p.id ? p : ally)) atRisk.add(ally.id)
    }
    for (const b of s.barrels) if (!centres.has(b) && inBlast(s, at, b)) centres.add(b)
  }
  return atRisk
}
