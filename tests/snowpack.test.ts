import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { Trial } from './simulation.ts'
import { replica } from './replica.ts'
import { maxDepth, driftSize, snowCover, snowDepth, squall, support } from '../src/game/snowpack.ts'
import { tune } from '../src/game/rules.ts'
import { cabin, patches, tree } from '../src/game/yard.ts'
import { bridge, deck, pond, routes } from '../src/game/terrain.ts'
import { speed } from '../src/game/movement.ts'
import { board, moveSleds } from '../src/game/hauling.ts'
import { snowLayer } from '../src/snow-layer.ts'
import { PackedSnow } from '../src/packed-snow.ts'
import { snowWake } from '../src/snow-wake.ts'
import type { Sled } from '../src/game/world.ts'

const ridge = { x: 13.5, z: -50.5 }
const close = (a: number, b: number) => assert(Math.abs(a - b) < 1e-6, a + ' should match ' + b)

test('the squall peaks before the pack finishes accumulating, even with a custom clock', () => {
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
  close(snowCover(s, at(0)), 0)
  assert(squall(s, at(0.44)) > 0.7 && snowCover(s, at(0.44)) < 0.5)
  assert(squall(s, at(0.72)) === 1 && snowCover(s, at(0.72)) < 0.9)
  close(snowCover(s, at(1)), 1)
  s.phase = 'clearing'
  assert.equal(squall(s), 1)
  assert.equal(snowCover(s), 1)
  s.weather = 'snow'
  assert.equal(snowCover(s), 0)
  assert.equal(squall(s), 0)
})

test('a wipeout freezes the storm at the fall for the crew and a fresh reader', () => {
  const t = new Trial(1)
  t.ok('a', 'solo')
  const { s } = t
  s.weather = 'storm'
  s.deadline = s.started + 71000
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
})

test('a storm survives dawn on existing and late seats, settles and tops up without a discontinuity', () => {
  const t = new Trial()
  const r = replica(t.game)
  t.s.weather = 'storm'
  r.sync()
  t.next()
  for (const s of [t.s, r.sync(), r.join()]) {
    assert.equal(s.day, 2)
    assert.equal(s.lastStormDay, 1)
    close(snowCover(s), 1)
  }
  t.s.weather = 'sun'
  for (let i = 3; i <= 6; i++) {
    const prior = snowCover(t.s)
    t.s.day = i
    assert(snowCover(t.s) < prior)
  }
  close(snowCover(t.s), 0)
  t.s.day = 4
  const left = snowCover(t.s)
  t.s.weather = 'storm'
  close(snowCover(t.s, t.s.started), left)
  close(snowCover(t.s, t.s.deadline), 1)
  delete t.s.lastStormDay
  assert.equal(r.sync().lastStormDay, undefined)
})

test('the field peaks at three quarters of a standing elf and spares trails and hard surfaces', () => {
  const d = (p: { x: number; z: number }) => snowDepth(p.x, p.z, 1)
  close(maxDepth, 0.75 * tune.liftHeight)
  close(d({ x: 28.5, z: -54 }), maxDepth)
  assert(d(ridge) >= 1.25)
  for (const p of [
    pond,
    bridge,
    cabin,
    tree,
    { x: deck.right - 0.03, z: deck.north + 0.01 },
    { x: 73, z: -56 },
  ])
    close(d(p), 0)
  for (const p of Object.values(routes).flat()) assert(d(p) < 0.162)
  for (const p of patches)
    if (!p.high && ['stick', 'stone', 'cone'].includes(p.item)) close(d(p), 0)
  close(snowDepth(ridge.x, ridge.z, 0.375), d(ridge) * 0.375)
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
      close(snowDepth((x + 0.75) / scale - 72, (z + 0.4) / scale - 108, 1), expected / 100)
      assert(cell(0, 0) <= 100 * maxDepth)
    }
})

test('boots bog down in the pockets, snowshoes stay fast and the deck keeps its grip', () => {
  const { s, a } = new Trial(1)
  s.day = 3
  s.weather = 'sun'
  Object.assign(a, ridge)
  const dry = speed(a, s)
  s.lastStormDay = 2
  assert(speed(a, s) < dry * 0.45)
  s.owned.push('walk', 'shoes')
  const powder = speed(a, s)
  assert(powder > dry)
  assert(support.shoes > support.boots + 0.6)
  delete s.lastStormDay
  close(speed(a, s), powder)
  Object.assign(a, { x: deck.left + 2, z: deck.north + 1 })
  const porch = speed(a, s)
  s.lastStormDay = 2
  close(speed(a, s), porch)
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
    if (shoes) s.owned.push('shoes')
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
