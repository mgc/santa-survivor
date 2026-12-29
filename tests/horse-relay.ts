// Four independent peers race to tame and board the same horse. All
// keys are sent twice by Player.send, as in the other relay tests.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { fixtures, type Player } from './fixture.ts'
import { atRest, newHorse, seatOffset } from '../src/game/horse.ts'
import { diff, dist, forward } from '../src/game/geometry.ts'

const room = await fixtures()
const crew: Player[] = []
async function until(ok: (p: Player) => boolean) {
  const end = Date.now() + 6000
  while (!crew.every(ok)) {
    if (Date.now() > end) {
      for (const p of crew) console.error(p.p.i, p.p.horse, p.p.hand, p.blocked, p.s.horse)
      throw Error('Horse relay timeout · ' + ok)
    }
    await delay(17)
  }
}
function steer(p: Player, yaw: number, moving: boolean) {
  const v = moving ? forward(yaw) : { x: 0, z: 0 }
  p.peer.command({ type: 'input', data: { round: p.s.round, seq: ++p.seq, yaw, ...v } })
}
async function disconnect(p: Player) {
  crew.splice(crew.indexOf(p), 1)
  await room.disconnect(p.id)
}

try {
  for (let i = 0; i < 4; i++) crew.push(await room.join())
  await until((p) => Object.keys(p.s.players).length === 4)
  for (const p of crew) p.send('ready')
  await until((p) => p.s.phase === 'working')
  const host = crew.find((p) => p.peer.game.coordinator)!
  const [driver, a, b] = crew.filter((p) => p !== host)
  const start = { x: 0, z: 24, yaw: 0 }
  room.change((s, elves) => {
    s.day = 3
    s.enemies = []
    const h = (s.horse = newHorse(s.now))
    h.parked = start
    h.motion = atRest(start, s.now)
    for (const e of elves) {
      e.hand = {
        kind: 'bundle',
        id: ++s.serial,
        items:
          e.id === driver.id || e.id === a.id
            ? ['wood', 'berry', 'ice']
            : ['wood', 'wood', 'wood', 'wood'],
      }
    }
  })
  for (const p of crew) {
    const yaw = diff((p.p.i * Math.PI) / 2 + 0.32, 0)
    const f = forward(yaw)
    room.pose(p.p.i, start.x - 1.71 * f.x, start.z - 1.71 * f.z, yaw)
  }
  await until(
    (p) =>
      !!p.s.horse &&
      crew.every((q) => !!p.s.players[q.id].hand && dist(p.s.players[q.id], start) < 1.9),
  )
  driver.send('e')
  a.send('e')
  await until((p) => p.s.horse!.tamedAt !== null && !Object.keys(p.s.horse!.requests).length)
  for (const p of crew) {
    const berries = Object.values(p.s.players).reduce(
      (n, q) => n + Number(q.hand?.kind === 'bundle' && q.hand.items.includes('berry')),
      0,
    )
    assert.equal(berries, 1)
    assert.deepEqual(p.s.horse!.riders, [])
  }
  console.log('✓ Simultaneous offers spend exactly one berry across four peers.')
  const tamer = crew.find((p) => p.id === host.s.horse!.tamer)!
  tamer.send('nameHorse', { choice: "Ivy's Mount" })
  await until((p) => p.s.horse!.name === "Ivy's Mount")
  driver.send('e')
  await until((p) => p.s.players[driver.id].horse === 'front')
  a.send('e')
  b.send('e')
  await until((p) => p.s.horse!.riders.length === 2 && !Object.keys(p.s.horse!.requests).length)
  const passenger = a.p.horse === 'rear' ? a : b
  const spare = passenger === a ? b : a
  const load = structuredClone(passenger.p.hand)
  for (const p of crew) {
    assert.deepEqual(p.s.horse!.riders, [driver.id, passenger.id])
    assert.equal(p.s.players[spare.id].horse, null)
  }
  console.log('✓ Two guests race for the rear seat. The first rider retains the reins.')
  const walk = setInterval(() => steer(passenger, 1.3, true), 40)
  try {
    await delay(265)
    assert.ok(dist(start, room.s.horse!.motion) < 0.05)
    const go = setInterval(() => steer(driver, 0, true), 40)
    try {
      driver.send('jump')
      await until((p) => p.s.horse!.motion.vz < -4.3)
      room.change((s) => s.stock.wood++)
      await until((p) => p.s.horse!.motion.z < 21)
    } finally {
      clearInterval(go)
      steer(driver, 0, false)
    }
  } finally {
    clearInterval(walk)
    steer(passenger, 1.3, false)
  }
  await until((p) => Math.abs(p.s.horse!.motion.vz) < 0.01)
  const stopped = { ...room.s.horse!.motion }
  assert.ok(Math.abs(stopped.x) < 0.015)
  for (const p of crew) {
    const h = p.s.horse!
    assert.ok(dist(h.motion, stopped) < 0.03)
    for (const [i, id] of h.riders.entries()) {
      assert.ok(Math.abs(dist(p.s.players[id], h.motion) - Math.abs(seatOffset(i === 1))) < 0.01)
    }
  }
  console.log('✓ The guest driver steers through an unrelated stock edit and passenger input.')
  const cargo = structuredClone(spare.p.hand!)
  room.change((s) => {
    s.players[spare.id].hand = null
    s.sleds.push({
      id: ++s.serial,
      x: stopped.x,
      z: stopped.z + 5.4,
      yaw: 0,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [cargo],
    })
  })
  room.pose(spare.p.i, stopped.x, stopped.z + 6.85, 0)
  await until((p) => !p.s.players[spare.id].hand && !!p.s.sleds.length)
  spare.send('push')
  await until((p) => p.s.sleds[0].pusher === spare.id)
  const push = setInterval(() => steer(spare, 0, true), 40)
  try {
    await until((p) => dist(p.s.sleds[0], stopped) < 3.25)
  } finally {
    clearInterval(push)
    steer(spare, 0, false)
  }
  spare.send('e')
  await until((p) => !!p.s.sleds[0].hitched && !p.s.players[spare.id].pushing)
  const gap = { x: stopped.x, z: stopped.z + 1.6 }
  room.pose(spare.p.i, gap.x + 1.3, gap.z, gap)
  spare.send('e')
  await until((p) => !p.s.sleds[0].hitched)
  spare.send('e')
  await until((p) => !!p.s.sleds[0].hitched)
  console.log('✓ A guest pushes into place, hitches from the handles and reties the ropes on foot.')
  room.pose(spare.p.i, stopped.x + 1.48, stopped.z + 3.2, -Math.PI / 2)
  spare.send('ride')
  await until((p) => p.s.sleds[0].riders[0] === spare.id)
  const parked = { ...room.s.sleds[0] }
  await disconnect(host)
  await until((p) => p.s.players[host.id]?.connected !== true)
  for (const p of crew) {
    assert.ok(dist(stopped, p.s.horse!.motion) < 0.04)
    assert.ok(p.s.sleds[0].hitched && dist(parked, p.s.sleds[0]) < 0.04)
    assert.deepEqual(p.s.horse!.riders, [driver.id, passenger.id])
  }
  await disconnect(driver)
  await until((p) => p.s.players[passenger.id].horse === 'front' && p.s.horse!.riders.length === 1)
  const run = setInterval(() => steer(passenger, 0, true), 40)
  try {
    await until((p) => p.s.horse!.motion.z < stopped.z - 2 && p.s.sleds[0].z < parked.z - 1)
  } finally {
    clearInterval(run)
    steer(passenger, 0, false)
  }
  passenger.send('e')
  await until(
    (p) => !p.s.horse!.riders.length && p.s.players[passenger.id].knock?.cause === 'dismount',
  )
  for (const p of crew) {
    assert.deepEqual(p.s.players[passenger.id].hand, load)
    assert.ok(dist(p.s.players[passenger.id], p.s.horse!.motion) > 1)
    const v = p.s.sleds[0]
    assert(v.hitched && dist(v, p.s.horse!.motion) < 4.51)
    assert.deepEqual(v.cargo, [cargo])
    assert.deepEqual(v.riders, [spare.id])
    assert.ok(dist(p.s.players[spare.id], v) < 0.7)
  }
  console.log('✓ Coordinator and driver departures preserve both vehicles, passengers and cargo.')
} finally {
  await room.close()
}
