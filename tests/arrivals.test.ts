import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Vector3, type InstancedBufferGeometry, type Mesh } from 'three'
import { arrivalMagic } from '../src/arrivals.ts'
import { Follow } from '../src/camera.ts'
import { diff, dist } from '../src/game/geometry.ts'
import { newElf, type Elf } from '../src/game/player.ts'
import { elevation } from '../src/game/terrain.ts'
import { newWorld } from '../src/game/world.ts'
import { spawn } from '../src/game/yard.ts'
import { lobbyPortrait } from '../src/lobby.ts'

function lens(me: Elf) {
  const view = new Follow()
  view.reset(me)
  view.resize(1280, 720)
  return view
}

test('Every assigned seat starts at the preview lens and keeps the local face centered through the pan', () => {
  const s = newWorld()
  const preview = newElf(0, 'preview')
  for (const hz of [30, 60, 120])
    for (const [seat] of spawn.entries()) {
      const crew = spawn.map((_, i) => newElf((seat + i) % spawn.length))
      const [me] = crew
      const original = structuredClone(crew)
      const view = lens(preview)
      view.update(preview, 1 / hz, [preview], undefined, s)
      const camera = view.camera
      const start = camera.matrixWorld.clone()
      const goal = lens(me)
      goal.update(me, 1 / hz, crew, undefined, s)
      view.joinLobby(preview)
      for (let frame = 0; frame <= hz * 2.5; frame++) {
        const dt = frame ? 1 / hz : 0
        const before = camera.position.clone()
        const pose = view.lobbySeat(me, dt, false)
        view.update(pose, dt, [pose, ...crew.slice(1)], undefined, s)
        if (!frame) assert.deepEqual(camera.matrixWorld, start)
        if (frame === 1) assert(before.distanceTo(camera.position) < 0.1)
        assert(before.distanceTo(camera.position) < 18 / hz)
        const face = new Vector3(pose.x, elevation(pose.x, pose.z) + 1.43, pose.z).project(camera)
        assert(Math.abs(face.x) < 0.04)
        if (frame === hz / 2 && seat) {
          assert(dist(pose, me) > 0.1)
          assert(dist(pose, preview) > 0.1)
        }
      }
      assert(camera.position.distanceTo(goal.camera.position) < 1e-8)
      assert(Math.abs(diff(view.yaw, me.yaw)) < 1e-8)
      assert.deepEqual(crew, original)
    }
})

test('A join interrupted by departures follows the same camera path at 15, 30, 60 and 120 fps', () => {
  const preview = newElf(0)
  const s = newWorld()
  const crew = spawn.map((_, i) => newElf((i + 3) % spawn.length))
  function sample(hz: number) {
    const view = lens(preview)
    view.joinLobby(preview)
    const points: Vector3[] = []
    for (const count of [6, 3, 4, 5, 2, 1]) {
      const team = crew.slice(0, count)
      for (let i = 0; i < hz / 5; i++) {
        const me = view.lobbySeat(crew[0], 1 / hz, false)
        view.update(me, 1 / hz, team, undefined, s)
      }
      points.push(view.camera.position.clone())
    }
    return points
  }
  const reference = sample(120)
  for (const hz of [15, 30, 60])
    for (const [i, point] of sample(hz).entries()) assert(point.distanceTo(reference[i]) < 1e-8)
})

test('Admission before the first draw still eases out, accepts dragging and cancels cleanly on ready', () => {
  const preview = newElf(0),
    me = newElf(3)
  const crew = [me, preview, newElf(1)]
  const s = newWorld()
  const view = lens(preview)
  view.pitch = 0.43
  view.yaw += 0.26
  view.joinLobby(preview)
  const first = view.lobbySeat(me, 0, false)
  view.update(first, 0, crew, undefined, s)
  assert(Math.abs(dist(view.camera.position, preview) - view.reach * Math.cos(view.pitch)) < 1e-8)
  for (let i = 0; i < 60; i++) {
    if (i === 16) view.yaw -= 0.12
    view.lobbySeat(me, 1 / 60, false)
  }
  assert.equal(view.pitch, 0.43)
  assert(Math.abs(diff(view.yaw, me.yaw + 0.14)) < 1e-8)
  view.joinLobby(preview)
  view.lobbySeat(me, 0.04, false)
  view.reset(me)
  assert.equal(view.lobbySeat(me, 0, false), me)
  const direct = lens(me)
  direct.update(me, 0, crew, undefined, s)
  view.reset(preview)
  view.joinLobby(preview)
  assert.equal(view.lobbySeat(me, 0, true), me)
  view.update(me, 0, crew, undefined, s)
  assert(view.camera.position.distanceTo(direct.camera.position) < 1e-8)
})

test('A lower-numbered seat can drop, return or change owners without shifting the rest of the line', () => {
  const people = spawn.map((_, i) => newElf(i))
  const places: string[] = []
  const eye = { x: 2, z: 23 }
  const draw = (crew: Elf[]) => lobbyPortrait(crew, eye, places)
  const initial = draw(people)
  const remaining = people.filter((p) => p.i !== 1)
  assert.deepEqual(
    draw(remaining),
    initial.filter((p) => p.i !== 1),
  )
  assert.deepEqual(draw([...remaining, people[1]]), initial)
  const replaced = draw([...remaining, newElf(1, 'visitor')])
  assert.deepEqual(
    replaced,
    initial.map((p) => (p.i === 1 ? { ...p, id: 'visitor' } : p)),
  )
})

function stage() {
  const scene = new Scene()
  const magic = arrivalMagic(scene)
  const cloud = scene.children[0] as Mesh<InstancedBufferGeometry>
  const s = newWorld()
  function draw(people: Elf[], dt: number, reduce = false) {
    s.players = Object.fromEntries(people.map((p) => [p.id, p]))
    const cast = s.phase === 'waiting' ? lobbyPortrait(people, { x: 2, z: 23 }) : people
    return magic.update(s, cast, dt, reduce)
  }
  return { s, draw, cloud, magic }
}

test('Only a new or returning companion gets a puff at their portrait, independent of room time', () => {
  const { s, draw, cloud } = stage()
  const host = newElf(0),
    guest = newElf(1)
  const crew = [host, guest]
  draw([host], 0.05)
  assert(!cloud.visible)
  assert.equal(draw(crew, 0.05).length, 1)
  assert(cloud.visible)
  const origin = cloud.geometry.getAttribute('origin')
  const x = origin.getX(0)
  assert(x > host.x && x - guest.x > 3)
  s.now += 600000
  assert.equal(draw(structuredClone(crew), 0.05).length, 1)
  s.now = 0
  assert.equal(draw(crew, 0.06).length, 2)
  assert(cloud.visible)
  for (let i = 0; i < 30; i++) draw(crew, 0.05)
  assert(!cloud.visible)
  draw([host], 0.01)
  assert.equal(draw(crew, 0.02).length, 1)
  assert(cloud.visible)
  draw(crew, 0.2)
  assert.equal(draw([host, newElf(1, 'other')], 0.02).length, 1)
})

test('A full crew appears in sequence with no duplicate costumes, and reduced motion skips the reveal', () => {
  const { draw, cloud, magic } = stage()
  const crew = spawn.map((_, i) => newElf((i + 5) % 6))
  const original = structuredClone(crew)
  const sizes = new Set<number>()
  for (let i = 0; i < 100; i++) {
    const actors = draw(crew, 0.02)
    const seats = actors.map((p) => p.i)
    if (!i) assert.deepEqual(seats, [0])
    if (i > 8) assert.equal(seats[0], 5)
    assert.equal(seats.length, new Set(seats).size)
    assert(cloud.geometry.instanceCount <= cloud.geometry.getAttribute('origin').count)
    sizes.add(seats.length)
  }
  assert.deepEqual([...sizes], [1, 2, 3, 4, 5, 6])
  assert(!cloud.visible)
  assert.deepEqual(crew, original)
  magic.reset()
  assert.deepEqual(
    draw(crew, 0, true).map((p) => p.i),
    [5, 0, 1, 2, 3, 4],
  )
  draw(crew, 0.02)
  assert(!cloud.visible)
})

test('A shift starts without a replay, and a late arrival can walk straight out of the cloud', () => {
  const { s, draw, cloud, magic } = stage()
  const a = newElf(0),
    b = newElf(1),
    c = newElf(2)
  draw([a, b], 0.05)
  assert(cloud.visible)
  magic.reset()
  s.phase = 'working'
  draw([a, b], 0.05)
  assert(!cloud.visible)
  const players = [a, b, c]
  assert.equal(draw(players, 0.01), players)
  assert(cloud.visible)
  const origin = cloud.geometry.getAttribute('origin')
  const x = origin.getX(0)
  c.x += 2
  assert.equal(draw(players, 0.06), players)
  assert(Math.abs(origin.getX(0) - x) < 0.5)
  s.phase = 'tally'
  draw(players, 0.05)
  assert(!cloud.visible)
})
