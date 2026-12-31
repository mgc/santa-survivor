import type { HorseSlot } from './mounts.ts'
import { onYard } from './yard.ts'
import { credit } from './stats.ts'
import { wispAt } from './wisps.ts'
import {
  indoors,
  porchBell,
  bellCooldown,
  porchDoor,
  porchReach,
  doorstep,
  entry,
  atBed,
  beds,
  bedStep,
} from './interior.ts'
import { canChop, chopTimber } from './felling.ts'
import { squareThreats } from './combat.ts'
import { canButcher, carcassTarget, crowBody } from './carcasses.ts'
import { settleWearable } from './wearables.ts'
import { pullOut } from './ice-rescue.ts'
import { freezing, occupiedHole } from './ice.ts'
import { isRedwood, timberTarget, timberById } from './timber.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import {
  canStow,
  hasBow,
  gearNames,
  isPriorityDrop,
  isFood,
  isWearable,
  isToy,
  itemName,
  ingredientName,
} from './items.ts'
import { above, cargoSize, nearestSled } from './hauling.ts'
import { horseTarget, requestHorse } from './horse.ts'
import { attached, carried, isSaw, presentCapacity, type Saw } from './cannon-body.ts'
import { presentTarget } from './big-present.ts'
import { cannonTarget, requestPresent, requestCannon } from './cannon.ts'
import { requestSaw, sawTarget } from './saw.ts'
import { hasBench } from './designs.ts'
import { aiming, clear, near, free, posts } from './movement.ts'
import { hurry, collectFold, emerging, fold, settleBow, takeToy } from './machine.ts'
import { harvestDrop, preparePickup } from './drops.ts'
import { takeBarrel, store, deposit, place, placement, flightTime } from './inventory.ts'
import { stage } from './orders.ts'
import {
  capacity,
  hasHighJump,
  markUse,
  stopAt,
  pickupCue,
  trapped,
  type Action,
  type Elf,
  type HorseUse,
} from './player.ts'
import { tune } from './rules.ts'
import {
  live,
  maxHealth,
  online,
  type Barrel,
  type Corpse,
  type Defense,
  type Drop,
  type FallenCrow,
  type World,
  type Sled,
} from './world.ts'
import {
  chest,
  stations,
  paperMat,
  bowMat,
  patches,
  tree,
  snowPile,
  spawn,
  nearby,
  stickTrees,
  type Patch,
} from './yard.ts'
export { assist } from './machine.ts'
export { placement, type Placement } from './inventory.ts'

export type Station = keyof typeof stations
const stationIds = Object.keys(stations) as Station[]
export type Target = {
  kind:
    | 'door'
    | 'bell'
    | 'bed'
    | 'eat'
    | 'drink'
    | 'heal'
    | 'kitchen'
    | 'revive'
    | 'snowball'
    | 'tree'
    | 'drop'
    | 'carcass'
    | 'crow'
    | 'gather'
    | 'mill'
    | 'bench'
    | 'wrap'
    | 'tie'
    | 'chest'
    | 'sled'
    | 'place'
    | 'defense'
    | 'barrel'
    | 'present'
    | 'cannon'
    | 'saw'
    | 'horse'
  action?: HorseUse
  horseSlot?: HorseSlot
  pos: Vec
  label: string
  menu?: Station
  blocked?: string
  patch?: Patch
  // A tool can still strike the site while E picks up the last piece.
  cut?: Patch
  drop?: Drop
  carcass?: Corpse
  crow?: FallenCrow
  barrel?: Barrel
  fountain?: Defense
  defense?: Defense
  present?: ReturnType<typeof presentTarget>
  cannon?: ReturnType<typeof cannonTarget>
  saw?: Saw
  sled?: Sled
  elf?: Elf
}
const full = 'Empty your hands first'
const aimScore = (p: Elf, v: Vec) => dist(p, v) - 0.9 * Math.cos(bearing(p, v) - p.yaw)
// Looking down the line of a new drop should win over the bundle
// directly under the elf, whose bearing is effectively arbitrary.
const dropScore = (p: Elf, v: Vec) => (dist(p, v) < tune.radius ? 0.66 : aimScore(p, v))

export function stationAt(p: Elf, s: World) {
  if (carried(s, p.id)) return
  if (!live(s) || !p.hp || p.slip || trapped(p, s.now) || p.sled || p.horse || p.on || above(s, p))
    return
  if (indoors(p)) return
  return stationIds
    .filter((k) => {
      if (k === 'bench' && !hasBench(s)) return false
      if (k === 'kitchen' && s.drill) return false
      return near(p, stations[k], tune.reach[k], k, s)
    })
    .sort((a, b) => aimScore(p, stations[a]) - aimScore(p, stations[b]))[0]
}

// Both mats share the table's reach. Aim across the seam or step sideways
// to change stations. Picking a parcel up never changes the target by itself.
export function facingBows(p: Elf, s: World) {
  if (!s.owned.includes('ribbon')) return false
  const aim = (mat: Vec) => Math.cos(bearing(p, mat) - p.yaw)
  return aim(bowMat) > aim(paperMat)
}

export function tableWork(p: Elf, s: World) {
  if (s.phase !== 'working' || (!s.fold && !s.tying)) return
  if (facingBows(p, s)) return s.tying && !hasBow(s.tying.toy) ? s.tying : undefined
  return s.fold && !s.fold.toy.wrap ? s.fold : undefined
}

function atStation(p: Elf, s: World, k: Station): Target {
  const pos = stations[k]
  if (k === 'kitchen') return { kind: k, pos, label: 'Snack bar', menu: k }
  if (k === 'mill') {
    if (s.phase !== 'working') return { kind: k, pos, label: 'Mill', blocked: 'The mill is closed' }
    const toy = s.mill.output[0] ?? emerging(s)
    if (toy && (!p.hand || canStow(p.hand))) return { kind: k, pos, label: 'Take ' + itemName(toy) }
    return { kind: k, pos, label: 'Magic Mill', menu: k }
  }
  if (k === 'bench') return { kind: k, pos, label: 'Workbench', menu: k }
  if (k === 'chest') {
    if (p.hand)
      return {
        kind: k,
        pos,
        label: p.hand.kind === 'bundle' ? 'Unload all' : 'Store ' + itemName(p.hand),
      }
    return { kind: k, pos, label: 'Shared chest', menu: k }
  }
  if (s.phase !== 'working') return { kind: k, pos, label: 'Wrap', blocked: 'Wrapping is closed' }
  if (facingBows(p, s)) {
    const b = s.tying
    const blocked = b
      ? !hasBow(b.toy)
        ? 'Tying a bow…'
        : p.hand && !canStow(p.hand)
          ? full
          : undefined
      : !isToy(p.hand) || !p.hand.wrap
        ? 'Bring a wrapped parcel from the left'
        : hasBow(p.hand)
          ? 'Carry the parcel to the fir'
          : undefined
    return { kind: 'tie', pos: bowMat, label: b ? 'Take parcel with bow' : 'Tie a bow', blocked }
  }
  const f = s.fold
  const blocked = f
    ? !f.toy.wrap
      ? 'Wrapping…'
      : p.hand && !canStow(p.hand)
        ? full
        : undefined
    : !isToy(p.hand)
      ? 'Bring a loose toy'
      : p.hand.wrap
        ? 'Carry the parcel to the fir'
        : undefined
  return { kind: k, pos: paperMat, label: f ? 'Take parcel' : 'Wrap', blocked }
}

export function harvestLabel(a: Patch, s?: World) {
  const timber = s?.timber[a.id]
  if (isRedwood(a)) return timber?.fall ? 'Chop redwood log' : 'Redwood'
  if (timber) return timber.fall ? 'Chop fallen log' : 'Fell tree'
  if (a.tool && a.item === 'stick') return 'Chop sticks'
  if (a.tool) return a.tool === 'axe' ? 'Chop wood' : 'Mine ore'
  return 'Take ' + ingredientName(a.item)
}

export function remaining(s: World, patch: Patch) {
  return s.patches[patch.id] ?? patch.capacity
}

function aimedSite(s: World, p: Elf) {
  const tool = p.hand?.kind
  if (p.on || (tool !== 'axe' && tool !== 'pickaxe')) return
  let best: Patch | undefined
  let score = Infinity
  // Pick the trunk under the crosshair when two trees are in reach.
  for (const obstacle of nearby(p.x, p.z)) {
    if (!obstacle.site || s.timber[obstacle.site]?.fall) continue
    const a = stickTrees.get(obstacle.site) ?? toolPatches.get(obstacle.site)
    if (
      !a ||
      a.tool !== tool ||
      !remaining(s, a) ||
      !aiming(p, a, tune.reach.patch, tune.toolArc, a.id, s)
    )
      continue
    const offset = Math.abs(Math.sin(bearing(p, a) - p.yaw)) * dist(p, a)
    if (offset < score) {
      best = a
      score = offset
    }
  }
  // A fallen log extends far outside the spatial bin of its stump.
  if (tool === 'axe')
    for (const id in s.timber) {
      if (!s.timber[id].fall?.settled || !s.patches[id]) continue
      const a = timberTarget(s, timberById.get(id)!, p, p.yaw, tune.reach.patch)
      if (!a || !canChop(p, a, s)) continue
      const offset = Math.abs(Math.sin(bearing(p, a) - p.yaw)) * dist(p, a)
      if (offset < score) {
        best = a
        score = offset
      }
    }
  return best
}
const toolPatches = new Map<string, Patch>()
onYard(() => {
  toolPatches.clear()
  for (const p of patches) if (p.tool) toolPatches.set(p.id, p)
})

function harvestBlock(s: World, p: Elf, patch: Patch) {
  if (p.on && !patch.high)
    return patch.item === 'ice'
      ? 'Climb down to reach these icicles'
      : 'Climb down to gather from the ground'
  if (patch.high) {
    // A high jump substitutes for one support at the middle pine branches.
    // The taller branches still require the right number of teammates.
    let level = 0
    for (let q = p; q.on && level < spawn.length; q = s.players[q.on]) level++
    if (!level && patch.item === 'cone' && patch.high === 1 && hasHighJump(p, s)) {
      if (p.y < tune.liftHeight) return 'Jump to reach this'
      level = 1
    }
    if (level > patch.high) return 'Too high · Climb down one level'
    if (level < patch.high)
      return patch.high === 1
        ? 'Lift a friend to reach this'
        : 'Stack ' + (patch.high + 1) + ' elves to reach this'
  }
  if (patch.tool === 'saw') return 'Two elves with a two-handled saw required'
  if (p.hand?.kind === 'bundle') {
    if (p.hand.items.length >= capacity(p, s)) return 'Hands full · unload at chest or sled'
    if (patch.tool) return 'Unload your bundle before equipping the ' + patch.tool
  }
  if (patch.tool && p.hand?.kind !== patch.tool) return 'Equip the ' + gearNames[patch.tool]
  if (!patch.tool && p.hand && p.hand.kind !== 'bundle' && !canStow(p.hand)) return full
  if (!remaining(s, patch)) return 'This patch is spent'
}

function harvest(s: World, p: Elf, patch: Patch, coordinator: boolean) {
  const blocked = harvestBlock(s, p, patch)
  if (blocked) return blocked
  if (patch.tool) {
    if (p.chopAt && s.now - p.chopAt < tune.chopDelay) return
    p.chopAt = s.now
    if (timberById.has(patch.id)) {
      chopTimber(s, p, patch, coordinator)
      return
    }
    s.flashes.push({
      id: ++s.serial,
      at: s.now,
      kind: patch.tool === 'axe' ? 'wood' : 'ore',
      x: patch.x,
      z: patch.z,
      from: { x: p.x, z: p.z },
    })
    s.patches[patch.id] = remaining(s, patch) - 1
    harvestDrop(s, p, patch)
    return
  }
  if (canStow(p.hand)) preparePickup(s, p)
  if (!p.hand) p.hand = { kind: 'bundle', id: ++s.serial, items: [] }
  if (p.hand.kind !== 'bundle') return full
  p.hand.items.push(patch.item)
  credit(s, p.id, 'resources')
  p.useCue = pickupCue(p.hand)
  s.patches[patch.id]--
}

function nearChest(s: World, v: Sled) {
  return dist(v, chest) < 5.6 && clear(v, chest, 'chest', s)
}
function sledTarget(s: World, p: Elf, v: Sled): Target {
  const q = { kind: 'sled' as const, sled: v, pos: v }
  if (p.hand) {
    const size = p.hand.kind === 'bundle' ? p.hand.items.length : 1
    return {
      ...q,
      label: 'Load sled',
      blocked: cargoSize(v) + size > tune.sledCapacity ? 'Sled full' : undefined,
    }
  }
  if (v.cargo.length) {
    if (nearChest(s, v)) return { ...q, label: 'Unload sled at chest' }
    return { ...q, label: 'Take cargo', blocked: p.pushing ? 'Release the sled first' : undefined }
  }
  const controls = p.pushing
    ? 'G · Release sled'
    : p.sled
      ? 'V · Dismount'
      : p.y
        ? 'Stand on the ground'
        : [!v.pusher && !v.hitched && 'G · Push', v.riders.length < 2 && 'V · Ride']
            .filter(Boolean)
            .join('   ')
  return { ...q, label: 'Sled', blocked: controls || 'Sled in use' }
}
function cargo(s: World, p: Elf, v: Sled) {
  if (p.hand) {
    v.cargo.push(p.hand)
    p.hand = null
    p.useCue = 'handle'
    return
  }
  if (nearChest(s, v)) {
    // A full shelf may block a toy or tool but never a bundle of raw
    // ingredients. Keep refused loads aboard in their original order.
    let blocked: string | undefined
    for (let i = v.cargo.length - 1; i >= 0; i--) {
      const reason = deposit(s, v.cargo[i])
      if (reason) {
        blocked = reason
        continue
      }
      v.cargo.splice(i, 1)
      v.unloadedAt = s.now
    }
    return blocked
  } else {
    p.hand = v.cargo.pop() ?? null
    p.useCue = pickupCue(p.hand)
  }
}

function jamTarget(p: Elf, s: World) {
  // In the cabin the camera is fixed, so use the elf's facing instead.
  const yaw = indoors(p) ? p.face : p.yaw
  let best: Elf | undefined
  let score = Infinity
  for (const q of online(s)) {
    if (
      q.id === p.id ||
      q.sleepRound ||
      !q.hp ||
      q.hp >= maxHealth(s, q) ||
      Math.abs(p.y - q.y) >= 1.9
    )
      continue
    const d = dist(p, q)
    const dot = Math.cos(bearing(p, q) - yaw)
    if (d > tune.reach.elf || dot < 0.89 || !clear(p, q, undefined, s)) continue
    // Prefer the elf under the aim ring, then the nearer of two in line.
    const n = 1 - dot + d * 0.02
    if (n < score) {
      best = q
      score = n
    }
  }
  return best
}

function canRescue(p: Elf, q: Elf, s: World) {
  return (
    !p.on &&
    q.id !== p.id &&
    q.connected &&
    (!q.hp || trapped(q, s.now)) &&
    (!q.knock || s.now >= q.knock.at + tune.knockTime) &&
    dist(p, q) <= tune.reach.elf &&
    clear(p, q, undefined, s)
  )
}

// A hold belongs to one particular knockdown or catch. Opening a trap
// must never turn into a revive if the trapped elf takes a lethal hit.
export function updateRevive(p: Elf, s: World) {
  const hold = p.revive
  if (!hold) return
  const friend = s.players[hold.id]
  if (
    !p.hp ||
    !p.connected ||
    p.slip ||
    trapped(p, s.now) ||
    !friend ||
    friend.hitAt !== hold.hitAt ||
    hold.trapUntil !== friend.trap?.until ||
    !canRescue(p, friend, s)
  ) {
    p.revive = null
    return
  }
  if (s.now - hold.at < tune.reviveHold) return
  p.revive = null
  credit(s, p.id, 'rescues')
  markUse(p, s.now, null)
  if (hold.trapUntil !== undefined) {
    friend.trap = null
  } else {
    const hole = occupiedHole(s, friend.id)
    if (hole) pullOut(s, p, friend, hole)
    friend.hp = maxHealth(s, friend) / 2
    friend.knock = null
    friend.healAt = s.now
  }
  s.flashes.push({
    id: ++s.serial,
    kind: 'revive',
    at: s.now,
    x: friend.x,
    z: friend.z,
    from: { x: p.x, z: p.z },
  })
}

export function refillSeconds(fountain: Defense, now: number) {
  return fountain.fireAt
    ? Math.max(0, Math.ceil((fountain.fireAt + tune.fountainReset - now) / 1000))
    : 0
}

function canInteract(p: Elf, s: World) {
  return (
    live(s) &&
    p.hp > 0 &&
    p.connected &&
    !p.slip &&
    !trapped(p, s.now) &&
    (s.phase !== 'working' || s.now < s.deadline) &&
    (!p.knock || s.now >= p.knock.at + tune.knockTime)
  )
}

function canReachFountain(p: Elf, fountain: Defense, s: World) {
  return (
    fountain.kind === 'fountain' &&
    fountain.hp > 0 &&
    !p.on &&
    !p.sled &&
    !p.horse &&
    !p.y &&
    !p.vy &&
    dist(p, fountain) <= tune.reach.fountain &&
    clear(p, fountain, undefined, s, fountain.id)
  )
}

// Only the coordinator spends a serving. Recheck a guest's reach against
// the named basin, even if a different one is now closer.
export function settleDrink(s: World, p: Elf) {
  const request = p.drink
  p.drink = null
  if (
    !request ||
    request.round !== s.round ||
    Math.abs(s.now - request.at) > 1900 ||
    !canInteract(p, s) ||
    p.hp >= maxHealth(s, p) ||
    above(s, p) ||
    carried(s, p.id)
  )
    return
  const fountain = s.defenses.find((v) => v.id === request.id)
  if (!fountain || !canReachFountain(p, fountain, s) || refillSeconds(fountain, s.now)) return
  fountain.fireAt = p.drinkAt = s.now
  p.hp = maxHealth(s, p)
}

function porchTarget(p: Elf, s: World): Target | undefined {
  if (s.drill || p.on || p.sled || p.y || p.vy) return
  const door =
    s.phase !== 'siege' &&
    Math.abs(p.x - porchDoor.x) < 1.75 &&
    p.z > -2.6 &&
    aiming(p, porchDoor, porchReach, Math.PI / 3, 'cabin', s)
  // From the right stair both are in reach. Resolve by aim so a ring
  // can't take someone indoors, even while the bell is swinging.
  if (
    p.z > porchBell.z - 0.1 &&
    aiming(p, porchBell, 2.65, Math.PI / 3, 'cabin', s) &&
    (!door || Math.cos(bearing(p, porchBell) - p.yaw) > Math.cos(bearing(p, porchDoor) - p.yaw))
  )
    return {
      kind: 'bell',
      pos: porchBell,
      label: 'Ring cabin bell',
      blocked: s.cabinBellAt && s.now - s.cabinBellAt < bellCooldown ? 'Bell ringing' : undefined,
    }
  if (door) return { kind: 'door', pos: porchDoor, label: 'Enter cabin' }
}

export function crossThreshold(p: Elf, s: World) {
  const leaving = indoors(p)
  const to = leaving ? doorstep : entry
  // Spread out arrivals. Exact overlap gives the normal player repulsion
  // no direction to push, especially when a party enters together.
  const crew = online(s)
  const spots = [0, 0.8, 1.6, 2.4].flatMap((dz) =>
    [0, 0.8, -0.8].map((dx) => ({ x: to.x + dx, z: to.z + (leaving ? dz : -dz) })),
  )
  const open = spots.filter((q) => free(q, tune.radius, s))
  if (!open.length) return 'Doorway blocked'
  const spot = open.find((q) => crew.every((other) => dist(other, q) > 0.7))
  Object.assign(p, spot ?? open[0])
  // Both views look north. On the porch the elf faces down the steps.
  p.yaw = 0
  p.face = p.aim = leaving ? Math.PI : 0
  p.vx = p.vz = p.iceSteps = 0
  markUse(p, s.now, 'door')
}

// E toggles the hitch and also mounts a newly tamed horse. Remember the
// displayed action before a teammate can change it in the next worker tick.
export function horsePress(s: World, id: string, yaw: number) {
  if (!s.horse || !s.players[id]) return
  const q = target({ ...s.players[id], yaw }, s)
  if (q?.action)
    return {
      horseUse: q.action,
      id: q.sled?.id,
      ...(q.horseSlot === 'secondHorse' && { horseSlot: q.horseSlot }),
    }
}

// Preview and action share one selector. The worker checks again against
// its latest hands, inventory and phase when the player acts.
export function target(p: Elf, s: World): Target | undefined {
  if (!canInteract(p, s)) return
  if (p.sleepRound) return { kind: 'bed', pos: beds[p.i], label: 'Get out of bed' }
  if (p.horse) return horseTarget(s, p)
  const load = carried(s, p.id)
  if (load && 'toys' in load)
    return {
      kind: 'present',
      label: 'Release',
      pos: load.motion,
      present: { box: load, slot: load.grips[p.id].slot },
    }
  if (load && isSaw(load)) return { kind: 'saw', label: 'Release saw', pos: load.motion, saw: load }
  const cannon = cannonTarget(s, p)
  if (cannon && attached(s.cannon, p.id)) {
    return { kind: 'cannon', label: 'Release', pos: s.cannon!.motion, cannon }
  }
  // Helping takes priority even behind one's shoulder.
  const helping = p.revive && s.players[p.revive.id]
  const friend =
    helping && canRescue(p, helping, s) ? helping : online(s).find((q) => canRescue(p, q, s))
  if (friend) {
    const label = trapped(friend, s.now)
      ? 'Free ' + friend.name + ' from trap'
      : freezing(s, friend.id)
        ? 'Pull ' + friend.name + ' out'
        : 'Revive ' + friend.name
    return { kind: 'revive', pos: friend, elf: friend, label }
  }
  if (above(s, p)) return
  const sleep = s.phase === 'working' && s.day < s.days && atBed(p) && !p.y && !p.vy
  if (!sleep && p.hand?.kind === 'handJam') {
    const patient = jamTarget(p, s)
    if (patient) return { kind: 'heal', pos: patient, elf: patient, label: 'Heal ' + patient.name }
  }
  const horse = horseTarget(s, p)
  if (horse?.action === 'hitch' || horse?.action === 'unhitch') return horse
  let other = nearbyTarget(p, s, cannon)
  // A player can still retrieve something at their feet in the narrow
  // gap between two beds. Further away, keep E on their own quilt.
  if (sleep && !(other?.kind === 'drop' && dist(p, other.pos) < 1.08))
    return {
      kind: 'bed',
      pos: beds[p.i],
      label: 'Go to bed',
      blocked: squareThreats(s).length ? 'Clear the square first' : undefined,
    }
  const present = presentTarget(s, p)
  if (present) {
    const { box, slot } = present
    let blocked: string | undefined
    if (!p.hand) {
      if (slot < 0) blocked = 'Move to a free side handle'
    } else if (!isToy(p.hand)) blocked = full
    else if (p.hand.wrap) blocked = 'Bring a loose toy'
    else if (box.toys.length === presentCapacity) blocked = 'Big Present full'
    else if (Object.keys(box.grips).length) blocked = 'Set it down to pack'
    const score = aimScore(p, box.motion) - 0.85
    if (!other || other.blocked || (!blocked && score < aimScore(p, other.pos))) {
      other = {
        kind: 'present',
        label: p.hand ? 'Pack ' + itemName(p.hand) : 'Lift together',
        pos: box.motion,
        present,
        blocked,
      }
    }
  }
  if (!horse) return other
  if (!other || other.blocked) return horse
  if (horse.blocked) return other
  // Aiming at a fallen bundle, chest or door should still work when
  // parked nearby. Food and placeable items can be carried onto the horse.
  if (other.kind === 'eat' || other.kind === 'place') return horse
  const score =
    other.kind === 'drop' && other.drop ? dropScore(p, other.drop) : aimScore(p, other.pos)
  return aimScore(p, horse.pos) <= score + 0.38 ? horse : other
}

// The placement point is 2.28 m ahead. Let the builder pick the kit
// straight back up, including at either end of a wide barricade.
function placedPickup(p: Elf, s: World) {
  let best: Target | undefined
  let score = Infinity
  for (const b of s.defenses) {
    if (b.hp <= 0 || b.kind === 'fountain') continue
    if (b.kind === 'trap' && b.fireAt && s.now - b.fireAt < tune.trapReset) continue
    if (dist(p, b) > tune.reach.patch + 0.86) continue
    for (const pos of b.kind === 'barricade' ? posts(b) : [b]) {
      if (dist(p, pos) > tune.reach.patch || Math.cos(bearing(p, pos) - p.yaw) < Math.cos(0.53))
        continue
      const n = aimScore(p, pos)
      // The post itself blocks the ray. Other walls must still block it.
      if (n >= score || !clear(p, pos, undefined, s, b.id)) continue
      score = n
      best = { kind: 'defense', pos, defense: b, label: 'Pick up ' + gearNames[b.kind] }
    }
  }
  for (const b of s.barrels) {
    if (b.carrier || b.explodeAt !== undefined || !near(p, b, tune.reach.patch, undefined, s))
      continue
    const n = aimScore(p, b)
    if (n >= score) continue
    score = n
    best = { kind: 'barrel', pos: b, barrel: b, label: 'Pick up Barrel' }
  }
  return best
}

function nearbyTarget(
  p: Elf,
  s: World,
  cannon: ReturnType<typeof cannonTarget>,
): Target | undefined {
  if (p.hand?.kind === 'barrel') {
    const pos = placement(p, s)!
    return {
      kind: 'place',
      pos,
      label: 'Set down Barrel',
      blocked: p.sled ? 'Dismount to set down' : pos.blocked,
    }
  }
  const v = nearestSled(s, p)
  if (v && p.sled) return sledTarget(s, p, v)
  const inside = indoors(p)
  const porch = porchTarget(p, s)
  if (p.hand && isFood(p.hand.kind)) {
    if (porch) return porch
    if (stationAt(p, s) === 'chest') return atStation(p, s, 'chest')
    if (v && !p.on) return sledTarget(s, p, v)
    return {
      kind: 'eat',
      pos: p,
      label: (p.hand.kind === 'cocktail' ? 'Drink ' : 'Eat ') + gearNames[p.hand.kind],
      blocked: p.hand.kind === 'handJam' && p.hp >= maxHealth(s, p) ? 'Health full' : undefined,
    }
  }
  const available = !p.hand || canStow(p.hand)
  const room = p.hand?.kind === 'bundle' ? capacity(p, s) - p.hand.items.length : 0
  // The cabin has a fixed camera. Pick the closest accessible item even
  // when a teammate drops it behind the player.
  const reachable = (c: Vec) =>
    inside
      ? dist(p, c) <= tune.reach.drop && clear(p, c, undefined, s)
      : near(p, c, tune.reach.drop, undefined, s)
  const scoreDrop = (c: Vec) => (inside ? dist(p, c) : dropScore(p, c))
  const drops = s.dropped
    .filter((c) => s.now >= c.at + flightTime(c) && reachable(c))
    .sort((a, b) => scoreDrop(a) - scoreDrop(b))
  const grip = !inside && sawTarget(s, p)
  // A crew standing on the two handles can lift again even when the
  // last stroke scattered loose wood all around the saw.
  const onHandle = grip && !grip.blocked && dist(p, grip.spot) < 0.6
  if (available && !p.on && !s.drill && !onHandle) {
    let crow: FallenCrow | undefined
    for (const c of s.corpses) {
      if (c.kind !== 'crow' || s.now < c.at + c.duration || !reachable(c)) continue
      if (!crow || scoreDrop(c) < scoreDrop(crow)) crow = c
    }
    if (crow && (!drops.length || scoreDrop(crow) < scoreDrop(drops[0])))
      return { kind: 'crow', pos: crow, crow, label: 'Pick up ' + gearNames.crowBody }
  }
  const carcass = inside ? undefined : carcassTarget(s, p)
  const chop: Target | undefined = carcass && {
    kind: 'carcass',
    pos: carcass,
    carcass,
    label: 'Chop ' + carcass.kind + ' carcass',
    blocked: canButcher(p.hand?.kind) ? undefined : 'Equip an axe or sword',
  }
  const cut = inside || (chop && !chop.blocked) ? undefined : aimedSite(s, p)
  if (drops.length && !p.on && !onHandle) {
    // A bundle set down beside a trunk must not displace the axe prompt.
    // Fallen logs can cross other trees. E still collects loose pieces
    // while C cuts the trunk under the crosshair.
    const drop = cut
      ? (drops.find((d) => d.source === cut.id || isPriorityDrop(d.item)) ??
        drops.find((d) => cut.tool === 'axe' && d.source && timberById.has(d.source)))
      : available
        ? drops[0]
        : drops.find(
            (d) => isWearable(d.item.kind) || (d.item.kind === 'bundle' && d.item.items.length <= room),
          )
    if (drop) {
      const name =
        drop.source && drop.item.kind === 'bundle'
          ? drop.item.items[0] === 'wood'
            ? 'Log'
            : ingredientName(drop.item.items[0])
          : itemName(drop.item)
      return { kind: 'drop', pos: drop, drop, cut, label: 'Pick up ' + name }
    }
  }
  // A drop on the sill is still retrievable, including after a disconnect.
  if (porch) return porch
  if (grip && (!grip.blocked || (!cut && !stationAt(p, s) && !v)))
    return {
      kind: 'saw',
      label: 'Lift ' + gearNames.saw,
      pos: grip.spot,
      saw: grip.saw,
      blocked: grip.blocked,
    }
  if (cannon && !p.hand)
    return {
      kind: 'cannon',
      label: cannon.fire ? 'Fire cannon' : 'Lift cannon',
      pos: s.cannon!.motion,
      cannon,
    }
  if (cut) return { kind: 'gather', pos: cut, label: harvestLabel(cut, s), patch: cut }
  if (chop && !chop.blocked) return chop
  if (available && !p.on && !p.y) {
    const pickup = placedPickup(p, s)
    if (pickup) return pickup
  }
  const station = stationAt(p, s)
  if (station && (!v || station !== 'chest' || p.hand || !v.cargo.length))
    return atStation(p, s, station)
  if (cannon && p.hand)
    return {
      kind: 'cannon',
      label: 'Cannon',
      pos: s.cannon!.motion,
      cannon,
      blocked: 'Empty your hands to use the cannon',
    }
  if (inside) return
  if (!p.on && near(p, tree, tune.reach.tree, 'tree', s)) {
    if (isToy(p.hand) || !p.hand)
      return {
        kind: 'tree',
        pos: tree,
        label: 'Deliver ' + (p.hand ? itemName(p.hand) : 'parcel'),
        blocked:
          s.phase !== 'working'
            ? 'Collection is closed'
            : !p.hand
              ? 'Bring a wrapped parcel'
              : !p.hand.wrap
                ? 'First take the toy to the wrapping table'
                : undefined,
      }
  }
  let best: Target | undefined,
    score = Infinity
  for (const site of patches) {
    if (!s.patches[site.id]) continue
    const wisp = site.item === 'wisp'
    const a = wisp ? wispAt(s, site) : timberTarget(s, site, p, p.yaw)
    if (!a || !near(p, a, wisp ? tune.reach.wisp : tune.reach.patch, a.id, s)) continue
    const blocked = harvestBlock(s, p, a),
      n = aimScore(p, a) + (blocked ? 1.6 + (a.high ?? 0) * 0.1 : 0)
    if (n >= score) continue
    best = { kind: 'gather', pos: a, label: harvestLabel(a, s), patch: a, blocked }
    score = n
  }
  if (
    !s.drill &&
    available &&
    !p.on &&
    !p.y &&
    p.hand?.kind !== 'snowball' &&
    aimScore(p, snowPile) < score &&
    aiming(p, snowPile, tune.reach.drop, 0.63, 'snowballs', s)
  ) {
    best = { kind: 'snowball', pos: snowPile, label: 'Pick up ' + gearNames.snowball }
    score = aimScore(p, snowPile)
  }
  for (const fountain of s.defenses) {
    if (!canReachFountain(p, fountain, s) || Math.cos(bearing(p, fountain) - p.yaw) < 0.5) continue
    const seconds = refillSeconds(fountain, s.now)
    const blocked = seconds
      ? 'Refills in ' + seconds + 's'
      : p.hp >= maxHealth(s, p)
        ? 'Health full'
        : p.drink
          ? 'Pouring…'
          : undefined
    const n = aimScore(p, fountain) + (blocked ? 1.6 : 0)
    if (n >= score) continue
    best = { kind: 'drink', pos: fountain, fountain, label: 'Drink chocolate', blocked }
    score = n
  }
  if (v && !p.on && (!best || best.blocked || (p.hand && aimScore(p, v) < score - 0.2)))
    return sledTarget(s, p, v)
  const pos = placement(p, s)
  if (pos && p.hand)
    return { kind: 'place', pos, label: 'Place ' + itemName(p.hand), blocked: pos.blocked }
  if (chop && (!best || best.blocked)) return chop
  if (best) return best
  const drop = drops[0]
  if (drop && !p.on)
    return { kind: 'drop', pos: drop, drop, label: 'Pick up ' + itemName(drop.item), blocked: full }
}

// A pickup can be just behind a turning elf. Tool strikes require a
// tree or vein in front of the camera.
export function toolSite(p: Elf, q?: Target) {
  const patch = q?.cut ?? q?.patch
  if (
    patch?.tool &&
    patch.tool !== 'saw' &&
    !q?.blocked &&
    patch.tool === p.hand?.kind &&
    Math.cos(bearing(p, patch) - p.yaw) >= Math.cos(tune.toolArc)
  )
    return patch.id
}
export function use(
  p: Elf,
  s: World,
  action?: Pick<Action, 'key' | 'id' | 'choice'>,
  coordinator = true,
) {
  let q = target(p, s)
  const site = action?.key === 'click' ? action.choice : undefined
  // A tool click names the patch shown when it was pressed. A late click
  // must never act on a station, a wounded elf or a different patch.
  if (site !== undefined) {
    if (toolSite(p, q) !== site) return
    if (q?.cut) q = { kind: 'gather', patch: q.cut, pos: q.cut, label: harvestLabel(q.cut, s) }
  }
  if (!q || q.blocked || q.menu) return q?.blocked
  // A named handoff must not turn into a bite or go to a different elf
  // if someone moves, heals, or goes down before the worker sees E.
  // An ID alone can refer to the mill job at the chute.
  if (action?.key === 'e' && action.id !== undefined && action.choice !== undefined) {
    if (action.choice === 'barrel') {
      if (q.barrel?.id !== action.id) return
    } else if (action.choice === 'trap' || action.choice === 'turret' || action.choice === 'barricade') {
      if (q.defense?.id !== action.id || q.defense.kind !== action.choice) return
    } else {
      const recipient = q.kind === 'heal' ? q.elf : q.kind === 'eat' ? p : undefined
      if (action.id !== p.hand?.id || !recipient || action.choice !== recipient.id) return
    }
  }
  if (q.kind === 'horse' && q.action)
    return requestHorse(s, p, q.action, coordinator, q.sled?.id, q.horseSlot)
  if (q.present)
    return requestPresent(
      s,
      p,
      q.present.box,
      p.hand ? 'pack' : q.present.box.grips[p.id] ? 'leave' : 'grab',
      coordinator,
    )
  if (q.saw) return requestSaw(s, q.saw, p, attached(q.saw, p.id) ? 'leave' : 'grab', coordinator)
  if (q.kind === 'cannon')
    return requestCannon(
      s,
      p,
      attached(s.cannon, p.id) ? 'leave' : q.cannon?.fire ? 'fire' : 'grab',
      coordinator,
    )
  if (q.kind === 'revive') {
    const friend = q.elf!
    p.revive ??= { id: friend.id, at: s.now, hitAt: friend.hitAt, trapUntil: friend.trap?.until }
    p.face = p.aim = bearing(p, friend)
    return
  }
  if (q.kind === 'bed') {
    if (action?.key && action.key !== 'e') return
    stopAt(p, bedStep(p.i))
    p.sleepRound = p.sleepRound ? null : s.round
    markUse(p, s.now, null)
    return
  }
  if (p.useAt && s.now - p.useAt < tune.pickDelay) return
  // E must never start a swing, even if a teammate just took the last
  // drop. Leave the next click or pickup available immediately.
  if (q.kind === 'carcass' || (site === undefined && q.patch?.tool)) return
  markUse(p, s.now, null)
  if (p.hand?.kind === 'handJam' && (q.kind === 'heal' || q.kind === 'eat')) {
    const recipient = q.elf ?? p
    const cap = maxHealth(s, recipient)
    recipient.hp = Math.min(cap, recipient.hp + cap * tune.handJamHeal)
    recipient.jamAt = s.now
    p.hand = null
    p.aim = p.face = recipient === p ? p.face : bearing(p, recipient)
    p.useCue = recipient === p ? 'bite' : 'wisp'
    return
  }
  if (q.kind === 'eat' && p.hand && isFood(p.hand.kind)) {
    if (p.hand.kind === 'iceCream') hurry(s, p)
    else if (p.hand.kind === 'hotdog') p.jumpUntil = s.now + tune.hotdogMs
    else if (p.hand.kind === 'cocktail') p.cocktailUntil = s.now + tune.cocktailMs
    else if (p.hand.kind === 'bearrito') p.strongUntil = s.now + tune.bearritoMs
    else p.swiftUntil = s.now + tune.popsicleMs
    p.hand = null
    p.aim = p.face
    p.useCue = 'bite'
    return
  }
  if (q.kind === 'door') return crossThreshold(p, s)
  p.aim = bearing(p, q.pos)
  p.face = p.aim
  switch (q.kind) {
    case 'bell':
      s.cabinBellAt = s.now
      break
    case 'crow': {
      const bird = q.crow!
      if (!preparePickup(s, p)) return full
      p.hand = crowBody(s.day, bird.id)
      s.corpses.splice(s.corpses.indexOf(bird), 1)
      p.useCue = 'handle'
      break
    }
    case 'drink':
      p.drink = { id: q.fountain!.id, at: s.now, round: s.round }
      if (coordinator) settleDrink(s, p)
      break
    case 'snowball':
      if (!preparePickup(s, p)) return full
      p.hand = { kind: 'snowball', id: ++s.serial }
      p.useCue = 'handle'
      break
    case 'barrel':
      takeBarrel(s, p, q.barrel!)
      p.useCue = 'handle'
      break
    case 'defense': {
      const b = q.defense!
      if (!preparePickup(s, p)) return full
      s.defenses.splice(s.defenses.indexOf(b), 1)
      p.hand = { id: b.id, kind: b.kind }
      if (b.hp < tune.defenseHP[b.kind]) p.hand.defenseHP = b.hp
      if (b.kind === 'turret' && b.fireAt && s.now - b.fireAt < tune.turretDelay)
        p.hand.turretFiredAt = b.fireAt
      p.useCue = 'handle'
      break
    }
    case 'drop': {
      const drop = q.drop!
      if (isWearable(drop.item.kind)) {
        p.tryOn = { id: drop.item.id, round: s.round, droppedAt: drop.at, x: p.x, z: p.z }
        p.useCue = 'handle'
        if (coordinator) settleWearable(s, p)
        break
      }
      if (p.hand?.kind === 'bundle' && drop.item.kind === 'bundle') {
        p.hand.items.push(...drop.item.items)
      } else {
        if (!preparePickup(s, p)) return full
        p.hand = drop.item
      }
      // Only loose pieces from a patch still have a source. A bundle
      // dropped, handed off or knocked loose cannot be gathered again.
      if (drop.source && drop.item.kind === 'bundle')
        credit(s, p.id, 'resources', drop.item.items.length)
      s.dropped.splice(s.dropped.indexOf(drop), 1)
      p.useCue = pickupCue(drop.item)
      break
    }
    case 'tree':
      if (isToy(p.hand) && stage(s, p.hand)) {
        credit(s, p.id, 'presents')
        p.activity = { at: s.now, kind: 'deliver' }
        p.hand = null
      }
      break
    case 'gather':
      return harvest(s, p, q.patch!, coordinator)
    case 'mill':
      takeToy(s, p, coordinator)
      p.useCue = 'handle'
      break
    case 'chest':
      return store(s, p)
    case 'wrap':
      if (!s.fold) return fold(s, p, action?.choice)
      p.useCue = 'wrap'
      return collectFold(s, p)
    case 'tie': {
      const gift = s.tying?.toy ?? p.hand
      if (!isToy(gift)) return
      p.bowRequest = { id: gift.id, at: s.now, round: s.round, take: !!s.tying }
      if (coordinator) settleBow(s, p)
      break
    }
    case 'sled':
      return cargo(s, p, q.sled!)
    case 'place':
      p.useCue = 'handle'
      return place(s, p)
  }
}
