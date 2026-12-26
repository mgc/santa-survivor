import { Client } from '@colyseus/sdk'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import type { World } from '../src/game/world.ts'
import { Driver } from './peer.ts'
import { mill, bench, tree } from '../src/game/yard.ts'
import { bearing } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'

process.env.PORT = process.env.TEST_PORT ?? '4194'
const { fixtures, Laboratory } = await import('./fixture.ts')
const { url } = await import('../src/endpoint.ts')
const game = await fixtures()
const client = new Client(url)
const folder = process.env.EVIDENCE_DIR ?? 'evidence/full'
const checks: string[] = []
function passed(name: string) {
  console.log('✓', name)
  checks.push(name)
}
let a: Driver | undefined, b: Driver | undefined
try {
  const red = (a = new Driver(await client.create('workshop')))
  let blue = (b = new Driver(await client.joinById(red.room.roomId)))
  const t = Laboratory.current
  const until = async (test: (d: Driver) => boolean, both = true) => {
    const deadline = Date.now() + 5000
    while (!(both ? [red, blue] : [red]).every((r) => r.s && test(r))) {
      if (Date.now() >= deadline)
        throw Error('Race timeout · ' + test + ' · ' + JSON.stringify(t.s))
      await delay(12)
    }
  }
  await until((d) => Object.keys(d.s.players).length === 2)
  // Simulate the transport closing between the two halves of JOIN_ROOM.
  // Colyseus exposes the pending queue until acknowledgement, then removes it.
  const pending = {
    sessionId: 'loading',
    _enqueuedMessages: [],
  } as unknown as import('colyseus').Client
  t.onJoin(pending)
  t.onDrop(pending)
  t.onLeave(pending)
  await delay(64)
  assert(!t.s.players.loading)
  await until((d) => Object.keys(d.s.players).length === 2)
  passed('A pre-acknowledgement disconnect leaves existing seats usable')
  red.send('ready')
  await until((d) => d.s.players[red.p.id].ready)
  assert.equal(t.s.phase, 'waiting')
  blue.send('ready')
  await until((d) => d.s.phase === 'working')
  passed('Explicit readiness ignores unoccupied seats')
  const startRound = red.s.round
  // Compete for one piece of wood. A mill order and barricade cannot
  // each claim the same input. The waiting job remains unpaid.
  t.change((s) => {
    s.owned.push('barricade', 'mechanical', 'pickaxe')
    Object.assign(s.stock, { wood: 1, ore: 1, stick: 1 })
  })
  t.pose(0, mill.x, mill.z + 1.82, mill)
  t.pose(1, bench.x, bench.z + 1.72, bench)
  await until((d) => d.s.stock.wood === 1)
  red.send('queue', { choice: 'robot', qty: 1 })
  blue.send('craft', { choice: 'barricade', qty: 1 })
  await until((d) => d.s.stock.wood === 0)
  await delay(160)
  for (const d of [red, blue]) {
    const s = d.s
    assert.equal(Number(!!s.mill.running) + Number(!!s.players[blue.p.id].hand), 1)
    assert.equal(s.stock.stick + s.stock.ore, 1)
    assert.equal(s.stock.wood, 0)
  }
  passed('Last input claimed once across two stations')
  t.change((s, crew) => {
    crew[1].hand = null
    s.mill = { output: [{ id: ++s.serial, kind: 'car' }], queue: [], running: null }
  })
  const gift = t.s.serial
  t.pose(0, mill.x - 0.56, mill.z + 1.65, mill)
  t.pose(1, mill.x + 0.56, mill.z + 1.65, mill)
  await until((d) => d.s.mill.output[0]?.id === gift)
  red.send('e')
  blue.send('e')
  await until((d) => !d.s.mill.output.length)
  function owner(s: World) {
    const owners = Object.values(s.players).filter((p) => p.hand?.id === gift)
    assert.equal(owners.length, 1)
    return owners[0].id
  }
  assert.equal(owner(red.s), owner(blue.s))
  passed('Repeated and concurrent chute grabs have one owner')
  t.change((s) => {
    const p = s.players[owner(s)]
    p.hand = { id: gift, kind: 'car', wrap: 'ribbon' }
  })
  await until((d) => Object.values(d.s.players).some((p) => p.hand && 'wrap' in p.hand))
  const [holder, slapper] = red.p.hand ? [red, blue] : [blue, red]
  slapper.send('f', { yaw: bearing(slapper.p, holder.p) })
  await until((d) => d.s.dropped[0]?.item?.id === gift)
  const parcel = red.s.dropped[0]
  t.pose(0, parcel.x - 0.42, parcel.z + 0.62, parcel)
  t.pose(1, parcel.x + 0.42, parcel.z + 0.62, parcel)
  await until((d) => d.s.now > parcel.at + tune.flight)
  red.send('e', { yaw: bearing(red.p, parcel) })
  blue.send('e', { yaw: bearing(blue.p, parcel) })
  await until((d) => !d.s.dropped.length)
  assert.equal(owner(red.s), owner(blue.s))
  assert.deepEqual(t.s.players[owner(t.s)].hand, { id: gift, kind: 'car', wrap: 'ribbon' })
  passed('One intact ribbon parcel after a slap and contested recovery')
  const carrier = red.p.hand ? red : blue
  t.pose(carrier.p.i, tree.x, tree.z + 2.32, tree)
  await delay(210)
  carrier.send('e', { yaw: 0 })
  await until((d) => d.s.parked[0]?.id === gift)
  assert.equal(t.s.parked.length, 1)
  t.change((s) => {
    s.bank = 0
  })
  t.advance(t.s.deadline - t.s.now)
  await until((d) => d.s.phase === 'tally')
  assert.equal(red.s.tally!.fancy, 1)
  t.advance(tune.tally)
  await until((d) => d.s.phase === 'snowflake')
  t.change((s) => {
    s.bank = 1
    s.owned = ['basic', 'wooden', 'axe']
  })
  await until((d) => d.s.bank === 1)
  red.send('buy', { choice: 'barricade' })
  blue.send('buy', { choice: 'cane' })
  await until((d) => d.s.bank === 0)
  await delay(100)
  assert.deepEqual(red.s.chosen, blue.s.chosen)
  assert.equal(Object.keys(red.s.chosen).length, 1)
  passed('The last banked point cannot be spent twice')
  const won = Object.keys(red.s.chosen)[0]
  blue.send('undo', { choice: won })
  await until((d) => d.s.bank === 1)
  red.send('buy', { choice: 'barricade' })
  blue.send('buy', { choice: 'barricade' })
  await until((d) => d.s.bank === 0 && !!d.s.chosen.barricade)
  assert.deepEqual(Object.keys(red.s.chosen), ['barricade'])
  const token = blue.room.reconnectionToken
  const blueId = blue.room.sessionId
  await blue.room.leave(false)
  await until((d) => !d.s.players[blueId].connected, false)
  blue = b = new Driver(await client.reconnect(token))
  await until((d) => !!d.s.players[blueId]?.connected)
  assert.equal(blue.room.sessionId, blueId)
  assert.equal(blue.p.ready, false)
  assert.equal(blue.s.bank, 0)
  passed('Reservation reconnect during voting keeps the seat and shared edit')
  blue.send('ready')
  await until((d) => d.s.players[blueId].ready)
  red.send('undo', { choice: 'barricade' })
  await until((d) => !d.s.players[blueId].ready)
  red.send('buy', { choice: 'barricade' })
  await until((d) => d.s.bank === 0)
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'working' && d.s.day === 2)
  assert.equal(t.s.owned.filter((k) => k === 'barricade').length, 1)
  passed('Edit cancels consent and unanimous ready installs exactly once')

  // Join on the downswing, then drop the target after the bird has
  // committed. Every client must see one miss, followed by one real hit.
  const morning = [red.s.orders, red.s.deadline, red.s.dayCrew]
  t.pose(1, 11.4, -78.6)
  await until((d) => d.s.crows.some((q) => q.mode === 'dive'))
  const dive = red.s.crows.find((q) => q.mode === 'dive')!
  const guest = new Driver(await client.joinById(red.room.roomId))
  try {
    await until((d) => !!guest.s && !!d.s.players[guest.room.sessionId])
    assert.deepEqual([guest.s.orders, guest.s.deadline, guest.s.dayCrew], morning)
    assert.deepEqual(guest.s.crows, red.s.crows)
    assert.equal(guest.s.crows[dive.id].hitAt, dive.hitAt)
    await until((d) => !!d.s.crows[dive.id].mark)
    const returning = blue.room.reconnectionToken
    await blue.room.leave(false)
    await until((d) => !d.s.players[blueId].connected && d.s.now > dive.hitAt! + 50, false)
    assert.equal(red.s.players[blueId].hp, 100)
    assert.equal(red.s.blood.length, 0)
    blue = b = new Driver(await client.reconnect(returning))
    await until((d) => d.s.players[blueId].connected)
    assert.equal(blue.room.sessionId, blueId)
    await until((d) => d.s.blood.length === 1 && guest.s.blood.length === 1)
    assert.equal(blue.p.hp, 85)
    assert.deepEqual(blue.s.blood, guest.s.blood)
    assert.deepEqual(guest.s.crows, red.s.crows)
    passed(
      'A guest joins mid-dive. A disconnected target is spared and takes the next hit after returning',
    )
  } finally {
    await guest.room.leave()
  }
  await until((d) => !d.s.players[guest.room.sessionId])

  t.change((s) => {
    s.day = 5
    for (const o of s.orders) o.done = o.qty
  })
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.lastTally)
  await until((d) => d.s.phase === 'vacation')
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'working' && d.s.day === 1)
  red.send('jump', { round: startRound })
  await delay(140)
  assert.equal(t.crew[0].y, 0)
  assert.equal(t.s.score, 0)
  assert.equal(t.s.shelf.length + t.s.dropped.length + t.s.parked.length, 0)
  passed('Same-room replay resets the campaign and rejects stale actions')
  assert.deepEqual(t.s.designOrder, [])
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.tally)
  await until((d) => d.s.phase === 'snowflake')
  t.change((s) => {
    s.bank = 60
    s.owned.push(
      'pickaxe',
      'mechanical',
      'electronic',
      'saw',
      'ribbon',
      'bow',
      'shotgun',
      'sled',
      'iron',
      'scissors',
    )
    s.designOrder = s.owned.slice(3)
  })
  await until((d) => d.s.bank === 60 && d.s.designOrder.length === 10)
  red.blocked = []
  blue.blocked = []
  red.send('buy', { choice: 'trap', price: 4 })
  blue.send('buy', { choice: 'barricade', price: 1 })
  await until(
    (d) =>
      d.s.designOrder.length === 11 &&
      [...red.blocked, ...blue.blocked].some((r) => r.startsWith('Price changed')),
  )
  assert.deepEqual(red.s.chosen, blue.s.chosen)
  assert.equal(Object.keys(red.s.chosen).length, 1)
  const first = red.s.chosen.trap ? 'trap' : 'barricade'
  const second = first === 'trap' ? 'barricade' : 'trap'
  const retryPrice = second === 'trap' ? 10 : 7
  assert.equal(t.s.bank, first === 'trap' ? 56 : 59)
  blue.send('buy', { choice: second, price: retryPrice })
  await until((d) => d.s.bank === 49)
  red.send('undo', { choice: first })
  await until((d) => d.s.bank === 60 - retryPrice && !d.s.chosen[first])
  blue.send('undo', { choice: second })
  await until((d) => d.s.bank === 60)
  passed(
    'Simultaneous purchases across a price increase require a new quote and refund exact amounts',
  )
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'working')
  t.change((s) => (s.day = 5))
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.lastTally)
  await until((d) => d.s.phase === 'siege')
  t.change((_, [down]) => (down.hp = 0))
  t.pose(0, 0, 9)
  t.pose(1, 1, 9)
  await until((d) => d.s.players[red.p.id].hp === 0)
  const siegeRound = t.s.round
  const rescuer = blue.room.reconnectionToken
  await blue.room.leave(false)
  await until((d) => !d.s.players[blueId].connected, false)
  await delay(280)
  assert.equal(red.s.phase, 'siege')
  blue = b = new Driver(await client.reconnect(rescuer))
  await until((d) => d.s.players[blueId]?.connected)
  blue.send('e')
  await until((d) => d.s.players[red.p.id].hp === 50)
  assert.equal(red.s.round, siegeRound)
  assert.equal(blue.room.sessionId, blueId)
  passed('The last standing elf reconnects during the siege and revives a downed friend')
  await mkdir(folder, { recursive: true })
  await writeFile(
    folder + '/races.json',
    JSON.stringify(
      {
        clients: 3,
        fixture: 'Isolated clock and stock, real Colyseus clients, duplicate packets',
        checks,
      },
      null,
      2,
    ) + '\n',
  )
} finally {
  await Promise.all([a, b].map((r) => r?.room.leave()))
  await game.gracefullyShutdown(false)
}
