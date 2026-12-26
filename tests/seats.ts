// The test server supplies the held parcel and belt and advances the shift
// clock across collection. Colyseus runs the actual 60 second reservation.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdir, writeFile } from 'node:fs/promises'
import { Client } from '@colyseus/sdk'
import { mill } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import { Driver } from './peer.ts'

process.env.PORT = process.env.TEST_PORT ?? '4194'
const { fixtures, Laboratory } = await import('./fixture.ts')
const { url } = await import('../src/endpoint.ts')
const game = await fixtures()
const client = new Client(url)
const folder = process.env.EVIDENCE_DIR ?? 'evidence/full'
const members: Driver[] = []
async function agree(ok: (q: Driver) => boolean, ms = 5000) {
  const limit = performance.now() + ms
  while (!members.every((q) => q.s && ok(q))) {
    assert(performance.now() < limit, 'No agreement on ' + ok)
    await delay(30)
  }
}

try {
  const red = new Driver(await client.create('workshop'))
  members.push(red)
  const id = red.room.roomId
  for (let i = 1; i < 6; ++i) members.push(new Driver(await client.joinById(id)))
  const room = Laboratory.current
  await agree((q) => Object.keys(q.s.players).length === 6)
  for (const q of members) q.send('ready')
  await agree((q) => q.s.phase === 'working')
  const teal = members[5]
  const seat = teal.room.sessionId
  const lost = teal.room.reconnectionToken
  room.pose(5, 3, 7)
  room.pose(0, mill.x, mill.z + 1.8, mill)
  const parcel = { kind: 'car', wrap: 'ribbon', id: ++room.s.serial } as const
  const belt = { kind: 'cane', id: ++room.s.serial } as const
  room.change((s, crew) => {
    s.stock.wood = 2
    crew[5].hand = parcel
    crew[5].pack[0] = belt
  })
  red.send('queue', { choice: 'car', qty: 1, yaw: 0 })
  await agree((q) => !!q.s.mill.running && q.s.players[seat].hand?.id === parcel.id)
  const job = red.s.mill.running!.id
  members.pop()
  const started = performance.now()
  await teal.room.leave(false)
  await agree(
    (q) => q.s.players[seat]?.connected === false && q.s.dropped[0]?.item.id === parcel.id,
  )
  assert.deepEqual(red.s.players[seat].pack[0], belt)
  assert.equal(red.s.players[seat].hand, null)
  await assert.rejects(client.joinById(id), /full|locked/i)
  console.log('Six occupied seats. The visible load dropped, the belt stayed and the reserve held.')
  // Close this day early by changing only the deadline. A large time jump
  // would immediately complete the paid job we want to take through dawn.
  room.change((s) => {
    s.deadline = s.now + 100
  })
  await agree((q) => q.s.phase === 'tally')
  room.advance(tune.tally)
  await agree((q) => q.s.phase === 'snowflake')
  assert.equal(red.s.mill.running!.id, job)
  red.send('buy', { choice: 'barricade', price: 1 })
  await agree((q) => !!q.s.chosen.barricade)
  for (const q of members) q.send('ready')
  await agree((q) => q.s.day === 2 && q.s.phase === 'working' && q.s.owned.includes('barricade'))
  const deadline = red.s.deadline
  assert.equal(red.s.mill.running!.id, job)
  assert.equal(red.s.orders[0].done, 0)
  assert.equal(red.s.score, 1)
  console.log('Five votes started the next day with the same paid job and carried debt.')
  await agree((q) => q.s.mill.output[0]?.id === job, 20000)
  assert.equal(red.s.players[seat].connected, false)
  assert.equal(red.s.dropped.length, 1)
  await agree((q) => !q.s.players[seat] && q.s.dropped.length === 2, 65000)
  const duration = Math.round(performance.now() - started)
  assert(duration >= 59000 && duration < 68000, 'Reservation duration ' + duration)
  assert.deepEqual(
    red.s.dropped.map((d) => d.item),
    [parcel, belt],
  )
  await assert.rejects(client.reconnect(lost))
  const replacement = new Driver(await client.joinById(id))
  members.push(replacement)
  await agree(
    (q) => Object.keys(q.s.players).length === 6 && !!q.s.players[replacement.room.sessionId],
  )
  assert.notEqual(replacement.room.sessionId, seat)
  assert.equal(replacement.p.i, 5)
  assert(replacement.p.pack.every((item) => !item))
  await delay(tune.flight + 50)
  for (const peer of [replacement, red]) {
    const d = peer.s.dropped[0]
    room.pose(peer.p.i, d.x, d.z + 1.1, d)
    peer.send('e', { yaw: 0 })
    await agree((q) => !!q.s.players[peer.room.sessionId].hand)
  }
  await agree((q) => q.s.dropped.length === 0 && q.s.deadline === deadline)
  const recovered = [red.p.hand, replacement.p.hand].map((item) => item!.id).sort()
  assert.deepEqual(recovered, [belt.id, parcel.id].sort())
  assert.equal(red.s.made, 1)
  assert.deepEqual(red.s.orders, replacement.s.orders)
  assert.equal(red.s.mill.output.length, 1)
  // A shared connection may go away for the entire group. Keep all six
  // seats reserved, let more than one full-snapshot period pass without
  // any clients and require a complete state on each concurrent rejoin.
  const previous = members.splice(0)
  const reconnect = previous.map((q) => q.room.reconnectionToken)
  const oldIds = previous.map((q) => q.room.sessionId)
  const before = red.s
  await Promise.all(previous.map((q) => q.room.leave(false)))
  const limit = performance.now() + 3000
  while (room.crew.some((p) => p.connected)) {
    assert(performance.now() < limit, 'All six sockets must disconnect')
    await delay(24)
  }
  assert.equal(room.crew.length, 6)
  const emptyAt = room.s.now
  await delay(4300)
  await assert.rejects(client.joinById(id), /full|locked/i)
  const offlineMs = room.s.now - emptyAt
  assert(offlineMs >= 4000)
  const restored = await Promise.all(
    reconnect.map(async (token) => new Driver(await client.reconnect(token))),
  )
  members.push(...restored)
  await agree((q) => Object.values(q.s.players).filter((p) => p.connected).length === 6)
  assert.deepEqual(
    members.map((q) => q.room.sessionId),
    oldIds,
  )
  for (const [i, q] of members.entries()) {
    assert(q.room.reconnectionToken !== reconnect[i])
    assert(q.s.now > emptyAt + 4000)
    assert.equal(q.s.deadline, deadline)
    assert.equal(q.s.round, before.round)
    assert.equal(q.s.score, before.score)
    assert.equal(q.s.bank, before.bank)
    assert.deepEqual(q.s.orders, before.orders)
    assert.deepEqual(q.s.mill, before.mill)
    assert.deepEqual(q.s.owned, before.owned)
    assert.equal(q.p.hand, null)
    assert.deepEqual(q.s.dropped.map((d) => d.item.id).sort(), recovered)
  }
  console.log('All six reservations, jobs and drops survived the outage.')
  const result = {
    outage: {
      offlineMs,
      rejoined: restored.length,
      tokenRotation: true,
      unchangedDeadline: true,
      droppedAgain: recovered,
    },
    fixture:
      'Isolated held items and accelerated first bell. Six real SDK connections and unmodified reservation timer.',
    reservationMs: duration,
    duringReservation: 'full',
    previousToken: 'expired',
    readyAtDawn: 5,
    paidJob: job,
    made: red.s.made,
    dropped: [parcel, belt],
    recovered,
    crew: members.length,
    replacement: replacement.p.name,
    sameDeadline: true,
  }
  await mkdir(folder, { recursive: true })
  await writeFile(folder + '/seats.json', JSON.stringify(result, null, 2) + '\n')
  console.log(
    'Recovered both original tags after',
    duration,
    'ms. Replacement joined as',
    replacement.p.name,
  )
} finally {
  await Promise.all(members.map((q) => q.room.leave()))
  await game.gracefullyShutdown(false)
}
