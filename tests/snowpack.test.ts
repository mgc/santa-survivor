import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Trial, trialMap } from './simulation.ts'
import { replica } from './replica.ts'
import { stormTiming } from '../src/game/campaign.ts'
import { center as faceCenter } from '../src/faces/geometry.ts'
import {
  actorRise,
  maxDepth,
  maxTrailDepth,
  driftSize,
  snowCover,
  snowDepth,
  squall,
  support,
  weatherNow,
} from '../src/game/snowpack.ts'
import { tune } from '../src/game/rules.ts'
import { cabin, patches, tree } from '../src/game/yard.ts'
import { bridge, deck, pond, valley, mapCenter } from '../src/game/terrain.ts'
import { speed } from '../src/game/movement.ts'
import { board, moveSleds } from '../src/game/hauling.ts'
import { newHorse } from '../src/game/horse.ts'
import { snowLayer } from '../src/snow-layer.ts'
import { PackedSnow } from '../src/packed-snow.ts'
import { PathHistory } from '../src/client/path-history.ts'
import { snowWake } from '../src/snow-wake.ts'
import type { Sled } from '../src/game/world.ts'

// An open slope and a marked trail with full-height banks.
trialMap(3)
const ridge = { x: 9, z: -55.5 }
const trail = valley.links
  .flatMap((l) => l.path)
  .find((p) => snowDepth(p.x, p.z, 1) === maxTrailDepth)!
const firstSnow = valley.snow.cover
const dayTwo = firstSnow * 0.58
const atBell = (base: number) => base * maxDepth + (1 - base) * maxTrailDepth
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' should match ' + b)

test('onset and buildup roll independently in seconds on any shift clock', () => {
  const high = 1 - Number.EPSILON
  for (const duration of [90_000, 240_000, 300_000, 600_000]) {
    for (const delay of [0, 20_000]) {
      for (const buildup of [120_000, 180_000]) {
        const rolls = [delay ? high : 0, buildup === 120_000 ? 0 : high]
        const { onset, peak } = stormTiming(duration, () => rolls.shift()!)
        close(onset * duration, delay)
        close((peak - onset) * duration, buildup)
      }
    }
  }
})

test('fresh storms share the delay, wind and accumulation with existing and late seats', () => {
  for (const days of [5, 12] as const) {
    const delays = new Set<number>()
    const buildups = new Set<number>()
    for (const seed of [1000, 1002]) {
      const t = new Trial(2, seed, 'easy', days)
      const r = replica(t.game)
      t.next()
      const { stormTiming: timing, started, deadline } = t.s
      assert(timing)
      const delay = Math.round(timing.onset * (deadline - started))
      const buildup = Math.round((timing.peak - timing.onset) * (deadline - started))
      assert(delay > 0 && delay <= 20_000)
      assert(buildup >= 120_000 && buildup <= 180_000)
      delays.add(delay)
      buildups.add(buildup)
      const onset = started + delay
      const peak = onset + buildup
      for (const s of [t.s, r.sync(), r.join()]) {
        assert.deepEqual(s.stormTiming, timing)
        assert.equal(weatherNow(s, onset - 1), 'sun')
        assert.equal(weatherNow(s, onset), 'storm')
        assert.equal(squall(s, onset), 0)
        close(snowCover(s, onset), dayTwo)
        assert(snowCover(s, onset + 1) > dayTwo)
        close(squall(s, onset + buildup / 2), 0.5)
        assert(squall(s, peak - 1) < 1)
        assert.equal(squall(s, peak), 1)
        assert(snowCover(s, peak) < snowCover(s, deadline))
        close(snowCover(s, deadline) * maxDepth, atBell(dayTwo))
      }
      t.next()
      for (const s of [t.s, r.sync(), r.join()]) assert.equal(s.stormTiming, undefined)
    }
    assert.equal(delays.size, 2)
    assert.equal(buildups.size, 2)
  }
})

test('rooms without a schedule keep the previous storm clock', () => {
  const { s } = new Trial()
  s.weather = 'storm'
  s.deadline = s.started + 71000
  const at = (f: number) => s.started + (s.deadline - s.started) * f
  let wind = 0,
    cover = 0
  for (let i = -1; i <= 101; i++) {
    const t = at(i / 100)
    assert(squall(s, t) >= wind && snowCover(s, t) >= cover)
    wind = squall(s, t)
    cover = snowCover(s, t)
  }
  close(squall(s, at(0)), 0)
  close(snowCover(s, at(0)), firstSnow)
  assert(squall(s, at(0.44)) > 0.7 && snowCover(s, at(0.44)) < 0.5)
  assert(squall(s, at(0.72)) === 1 && snowCover(s, at(0.72)) < 0.9)
  close(snowCover(s, at(1)) * maxDepth, atBell(firstSnow))
  s.phase = 'clearing'
  assert.equal(squall(s), 1)
  close(snowCover(s) * maxDepth, atBell(firstSnow))
  s.weather = 'snow'
  close(snowCover(s), firstSnow)
  assert.equal(squall(s), 0)
})

test('consecutive storms stay at peak wind and snowfall from the first frame on every seat', () => {
  for (const days of [5, 12] as const) {
    const t = new Trial(2, 1000, 'easy', days)
    const r = replica(t.game)
    t.next()
    assert.equal(t.s.weather, 'storm')
    close(squall(t.s, t.s.started), 0)
    close(snowCover(t.s, t.s.started), dayTwo)
    r.sync()
    t.next()
    for (const s of [t.s, r.sync(), r.join()]) {
      assert.equal(s.weather, 'storm')
      assert.equal(s.lastStormDay, 2)
      assert.equal(weatherNow(s, s.started), 'storm')
      for (const at of [s.started - 1, s.started, s.started + 1000, s.deadline]) {
        close(squall(s, at), 1)
        close(snowCover(s, at), 1)
      }
    }
    // One intervening calm day breaks the streak even with full drifts.
    t.s.weather = 'sun'
    close(squall(t.s), 0)
    t.next()
    t.s.weather = 'storm'
    close(squall(t.s, t.s.started), 0)
    close(snowCover(t.s, t.s.started), 1)
  }
})

test('a wipeout freezes the storm at the fall for the crew and a fresh reader', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { s } = t
  s.weather = 'storm'
  s.deadline = s.started + 71000
  s.stormTiming = stormTiming(71000, () => 0.5)
  const at = s.started + 23500
  const wind = squall(s, at),
    cover = snowCover(s, at)
  assert(wind > 0 && wind < 1 && cover > 0 && cover < 1)
  const r = replica(t.game)
  t.a.hp = 0
  t.game.step(at)
  for (const state of [s, r.sync(), r.join()]) {
    assert.equal(state.phase, 'defeat')
    close(squall(state, at + 90000), wind)
    close(snowCover(state, at + 90000), cover)
  }
  t.ok('a', 'ready')
  assert.equal(r.sync().stormAtDefeat, undefined)
  assert.equal(r.sync().stormTiming, undefined)
})

test('the Day 2 storm buries trails for two full shifts, then settles only at dawn on every seat', () => {
  const t = new Trial(2, 72566, 'easy', 12)
  const r = replica(t.game)
  t.next()
  t.s.weather = 'storm'
  r.sync()
  close(snowDepth(ridge.x, ridge.z, snowCover(t.s, t.s.deadline)), atBell(dayTwo))
  for (const [i, left] of [1, 1, 0.54, 0.24, 0].entries()) {
    t.next()
    t.s.weather = i % 2 ? 'snow' : 'sun'
    for (const s of [t.s, r.sync(), r.join()]) {
      assert.equal(s.day, i + 3)
      assert.equal(s.lastStormDay, 2)
      for (const at of [s.started, (s.started + s.deadline) / 2, s.deadline]) {
        close(snowDepth(trail.x, trail.z, snowCover(s, at)), 1.32 * left)
        close(snowDepth(ridge.x, ridge.z, snowCover(s, at)), 1.62 * left)
      }
    }
  }
  delete t.s.lastStormDay
  assert.equal(r.sync().lastStormDay, undefined)
})

test('a second storm starts at the remaining depth and resets the two mornings of full snow', () => {
  const t = new Trial(2, 72566, 'easy', 12)
  const { s } = t
  s.day = 5
  s.lastStormDay = 2
  s.weather = 'storm'
  close(snowCover(s, s.started), 0.54)
  close(squall(s, s.started), 0)
  assert(snowCover(s, s.deadline) > 0.54 && snowCover(s, s.deadline) < 1)
  t.next()
  assert.equal(s.lastStormDay, 5)
  close(snowCover(s), 1)
  s.weather = 'storm'
  close(snowCover(s, s.started), 1)
  close(squall(s, s.started), 1)
  close(snowCover(s, s.deadline), 1)
  t.next()
  assert.equal(s.lastStormDay, 6)
  for (const left of [1, 1, 0.54]) {
    s.weather = 'sun'
    close(snowCover(s), left)
    t.next()
  }
})

test('the tallest crests reach the face above compressed boots and spare work sites and hard surfaces', () => {
  const d = (p: { x: number; z: number }) => snowDepth(p.x, p.z, 1)
  assert(Math.abs(maxDepth * (1 - support.boots) - faceCenter) < 0.005)
  close(d({ x: 13.5, z: -44 }), maxDepth)
  close(d(ridge), maxDepth)
  for (const p of [
    pond,
    bridge,
    cabin,
    tree,
    { x: deck.right - 0.03, z: deck.north + 0.01 },
    { x: mapCenter.x + 73, z: mapCenter.z },
  ])
    close(d(p), 0)
  for (const p of patches)
    if (!p.high && ['stick', 'stone', 'cone'].includes(p.item)) close(d(p), 0)
  close(snowDepth(ridge.x, ridge.z, 0.375), d(ridge) * 0.375)
})

test('banks cross the marked routes at up to the former maximum depth', () => {
  close(maxTrailDepth, 0.75 * tune.liftHeight)
  close(snowDepth(trail.x, trail.z, 1), maxTrailDepth)
  for (const { from, to, path: route } of valley.links) {
    const name = from + ' to ' + to
    let covered = 0,
      samples = 0,
      peak = 0
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i]
      const dx = b.x - a.x,
        dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      for (let at = 0; at < length; at += 0.25)
        for (const offset of [-0.9, 0, 0.9]) {
          const x = a.x + (dx * at - dz * offset) / length
          const z = a.z + (dz * at + dx * offset) / length
          const d = snowDepth(x, z, 1)
          peak = Math.max(peak, d)
          // The frozen river and bridge are deliberately bare.
          if (valley.river.bank(x, z) < 1) continue
          if (d > 0.24) covered++
          samples++
        }
    }
    assert(peak <= maxTrailDepth + 1e-6, name)
    // The last few metres of the lane are inside the workshop yard.
    if (from === 'lane' || to === 'lane') continue
    assert(covered > 0.8 * samples, name)
    // Short connectors may never meet a full crest.
    assert(peak > 0.6, name)
  }
})

test('the centimetre texture and CPU movement agree between samples, including seams', () => {
  const pack = snowLayer()
  pack.finish()
  const { data } = pack.map.image
  assert(data)
  const scale = (driftSize - 1) / 144
  for (let z = 0; z < driftSize - 1; z += 7)
    for (let x = 0; x < driftSize - 1; x += 3) {
      const cell = (du: number, dv: number) => data[4 * (x + du + driftSize * (z + dv))]
      const expected =
        0.6 * (0.25 * cell(0, 0) + 0.75 * cell(1, 0)) +
        0.4 * (0.25 * cell(0, 1) + 0.75 * cell(1, 1))
      close(
        snowDepth((x + 0.75) / scale - 72 + mapCenter.x, (z + 0.4) / scale - 72 + mapCenter.z, 1),
        expected / 100,
      )
      assert(cell(0, 0) <= 100 * maxDepth)
    }
})

test('boots bog down in drifts while individual snowshoes and skis ride high at the same speed', () => {
  const { s, a, b } = new Trial()
  s.day = 3
  s.weather = 'sun'
  Object.assign(a, ridge)
  const dry = speed(a, s)
  s.lastStormDay = 2
  assert(speed(a, s) < dry * 0.45)
  s.owned.push('walk', 'shoes', 'skis')
  Object.assign(b, ridge)
  a.footwear = { kind: 'shoes', id: ++s.serial }
  const powder = speed(a, s)
  assert(powder > dry)
  assert(speed(b, s) < dry)
  assert(actorRise(s, b) < actorRise(s, a))
  b.footwear = { kind: 'skis', id: ++s.serial }
  close(speed(b, s), powder)
  close(actorRise(s, b), actorRise(s, a))
  assert(support.shoes > support.boots + 0.6)
  delete s.lastStormDay
  close(speed(a, s), powder)
  Object.assign(a, { x: deck.left + 2, z: deck.north + 1 })
  const porch = speed(a, s)
  s.lastStormDay = 2
  close(speed(a, s), porch)
  Object.assign(b, { x: a.x, z: a.z })
  close(speed(b, s), porch)
  assert(porch < powder)
})

test('fresh powder helps a pushed sled accelerate, climb and turn on the same line', () => {
  function route(fresh: boolean) {
    const t = new Trial(1),
      { s } = t
    s.day = 3
    s.weather = 'sun'
    if (fresh) s.lastStormDay = 2
    const v: Sled = {
      x: 13.5,
      z: -44,
      id: ++s.serial,
      yaw: 0,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [],
    }
    s.sleds.push(v)
    t.by('a', v, 0, 1.45)
    assert.equal(board(s, t.a, true), undefined)
    const straight = new Map([['a', { x: 0, z: -1, yaw: 0 }]])
    moveSleds(s, straight)
    const first = -v.vz
    for (let i = 1; i < 20; i++) moveSleds(s, straight)
    const speed = -v.vz
    moveSleds(s, new Map([['a', { x: 1, z: 0, yaw: 0 }]]))
    return { first, speed, rate: v.yaw }
  }
  const dry = route(false),
    fresh = route(true)
  assert(fresh.first > dry.first)
  assert(fresh.speed > 1.2 * dry.speed)
  assert(fresh.rate > dry.rate)
})

test('a cut holds its floor, catches later snow and clears with the track atlas', () => {
  const pack = new PackedSnow()
  pack.value = 0.7
  const press = 0.7 * (1 - support.boots)
  pack.press(1, 1, 0, 1, 0.63, press)
  assert(Math.abs(pack.remaining(1, 0.48) - 0.7 * support.boots) < 0.005)
  close(pack.remaining(0, 0.5), 0.7)
  const left = pack.remaining(1, 0.48)
  pack.press(1, 1, 0, 1, 0.63, 0.18)
  close(pack.remaining(1, 0.48), left)
  pack.value = 1
  close(pack.remaining(1, 0.48), left + 0.3)
  pack.clear()
  close(pack.remaining(1, 0.48), 1)
})

test('a boot stroke clears the shoulders but only opens the next step as the elf takes it', () => {
  const { s, a } = new Trial(1)
  Object.assign(s, { phase: 'working', day: 3, lastStormDay: 2, weather: 'sun' })
  const pack = new PackedSnow()
  const wake = snowWake(new T.Scene(), new T.Scene(), pack)
  for (const face of [0, Math.PI / 2, -0.77, Math.PI]) {
    const paths = new PathHistory()
    const x = Math.sin(face),
      z = -Math.cos(face)
    Object.assign(a, ridge, { face })
    wake.reset()
    pack.value = 1
    const stroke = (d: number) => {
      a.x += x * d
      a.z += z * d
      s.now += 50
      paths.sample(s)
      wake.brush.count = 0
      wake.update(s, [a], s.now, 0.05, paths)
    }
    function check() {
      assert(pack.pressure(a.x, a.z) > 0.86)
      assert(pack.pressure(a.x + z * 0.5, a.z - x * 0.5) > 0.4)
      close(pack.pressure(a.x + x * 0.55, a.z + z * 0.55), 0)
    }
    stroke(0)
    check()
    stroke(0.21)
    stroke(0.24)
    // A predicted position can be a few centimetres ahead at the stop.
    stroke(-0.025)
    check()
    wake.reset()
    pack.value = 1
    wake.update(s, [], s.now, 1 / 60, paths)
    check()
  }
})

test('a pair of horses cuts separate tracks and only stamps again when moving', () => {
  const { s } = new Trial(1)
  s.day = 4
  s.sleds = []
  const left = (s.horse = newHorse(s.now)).motion
  const right = (s.secondHorse = newHorse(s.now)).motion
  Object.assign(left, ridge, { x: ridge.x - 1.25 })
  Object.assign(right, ridge, { x: ridge.x + 1.25 })
  const pack = new PackedSnow()
  pack.value = 1
  const wake = snowWake(new T.Scene(), new T.Scene(), pack)
  const stamp = (ms: number) => {
    wake.brush.count = 0
    wake.update(s, [], s.now + ms, 1 / 60)
    return wake.brush.count
  }
  assert.equal(stamp(0), 2)
  for (const p of [left, right]) assert(Math.abs(pack.remaining(p.x, p.z) - support.horse) < 0.005)
  close(pack.pressure(ridge.x, ridge.z), 0)
  assert.equal(stamp(40), 0)
  right.z += 0.3
  assert.equal(stamp(80), 1)
})

test('a clean atlas reconstructs the whole fallen pose without a spill or a connected seat', () => {
  const { s, a } = new Trial()
  s.phase = 'defeat'
  Object.assign(a, { x: 14.5, z: -50, hp: 0, connected: false })
  assert.equal(s.blood.length, 0)
  const pack = new PackedSnow()
  pack.value = 1
  const scene = new T.Scene()
  const wake = snowWake(scene, new T.Scene(), pack)
  for (const shoes of [false, true]) {
    if (shoes) a.footwear = { kind: 'shoes', id: ++s.serial }
    wake.reset()
    const floor = shoes ? support.shoes : support.boots
    for (const [i, face] of [0, Math.PI / 2, -0.77].entries()) {
      a.face = face
      wake.brush.count = 0
      wake.update(s, [a], s.now + 100 * i, 0.1)
      assert.equal(wake.brush.count, 1)
      const stamp = new T.Matrix4()
      wake.brush.getMatrixAt(0, stamp)
      const m = stamp.elements
      close(m[10], 1 - floor)
      const width = Math.hypot(m[0], m[1])
      const length = Math.hypot(m[4], m[5])
      for (const d of [-0.67, 0, 0.76, 0.91]) {
        const x = a.x + Math.sin(face) * d
        const z = a.z - Math.cos(face) * d
        // Resolve the capsule exactly as the GPU brush does. Include
        // the maximum wall noise even on the outer edge of the hat.
        const q = new T.Vector3(x, z, 0).applyMatrix4(stamp.clone().invert())
        const edge = Math.max(0, Math.abs(q.y) * length - (length - width) / 2)
        assert((2 * Math.hypot(q.x * width, edge)) / width + 0.061 < 0.213)
        assert(Math.abs(pack.remaining(x, z) - floor) < 0.005)
      }
    }
    wake.brush.count = 0
    wake.update(s, [a], s.now + 230, 0.03)
    assert.equal(wake.brush.count, 0)
    assert(!scene.children.some((mesh) => mesh.visible), 'no spray from turning in place')
  }
})

test('the angel opens a hollow under each mitten and closing the arms leaves it packed', () => {
  const { s, a } = new Trial()
  Object.assign(a, { x: 14.5, z: -50, hp: 0, face: 0 })
  a.activity = { kind: 'angel', x: a.x, z: a.z, at: s.now, face: Math.PI / 2 }
  const pack = new PackedSnow()
  pack.value = 1
  const wake = snowWake(new T.Scene(), new T.Scene(), pack)
  const arms = () => [-0.74, 0.74].map((dz) => pack.remaining(a.x + 0.35, a.z + dz))
  wake.update(s, [a], s.now + 200, 1 / 60)
  assert(arms().every((v) => v > 0.45))
  wake.brush.count = 0
  wake.update(s, [a], s.now + 1000, 1 / 60)
  assert.equal(wake.brush.count, 3)
  const open = arms()
  assert(open.every((v) => v < 0.19))
  wake.update(s, [a], s.now + 1910, 1 / 60)
  assert.deepEqual(arms(), open)
})

test('only thick, fresh banks slump after a stride, then stop drawing and clear at dawn', () => {
  const { s, a } = new Trial(1)
  const pack = new PackedSnow()
  const wake = snowWake(new T.Scene(), new T.Scene(), pack)
  const pose = new T.Matrix4()
  const stamp = (at: number) => {
    wake.brush.count = 0
    wake.update(s, [a], s.now + at, 1 / 60)
    return Array.from({ length: wake.brush.count }, (_, i) => {
      wake.brush.getMatrixAt(i, pose)
      return pose.elements[14]
    })
  }
  for (const depth of [0.1, 1]) {
    wake.reset()
    Object.assign(a, ridge)
    pack.value = depth
    assert(stamp(0)[0] > 0)
    a.z -= 0.21
    assert(stamp(70)[0] > 0)
    const base = pack.remaining(a.x, a.z)
    const late = Array.from({ length: 40 }, (_, i) => stamp(85 + i * 15)).flat()
    assert.equal(late.length, depth === 1 ? 2 : 0)
    assert(late.every((v) => v < 0))
    close(pack.remaining(a.x, a.z), base)
    a.z -= 0.3
    stamp(690)
    wake.reset()
    assert(stamp(780).every((v) => v > 0))
    assert.deepEqual(stamp(932), [])
  }
})
