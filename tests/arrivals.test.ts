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

test('Only the camera travels over the snow, and each player stays at their own starting position', () => {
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
      const places: string[] = []
      const footprints = new Map<string, { x: number; z: number }>()
      view.joinLobby(preview)
      for (let frame = 0; frame <= hz * 4; frame++) {
        const dt = frame ? 1 / hz : 0
        const before = camera.position.clone()
        const focus = view.lobbyFocus(me, dt, false)
        view.update(focus, dt, crew, undefined, s)
        const actors = lobbyPortrait(crew, camera.position, places)
        assert.equal(actors[0].i, seat)
        assert.equal(dist(actors[0], me), 0)
        for (const { id, x, z } of actors) {
          if (!frame) footprints.set(id, { x, z })
          else assert.deepEqual({ x, z }, footprints.get(id))
        }
        if (!frame) assert.deepEqual(camera.matrixWorld, start)
        if (frame === 1) assert(before.distanceTo(camera.position) < 0.1)
        assert(before.distanceTo(camera.position) < 18 / hz)
        if (frame === hz / 2 && seat) {
          assert(dist(focus, me) > 0.1)
          assert(dist(focus, preview) > 0.1)
        }
        if (frame >= hz) {
          const face = new Vector3(me.x, elevation(me.x, me.z) + 1.43, me.z).project(camera)
          assert(Math.abs(face.x) < 0.04)
        }
      }
      assert(camera.position.distanceTo(goal.camera.position) < 1e-8)
      assert(Math.abs(diff(view.yaw, me.yaw)) < 1e-8)
      const last = camera.position.clone()
      view.reset(me, true)
      view.update(me, 0, crew, undefined, { ...s, phase: 'working' })
      assert(last.distanceTo(camera.position) < 1e-8)
      assert.equal(dist(view.anchor, me), 0)
      assert.deepEqual(crew, original)
    }
})

test('A join interrupted by departures follows the same camera path at 15, 30, 60 and 120 fps', () => {
  const preview = newElf(0)
  const s = newWorld()
  const crew = spawn.map((_, i) => newElf((i + 3) % spawn.length))
  function sample(hz: number) {
    const view = lens(preview)
    view.update(preview, 1 / hz, [preview], undefined, s)
    view.joinLobby(preview)
    const points: Vector3[] = []
    for (const count of [10, 3, 4, 8, 2, 1]) {
      const team = crew.slice(0, count)
      for (let i = 0; i < hz / 5; i++) {
        const me = view.lobbyFocus(crew[0], 1 / hz, false)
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

test('Admission before the first draw opens at the right seat and carries a drag through Ready', () => {
  const preview = newElf(0),
    me = newElf(3)
  const crew = [me, preview, newElf(1)]
  const s = newWorld()
  const view = lens(preview)
  view.pitch = 0.43
  view.yaw += 0.26
  view.joinLobby(preview)
  const first = view.lobbyFocus(me, 0, false)
  assert.equal(first, me)
  view.update(first, 0, crew, undefined, s)
  assert(Math.abs(dist(view.camera.position, me) - view.reach * Math.cos(view.pitch)) < 1e-8)
  for (let i = 0; i < 60; i++) {
    if (i === 16) view.yaw -= 0.12
    view.update(view.lobbyFocus(me, 1 / 60, false), 1 / 60, crew, undefined, s)
  }
  assert.equal(view.pitch, 0.43)
  assert(Math.abs(diff(view.yaw, me.yaw + 0.14)) < 1e-8)
  const framed = view.camera.matrixWorld.clone()
  view.reset(me, true)
  view.update(me, 0, crew, undefined, { ...s, phase: 'working' })
  assert.deepEqual(view.camera.matrixWorld, framed)
  assert.equal(view.lobbyFocus(me, 0, false), me)
  assert.equal(dist(view.anchor, me), 0)
  view.reset(preview)
  view.update(preview, 0, [preview], undefined, s)
  view.joinLobby(preview)
  assert.notEqual(view.lobbyFocus(me, 0.04, false), me)
  view.reset(me, true)
  assert.equal(view.lobbyFocus(me, 0, false), me)
  assert.equal(view.yaw, me.yaw)
  assert.equal(dist(view.anchor, me), 0)
  const direct = lens(me)
  direct.update(me, 0, crew, undefined, s)
  view.reset(preview)
  view.update(preview, 0, [preview], undefined, s)
  view.joinLobby(preview)
  view.update(view.lobbyFocus(me, 0, true), 0, crew, undefined, s)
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
  const places: string[] = []
  function draw(people: Elf[], dt: number, reduce = false) {
    s.players = Object.fromEntries(people.map((p) => [p.id, p]))
    const cast = s.phase === 'waiting' ? lobbyPortrait(people, { x: 2, z: 23 }, places) : people
    return magic.update(s, cast, dt, reduce)
  }
  return { s, draw, cloud, magic }
}

test('From a guest seat, Red can leave and reappear without moving or hiding the crew', () => {
  const { draw, cloud } = stage()
  const red = newElf(0)
  const others = [newElf(2), newElf(1)]
  const crew = [...others, red]
  const full = draw(crew, 2)
  assert.equal(dist(full[0], others[0]), 0)
  const remaining = full.filter((p) => p.id !== red.id)
  assert.deepEqual(draw(others, 0.02), remaining)
  assert(!cloud.visible)
  assert.deepEqual(draw(crew, 0.02), remaining)
  assert(cloud.visible)
  assert.deepEqual(draw(crew, 0.2), full)
  const newcomer = newElf(0, 'visitor')
  assert.deepEqual(draw([...others, newcomer], 0.04), remaining)
  assert.deepEqual(
    draw([...others, newcomer], 0.2),
    full.map((p) => (p.i === 0 ? { ...p, id: newcomer.id } : p)),
  )
})

test('A room without Red keeps its first elf in place when Red joins later', () => {
  const { draw, cloud } = stage()
  const blue = newElf(1)
  const red = newElf(0)
  assert.deepEqual(draw([blue], 0), [])
  const [first] = draw([blue], 2)
  assert.equal(first.i, blue.i)
  assert.equal(dist(first, blue), 0)
  assert.deepEqual(draw([blue, red], 0.02), [first])
  assert(cloud.visible)
  const [existing, arrival] = draw([blue, red], 0.2)
  assert.deepEqual(existing, first)
  assert.equal(arrival.i, red.i)
  assert(dist(arrival, existing) > 1)
})

test('Only a new or returning companion gets a puff at their portrait, independent of room time', () => {
  const { s, draw, cloud } = stage()
  const host = newElf(0),
    guest = newElf(1)
  const crew = [host, guest]
  draw([host], 2)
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
  const crew = spawn.map((_, i) => newElf((i + 9) % spawn.length))
  const original = structuredClone(crew)
  const sizes = new Set<number>()
  for (let i = 0; i < 115; i++) {
    const actors = draw(crew, 0.02)
    const seats = actors.map((p) => p.i)
    if (!i) assert.deepEqual(seats, [])
    if (seats.length) assert.equal(seats[0], crew[0].i)
    assert.equal(seats.length, new Set(seats).size)
    assert(cloud.geometry.instanceCount <= cloud.geometry.getAttribute('origin').count)
    sizes.add(seats.length)
  }
  assert.deepEqual([...sizes], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert(!cloud.visible)
  assert.deepEqual(crew, original)
  magic.reset()
  assert.deepEqual(
    draw(crew, 0, true).map((p) => p.i),
    [9, 0, 1, 2, 3, 4, 5, 6, 7, 8],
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
