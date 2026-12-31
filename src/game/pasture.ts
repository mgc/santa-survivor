import { splitMix } from '../random.ts'
import { loadInWay, offset, type Mount } from './cannon-body.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import { iceEdge } from './ice.ts'
import { clear, free } from './movement.ts'
import { tune } from './rules.ts'
import { elevation, trailDistance, valley } from './terrain.ts'
import { alongTrail } from './valley.ts'
import type { World } from './world.ts'
import { patches } from './yard.ts'

// One independent chance per valley, checked on the fourth morning.
// Leave space on both sides to offer a berry, mount and dismount. Check
// the actual day's cargo too, since crews can leave a loaded sled out.
export function secondPasture(s: World): Mount | undefined {
  const v = valley
  if (!v || s.mapSeed !== v.seed) return
  const roll = splitMix(v.seed ^ 0x28d51fbe)
  if (roll() >= 0.35) return
  const roads = v.links.filter((l) => l.length > 18 && l.to !== 'lane')
  let best: Mount | undefined,
    score = Infinity
  for (let i = 0; i < 300; i++) {
    const l = roads[Math.floor(roll() * roads.length)]
    const along = 6 + roll() * (l.length - 12)
    const p = alongTrail(l.path, along)
    const tangent = bearing(p, alongTrail(l.path, along + 1))
    const yaw = tangent + (roll() < 0.5 ? 1 : -1) * (1.05 + roll())
    const q = offset({ ...p, yaw }, 0, 3.9 + roll() * 5)
    if (Math.abs(q.x) < 30 && q.z > -23 && q.z < 33) continue
    if (dist(q, v.nodes.holly) < 34 || (s.horse && dist(q, s.horse.motion) < 14)) continue
    const road = trailDistance(q.x, q.z)
    if (
      road < 3.55 ||
      !free(q, 2.28, s) ||
      !clear(p, q, undefined, s, undefined, 1.2) ||
      // Leave the interaction on either flank unambiguous. A crew
      // arriving empty-handed should see the hint about the berry.
      patches.some((r) => dist(r, q) < tune.reach.patch + 1.85) ||
      s.sleds.some((r) => dist(r, q) < 3.8) ||
      s.barrels.some((r) => !r.carrier && dist(r, q) < tune.reach.drop + 1.85) ||
      loadInWay(s, q, 3.85)
    )
      continue
    const spot = { ...q, yaw: bearing(q, p) }
    const y = elevation(q.x, q.z)
    const safe = (a: Vec) =>
      iceEdge(a.x, a.z) > 1.2 &&
      v.river.bank(a.x, a.z) > 2 &&
      dist(a, v.pond) > v.pond.r + 2 &&
      Math.abs(elevation(a.x, a.z) - y) < 0.62
    if (
      !safe(q) ||
      !safe(offset(spot, 1.8, 0)) ||
      !safe(offset(spot, -1.8, 0)) ||
      !safe(offset(spot, 0, 1.8)) ||
      !safe(offset(spot, 0, -1.8))
    )
      continue
    const opening = v.meadows.some((m) => dist(m, q) < m.rx)
    const cost = (opening ? 0 : 3) + Math.abs(road - 6) + roll() * 2
    if (cost < score) {
      score = cost
      best = spot
    }
    if (score < 1) break
  }
  return best
}
