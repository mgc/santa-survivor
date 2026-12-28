import { landing, releaseHand } from './drops.ts'
import { dist, type Vec } from './geometry.ts'
import { release } from './hauling.ts'
import { ice, onPond } from './ice.ts'
import { stopAt, type Elf } from './player.ts'
import { pond } from './terrain.ts'
import { online, type World } from './world.ts'

// Only the coordinator breaks the sheet. During the start of the fall
// collect slips from the other seats, ordering ties by seat, not arrival.
export function breakIce(s: World, players: Elf[]) {
  if (s.iceHole) return
  let first: { elf: Elf; at: number; start: Vec } | undefined
  for (const p of players) {
    const slip = p.slip
    if (!p.hp || !slip?.pond || !onPond(slip.pond.x, slip.pond.z)) continue
    if (!first || slip.at < first.at || (slip.at === first.at && p.i < first.elf.i))
      first = { elf: p, at: slip.at, start: slip.pond }
  }
  if (!first || s.now - first.at < ice.fractureTime) return
  // A fast coast can carry an elf onto the reeds before impact. Keep
  // the rim inside the submerged basin, even right at the shoreline.
  const { elf, start } = first
  const hit = dist(elf, start) < 1 ? elf : start
  const k = Math.min(1, (pond.r - ice.holeRadius) / (dist(hit, pond) || 1))
  s.iceHole = {
    x: pond.x + (hit.x - pond.x) * k,
    z: pond.z + (hit.z - pond.z) * k,
    at: s.now,
    victim: elf.id,
  }
  // Loose items bounce onto the surrounding ice. This is a cold plunge,
  // with no weapon impact, blood spray or knockback.
  elf.hp = 0
  elf.hitAt = s.now
  elf.trap = elf.knock = null
  release(s, elf)
  stopAt(elf, s.iceHole)
  releaseHand(s, elf, elf)
}

export function pullOut(s: World, helper: Elf, friend: Elf) {
  const hole = s.iceHole!
  const crew = online(s)
  const spot = landing(helper, hole, s, (q) => crew.every((p) => p === friend || dist(q, p) >= 0.7))
  hole.exit = { ...spot, at: s.now }
  stopAt(friend, spot)
  helper.iceSteps = 0
}
