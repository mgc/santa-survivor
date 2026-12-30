import { credit } from './stats.ts'
import { landing, releaseHand } from './drops.ts'
import { clamp, dist, type Vec } from './geometry.ts'
import { release } from './hauling.ts'
import { ice, inOpening, sheets, weakIce, type IceHole, type Sheet } from './ice.ts'
import { stopAt, type Elf } from './player.ts'
import { bridge, creek, creekRocks, pond } from './terrain.ts'
import { online, type World } from './world.ts'

// Only the coordinator breaks the ice. A fall on one sheet never
// consumes the first break or an ongoing rescue on another.
export function breakIce(s: World, players: Elf[]) {
  for (const sheet of sheets) {
    const hole = s.iceHoles[sheet]
    if (!hole) fracture(s, players, sheet)
    else if (!hole.victim) {
      const elf = players.find((p) => inOpening(p, hole))
      if (elf) plunge(s, elf, hole)
    }
  }
}

// During the start of the fall collect slips from other seats. The
// earliest slip wins, with seat order breaking a tie.
function fracture(s: World, players: Elf[], sheet: Sheet) {
  let first: { elf: Elf; at: number; start: Vec } | undefined
  for (const p of players) {
    const slip = p.slip
    if (!p.hp || !slip?.water || weakIce(slip.water.x, slip.water.z) !== sheet) continue
    if (!first || slip.at < first.at || (slip.at === first.at && p.i < first.elf.i))
      first = { elf: p, at: slip.at, start: slip.water }
  }
  if (!first || s.now - first.at < ice.fractureTime) return
  // A fast coast can carry an elf onto the reeds before impact. Keep
  // the rim inside the submerged basin, even right at the shoreline.
  const { elf, start } = first
  const hit = dist(elf, start) < 1 ? elf : start
  const opening = { ...centre(sheet, hit), openedAt: s.now, at: s.now, victim: '' }
  s.iceHoles[sheet] = opening
  plunge(s, elf, opening)
}

function centre(sheet: Sheet, hit: Vec): Vec {
  const r = ice.holeRadius
  if (sheet === 'fen') {
    const k = Math.min(1, (pond.r - r) / (dist(hit, pond) || 1))
    return { x: pond.x + (hit.x - pond.x) * k, z: pond.z + (hit.z - pond.z) * k }
  }
  // Leave room outside the masonry for rescuers to plant their feet.
  const side = sheet === 'hollowNorth' ? -1 : 1
  const dz = side * clamp(Math.abs(hit.z - creek.z), bridge.d + 1.25, creek.d - r)
  let dx = clamp(hit.x - creek.x, r - creek.w, creek.w - r)
  for (const [x, z, width] of creekRocks) {
    const overlap = (width + r) ** 2 - (dz - z) ** 2
    if (overlap > 0 && (dx - x) ** 2 < overlap) dx = x - Math.sign(x) * Math.sqrt(overlap)
  }
  return { x: creek.x + dx, z: creek.z + dz }
}

function plunge(s: World, elf: Elf, hole: IceHole) {
  hole.at = s.now
  hole.victim = elf.id
  elf.iceExit = null
  // Loose items bounce onto the surrounding ice. This is a cold plunge,
  // with no weapon impact, blood spray or knockback.
  credit(s, elf.id, 'nearDeaths')
  elf.hp = 0
  elf.hitAt = s.now
  elf.trap = elf.knock = null
  release(s, elf)
  stopAt(elf, hole)
  releaseHand(s, elf, elf)
}

export function pullOut(s: World, helper: Elf, friend: Elf, hole: IceHole) {
  const crew = online(s)
  // Search outwards across solid ice. A crowded ring of dropped items
  // must never put the rescued elf straight back in the water.
  const spot = landing(
    helper,
    hole,
    s,
    (q) => crew.every((p) => p === friend || dist(q, p) >= 0.7),
    [1.14, 1.5, 1.86],
  )
  const { x, z } = dist(spot, hole) > ice.holeRadius ? spot : helper
  hole.victim = ''
  friend.iceExit = { x, z, at: s.now }
  stopAt(friend, friend.iceExit)
  helper.iceSteps = 0
}
