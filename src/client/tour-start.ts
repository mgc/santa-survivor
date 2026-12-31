import { offset, loadInWay, type Mount } from '../game/cannon-body.ts'
import { bearing, diff, dist } from '../game/geometry.ts'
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
import { cannonOrigin, chest, crane, forest, patches, redwoods, spawn } from '../game/yard.ts'
import { visitor as id } from './tour-frame.ts'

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
      if (toolSite(aim, target(aim, s)) === tree.id) {
        Object.assign(p, { x, z, yaw, face: yaw })
        return
      }
    }
  }
}

// A local rehearsal never joins a room. Give each visit a fresh shift so
// moving a mounted player cannot strand old vehicles or a half-broken sheet.
export function arrive(place: string) {
  const v = valley!
  const game = new Shift(67, v.seed)
  game.join(id, 10000)
  game.press(id, { key: 'solo', seq: 1, yaw: 0, round: game.s.round }, game.s.now)
  const s = game.s
  const p = s.players[id]
  const { timber, grove, split, holly, fen } = v.nodes
  s.horse = newHorse(s.now)
  const hollow = v.links.find((l) => l.to === 'holly' || l.from === 'holly')!
  const stop = alongTrail(hollow.path, hollow.to === 'holly' ? hollow.length - 6.5 : 6.5)
  const start = (point: { x: number; z: number }, yaw: number) =>
    Object.assign(p, { x: point.x, z: point.z, yaw, face: yaw })
  if (place === 'west' || place === 'east' || place === 'south' || place === 'north') {
    const key = place === 'north' ? 'lane' : place
    const inside = approach(key, -1.45)
    start(inside, bearing(inside, entrances[key]))
  } else if (place === 'oak' || place === 'spruce') {
    visitTree(s, place === 'spruce')
  } else if (place === 'bridge') {
    const bridge = v.river.bridge
    const road = v.links.find((l) => l.path.includes(bridge))!
    const approach = road.path.slice(0, road.path.indexOf(bridge) + 1)
    const eye = alongTrail(approach, length(approach) - 11)
    start(eye, bearing(eye, bridge))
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
    p.yaw = h.motion.yaw = ridingHeading(s, meadow ?? { ...holly, yaw: bearing(holly, stop) })
    seatHorse(s)
  } else if (place === 'holly') start(stop, bearing(stop, holly))
  else if (place === 'meadow' && v.nodes.meadow) start(v.nodes.meadow, bearing(v.nodes.meadow, fen))
  else if (place === 'fen') start(fen, 0)
  else if (place === 'split') start(split, bearing(split, crane))
  else if (place === 'timber') start(timber, Math.PI)
  else if (place === 'redwoods') start(grove, bearing(grove, redwoods[0]))
  else if (place === 'kitchen') start({ x: -14, z: 1.7 }, 0)
  else if (place === 'chest') start({ x: chest.x, z: 0.7 }, 0)
  else if (place === 'cannon') {
    const view = offset(cannonOrigin, 1.45, 4.6)
    start(view, bearing(view, cannonOrigin))
  } else start(spawn[0], p.yaw)
  return game
}
