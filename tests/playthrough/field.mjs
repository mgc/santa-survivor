import { atRest, seatHorse, leaveHorse } from '../../src/game/horse.ts'
import { setHitch } from '../../src/game/tow.ts'
import { seatRiders } from '../../src/game/hauling.ts'
import { pond } from '../../src/game/terrain.ts'
import { wispSites } from '../../src/game/wisps.ts'
import { highIcicles } from '../../src/game/yard.ts'
import { walkUnderIce } from '../../src/game/damage.ts'
import { assert, face, keys, look, shot, sleep, until } from '../driver.mjs'

// The visitor drives through the ordinary keyboard and reins protocol. Place
// the team before measuring to repeat the same run-up with and without a sled.
export async function tow(a, room, sample, load = true) {
  room.change((s, crew) => {
    const h = s.horse
    const [rear, first, second] = crew.filter((p) => p.id !== a.id)
    s.weather = 'sun'
    h.tamedAt = s.now - 5000
    h.name = 'Blaze'
    h.parked = { x: -6.5, z: 17, yaw: 0 }
    h.revision++
    h.motion = { ...atRest(h.parked, s.now), mode: 'ride', until: 0 }
    h.riders = [a.id, rear.id]
    seatHorse(s)
    if (!load) return
    const v = {
      id: ++s.serial,
      x: -6.5,
      z: 20.75,
      vx: 0,
      vz: 0,
      yaw: 0,
      riders: [first.id, second.id],
      pusher: '',
      cargo: [{ id: ++s.serial, kind: 'bundle', items: ['wood', 'wood', 'wood', 'wood'] }],
    }
    first.sled = second.sled = v.id
    s.sleds.push(v)
    setHitch(s, rear, v, true)
    seatRiders(s, v)
  })
  await until(() => a.p.horse === 'front' && Math.abs(a.p.x + 6.5) < 0.1)
  await look(a, 0)
  await sleep(1150)
  if (process.env.STILLS === '1') await shot(a, load ? 'hitch' : 'ride')
  await sample(load ? 'tow' : 'horse', async () => {
    await keys(a, 'w')
    await until(
      () => a.p.z < -32,
      8500,
      () => JSON.stringify(room.s.horse),
    )
    await keys(a, 'wd')
    await until(
      () => a.p.z < -41,
      3000,
      () => JSON.stringify(room.s.horse),
    )
    await keys(a)
  })
  const { horse, sleds } = room.s
  assert.equal(horse.riders[0], a.id)
  assert.equal(horse.riders.length, 2)
  assert(horse.motion.yaw > 0.4)
  if (load) {
    assert(sleds[0].hitched)
    assert.equal(sleds[0].riders.length, 2)
  }
}

// The local worker owns the visitor's position. A staged dismount
// synchronizes the landing through the existing attachment protocol.
async function dismount(a, room, x, z) {
  room.change((s) => {
    const h = s.horse
    h.tamedAt ??= s.now - 5000
    const parked = h.parked
    h.parked = { x: x - 1.32, z, yaw: 0 }
    h.motion = atRest(h.parked, s.now)
    h.riders = [a.id]
    seatHorse(s)
    leaveHorse(s, s.players[a.id])
    // Keep the horse beside its actual sled after the staged landing.
    h.parked = parked
    h.revision++
    h.motion = atRest(h.parked, s.now)
    s.weather = 'sun'
  })
  await until(
    () => Math.hypot(a.p.x - x, a.p.z - z) < 0.2 && !a.p.horse,
    6000,
    () => JSON.stringify(a.p),
  )
  await sleep(650)
}

// Keep the actual shift clock, camera, movement and ten-site dusk roll.
// Clear wolves so knockback cannot change the two matched camera paths.
export async function fen(a, room, sample) {
  await dismount(a, room, pond.x, pond.z + 7.9)
  await look(a, 0, 57)
  room.advance(room.s.deadline - room.s.now - room.s.shiftDuskMs + 750)
  await until(() => room.s.dusk)
  assert(wispSites.every((p) => room.s.patches[p.id] === 1))
  room.change((s) => (s.enemies = []))
  await sleep(1600)
  const strafe = async () => {
    for (let i = 0; i < 6; i++) {
      await keys(a, 'a')
      await sleep(285)
      await keys(a, 'd')
      await sleep(570)
      await keys(a, 'a')
      await sleep(285)
    }
    await keys(a)
  }
  async function pass(on) {
    const name = on ? 'fen10' : 'fen0'
    room.change((s) => {
      for (const p of wispSites) s.patches[p.id] = Number(on)
    })
    await sleep(600)
    if (process.env.STILLS === '1') await shot(a, name)
    await sample(name, strafe)
  }
  const onFirst = process.env.EMPTY_FIRST !== '1'
  await pass(onFirst)
  await pass(!onFirst)
}

// Shoot down two pieces, then have a second player walk under the ledge.
// Select the collapse outcome so every run measures the same impact.
export async function ice(a, room, sample) {
  const q = highIcicles.find((q) => q.id === 'ice3')
  await dismount(a, room, q.x + 5, q.z)
  await face(a, q, -55)
  room.change((s) => {
    s.players[a.id].hand = { id: ++s.serial, kind: 'shotgun' }
  })
  await until(() => a.p.hand?.kind === 'shotgun')
  if (process.env.STILLS === '1') await shot(a, 'ledge')
  const { width, height } = a.page.viewportSize()
  assert.equal(room.s.patches[q.id], 12)
  await sample('ledge', () => sleep(3000))
  await sample('harvest', async () => {
    for (const remaining of [11, 10]) {
      await a.page.mouse.click(width / 2, height / 2)
      await until(() => room.s.patches[q.id] === remaining, 3000, 'Missed the ice')
      await sleep(1750)
    }
  })
  await sample('collapse', async () => {
    room.nextStep((s, [walker]) => {
      room.pose(0, q.x, q.z)
      walkUnderIce(s, [walker], () => 0)
    })
    await until(() => !room.crew[0].hp, 3000, 'Missed the collapse')
    await sleep(2500)
  })
  const pieces = room.s.dropped.filter((d) => d.source === q.id)
  assert.equal(pieces.length, 12)
  assert.equal(new Set(pieces.map((d) => d.item.id)).size, 12)
  if (process.env.STILLS === '1') await shot(a, 'ground')
  await sample('ground', () => sleep(3000))
}
