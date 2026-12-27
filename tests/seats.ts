// Six live Automerge replicas. Only the scenario and first bell use a fixture.
// Absence, the 60-second hold and re-admission run on the real clock.
import { fixtures, type Player } from './fixture.ts'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { mkdir, writeFile } from 'node:fs/promises'
import { mill } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'

const room = await fixtures()
const folder = process.env.EVIDENCE_DIR ?? '.work/seats'
const members: Player[] = []
async function agree(ok: (q: Player) => boolean, ms = 9000) {
  const limit = performance.now() + ms
  while (!members.every((q) => q.s && ok(q))) {
    assert(performance.now() < limit, 'No agreement on ' + ok)
    await delay(30)
  }
}

try {
  for (let i = 0; i < 6; ++i) members.push(await room.join())
  const [red] = members
  await agree((q) => Object.keys(q.s.players).length === 6)
  for (const q of members) q.send('ready')
  await agree((q) => q.s.phase === 'working')
  const teal = members[5]
  const seat = teal.id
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
  await room.disconnect(seat)
  await agree(
    (q) => q.s.players[seat]?.connected === false && q.s.dropped[0]?.item.id === parcel.id,
  )
  assert.deepEqual(red.s.players[seat].pack[0], belt)
  assert.equal(red.s.players[seat].hand, null)
  const full = assert.rejects(room.join(), /Room full/)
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
  assert(duration >= 59000 && duration < 70000, 'Reservation duration ' + duration)
  assert.deepEqual(
    red.s.dropped.map((d) => d.item),
    [parcel, belt],
  )
  await full
  const replacement = await room.join()
  members.push(replacement)
  await agree((q) => Object.keys(q.s.players).length === 6 && !!q.s.players[replacement.id])
  assert.notEqual(replacement.id, seat)
  assert.equal(replacement.p.i, 5)
  assert(replacement.p.pack.every((item) => !item))
  await delay(tune.flight + 50)
  for (const peer of [replacement, red]) {
    const d = peer.s.dropped[0]
    room.pose(peer.p.i, d.x, d.z + 1.1, d)
    peer.send('e', { yaw: 0 })
    await agree((q) => !!q.s.players[peer.id].hand)
  }
  await agree((q) => q.s.dropped.length === 0 && q.s.deadline === deadline)
  const recovered = [red.p.hand, replacement.p.hand].map((item) => item!.id).sort()
  assert.deepEqual(recovered, [belt.id, parcel.id].sort())
  assert.equal(red.s.made, 1)
  assert.deepEqual(red.s.orders, replacement.s.orders)
  assert.equal(red.s.mill.output.length, 1)
  // If everyone goes away the relay retains the document but no simulation
  // runs. Reopen all six sessions from the saved document in parallel.
  const before = red.s
  const ids = members.splice(0).map((q) => q.id)
  await Promise.all(ids.map(room.disconnect))
  await delay(4300)
  members.push(...(await Promise.all(ids.map((id) => room.join(id)))))
  await agree((q) => Object.values(q.s.players).filter((p) => p.connected).length === 6)
  for (const [i, q] of members.entries()) {
    assert.equal(q.id, ids[i])
    assert.equal(q.p.i, i)
    assert.equal(q.s.deadline, deadline)
    assert.equal(q.s.round, before.round)
    assert.equal(q.s.score, before.score)
    assert.equal(q.s.bank, before.bank)
    assert.deepEqual(q.s.orders, before.orders)
    assert.deepEqual(q.s.mill, before.mill)
    assert.deepEqual(q.s.owned, before.owned)
    assert.deepEqual(
      [q.s.players[red.id].hand?.id, q.s.players[replacement.id].hand?.id].sort(),
      recovered,
    )
    assert.deepEqual(q.s.dropped, [])
  }
  console.log('Six seats, jobs and recovered items survived the outage.')
  const result = {
    outage: { rejoined: members.length, unchangedDeadline: true },
    fixture: 'Six Automerge peers, isolated first bell, real reservation timer',
    reservationMs: duration,
    duringReservation: 'full',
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
  await room.close()
}
