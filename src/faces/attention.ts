import { bearing, clamp, diff, dist, type Vec } from '../game/geometry.ts'
import { clear } from '../game/movement.ts'
import { elevation } from '../game/terrain.ts'
import { crowPosition } from '../game/crow-flight.ts'
import { facingBows, stationAt, tableWork } from '../game/interaction.ts'
import { bowMat, mill, paperMat, stations, tableHeight } from '../game/yard.ts'
import type { Elf } from '../game/player.ts'
import type { World } from '../game/world.ts'

// Check the line between eyes, including rises in the terrain. The ordinary
// obstacle test already covers trees, workshop walls and placed barricades.
function visible(s: World, p: Elf, q: Vec, d: number, height: number) {
  if (!clear(p, q, undefined, s)) return false
  const start = elevation(p.x, p.z) + p.y + 1.43
  const end = elevation(q.x, q.z) + height
  for (let i = 1; i < d; i++) {
    const k = i / d
    if (elevation(p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k) >= start + (end - start) * k)
      return false
  }
  return true
}

function look(p: Elf, q: Vec, height: number) {
  // Body yaw and the face-space morphs have opposite signs.
  const offset = diff(p.face, bearing(p, q))
  const dy = elevation(q.x, q.z) + height - (elevation(p.x, p.z) + p.y + 1.43)
  return {
    yaw: clamp(offset * 0.64, -0.54, 0.54),
    gaze: clamp(offset * 1.16, -0.94, 0.94),
    pitch: clamp(Math.atan2(dy, dist(p, q)) * 0.64, -0.229, 0.34),
  }
}

export function danger(s: World, p: Elf, now: number) {
  let nearest = Infinity
  let chosen: (ReturnType<typeof look> & { urgent: boolean }) | undefined
  function notice(q: Vec, height: number, reach: number, winding: boolean) {
    const d = dist(p, q)
    if (d > reach || Math.abs(diff(p.face, bearing(p, q))) > 1.22) return
    const urgent = winding || d < 2.55
    const score = d - (urgent ? 4 : 0)
    if (score >= nearest || !visible(s, p, q, d, height)) return
    nearest = score
    chosen = { ...look(p, q, height), urgent }
  }
  for (const enemy of s.enemies) {
    if (enemy.hp <= 0 || (enemy.kind === 'santa' && enemy.hp <= s.retreat)) continue
    const giant = enemy.kind === 'santa'
    const height = giant ? 4.4 : enemy.kind === 'wolf' ? 0.86 : 1.42
    const windup = enemy.attackAt > now && dist(enemy.attackPos, p) < (giant ? 5 : 2.6)
    notice(enemy, height, giant ? 23 : 12, windup)
  }
  for (const crow of s.crows) {
    if (crow.mode === 'perch') continue
    const q = crowPosition(crow, now)
    notice(q, q.y, 10, crow.mode === 'dive' && crow.targetId === p.id)
  }
  return chosen
}

export function eyeContact(s: World, p: Elf, people: Elf[]) {
  let nearest = 3.85
  let chosen: (ReturnType<typeof look> & { id: string }) | undefined
  for (const other of people) {
    if (other.id === p.id || !other.connected || !other.hp) continue
    const d = dist(p, other)
    // The observer aims the camera with yaw, even while strafing. They must
    // be in front of this elf and looking back, not just standing nearby.
    if (
      d < 0.53 ||
      d > nearest ||
      Math.abs(diff(p.face, bearing(p, other))) > 1.06 ||
      Math.abs(diff(other.yaw, bearing(other, p))) > 0.37
    )
      continue
    if (
      Math.abs(elevation(p.x, p.z) + p.y - elevation(other.x, other.z) - other.y) >
      0.52 + d * 0.38
    )
      continue
    if (!visible(s, p, other, d, 1.43 + other.y)) continue
    chosen = { ...look(p, other, 1.43 + other.y), id: other.id }
    nearest = d
  }
  return chosen
}

export function station(s: World, p: Elf, now: number) {
  if (p.sled || p.on || p.y > 0.21 || Math.abs(p.z - mill.z) > 4.1) return
  const key = stationAt(p, s)
  if (!key || key === 'chest' || (s.phase === 'siege' && (key === 'mill' || key === 'wrap'))) return
  const target = key === 'wrap' ? (facingBows(p, s) ? bowMat : paperMat) : stations[key]
  const activity = p.activity
  const operating =
    activity && activity.kind !== 'deliver' && now - activity.at < 1510 && activity.at >= s.started
  const boosting = p.boostAt > 0 && now - p.boostAt < 790
  const job = key === 'wrap' ? tableWork(p, s) : undefined
  const folding = job?.owner === p.id
  const watching = Math.abs(diff(bearing(p, target), p.yaw)) < 0.55 && Math.hypot(p.vx, p.vz) < 0.5
  const pickup =
    p.useAt > 0 && now - p.useAt < 710 && Math.abs(diff(bearing(p, target), p.aim)) < 0.43
  if (!operating && !boosting && !folding && !watching && !pickup) return
  const stalled = key === 'mill' && !s.mill.running && s.mill.queue.length > 0
  const busy = job && !folding
  const doubtful = !!((operating && activity.kind === 'blocked') || stalled || busy)
  return { ...look(p, target, key === 'mill' ? 1.028 : tableHeight + 0.13), doubtful }
}
