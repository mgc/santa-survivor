import assert from 'node:assert/strict'
import test from 'node:test'
import { offset, station } from '../src/game/cannon-body.ts'
import { dist, forward, bearing } from '../src/game/geometry.ts'
import { moveSleds, seatRiders } from '../src/game/hauling.ts'
import { icePatches, onIce, weakIce } from '../src/game/ice.ts'
import { free } from '../src/game/movement.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { snowDepth, yardDrift } from '../src/game/snowpack.ts'
import { bridge, elevation, limits, routes, trailDistance, valley } from '../src/game/terrain.ts'
import { approach, routesHome } from '../src/game/trail-network.ts'
import { alongTrail, length, type Junction } from '../src/game/valley.ts'
import { newWorld, type Sled } from '../src/game/world.ts'
import {
  berry,
  boards,
  cannonOrigin,
  chest,
  flags,
  forest,
  laterSpawn,
  patches,
  selectValley,
  spawn,
  wood,
} from '../src/game/yard.ts'

const destinations = ['holly', 'fen', 'timber', 'split', 'grove', 'fork'] as const
const gates = ['west', 'east', 'lane', 'south'] as const

test('yard drifts repeat by seed and leave the lineup, supplies and workshop clear', (t) => {
  t.after(() => selectValley())
  function sample(seed?: number) {
    selectValley(seed)
    for (const { x, z } of [...spawn, ...laterSpawn, berry, wood, chest])
      assert.equal(yardDrift(x, z), 0)
    const banks: number[] = []
    for (let z = 0; z <= 25; z += 0.5)
      for (let x = -22; x <= 22; x += 0.5) {
        const bank = yardDrift(x, z)
        assert(bank >= 0 && bank <= 1)
        if (Math.abs(x) > 21 || !z || z === 25) assert.equal(bank, 0)
        banks.push(bank)
      }
    return banks
  }
  const a = sample(4159229386)
  assert(Math.max(...a) > 0.6)
  const b = sample(7)
  assert(Math.max(...b) > 0.6)
  assert.notDeepEqual(a, b)
  assert.deepEqual(sample(4159229386), a)
  assert.equal(Math.max(...sample()), 0)
})

test('terrain, harvest, ice, drifts and trails survive a seeded replay and return to Classic', (t) => {
  t.after(() => selectValley())
  function record(seed?: number) {
    selectValley(seed)
    return {
      routes,
      patches,
      forest,
      flags,
      boards,
      cannonOrigin,
      icePatches,
      limits: { ...limits },
      sun: valley?.sun,
      samples: Array.from({ length: 64 }, (_, i) => {
        const x = ((i * 13) % 127) - 63,
          z = ((i * 29) % 111) - 92
        return [elevation(x, z), trailDistance(x, z), snowDepth(x, z, 0.8)]
      }),
    }
  }
  const classic = record()
  const a = record(0)
  const b = record(0xffffffff)
  assert.notDeepEqual(a.sun, b.sun)
  assert.notDeepEqual(a.routes, b.routes)
  assert.notDeepEqual(a.icePatches, b.icePatches)
  assert.notDeepEqual(a.samples, b.samples)
  assert.deepEqual(record(0), a)
  assert.deepEqual(record(), classic)
  assert.throws(() => selectValley(-1), RangeError)
  assert.equal(valley, undefined)
})

test('the gates lead to every zone and the bridge can be the only way to a distant fen', (t) => {
  t.after(() => selectValley())
  const samples = Number(process.env.VALLEY_SAMPLES ?? 72)
  assert(Number.isSafeInteger(samples) && samples >= 72 && samples <= 2 ** 32)
  let multiLoop = 0,
    noLoop = 0,
    gateCount = 0,
    alternate = 0,
    twoRoads = 0,
    allReturn = 0,
    through = 0,
    south = 0,
    viaGrove = 0,
    nearFen = 0
  const banks = new Set<number>()
  const cannons = new Set<string>()
  let seed = 0
  t.after(() => {
    if (seed < samples) t.diagnostic('Failed on seed ' + seed)
  })
  for (; seed < samples; seed++) {
    selectValley(seed)
    const v = valley!
    const active = gates.filter((name) => name !== v.frame.closed)
    const exits = active.length
    const { cost, back } = routesHome(v, chest)
    const incident = (n: Junction) => v.links.filter((l) => l.from === n || l.to === n)
    if (v.loops >= 2) multiLoop++
    if (!v.loops) noLoop++
    // Actually walk the graph outside camp. A cycle on a cul-de-sac
    // doesn't give the player a different way back into the square.
    const returns = new Set<Junction>()
    const onRoute = new Set<Junction>()
    function visit(name: Junction, path: Junction[]) {
      if (path.includes(name)) return
      if (path.length && active.some((g) => g === name)) {
        returns.add(path[0])
        for (const n of path) onRoute.add(n)
        return
      }
      for (const edge of incident(name))
        visit(edge.from === name ? edge.to : edge.from, [...path, name])
    }
    for (const gate of active) visit(gate, [])
    if (returns.size === exits) allReturn++
    gateCount += exits
    alternate += returns.size
    for (const n of destinations) {
      if (n === 'fork') continue
      if (onRoute.has(n)) through++
      if (incident(n).length >= 2) twoRoads++
    }
    if (v.south) south++
    assert.equal(v.links.length, 6 + Number(!!v.south) + v.loops)
    assert.equal(
      new Set(Object.values(v.routes).filter((path) => path.length)).size,
      v.links.length,
    )
    assert.equal(!!v.south, free({ x: 0, z: 26.8 }, 0.6))
    assert(icePatches.length >= 3)
    for (const p of [...spawn, ...laterSpawn]) assert(!onIce(p.x, p.z))
    assert(flags.length >= exits && flags.length <= exits + 3)
    for (const gate of ['west', 'east'] as const) {
      assert.equal(free(v.nodes[gate], 0.6), gate !== v.frame.closed)
      if (gate === v.frame.closed) {
        assert.equal(incident(gate).length, 0)
        assert.equal(cost[gate], undefined)
      }
    }
    for (const [i, gate] of active.entries()) {
      assert.equal(incident(gate).length, 1)
      const sign = boards!.filter(([j]) => j === i)
      assert(sign.length)
      const tip = approach(gate, 6.5)
      const [x, z] = flags[i]
      for (const [, , yaw] of sign) {
        // The projected arrow must pass through the trail beyond the fence.
        const d = dist({ x, z }, tip)
        assert(dist({ x: x + d * Math.cos(yaw), z: z - d * Math.sin(yaw) }, tip) < 1)
      }
    }
    for (const [x, z] of flags.slice(exits)) {
      assert(destinations.some((n) => dist(v.nodes[n], { x, z }) < 8.5 && incident(n).length >= 3))
    }
    for (const n of destinations) {
      assert(Number.isFinite(cost[n]) && back.has(n))
      assert(incident(n).length <= 3, 'crowded junction at ' + n + ' on seed ' + seed)
      const p = v.nodes[n]
      assert(!onIce(p.x, p.z) && free(p, 1.5))
    }
    const crossing = v.links.filter((l) => l.path.includes(bridge))
    assert.equal(crossing.length, 1)
    if (incident('fen').some((l) => l.from === 'west' || l.from === 'east')) nearFen++
    if (crossing[0].from === 'grove' && crossing[0].to === 'fen' && incident('fen').length === 1)
      viaGrove++
    banks.add(Math.sign(bridge.x))
    assert.equal(weakIce(bridge.x, bridge.z - 6), 'hollowNorth')
    assert.equal(weakIce(bridge.x, bridge.z + 6), 'hollowSouth')
    assert.equal(weakIce(v.pond.x, v.pond.z), 'fen')
    const closest = destinations.reduce((a, b) =>
      dist(v.nodes[a], cannonOrigin) < dist(v.nodes[b], cannonOrigin) ? a : b,
    )
    cannons.add(closest)
    for (let i = 0; i < 6; i++) assert(free(station(cannonOrigin, i), 0.47))
    assert(free(offset(cannonOrigin, 1.45, 4.6), 0.6))
    for (const l of v.links) {
      for (let d = 0; d < l.length; d += 1) {
        const p = alongTrail(l.path, d)
        assert(free(p, 1.35) && !onIce(p.x, p.z), 'obstructed trail on seed ' + seed)
        assert(trailDistance(p.x, p.z) < 1e-5)
      }
    }
  }
  assert(nearFen > 0 && viaGrove > 0)
  const sites = (destinations.length - 1) * samples // Exclude the unnamed fork.
  const pct = (n: number, total: number) => ((100 * n) / total).toFixed(1) + '%'
  t.diagnostic(
    [
      samples + ' maps',
      noLoop + ' without loops',
      pct(multiLoop, samples) + ' with multiple loops',
      pct(allReturn, samples) + ' with a return from every gate',
      pct(alternate, gateCount) + ' of gates with a different way home',
      pct(twoRoads, sites) + ' of landmarks with at least two roads',
      pct(through, sites) + ' of landmarks on gate-to-gate paths',
    ].join(' · '),
  )
  assert(south > 0 && south < samples)
  assert(multiLoop >= 0.75 * samples)
  assert(allReturn >= 0.75 * samples)
  assert(alternate >= 0.85 * gateCount)
  assert(through >= 0.75 * sites && through < sites)
  selectValley(168)
  assert.equal(valley!.loops, 0)
  selectValley(1398)
  assert(flags.length <= (valley!.frame.four ? 4 : 3) + 3)
  assert.equal(banks.size, 2)
  assert(cannons.size >= 4)
})

test('trail shoulders follow the hills through saddles and across raised land', (t) => {
  t.after(() => selectValley())
  const rises: number[] = []
  for (const seed of [5, 22, 43, 71, 95, 114, 117, 147, 194, 239, 357, 416]) {
    selectValley(seed)
    const v = valley!
    for (const l of v.links) {
      for (let d = 6; d < l.length - 6; d += 2) {
        const p = alongTrail(l.path, d)
        if (v.river.bank(p.x, p.z) < 8 || dist(p, v.pond) < 14) continue
        const a = alongTrail(l.path, d - 1.5),
          b = alongTrail(l.path, d + 1.5)
        const dx = ((b.z - a.z) * 6) / dist(a, b),
          dz = ((a.x - b.x) * 6) / dist(a, b)
        const left = v.hills(p.x + dx, p.z + dz),
          right = v.hills(p.x - dx, p.z - dz)
        const y = v.hills(p.x, p.z)
        rises.push(Math.max(y - Math.max(left, right), Math.min(left, right) - y))
      }
    }
  }
  rises.sort((a, b) => a - b)
  assert(rises[Math.floor(rises.length * 0.95)] < 1.2)
  assert(rises[Math.floor(rises.length * 0.99)] < 2)
})

test('the trail eases past high clearings and short bridge climbs', (t) => {
  t.after(() => selectValley())
  for (const seed of [
    271, 739, 897, 1028, 1209, 1364, 1405, 1555, 1662, 2003, 2031, 2394, 2737, 2816, 3002, 3144,
  ]) {
    selectValley(seed)
    for (const { path, length } of valley!.links) {
      let last = elevation(path[0].x, path[0].z)
      for (let d = 0.5; d < length; d += 0.5) {
        const { x, z } = alongTrail(path, d)
        const h = elevation(x, z)
        assert(Math.abs(h - last) < 0.425, 'abrupt climb on seed ' + seed)
        last = h
      }
    }
  }
})

test('a rider steering through the arch reaches the open exit at the foot of Timber Run', (t) => {
  t.after(() => selectValley())
  const arrivals = new Set()
  for (const seed of [0, 1, 7, 22, 43, 114, 122, 357, 867, 1131, 1587, 67112784]) {
    selectValley(seed)
    const s = newWorld()
    s.phase = 'working'
    const p = (s.players.a = newElf(0, 'a'))
    p.connected = true
    const sled: Sled = {
      ...valley!.nodes.timber,
      id: 1,
      vx: 0,
      vz: 0,
      yaw: Math.PI,
      riders: ['a'],
      pusher: '',
      cargo: [],
    }
    s.sleds.push(sled)
    p.sled = sled.id
    seatRiders(s, sled)
    const gate = valley!.runGate
    const exit = valley!.nodes[gate]
    assert.notEqual(gate, valley!.frame.closed)
    arrivals.add(gate)
    const road = routes.timber.concat(routes[gate].slice(1))
    const points = Array.from({ length: Math.ceil(length(road) * 2) }, (_, i) =>
      alongTrail(road, i / 2),
    )
    let i = 0,
      peak = 0
    const inputs = new Map()
    for (let k = 0; k < tune.hz * 14 && dist(sled, exit) >= 2.1; k++) {
      let nearest = i
      for (let j = i + 1; j < Math.min(i + 25, points.length); j++)
        if (dist(sled, points[j]) < dist(sled, points[nearest])) nearest = j
      i = nearest
      const speed = Math.hypot(sled.vx, sled.vz)
      peak = Math.max(peak, speed)
      const look = Math.round(Math.max(8, speed * 0.68))
      const yaw = bearing(sled, points[Math.min(points.length - 1, i + look)])
      if (k % 2 === 0) inputs.set('a', { ...forward(yaw), yaw })
      moveSleds(s, inputs)
      s.now += 1000 / tune.hz
    }
    assert(dist(sled, exit) < 2.1 && peak > 10, 'sled stopped on seed ' + seed)
  }
  assert.deepEqual(arrivals, new Set(['lane', 'east', 'west']))
})
