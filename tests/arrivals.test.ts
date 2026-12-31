import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, Vector3, type InstancedBufferGeometry, type Mesh } from 'three'
import { arrivalMagic } from '../src/arrivals.ts'
import { defaultPitch, Follow } from '../src/camera.ts'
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

test('Every viewer sees the same footprints, right through the turn into play', () => {
  const s = newWorld()
  const playing = { ...s, phase: 'working' as const }
  const preview = newElf(0, 'preview')
  const seats = spawn.map((_, i) => newElf(i))
  const common = lens(preview)
  common.update(preview, 0, seats, undefined, s)
  for (const hz of [30, 60, 120])
    for (const me of seats) {
      const crew = [me, ...seats.filter((p) => p !== me)]
      const original = structuredClone(crew)
      const view = lens(preview)
      view.update(preview, 1 / hz, [preview], undefined, s)
      const camera = view.camera
      const start = camera.matrixWorld.clone()
      for (let frame = 0; frame <= hz * 4; frame++) {
        const before = camera.position.clone()
        view.update(me, frame ? 1 / hz : 0, crew, undefined, s)
        const actors = lobbyPortrait(crew, camera.position)
        assert.equal(actors[0].id, me.id)
        for (const actor of actors) assert.equal(dist(actor, seats[actor.i]), 0)
        if (!frame) assert.deepEqual(camera.matrixWorld, start)
        if (frame === 1) assert(before.distanceTo(camera.position) < 0.1)
        assert(before.distanceTo(camera.position) < 18 / hz)
      }
      assert.deepEqual(camera.matrixWorld, common.camera.matrixWorld)
      const goal = lens(me)
      // Let the chase camera settle above the valley's starting snow.
      goal.update(me, 3, crew, undefined, playing)
      view.reset(me, true)
      view.update(me, 0, crew, undefined, playing)
      assert(camera.position.distanceTo(common.camera.position) < 1e-8)
      assert(camera.quaternion.angleTo(common.camera.quaternion) < 1e-6)
      for (let i = 1; i <= hz * 2; i++) {
        const before = camera.position.clone()
        view.update(me, 1 / hz, crew, undefined, playing)
        assert(before.distanceTo(camera.position) < 18 / hz)
        assert(
          camera.position.distanceTo(goal.camera.position) <=
            before.distanceTo(goal.camera.position) + 1e-9,
        )
        const face = new Vector3(me.x, elevation(me.x, me.z) + 1.43, me.z).project(camera)
        assert(Math.abs(face.x) < 0.45)
        if (i === hz / 2) {
          assert(camera.position.distanceTo(common.camera.position) > 0.1)
          assert(camera.position.distanceTo(goal.camera.position) > 0.1)
        }
      }
      assert(camera.position.distanceTo(goal.camera.position) < 1e-8)
      assert(Math.abs(diff(view.yaw, me.yaw)) < 1e-8)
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
    const points: Vector3[] = []
    for (const count of [10, 3, 4, 8, 2, 1]) {
      const team = crew.slice(0, count)
      for (let i = 0; i < hz / 5; i++) {
        view.update(crew[0], 1 / hz, team, undefined, s)
      }
      points.push(view.camera.position.clone())
    }
    return points
  }
  const reference = sample(120)
  for (const hz of [15, 30, 60])
    for (const [i, point] of sample(hz).entries()) assert(point.distanceTo(reference[i]) < 1e-8)
})

test('Ready mid-join keeps the last frame and ignores any lobby look input', () => {
  const preview = newElf(0, 'preview')
  const me = newElf(9)
  const crew = [me, newElf(0), newElf(8)]
  const s = newWorld()
  const view = lens(preview)
  view.pitch = 0.43
  view.yaw += 0.26
  view.update(preview, 0, [preview], undefined, s)
  for (let i = 0; i < 20; i++) {
    if (i === 16) view.yaw -= 0.12
    view.update(me, 1 / 60, crew, undefined, s)
  }
  const start = view.camera.clone()
  view.reset(me, true)
  s.phase = 'working'
  view.update(me, 0, crew, undefined, s)
  assert.equal(view.pitch, defaultPitch)
  assert.equal(view.yaw, me.yaw)
  assert(view.camera.position.distanceTo(start.position) < 1e-8)
  assert(view.camera.quaternion.angleTo(start.quaternion) < 1e-6)
  const direct = lens(me)
  direct.update(me, 3, crew, undefined, s)
  for (let i = 0; i < 90; i++) {
    me.z -= 0.08
    view.update(me, 1 / 60, crew, undefined, s)
    direct.update(me, 1 / 60, crew, undefined, s)
    assert.equal(view.anchor.z, direct.anchor.z)
  }
  assert.deepEqual(view.camera.matrixWorld, direct.camera.matrixWorld)
})

test('A crew already present at first draw opens in the same frame as an instant join', () => {
  const preview = newElf(0, 'preview')
  const me = newElf(3)
  const crew = [me, newElf(0), newElf(1)]
  const s = newWorld()
  const direct = lens(me)
  direct.update(me, 0, crew, undefined, s)
  const view = lens(preview)
  view.update(preview, 0, [preview], undefined, s)
  view.update(me, 0, crew, undefined, s, true)
  assert.deepEqual(view.camera.matrixWorld, direct.camera.matrixWorld)
})

test('A lower-numbered seat can drop, return or change owners without shifting the rest of the line', () => {
  const people = spawn.map((_, i) => newElf(i))
  const eye = { x: 2, z: 23 }
  const draw = (crew: Elf[]) => lobbyPortrait(crew, eye)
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
  assert(x > host.x && Math.abs(x - guest.x) < 0.5)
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
