import assert from 'node:assert/strict'
import test from 'node:test'
import { Prediction } from '../src/client/prediction.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { packMotion, readMotion } from '../src/coop/pose-wire.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { dist } from '../src/game/geometry.ts'
import { seatRiders } from '../src/game/hauling.ts'
import { newHorse, seatHorse, seatOffset } from '../src/game/horse.ts'
import { horseSlots, riderSlot, type HorseSlot } from '../src/game/mounts.ts'
import { Shift } from '../src/game/shift.ts'
import { hitchedSled } from '../src/game/tow.ts'
import type { Sled, World } from '../src/game/world.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

// Set up both teams at the same revision to expose any reliance on a
// checkpoint number alone. Each has a driver, a passenger and a sled rider.
function pair() {
  const { game, s } = new Trial(6)
  s.day = 4
  for (const slot of horseSlots) {
    const first = slot === 'horse'
    const h = (s[slot] = newHorse(s.now, { x: first ? -6 : 6, z: 15, yaw: 0 }))
    h.revision = 4
    h.riders = first ? ['a', 'b'] : ['c', 'd']
    h.name = first ? 'Juniper' : 'Nutmeg'
    h.tamer = h.riders[0]
    h.tamedAt = s.now
    h.motion.mode = 'ride'
    const rider = s.players[first ? 'e' : 'f']
    const sled: Sled = {
      ...h.parked,
      z: h.parked.z + 3.5,
      vx: 0,
      vz: 0,
      id: ++s.serial,
      riders: [rider.id],
      cargo: [{ kind: 'axe', id: ++s.serial }],
      pusher: '',
      hitched: first ? true : 'secondHorse',
    }
    rider.sled = sled.id
    s.sleds.push(sled)
    seatRiders(s, sled)
  }
  seatHorse(s)
  return game
}

function move(s: World, slot: HorseSlot, dz: number, checkpoint = false) {
  const h = s[slot]!
  const sled = hitchedSled(s, slot)!
  h.motion.z += dz
  sled.z += dz
  if (checkpoint) {
    h.parked = { ...h.parked, z: h.motion.z }
    h.revision++
  }
  seatHorse(s, slot)
  seatRiders(s, sled)
}

function packet(game: Shift, stream: MotionStream, id: string) {
  const frame = stream.frame(game, id, beforeStep(game.s))!
  return readMotion(structuredClone(packMotion(frame)))!
}

test('each hitch saves its own checkpoint. A late join or a restart cannot mix them', () => {
  const game = pair()
  const s = game.s
  const doc = createDoc(game, 'a')
  assert(!('motion' in doc.world.secondHorse!))
  const copy = replica(game)
  move(s, 'horse', -2)
  move(s, 'secondHorse', -4)
  copy.sync()
  assert.equal(copy.commits, 0)
  move(s, 'secondHorse', 0, true)
  copy.sync()
  const late = copy.join()
  assert.equal(late.horse!.motion.z, 15)
  assert.equal(hitchedSled(late)!.z, 18.5)
  assert.equal(late.secondHorse!.motion.z, 11)
  assert.equal(hitchedSled(late, 'secondHorse')!.z, 14.5)
  assert.deepEqual(late.secondHorse!.home, s.secondHorse!.home)
  for (const slot of horseSlots) {
    assert.deepEqual(late[slot]!.riders, s[slot]!.riders)
    assert.deepEqual(hitchedSled(late, slot)!.cargo, hitchedSled(s, slot)!.cargo)
  }
  move(s, 'horse', 0, true)
  copy.sync()
  assert.equal(copy.join().horse!.motion.z, 13)
  game.press('a', { key: 'restart', round: s.round, seq: 100, yaw: 0 }, s.now)
  assert.equal(copy.sync().phase, 'waiting')
  assert(!('secondHorse' in copy.join()))
})

test('only one sled per horse can win a concurrent hitch claim', () => {
  const doc = createDoc(pair(), 'a')
  for (const sled of [...doc.world.sleds]) {
    const id = sled.id + 1000
    doc.world.sleds.push({ ...sled, id, riders: [], cargo: [] })
    doc.placed[id] = { x: 0, z: 12, yaw: 0 }
  }
  const reader = new Shift(42, 1)
  new Projection().read(reader, doc, 10000, true)
  assert.deepEqual(
    reader.s.sleds.map((v) => v.hitched),
    [true, 'secondHorse', undefined, undefined],
  )
})

test('old saves have no second mount. Late documents hydrate the matching motion and sled', () => {
  const game = pair()
  const s = game.s
  const legacy = createDoc(game, 'a')
  delete legacy.world.secondHorse
  const guest = new Shift(50, 1)
  guest.coordinator = false
  const projection = new Projection()
  const incoming = new MotionStream()
  const out = new MotionStream()
  projection.read(guest, legacy, s.now, true)
  assert(!('secondHorse' in guest.s))
  assert.equal(guest.s.sleds[1].hitched, undefined)
  assert(guest.s.sleds[0].hitched)
  const checkpoint = createDoc(game, 'a')
  move(s, 'horse', -0.5)
  move(s, 'secondHorse', -1)
  const both = packet(game, out, 'a')
  assert.equal(both.horse!.sled!.id, s.sleds[0].id)
  assert.equal(both.secondHorse!.sled!.id, s.sleds[1].id)
  assert(!both.sleds)
  incoming.receive(guest, both, 'a')
  incoming.hydrate(guest.s, 'a')
  projection.read(guest, checkpoint, s.now)
  incoming.hydrate(guest.s, 'a')
  for (const id of 'abcdef') assert.equal(dist(guest.s.players[id], s.players[id]), 0)
  move(s, 'secondHorse', -1)
  const second = packet(game, out, 'a')
  assert(!second.horse && second.secondHorse)
  incoming.receive(guest, second, 'a')
  assert.equal(guest.s.secondHorse!.motion.z, 13)
  // A stock edit has no authority to reset either moving pair.
  s.stock.wood++
  projection.read(guest, createDoc(game, 'a'), s.now)
  assert.equal(guest.s.horse!.motion.z, 14.5)
  assert.equal(guest.s.secondHorse!.motion.z, 13)
  // Supersede both checkpoints. Both future packets race the same save.
  for (const slot of horseSlots) move(s, slot, 0, true)
  const ready = createDoc(game, 'a')
  for (const slot of horseSlots) move(s, slot, -1)
  incoming.receive(guest, packet(game, out, 'a'), 'a')
  projection.read(guest, ready, s.now)
  incoming.hydrate(guest.s, 'a')
  for (const id of 'abcdef') assert.equal(dist(guest.s.players[id], s.players[id]), 0)
  incoming.receive(guest, { ...both, tick: 99 }, 'a')
  assert.equal(guest.s.secondHorse!.motion.z, 12)
  // A host leaving with another packet in flight cannot move the next host's pair.
  move(s, 'secondHorse', 0, true)
  const elected = createDoc(game, 'c')
  move(s, 'secondHorse', -2)
  incoming.receive(guest, { ...packet(game, out, 'a'), tick: 100 }, 'a')
  projection.read(guest, elected, s.now)
  incoming.hydrate(guest.s, 'c')
  assert.equal(guest.s.secondHorse!.motion.z, 12)
})

test('a delayed steering or aim packet cannot follow a driver onto a different horse', () => {
  const guest = pair()
  guest.coordinator = false
  const host = pair()
  const incoming = new MotionStream()
  function swap() {
    const first = host.s.horse!
    const other = host.s.secondHorse!
    const riders = first.riders
    first.riders = other.riders
    other.riders = riders
    seatHorse(host.s)
  }
  for (const [id, x] of [
    ['a', -1],
    ['c', 1],
  ] as const) {
    Object.assign(guest.pads.get(id)!, { x, z: 0, yaw: x })
    guest.s.players[id].yaw = x
    const frame = packet(guest, new MotionStream(), id)
    assert.equal(frame.reins!.slot, id === 'a' ? undefined : 'secondHorse')
    if (id === 'a') assert.equal(frame.pose!.saddle, guest.s.horse!.revision)
    incoming.receive(host, frame, 'b')
    assert.equal(host.pads.get(id)!.x, x)
    assert.equal(host.s.players[id].yaw, x)
    swap()
    host.pads.get(id)!.x = 0
    host.s.players[id].yaw = 0
    incoming.receive(host, { ...frame, tick: 2 }, 'b')
    assert.equal(host.pads.get(id)!.x, 0)
    assert.equal(host.s.players[id].yaw, 0)
    swap()
  }
})

test('each moving saddle and both of its riders share one rendered transform', () => {
  for (const id of 'abcd') {
    const { s } = pair()
    const view = new Prediction(s.players[id])
    const localSlot = riderSlot(s, id)
    view.reconcile(s.players[id], structuredClone(s))
    view.advance({ x: 0, z: 0, yaw: 0 }, 1 / 30)
    move(s, 'horse', -0.4)
    move(s, 'secondHorse', 0.4)
    const world = structuredClone(s)
    view.reconcile(world.players[id], world)
    const people = view.advance({ x: 0, z: 0, yaw: 0 }, 1 / 60)
    const frame = view.drivingView(world)
    for (const slot of horseSlots) {
      const motion = frame[slot]!.motion
      const dz = (slot === 'horse' ? -0.4 : 0.4) * (slot === localSlot ? 0.5 : 1)
      assert(Math.abs(motion.z - 15 - dz * (1 - Math.exp(-26 / 60))) < 1e-9)
      for (const rider of frame[slot]!.riders) {
        const p = people.find((person) => person.id === rider)!
        assert(Math.abs(dist(p, motion) - Math.abs(seatOffset(p.horse === 'rear'))) < 1e-9)
      }
    }
    assert.deepEqual(world, s)
  }
})
