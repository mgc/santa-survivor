import assert from 'node:assert/strict'
import test from 'node:test'
import { Follow } from '../src/camera.ts'
import { atRest, newHorse, seatHorse } from '../src/game/horse.ts'
import { horseSlots, riderSlot, unnamedHorse } from '../src/game/mounts.ts'
import { newElf, type Elf } from '../src/game/player.ts'
import { newWorld, type World } from '../src/game/world.ts'

function team() {
  const s = newWorld()
  s.phase = 'working'
  for (const [i, slot] of horseSlots.entries()) {
    const spot = { x: i ? 6 : -6, z: 14, yaw: 0 }
    const h = (s[slot] = newHorse(s.now))
    h.motion = atRest(spot, s.now)
    h.tamedAt = s.now
    for (const seat of [0, 1]) {
      const p = newElf(i * 2 + seat)
      s.players[p.id] = p
      h.riders.push(p.id)
    }
    h.tamer = h.riders[0]
    s.sleds.push({
      ...spot,
      z: spot.z + 4,
      id: ++s.serial,
      hitched: i ? 'secondHorse' : true,
      cargo: [],
      pusher: '',
      riders: [],
      vx: 0,
      vz: 0,
    })
  }
  seatHorse(s)
  return s
}

function focus(s: World, elf: Elf) {
  const view = new Follow()
  view.resize(1280, 720)
  view.reset(elf)
  const crew = Object.values(s.players)
  for (let i = 0; i < 90; i++) view.update(elf, 1 / 60, crew, undefined, s)
  return view.anchor
}

test('both seats frame their own horse and sled, including after the other team unhitches', () => {
  const s = team()
  for (const slot of horseSlots) {
    const h = s[slot]!
    for (const id of h.riders) {
      const p = s.players[id]
      const at = focus(s, p)
      assert.equal(riderSlot(s, id), slot)
      assert(Math.abs(at.x - h.motion.x) < 0.01)
      assert(at.z > h.motion.z + 1 && at.z < h.motion.z + 3)
    }
  }
  delete s.sleds[1].hitched
  const first = s.players[s.horse!.riders[0]]
  const second = s.players[s.secondHorse!.riders[0]]
  assert(focus(s, first).z > s.horse!.motion.z + 1)
  assert(Math.abs(focus(s, second).z - s.secondHorse!.motion.z) < 0.01)
})

test('a bow on the second horse aims from the saddle even while towing', () => {
  const s = team()
  const h = s.secondHorse!
  const archer = s.players[h.riders[1]]
  archer.hand = { kind: 'bow', id: ++s.serial }
  const at = focus(s, archer)
  assert(Math.hypot(at.x - h.motion.x, at.z - h.motion.z) < 0.01)
})

test('only each tamer sees the outstanding name, even if one player tames both horses', () => {
  const s = team()
  const [first, passenger] = s.horse!.riders
  const second = s.secondHorse!.riders[0]
  assert.equal(unnamedHorse(s, first), 'horse')
  assert.equal(unnamedHorse(s, second), 'secondHorse')
  assert.equal(unnamedHorse(s, passenger), undefined)
  s.secondHorse!.tamer = first
  assert.equal(unnamedHorse(s, first), 'horse')
  s.horse!.name = 'Bracken'
  assert.equal(unnamedHorse(s, first), 'secondHorse')
  s.secondHorse!.name = 'Hazel'
  assert.equal(unnamedHorse(s, first), undefined)
})
