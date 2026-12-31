import { Vector3 } from 'three'
import { Follow } from '../camera.ts'
import { offset, loadInWay, type Mount } from '../game/cannon-body.ts'
import { bearing, diff, dist, type Vec } from '../game/geometry.ts'
import { seatRiders } from '../game/hauling.ts'
import { newHorse, seatHorse } from '../game/horse.ts'
import { onIce } from '../game/ice.ts'
import { target, toolSite } from '../game/interaction.ts'
import { clear, free } from '../game/movement.ts'
import { secondPasture } from '../game/pasture.ts'
import { Shift } from '../game/shift.ts'
import { elevation, valley, trailDistance } from '../game/terrain.ts'
import { approach, entrances } from '../game/trail-network.ts'
import { alongTrail, length } from '../game/valley.ts'
import type { World } from '../game/world.ts'
import {
  cannonOrigin,
  chest,
  crane,
  forest,
  patches,
  redwoods,
  snackbar,
  spawn,
} from '../game/yard.ts'
import { visitor as id } from './tour-frame.ts'

// Check the opening frame and the settled shoulder view with normal camera
// collision. A perfectly walkable patch can put the lens against a hillside.
const scout = new Follow()
scout.resize(16, 9)
function framing(s: World, at: Mount, subject?: Vec, height = 0.5) {
  const p = { ...s.players[id], x: at.x, z: at.z, yaw: at.yaw, face: at.yaw }
  scout.reset(p)
  scout.update(p, 0, [p], undefined, s)
  const first = scout.boom
  scout.update(p, 0.7, [p], undefined, s)
  const room = Math.min(first, scout.boom)
  if (!subject) return room
  const { x, z } = subject
  const point = new Vector3(x, elevation(x, z) + height, z).project(scout.camera)
  // Leave headroom below the controls for the landmark, including its top.
  return Math.min(room, (0.94 - Math.abs(point.y)) * 4)
}

// Prefer the marked clearing or the original approach. Try nearby angles
// only if the foreground or the slope gets in the way.
function lookout(s: World, subject: Vec, spots: Vec[], height: number) {
  let best = spots[0],
    score = -Infinity
  for (const q of spots) {
    if (
      !free(q, 0.6, s) ||
      onIce(q.x, q.z) ||
      loadInWay(s, q, 0.6) ||
      s.barrels.some((b) => dist(q, b) < 1.1) ||
      (s.horse && dist(q, s.horse.motion) < 1.6)
    )
      continue
    const at = { ...q, yaw: bearing(q, subject) }
    // A clear line to the centre can still be hemmed in by low boughs.
    // Stop short of the landmark's own footprint on both sweeps.
    const visible = (pad: number) => {
      const edge = offset(at, 0, Math.max(0, dist(q, subject) - 2.3 - pad * 1.5))
      return clear(q, edge, undefined, s, undefined, pad)
    }
    const penalty = !visible(0.35) ? 0.65 : visible(1.25) ? 0 : 0.26
    const value = framing(s, at, subject, height) - penalty
    if (value > score) {
      score = value
      best = q
      if (value >= 0.82) break
    }
  }
  return best
}

// On curved roads the tangent at the first bend can run straight into
// a spruce. Give the rider a clear first stretch to learn the controls.
function ridingHeading(s: World, start: Mount) {
  let best = start.yaw,
    score = -Infinity
  for (const turn of [
    0, 0.13, -0.13, 0.27, -0.27, 0.45, -0.45, 0.68, -0.68, 0.92, -0.92, 1.21, -1.21,
  ]) {
    const heading = { ...start, yaw: start.yaw + turn }
    let length = -3 * Math.abs(turn)
    for (let m = 1; m <= 32; m += 0.5) {
      const p = offset(heading, 0, m)
      if (
        !free(p, 0.79, s) ||
        onIce(p.x, p.z) ||
        loadInWay(s, p, 0.8) ||
        s.barrels.some((b) => dist(p, b) < 1.3)
      )
        break
      length += trailDistance(p.x, p.z) < 2.25 ? 1 : 0.55
    }
    // A short stretch with room to see ahead beats a long one with
    // the camera trapped directly over the saddle.
    if (length > score && length > 0) length *= Math.min(1, framing(s, heading) / 0.76) ** 2
    if (length > score) {
      best = heading.yaw
      score = length
    }
  }
  return diff(best, 0)
}

// Stand a little off axis so the player can see the notch past the elf.
// Use the same aiming and reach checks as a normal swing.
function visitTree(s: World, small: boolean) {
  const p = s.players[id]
  p.hand = { kind: 'axe', id: ++s.serial }
  let best = -Infinity
  for (const tree of small ? forest : patches) {
    if (tree.tool !== 'axe') continue
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6
      const x = tree.x - 1.75 * Math.sin(angle)
      const z = tree.z + 1.75 * Math.cos(angle)
      const yaw = diff(angle + 0.43, 0)
      const aim = { ...p, x, z, yaw, face: yaw }
      if (!free(aim, 0.7, s) || onIce(x, z)) continue
      if (Math.abs(elevation(x, z) - elevation(tree.x, tree.z)) > 0.55) continue
      const eye = { x: x - 4 * Math.sin(yaw), z: z + 4 * Math.cos(yaw) }
      if (!clear(aim, eye, undefined, s, undefined, 0.55)) continue
      if (toolSite(aim, target(aim, s)) !== tree.id) continue
      const room = framing(s, aim, tree, 0.6)
      if (room <= best) continue
      Object.assign(p, { x, z, yaw, face: yaw })
      best = room
      if (room >= 0.8) return
    }
  }
}

// A local rehearsal never joins a room. Give each visit a fresh shift so
// moving a mounted player cannot strand old vehicles or a half-broken sheet.
export function arrive(place: string) {
  const v = valley
  const game = new Shift(67, v.seed)
  game.join(id, 10000)
  game.press(id, { key: 'solo', seq: 1, yaw: 0, round: game.s.round }, game.s.now)
  const s = game.s
  const p = s.players[id]
  const { timber, grove, split, holly, fen } = v.nodes
  s.horse = newHorse(s.now)
  const hollow = v.links.find((l) => l.to === 'holly' || l.from === 'holly')!
  const nearHolly = (d: number) =>
    alongTrail(hollow.path, hollow.to === 'holly' ? hollow.length - d : d)
  const start = (point: Vec, yaw: number) =>
    Object.assign(p, { x: point.x, z: point.z, yaw, face: yaw })
  function view(subject: Vec, height: number, spots: Vec[]) {
    const eye = lookout(s, subject, spots, height)
    start(eye, bearing(eye, subject))
  }
  if (place === 'west' || place === 'east' || place === 'south' || place === 'north') {
    const key = place === 'north' ? 'lane' : place
    const inside = approach(key, -1.45)
    start(inside, bearing(inside, entrances[key]))
  } else if (place === 'oak' || place === 'spruce') {
    visitTree(s, place === 'spruce')
  } else if (place === 'bridge') {
    const bridge = v.river.bridge
    const { path } = v.links.find((l) => l.path.includes(bridge))!
    const crossing = length(path.slice(0, path.indexOf(bridge) + 1))
    const spots = [-11, 11, -9, 9, -7, 7].map((d) => alongTrail(path, crossing + d))
    view(bridge, 0.7, spots)
  } else if (place === 'fork') {
    const approach = v.routes[v.runGate]
    const eye = alongTrail(approach, 7)
    // Frame the onward choices together, even when the approach curves.
    const aim = { ...v.nodes.fork }
    for (const l of v.links) {
      if (l.path === approach || (l.from !== 'fork' && l.to !== 'fork')) continue
      const branch = alongTrail(l.path, l.from === 'fork' ? 7 : l.length - 7)
      aim.x += (branch.x - v.nodes.fork.x) / 2
      aim.z += (branch.z - v.nodes.fork.z) / 2
    }
    start(eye, bearing(eye, aim))
  } else if (place === 'sled') {
    const sled = {
      id: ++s.serial,
      ...timber,
      yaw: Math.PI,
      vx: 0,
      vz: 0,
      pusher: '',
      riders: [id],
      cargo: [],
    }
    p.sled = sled.id
    p.yaw = sled.yaw
    s.sleds.push(sled)
    seatRiders(s, sled)
  } else if (place === 'horse' || place === 'dark') {
    const meadow = place === 'dark' ? secondPasture(s) : undefined
    const h = meadow ? (s.secondHorse = newHorse(s.now, meadow)) : s.horse
    h.tamer = id
    h.tamedAt = s.now
    h.name = meadow ? 'Midnight' : 'Juniper'
    h.riders.push(id)
    h.motion.mode = 'ride'
    // Check headings from saddle height, then align horse and rider.
    seatHorse(s)
    p.yaw = h.motion.yaw = ridingHeading(
      s,
      meadow ?? { ...holly, yaw: bearing(holly, nearHolly(6.5)) },
    )
    seatHorse(s)
  } else if (place === 'holly') {
    view(holly, 1.4, [6.5, 5, 8, 10].map(nearHolly))
  } else if (place === 'meadow' && v.nodes.meadow) {
    const meadow = v.nodes.meadow
    const yaw = bearing(meadow, fen)
    start(meadow, framing(s, { ...meadow, yaw }) >= 0.65 ? yaw : bearing(meadow, entrances.south))
  } else if (place === 'fen') start(fen, 0)
  else if (place === 'split' || place === 'redwoods') {
    const quarry = place === 'split'
    const subject = quarry ? crane : redwoods[0]
    const center = quarry ? split : grove
    const angle = bearing(subject, center)
    const spots = [center]
    // Sweep out from the approach, alternating sides of the clearing.
    for (const distance of [9, 6]) {
      for (const step of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7]) {
        const yaw = angle + (step * Math.PI) / 7
        spots.push(offset({ ...subject, yaw }, 0, distance))
      }
    }
    view(subject, quarry ? 4.6 : 2.5, spots)
  } else if (place === 'timber') {
    view(v.arch, 2.1, [timber, { x: timber.x, z: timber.z + 2 }])
  } else if (place === 'cabin') start({ x: -14, z: 1.7 }, 0)
  else if (place === 'kitchen') start({ x: snackbar.x, z: -2.1 }, 0)
  else if (place === 'chest') start({ x: chest.x, z: 0.7 }, 0)
  else if (place === 'cannon') {
    view(
      cannonOrigin,
      1.15,
      [1.45, -1.45, 0, 2.4, -2.4].map((x) => offset(cannonOrigin, x, 4.6)),
    )
  } else start(spawn[0], p.yaw)
  return game
}
