import { bearing, dist, type Vec } from './geometry.ts'
import { canStow, isToy, itemName, ingredients } from './items.ts'
import { above, cargoSize, nearestSled } from './hauling.ts'
import { hasBench } from './designs.ts'
import { aiming, clear, near } from './movement.ts'
import { collectFold, emerging, fold, takeToy } from './machine.ts'
import { preparePickup } from './drops.ts'
import { takeBarrel, store, deposit, place, placement, flightTime } from './inventory.ts'
import { stage } from './orders.ts'
import type { Elf } from './player.ts'
import { tune } from './rules.ts'
import { live, online, type Barrel, type Drop, type World, type Sled } from './world.ts'
import { bench, mill, chest, wrap, patches, tree, nearby, type Patch } from './yard.ts'
export { assist } from './machine.ts'
export { placement, type Placement } from './inventory.ts'

const stations = { mill, bench, chest, wrap }
export type Station = keyof typeof stations
const stationIds = Object.keys(stations) as Station[]
export type Target = {
  kind:
    | 'revive'
    | 'tree'
    | 'sapling'
    | 'drop'
    | 'gather'
    | 'mill'
    | 'bench'
    | 'wrap'
    | 'chest'
    | 'sled'
    | 'place'
    | 'barrel'
  pos: Vec
  label: string
  menu?: Station
  blocked?: string
  patch?: Patch
  drop?: Drop
  barrel?: Barrel
  sled?: Sled
  elf?: Elf
}
const full = 'Empty your hands first'
const aimScore = (p: Elf, v: Vec) => dist(p, v) - 0.9 * Math.cos(bearing(p, v) - p.yaw)
// Looking down the line of a new drop should win over the bundle
// directly under the elf, whose bearing is effectively arbitrary.
const dropScore = (p: Elf, v: Drop) => (dist(p, v) < tune.radius ? 0.66 : aimScore(p, v))

export function stationAt(p: Elf, s: World) {
  if (!live(s) || !p.hp || p.sled || p.on || above(s, p)) return
  return stationIds
    .filter((k) => !(k === 'bench' && !hasBench(s)) && near(p, stations[k], tune.reach[k], k, s))
    .sort((a, b) => aimScore(p, stations[a]) - aimScore(p, stations[b]))[0]
}

function atStation(p: Elf, s: World, k: Station): Target {
  const pos = stations[k]
  if (k === 'mill') {
    if (s.phase === 'siege') return { kind: k, pos, label: 'Mill', blocked: 'The mill is closed' }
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
  const f = s.fold
  const blocked =
    s.phase === 'siege'
      ? 'Wrapping is closed'
      : f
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
  return { kind: k, pos, label: f ? 'Take parcel' : 'Wrap', blocked }
}

function harvestLabel(a: Patch) {
  if (a.tool) return a.tool === 'axe' ? 'Chop oak wood' : 'Mine ore'
  return 'Take ' + ingredients[a.item].singular
}

function harvestBlock(s: World, p: Elf, patch: Patch) {
  if (p.on && !patch.high) return 'Climb down to gather from the ground'
  if (patch.high) {
    // Count actual supports. A hop can raise the stack but never changes
    // which overhanging bough the top elf can touch.
    let level = 0
    for (let q = p; q.on && level < 6; q = s.players[q.on]) level++
    if (level > patch.high) return 'Too high · Climb down one level'
    if (level < patch.high)
      return patch.high === 1
        ? 'Lift a friend to reach this'
        : 'Stack ' + (patch.high + 1) + ' elves to reach this'
  }
  if (p.hand?.kind === 'bundle') {
    if (p.hand.items.length >= tune.capacity) return 'Hands full · unload at chest or sled'
    if (patch.tool) return 'Unload your bundle before equipping the ' + patch.tool
  }
  if (patch.tool && p.hand?.kind !== patch.tool) return 'Equip the ' + patch.tool
  if (!patch.tool && p.hand && p.hand.kind !== 'bundle' && !canStow(p.hand)) return full
  if (!s.patches[patch.id]) return 'This patch is spent'
}

function harvest(s: World, p: Elf, patch: Patch) {
  const blocked = harvestBlock(s, p, patch)
  if (blocked) return blocked
  if (patch.tool && canStow(p.hand)) {
    if (p.chopAt && s.now - p.chopAt < tune.chopDelay) return
    p.chopAt = s.now
    s.flashes.push({
      id: ++s.serial,
      at: s.now,
      kind: patch.tool === 'axe' ? 'wood' : 'ore',
      x: patch.x,
      z: patch.z,
      from: { x: p.x, z: p.z },
    })
  }
  if (canStow(p.hand)) preparePickup(s, p)
  if (!p.hand) p.hand = { kind: 'bundle', id: ++s.serial, items: [] }
  if (p.hand.kind !== 'bundle') return full
  const qty = Math.min(s.patches[patch.id], patch.tool ? tune.capacity : 1)
  for (let i = 0; i < qty; i++) p.hand.items.push(patch.item)
  s.patches[patch.id] -= qty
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
        : [!v.pusher && 'G · Push', v.riders.length < 2 && 'V · Ride'].filter(Boolean).join('   ')
  return { ...q, label: 'Sled', blocked: controls || 'Sled in use' }
}
function cargo(s: World, p: Elf, v: Sled) {
  if (p.hand) {
    v.cargo.push(p.hand)
    p.hand = null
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
  } else p.hand = v.cargo.pop() ?? null
}

// Preview and action share one selector. The authoritative caller always
// resolves again against the latest hands, inventory and phase.
export function target(p: Elf, s: World): Target | undefined {
  if (!live(s) || !p.hp || !p.connected || (s.phase === 'working' && s.now >= s.deadline)) return
  // Helping takes priority even behind one's shoulder.
  const friend = online(s).find(
    (q) => q.id !== p.id && !q.hp && dist(p, q) <= tune.reach.elf && clear(p, q, undefined, s),
  )
  if (friend && !p.on)
    return { kind: 'revive', pos: friend, elf: friend, label: 'Revive ' + friend.name }
  if (above(s, p)) return
  if (p.hand?.kind === 'barrel') {
    const pos = placement(p, s)!
    return {
      kind: 'place',
      pos,
      label: 'Set down barrel',
      blocked: p.sled ? 'Dismount to set down' : pos.blocked,
    }
  }
  const v = nearestSled(s, p)
  if (v && p.sled) return sledTarget(s, p, v)
  const drop = s.dropped
    .filter((c) => s.now >= c.at + flightTime(c) && near(p, c, tune.reach.drop, undefined, s))
    .sort((a, b) => dropScore(p, a) - dropScore(p, b))[0]
  const available = !p.hand || canStow(p.hand)
  // A side pile left during repeated chopping or mining must not steal
  // the aimed tool action. Turning toward the pile still picks it up.
  if (drop && available && !p.on && (p.hand?.kind === 'axe' || p.hand?.kind === 'pickaxe')) {
    const site = patches.find(
      (a) =>
        a.tool === p.hand?.kind && s.patches[a.id] && aiming(p, a, tune.reach.patch, 0.76, a.id, s),
    )
    if (site) return { kind: 'gather', pos: site, label: harvestLabel(site), patch: site }
  }
  if (drop && available && !p.on)
    return { kind: 'drop', pos: drop, drop, label: 'Pick up ' + itemName(drop.item) }
  if (available && !p.on && !p.y) {
    const barrel = s.barrels
      .filter(
        (b) => !b.carrier && b.explodeAt === undefined && near(p, b, tune.reach.drop, undefined, s),
      )
      .sort((a, b) => aimScore(p, a) - aimScore(p, b))[0]
    if (barrel) return { kind: 'barrel', pos: barrel, barrel, label: 'Pick up barrel' }
  }
  const station = stationAt(p, s)
  if (station && (!v || station !== 'chest' || p.hand || !v.cargo.length))
    return atStation(p, s, station)
  if (!p.on && near(p, tree, tune.reach.tree, 'tree', s)) {
    if (isToy(p.hand) || !p.hand)
      return {
        kind: 'tree',
        pos: tree,
        label: 'Deliver ' + (p.hand ? itemName(p.hand) : 'parcel'),
        blocked:
          s.phase === 'siege'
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
  for (const a of patches) {
    if (!s.patches[a.id] || !near(p, a, tune.reach.patch, a.id, s)) continue
    const blocked = harvestBlock(s, p, a),
      n = aimScore(p, a) + (blocked ? 1.6 + (a.high ?? 0) * 0.1 : 0)
    if (n >= score) continue
    best = { kind: 'gather', pos: a, label: harvestLabel(a), patch: a, blocked }
    score = n
  }
  if (v && !p.on && (!best || best.blocked || (p.hand && aimScore(p, v) < score - 0.2)))
    return sledTarget(s, p, v)
  const pos = placement(p, s)
  if (pos && p.hand)
    return { kind: 'place', pos, label: 'Place ' + itemName(p.hand), blocked: pos.blocked }
  if (best) return best
  if (!p.on && p.hand?.kind === 'axe') {
    for (const trunk of nearby(p.x, p.z)) {
      if (trunk.site !== 'forest') continue
      if (aiming(p, trunk, tune.reach.patch, 0.72, 'forest', s)) {
        return {
          kind: 'sapling',
          pos: trunk,
          label: 'Chop oak wood',
          blocked: 'Too small · Chop a big oak tree',
        }
      }
    }
  }
  if (drop && !p.on)
    return { kind: 'drop', pos: drop, drop, label: 'Pick up ' + itemName(drop.item), blocked: full }
}

// E can reach just behind a turning elf. Cutting with the mouse needs
// a tree or vein in front of the camera as well as the usual E prompt.
export function toolSite(p: Elf, q?: Target) {
  if (
    q?.patch?.tool &&
    !q.blocked &&
    q.patch.tool === p.hand?.kind &&
    Math.cos(bearing(p, q.pos) - p.yaw) >= 0.65
  )
    return q.patch.id
}
export function use(p: Elf, s: World, site?: string, paper?: string) {
  if (p.useAt && s.now - p.useAt < tune.pickDelay) return
  const q = target(p, s)
  // A tool click names the patch shown when it was pressed. A late click
  // must never act on a station, a wounded elf or a different patch.
  if (site !== undefined && toolSite(p, q) !== site) return
  if (!q || q.blocked || q.menu) return q?.blocked
  p.useAt = s.now
  p.aim = bearing(p, q.pos)
  p.face = p.aim
  switch (q.kind) {
    case 'revive': {
      const friend = q.elf!
      friend.hp = 50
      friend.healAt = s.now
      s.flashes.push({
        id: ++s.serial,
        kind: 'revive',
        at: s.now,
        x: friend.x,
        z: friend.z,
        from: { x: p.x, z: p.z },
      })
      break
    }
    case 'barrel':
      takeBarrel(s, p, q.barrel!)
      break
    case 'drop':
      if (!preparePickup(s, p)) return full
      p.hand = q.drop!.item
      s.dropped.splice(s.dropped.indexOf(q.drop!), 1)
      break
    case 'tree':
      if (isToy(p.hand) && stage(s, p.hand)) p.hand = null
      break
    case 'gather':
      return harvest(s, p, q.patch!)
    case 'mill':
      takeToy(s, p)
      break
    case 'chest':
      return store(s, p)
    case 'wrap':
      return s.fold ? collectFold(s, p) : fold(s, p, paper)
    case 'sled':
      return cargo(s, p, q.sled!)
    case 'place':
      return place(s, p)
  }
}
