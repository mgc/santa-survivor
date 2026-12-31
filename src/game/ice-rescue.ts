import { credit } from './stats.ts'
import { landing, releaseHand } from './drops.ts'
import { clamp, dist, type Vec } from './geometry.ts'
import { release } from './hauling.ts'
import {
  breaksThrough,
  holeRadius,
  ice,
  inOpening,
  sheets,
  weakIce,
  type IceHole,
  type Sheet,
} from './ice.ts'
import { stopAt, type Elf } from './player.ts'
import { bridge, creek, creekRocks, pond } from './terrain.ts'
import { stepLength, tune } from './rules.ts'
import { online, recordFall, type Enemy, type World } from './world.ts'

// Only the coordinator breaks the ice. A fall on one sheet never
// consumes the first break or an ongoing rescue on another.
export function breakIce(s: World, players: Elf[]) {
  for (const sheet of sheets) {
    const hole = s.iceHoles[sheet]
    if (!hole) fracture(s, players, sheet)
    else if (hole.animal) {
      const { id, yaw, chills } = hole.animal
      const e = s.enemies.find((e) => e.id === id)
      // A frozen head stays in the opening until the crew harvests it.
      if (!e) {
        if (!s.corpses.some((b) => b.id === id && b.kind !== 'crow')) delete hole.animal
        continue
      }
      if (e.kind !== 'wolf' && e.kind !== 'bear') continue
      e.x = hole.x
      e.z = hole.z
      e.yaw = yaw
      const ticks = Math.floor((s.now - hole.at) / ice.chillTime) - chills
      if (ticks <= 0 || !e.hp) continue
      hole.animal.chills += ticks
      e.hp = Math.max(0, e.hp - ticks * Math.ceil(e.maxHp / ice.lethalChills))
      if (!e.hp) {
        // No combat hit, player credit or crown award for environmental damage.
        recordFall(s, { id, yaw, x: e.x, z: e.z, at: s.now, kind: e.kind, dx: 0, dz: 0, side: 1 })
      }
    } else if (!hole.victim) {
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

// Count actual travel, including momentum during attack windups. A player
// already falling through this sheet keeps priority over an animal.
export function animalStep(s: World, e: Enemy, distance: number) {
  if (e.kind !== 'wolf' && e.kind !== 'bear') return
  const sheet = weakIce(e.x, e.z)
  if (!sheet) {
    if (e.iceSteps) e.iceSteps = 0
    return
  }
  let hole = s.iceHoles[sheet]
  if (hole) {
    if (hole.victim || hole.animal || dist(e, hole) > holeRadius(hole)) return
  } else {
    const before = e.iceSteps ?? 0
    const speed = distance * tune.hz
    e.iceSteps = before + distance / stepLength(speed)
    const risk = speed <= ice.carefulSpeed ? ice.carefulChance : ice.breakChance
    if (!breaksThrough(e, before, risk, s.started, e.id)) return
    if (online(s).some((p) => p.slip?.water && weakIce(p.slip.water.x, p.slip.water.z) === sheet))
      return
    const radius = e.kind === 'bear' ? 1.32 : 1.06
    hole = s.iceHoles[sheet] = {
      ...centre(sheet, e, radius),
      radius,
      openedAt: s.now,
      at: s.now,
      victim: '',
    }
  }
  hole.at = s.now
  hole.animal = { id: e.id, yaw: e.yaw, chills: 0 }
  e.x = hole.x
  e.z = hole.z
  e.slide = null
  delete e.shove
  e.attackAt = 0
  delete e.attack
}

function centre(sheet: Sheet, hit: Vec, r: number = ice.holeRadius): Vec {
  if (sheet === 'fen') {
    const k = Math.min(1, (pond.r - r) / (dist(hit, pond) || 1))
    return { x: pond.x + (hit.x - pond.x) * k, z: pond.z + (hit.z - pond.z) * k }
  }
  // Leave room outside the masonry for rescuers to plant their feet.
  const side = sheet === 'hollowNorth' ? -1 : 1
  const dz = side * clamp(Math.abs(hit.z - creek.z), bridge.d + Math.max(1.25, r), creek.d - r)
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
  const { x, z } = dist(spot, hole) > holeRadius(hole) ? spot : helper
  hole.victim = ''
  friend.iceExit = { x, z, at: s.now }
  stopAt(friend, friend.iceExit)
  helper.iceSteps = 0
}
