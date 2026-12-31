import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { offset } from '../src/game/cannon-body.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { atRest, newHorse, requestHorse, seatHorse, settleHorse } from '../src/game/horse.ts'
import { onIce } from '../src/game/ice.ts'
import { horsePress, target } from '../src/game/interaction.ts'
import { horseSlots, riderSlot } from '../src/game/mounts.ts'
import { free } from '../src/game/movement.ts'
import { secondPasture } from '../src/game/pasture.ts'
import { Shift } from '../src/game/shift.ts'
import { holly, trailDistance } from '../src/game/terrain.ts'
import { hitchedSled } from '../src/game/tow.ts'
import type { Sled } from '../src/game/world.ts'
import { selectValley } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

afterEach(() => selectValley())

function campaign(seed?: number) {
  const t = new Trial(4)
  t.game = new Shift(72566, seed)
  for (const id of t.ids) t.game.join(id, 1_000_000)
  t.unanimous()
  return t
}

test('an optional second pasture opens on the fourth morning, alongside the original day-three horse', () => {
  for (const seed of [undefined, 0, 2]) {
    const t = campaign(seed)
    assert.equal(t.s.horse, null)
    assert.equal(t.s.secondHorse, undefined)
    t.next()
    assert.equal(t.s.horse, null)
    t.next()
    assert.equal(t.s.day, 3)
    const original = t.game.s.horse
    assert(original && dist(holly, original.motion) === 0)
    assert(!t.s.secondHorse)
    t.next()
    const { s } = t
    assert.equal(s.day, 4)
    assert.equal(!!s.secondHorse, seed === 2)
    if (!s.secondHorse) continue
    const q = { ...s.secondHorse.parked }
    assert(dist(q, holly) > 30)
    s.secondHorse.motion.x += 6
    t.next()
    assert.equal(s.day, 5)
    assert.deepEqual(s.secondHorse.parked, q)
    assert.equal(dist(s.secondHorse.motion, q), 0)
  }
})

test('the pasture has dry grazing room and a valid approach for a berry on varied seeds', () => {
  let found = 0
  // Include competing cannon handles and a powder barrel at a mine.
  for (const seed of [...Array.from({ length: 48 }, (_, i) => i), 697, 723, 7364]) {
    const t = campaign(seed)
    const { s } = t
    s.horse = newHorse(s.now)
    s.day = 4
    const spot = secondPasture(s)
    if (!spot) continue
    found++
    assert(dist(spot, holly) >= 34)
    assert(free(spot, 2.2, s))
    assert(trailDistance(spot.x, spot.z) > 3.5)
    assert(!onIce(spot.x, spot.z))
    s.secondHorse = newHorse(s.now, spot)
    for (const side of [-1.45, 1.45]) {
      const foot = offset(spot, side, 0)
      assert(free(foot, 0.48, s) && !onIce(foot.x, foot.z))
      Object.assign(t.a, foot, { yaw: bearing(foot, spot) })
      assert.equal(target(t.a, s)?.horseSlot, 'secondHorse')
    }
    t.a.hand = { kind: 'bundle', id: ++s.serial, items: ['berry'] }
    t.ok('a', 'e')
    assert.equal(s.horse.tamer, null)
    assert.equal(s.secondHorse.tamer, 'a')
    t.ok('a', 'nameHorse', { choice: 'Midnight' })
    assert.equal(s.secondHorse.name, 'Midnight')
    t.ok('a', 'e')
    assert.equal(riderSlot(s, 'a'), 'secondHorse')
    assert.deepEqual(s.secondHorse.riders, ['a'])
  }
  assert(found > 8 && found < 30)
})

test('two horse teams keep independent reins, passengers and towed sleds through a driver change', () => {
  const t = campaign(2)
  for (let i = 1; i < 4; i++) t.next()
  const s = t.s
  for (const [i, slot] of horseSlots.entries()) {
    const h = s[slot]!
    const driver = t.ids[i]
    const spot = { x: i ? 4 : -4, z: 18, yaw: 0 }
    h.parked = spot
    h.motion = atRest(spot, s.now)
    h.tamer = driver
    h.tamedAt = s.now
    const sled: Sled = {
      id: ++s.serial,
      x: spot.x,
      z: spot.z + 3.4,
      yaw: 0,
      pusher: '',
      riders: [],
      cargo: [],
      vx: 0,
      vz: 0,
    }
    s.sleds.push(sled)
    const p = t.by(driver, spot, 1.05, 1.7)
    const intent = horsePress(s, driver, p.yaw)
    assert.equal(intent?.horseUse, 'hitch')
    t.ok(driver, 'e', intent)
    assert.equal(hitchedSled(s, slot), sled)
    t.by(driver, spot, 1.4, 0)
    t.ok(driver, 'e', horsePress(s, driver, p.yaw))
    t.by(t.ids[i + 2], spot, -1.4, 0)
    t.ok(t.ids[i + 2], 'e')
    assert.deepEqual(h.riders, [driver, t.ids[i + 2]])
  }
  for (let i = 0; i < 32; i++) {
    for (const id of ['a', 'b'])
      t.game.input(
        id,
        { round: s.round, seq: ++t.sequence, x: 0, z: id === 'a' ? -1 : -0.22, yaw: 0 },
        s.now,
      )
    t.step()
  }
  assert(s.horse!.motion.z < s.secondHorse!.motion.z)
  assert(s.secondHorse!.motion.z < 18)
  assert(hitchedSled(s, 'horse')!.z < 21.4)
  assert(hitchedSled(s, 'secondHorse')!.z < 21.4)
  t.ok('b', 'e', horsePress(s, 'b', t.b.yaw))
  assert.deepEqual(s.horse!.riders, ['a', 'c'])
  assert.deepEqual(s.secondHorse!.riders, ['d'])
  assert.equal(s.players.d.horse, 'front')
  assert.equal(riderSlot(s, 'd'), 'secondHorse')
  t.next()
  for (const slot of horseSlots) {
    assert.deepEqual(s[slot]!.riders, [])
    assert(hitchedSled(s, slot))
  }
})

test('a delayed press cannot spend a berry on another horse', () => {
  const t = campaign(2)
  const s = t.s
  s.horse = newHorse(s.now)
  s.secondHorse = newHorse(s.now, { x: 0, z: 14, yaw: 0 })
  t.a.hand = { kind: 'bundle', id: ++s.serial, items: ['berry'] }
  t.by('a', s.secondHorse.motion)
  const intent = horsePress(s, 'a', t.a.yaw)
  assert.equal(intent?.horseSlot, 'secondHorse')
  requestHorse(s, t.a, 'tame', false, undefined, intent?.horseSlot)
  t.by('a', s.horse.motion)
  seatHorse(s)
  settleHorse(s)
  t.ok('a', 'e', intent)
  assert.equal(s.horse.tamedAt, null)
  assert.equal(s.secondHorse.tamedAt, null)
  assert.deepEqual(t.a.hand.items, ['berry'])
})
