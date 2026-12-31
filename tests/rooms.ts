// Real Subduction connections on loopback. The long test observes the complete
// grace period with no clock manipulation. Other tests seed an old document.
import assert from 'node:assert/strict'
import { describe, test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Presence } from '@automerge/automerge-repo'
import { fixtures, type Player } from './fixture.ts'
import { createDoc, type GameDoc } from '../src/coop/state.ts'
import type { RoomCheck } from '../src/coop/reopen.ts'
import { Shift } from '../src/game/shift.ts'
import { isMapSeed } from '../src/game/map-seed.ts'
import { station } from '../src/game/cannon-body.ts'
import { dist } from '../src/game/geometry.ts'
import { newHorse } from '../src/game/horse.ts'
import { toysOutsideMill } from '../src/game/orders.ts'
import { hitchedSled } from '../src/game/tow.ts'
import { cannonOrigin, selectValley } from '../src/game/yard.ts'

async function room(t: TestContext, mapSeed = 1) {
  const r = await fixtures(undefined, undefined, mapSeed)
  t.after(() => r.close())
  return r
}

async function until(condition: () => boolean, ms = 9000) {
  const end = Date.now() + ms
  while (!condition()) {
    assert(Date.now() < end, 'Timed out waiting for ' + condition)
    await delay(50)
  }
}

function oldCampaign(seats = 1, mapSeed = 1) {
  const game = new Shift(42, mapSeed)
  game.join('red', Date.now())
  game.press('red', { key: 'solo', seq: 1, yaw: 0, round: 0 }, game.s.now)
  for (let i = 1; i < seats; i++) game.join('seat-' + i)
  game.s.score = 47
  game.s.stock.wood = 33
  game.s.difficulty = 'hard'
  const doc = createDoc(game, 'red', 'automerge:package')
  doc.activeAt = Date.now() - 86_400_000
  doc.cuts = [{ source: 'tree', id: 47, available: 1 }]
  doc.owners = { '47': 'red' }
  return doc
}

function recentCampaign(seats = 1) {
  return { ...oldCampaign(seats), activeAt: Date.now() }
}

describe('returning to one room', { concurrency: true, timeout: 100_000 }, () => {
  test('only a confirmed join earns a reconnect reservation', async (t) => {
    const r = await room(t)
    const host = await r.join('host')
    const guest = await r.join('guest')
    const handle = await r.repo.find<GameDoc>(host.peer.roomId)
    // Simulate a timeout in flight. This visitor never acknowledges admission
    // or sends a first motion packet, even though the host has seated them.
    const visitor = new Presence({ handle })
    t.after(() => visitor.stop())
    visitor.start({ initialState: { id: 'visitor', checking: true } })
    await until(() => !!host.s.players.visitor?.connected)
    visitor.stop()
    await r.disconnect(guest.id)
    await until(() => !host.s.players.visitor && !host.s.players.guest?.connected)
    assert.equal(host.s.players.guest.connected, false)
    const back = await r.join(guest.id)
    assert.equal(back.p.i, guest.p.i)
  })

  test('all six leave and six different visitors arrive together', async (t) => {
    const r = await room(t)
    const old: Player[] = []
    for (let i = 0; i < 6; i++) old.push(await r.join('old-' + i))
    await until(() => old.every((p) => Object.keys(p.s.players).length === 6))
    const link = r.roomId
    await Promise.all(old.map((p) => r.disconnect(p.id)))
    const crew = await Promise.all(['f', 'c', 'd', 'a', 'b', 'e'].map((id) => r.join(id, link)))
    await until(() => crew.every((p) => Object.keys(p.s.players).length === 6))
    assert.equal(crew.filter((p) => p.peer.game.coordinator).length, 1)
    for (const p of crew) {
      assert.equal(p.peer.roomId, link)
      assert.equal(p.s.phase, 'waiting')
      assert.equal(p.s.round, 1)
      assert.deepEqual(Object.keys(p.s.players).sort(), ['a', 'b', 'c', 'd', 'e', 'f'])
      p.send('ready')
    }
    await until(() => crew.every((p) => p.s.phase === 'working' && p.s.dayCrew === 6))
  })

  test('an old game becomes a clean, playable lobby with its original ID and metadata', async (t) => {
    const r = await room(t)
    const seed = oldCampaign()
    const handle = await r.repo.create(seed)
    const p = await r.join('blue', handle.documentId)
    await until(() => handle.doc()?.coordinator === p.id)
    const doc = handle.doc()
    assert(doc)
    assert.equal(p.peer.roomId, handle.documentId)
    assert.equal(p.s.phase, 'waiting')
    assert.equal(p.s.round, seed.world.round + 1)
    assert.equal(p.s.score, 0)
    assert.equal(p.s.stock.wood, 0)
    assert.equal(p.s.difficulty, 'hard')
    assert.deepEqual(Object.keys(p.s.players), ['blue'])
    assert.deepEqual(doc['@patchwork'], seed['@patchwork'])
    assert.deepEqual(doc.cuts, [])
    assert.deepEqual(doc.owners, {})
    const other = await r.join('red')
    p.send('ready')
    other.send('ready')
    await until(() => p.s.phase === 'working' && other.s.dayCrew === 2)
  })

  test('a host returning during the five-second check keeps control and the deadline', async (t) => {
    const r = await room(t)
    const host = await r.join()
    host.send('solo')
    await until(() => host.s.phase === 'working')
    const deadline = host.s.deadline
    await delay(600)
    await r.disconnect(host.id)
    const visitor = r.join()
    await delay(3000)
    const back = await r.join(host.id)
    const guest = await visitor
    assert(back.peer.game.coordinator)
    assert(!guest.peer.game.coordinator)
    for (const player of [back, guest]) {
      assert.equal(player.s.phase, 'working')
      assert.equal(player.s.deadline, deadline)
    }
  })

  test('a restored tab with a stale connected seat waits for the same election', async (t) => {
    const r = await room(t)
    const handle = await r.repo.create(oldCampaign())
    const [returning, guest] = await Promise.all([
      r.join('red', handle.documentId),
      r.join('green', handle.documentId),
    ])
    await until(() => !!guest.s.players.red && !!returning.s.players.green)
    assert.equal(guest.s.phase, 'waiting')
    assert.equal(returning.s.score, 0)
    assert.equal(guest.s.round, returning.s.round)
  })

  test('losing the relay during a check fails safely and leaves the game intact', async (t) => {
    const r = await room(t)
    const handle = await r.repo.create(oldCampaign())
    let checking = false
    const refused = assert.rejects(
      r.join('guest', handle.documentId, (event) => {
        if (event === 'waiting') checking = true
      }),
      /Connection lost/,
    )
    await until(() => checking)
    for (const socket of r.sockets) socket.terminate()
    await refused
    assert.equal(handle.doc()?.world.score, 47)
    assert.equal(handle.doc()?.coordinator, 'red')
  })

  test('a live survivor takes over after a coordinator loss without a restart', async (t) => {
    const r = await room(t)
    const a = await r.join(),
      b = await r.join()
    a.send('ready')
    b.send('ready')
    await until(() => b.s.phase === 'working')
    const deadline = b.s.deadline
    await r.disconnect(a.id)
    const late = await r.join()
    assert(b.peer.game.coordinator)
    assert.equal(late.s.deadline, deadline)
    assert.equal(late.s.dayCrew, 2)
    assert.equal(late.s.phase, 'working')
  })

  test('successive host losses keep the first missing seat on its original deadline', async (t) => {
    const r = await room(t)
    const first = await r.join('first')
    first.send('solo')
    await until(() => first.s.phase === 'working')
    const second = await r.join('second')
    const third = await r.join('third')
    const handle = await r.repo.find<GameDoc>(first.peer.roomId)
    await until(() => !!first.s.players.third?.connected && !!second.s.players.third?.connected)
    await r.disconnect(first.id)
    await until(
      () => handle.doc()?.coordinator === second.id && !!handle.doc()?.reservedUntil?.first,
    )
    const untilFirst = handle.doc()!.reservedUntil!.first
    await r.disconnect(second.id)
    await until(
      () => handle.doc()?.coordinator === third.id && !!handle.doc()?.reservedUntil?.second,
    )
    assert.equal(handle.doc()?.reservedUntil?.first, untilFirst)
    assert(handle.doc()!.reservedUntil!.second > untilFirst)
    assert.equal(third.s.deadline, first.s.deadline)
    const back = await r.join(first.id)
    await until(() => !handle.doc()?.reservedUntil?.first)
    assert.equal(back.p.i, first.p.i)
    assert.equal(handle.doc()?.coordinator, third.id)
    assert.deepEqual(Object.keys(handle.doc()!.reservedUntil!), [second.id])
  })

  test('a document update vetoes a reset even without any other presence', async (t) => {
    const r = await room(t)
    const handle = await r.repo.create(oldCampaign())
    const refused = assert.rejects(r.join('blue', handle.documentId), /Join timed out/)
    await delay(1000)
    await handle.change((doc) => {
      doc.world.score++
    })
    await refused
    assert.equal(handle.doc()?.world.score, 48)
    assert.equal(handle.doc()?.coordinator, 'red')
  })

  for (const signal of ['presence', 'motion']) {
    test('a single ' + signal + ' reply vetoes takeover without a document write', async (t) => {
      const r = await room(t)
      const seed = recentCampaign()
      const handle = await r.repo.create(seed)
      let status: RoomCheck | undefined
      const refused = assert.rejects(
        r.join('blue', handle.documentId, (event, data) => {
          if (event === 'waiting') status = data as RoomCheck
        }),
        /Join timed out/,
      )
      await until(() => status?.mode === 'resume')
      const host = new Presence({ handle })
      t.after(() => host.stop())
      if (signal === 'presence') host.start({ initialState: { id: 'red', checking: false } })
      else handle.broadcast({ type: 'motion', id: 'red', round: seed.world.round, tick: 1 })
      await until(() => status?.mode === 'joining')
      host.stop()
      await refused
      assert.equal(handle.doc()?.coordinator, 'red')
      assert.equal(handle.doc()?.world.score, 47)
      assert.equal(handle.doc()?.activeAt, seed.activeAt)
    })
  }

  test('a guest takes over a recent solo game after five seconds and the host can return', async (t) => {
    const r = await room(t)
    const host = await r.join('host')
    const handle = await r.repo.find<GameDoc>(host.peer.roomId)
    host.send('solo')
    await until(() => handle.doc()?.world.phase === 'working' && !!handle.doc()?.activeAt)
    r.change((s, [p]) => {
      s.score = 21
      s.stock.wood = 17
      p.hand = { kind: 'car', id: ++s.serial }
      p.pack[0] = { kind: 'axe', id: ++s.serial }
    })
    await until(() => handle.doc()?.world.score === 21)
    const before = handle.doc()!
    const belt = before.world.players.host.pack[0]!.id
    const parcel = before.world.players.host.hand!.id
    const deadline = before.world.deadline
    const start = Date.now()
    await r.disconnect(host.id)
    const guest = await r.join('guest')
    const elapsed = Date.now() - start
    assert(elapsed >= 5000 && elapsed < 8500, 'Host takeover ' + elapsed)
    assert(guest.peer.game.coordinator)
    assert.equal(guest.peer.roomId, handle.documentId)
    assert.equal(guest.s.phase, 'working')
    assert.equal(guest.s.round, before.world.round)
    assert.equal(guest.s.dayCrew, 1)
    assert.equal(guest.s.deadline, deadline)
    assert.equal(guest.s.score, 21)
    assert.equal(guest.s.stock.wood, 17)
    assert.equal(guest.s.players.host.connected, false)
    assert.equal(guest.s.players.host.hand, null)
    assert.equal(guest.s.dropped.filter((d) => d.item.id === parcel).length, 1)
    await until(() => handle.doc()?.coordinator === 'guest')
    assert.equal(handle.doc()?.reservedUntil?.host, before.activeAt! + 35_000)
    const back = await r.join('host')
    await until(() => !!guest.s.players.host.connected && !handle.doc()?.reservedUntil?.host)
    assert(!back.peer.game.coordinator)
    assert.equal(back.p.i, host.p.i)
    assert.equal(back.p.pack[0]?.id, belt)
    assert.equal(back.s.deadline, deadline)
    assert.equal(back.s.round, before.world.round)
    assert.equal(back.s.score, 21)
    assert.equal(back.s.stock.wood, 17)
  })

  test('five simultaneous visitors elect one host and preserve the sixth seat for the original', async (t) => {
    const r = await room(t)
    const seed = recentCampaign()
    const handle = await r.repo.create(seed)
    const crew = await Promise.all(
      ['c', 'b', 'e', 'a', 'd'].map((id) => r.join(id, handle.documentId)),
    )
    await until(() => crew.every((p) => Object.keys(p.s.players).length === 6))
    assert.deepEqual(
      crew.filter((p) => p.peer.game.coordinator).map((p) => p.id),
      ['a'],
    )
    assert.equal(handle.doc()?.coordinator, 'a')
    for (const p of crew) {
      assert.equal(p.s.phase, 'working')
      assert.equal(p.s.score, 47)
      assert.equal(p.s.stock.wood, 33)
      assert.equal(p.s.difficulty, 'hard')
      assert.equal(p.s.deadline, seed.world.deadline)
      assert.equal(p.s.players.red.connected, false)
      assert.equal(new Set(Object.values(p.s.players).map((q) => q.i)).size, 6)
    }
    const back = await r.join('red')
    assert.equal(back.p.i, 0)
    assert.equal(back.s.round, seed.world.round)
    assert(!back.peer.game.coordinator)
    await until(() => crew.every((p) => p.s.players.red.connected))
  })

  test('ten reserved seats keep a deserted campaign intact until the real hold elapses', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(10)
    const handle = await r.repo.create(seed)
    let status: RoomCheck | undefined
    const visitor = r.join('first', handle.documentId, (type, data) => {
      if (type === 'waiting') status = data as RoomCheck
    })
    await until(() => status?.mode === 'full')
    await delay(6100)
    assert.equal(handle.doc()?.coordinator, 'red')
    assert.equal(handle.doc()?.world.score, 47)
    assert.equal(Object.keys(handle.doc()!.world.players).length, 10)
    const p = await visitor
    const elapsed = Date.now() - seed.activeAt
    assert(elapsed >= 35_000 && elapsed < 40_000, 'Protection window ' + elapsed)
    assert.equal(p.s.phase, 'waiting')
    assert.equal(p.s.round, seed.world.round + 1)
    assert.equal(p.s.difficulty, 'hard')
    assert.deepEqual(Object.keys(p.s.players), ['first'])
  })

  test('an earlier reservation can expire in a full room without resetting everyone else', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(10)
    const untilSeat = Date.now() + 8000
    seed.world.players['seat-3'].connected = false
    seed.reservedUntil = { 'seat-3': untilSeat }
    const handle = await r.repo.create(seed)
    const guest = await r.join('guest', handle.documentId)
    assert(Date.now() >= untilSeat)
    assert.equal(guest.p.i, 3)
    assert.equal(guest.s.score, 47)
    assert.equal(guest.s.deadline, seed.world.deadline)
    assert.equal(guest.s.players['seat-3'], undefined)
    await until(() => handle.doc()?.coordinator === 'guest')
    assert.equal(Object.keys(handle.doc()!.reservedUntil!).length, 9)
    assert.equal(handle.doc()!.reservedUntil!.red, seed.activeAt + 35_000)
  })

  test('a prior hold keeps its deadline through a takeover, and the old host only gets the remaining grace', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(2)
    seed.activeAt -= 24_000
    seed.world.players['seat-1'].connected = false
    const heldUntil = Date.now() + 8000
    seed.reservedUntil = { 'seat-1': heldUntil }
    const handle = await r.repo.create(seed)
    const guest = await r.join('new', handle.documentId)
    await until(() => handle.doc()?.coordinator === 'new')
    assert.deepEqual(handle.doc()?.reservedUntil, {
      red: seed.activeAt + 35_000,
      'seat-1': heldUntil,
    })
    await until(() => !guest.s.players['seat-1'])
    assert(Date.now() >= heldUntil)
    assert(guest.s.players.red)
    await until(() => !guest.s.players.red)
    assert(Date.now() >= seed.activeAt + 35_000)
    assert.equal(guest.s.score, 47)
    await until(() => Object.keys(handle.doc()?.reservedUntil ?? {}).length === 0)
  })

  test('an on-time return keeps priority and gear even if its hold expires during election', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(2)
    const seat = seed.world.players['seat-1']
    seat.connected = false
    seat.pack[0] = { kind: 'axe', id: 99 }
    seed.owners['99'] = seat.id
    const expiry = Date.now() + 3500
    seed.reservedUntil = { [seat.id]: expiry }
    const handle = await r.repo.create(seed)
    const [newcomer, seated] = await Promise.all([
      r.join('a', handle.documentId),
      r.join('seat-1', handle.documentId),
    ])
    assert(seated.peer.game.coordinator)
    assert(!newcomer.peer.game.coordinator)
    assert(Date.now() >= expiry)
    assert.equal(seated.p.i, 1)
    assert.equal(seated.p.pack[0]?.id, 99)
    assert.equal(
      newcomer.s.dropped.some((d) => d.item.id === 99),
      false,
    )
    assert.equal(newcomer.p.i, 2)
    assert.equal(newcomer.s.score, 47)
  })

  test('a seat that expired before the visit drops its belt before the same ID can rejoin', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(2)
    const seat = seed.world.players['seat-1']
    seat.connected = false
    seat.pack[0] = { kind: 'axe', id: 99 }
    seed.owners['99'] = seat.id
    seed.reservedUntil = { [seat.id]: Date.now() - 1000 }
    const handle = await r.repo.create(seed)
    const guest = await r.join(seat.id, handle.documentId)
    assert.equal(guest.p.pack[0], null)
    assert.equal(guest.s.dropped.filter((d) => d.item.id === 99).length, 1)
    assert.equal(guest.s.score, 47)
  })

  test('if a tally ends during the outage, dawn counts the actual crew once', async (t) => {
    const r = await room(t)
    const seed = recentCampaign(2)
    seed.world.phase = 'tally'
    seed.world.day = 2
    seed.world.bank = 0
    seed.world.deadline = Date.now() + 1000
    const handle = await r.repo.create(seed)
    const guest = await r.join('new', handle.documentId)
    assert.equal(guest.s.day, 3)
    assert.equal(guest.s.phase, 'working')
    assert.equal(guest.s.dayCrew, 1)
    assert.equal(guest.s.round, seed.world.round + 1)
    assert.equal(guest.s.score, 47)
    const back = await r.join('red')
    assert.equal(back.s.dayCrew, 1)
    assert.equal(back.s.deadline, guest.s.deadline)
  })

  test('a stalled download cannot take over or delay an eligible visitor', async (t) => {
    const r = await room(t)
    const seed = recentCampaign()
    const handle = await r.repo.create(seed)
    let ready = false
    const slow = r.join('a', handle.documentId, undefined, () => ready)
    const guest = await r.join('z', handle.documentId)
    assert(guest.peer.game.coordinator)
    assert.equal(guest.s.players.a, undefined)
    assert.equal(guest.s.score, 47)
    ready = true
    const other = await slow
    assert(!other.peer.game.coordinator)
    assert.equal(other.s.deadline, seed.world.deadline)
  })

  test('a lone visitor can finish the check while loading but cannot write or join until ready', async (t) => {
    const r = await room(t)
    const handle = await r.repo.create(oldCampaign())
    let ready = false
    let quiet = false
    const slow = r.join(
      'visitor',
      handle.documentId,
      (event, data) => {
        if (event === 'waiting' && !(data as RoomCheck).seconds) quiet = true
      },
      () => ready,
    )
    await until(() => quiet)
    assert.equal(handle.doc()?.world.score, 47)
    assert.equal(handle.doc()?.coordinator, 'red')
    const start = Date.now()
    ready = true
    const visitor = await slow
    assert(Date.now() - start < 1500)
    assert.equal(visitor.s.phase, 'waiting')
    assert(visitor.peer.game.coordinator)
  })
})

// These peers share one JS realm in the fixture. Run the seeded campaigns
// separately from the concurrent tests above.
test('An abandoned lobby keeps its chosen valley. An expired game gets a new one', async (t) => {
  const r = await room(t)
  t.after(() => selectValley(0))
  const game = new Shift(1, 0)
  game.join('old')
  const lobby = createDoc(game, 'old')
  lobby.activeAt = Date.now() - 86_400_000
  const saved = await r.repo.create(lobby)
  const first = await r.join('first', saved.documentId)
  assert.equal(first.s.mapSeed, 0)
  await r.disconnect(first.id)

  const expired = await r.repo.create(oldCampaign(1, 0))
  let prepared: unknown
  const next = await r.join('next', expired.documentId, (type, data) => {
    if (type === 'valley') prepared = data
  })
  assert.equal(next.s.phase, 'waiting')
  assert(isMapSeed(next.s.mapSeed) && next.s.mapSeed !== 0)
  assert.equal(next.s.mapSeed, prepared)
  const guest = await r.join('guest')
  assert.equal(guest.s.mapSeed, next.s.mapSeed)
})

test('A coordinator handoff keeps the map and the elected guest can restart it', async (t) => {
  t.after(() => selectValley(0))
  const seed = Array.from({ length: 64 }, (_, i) => i).find((i) =>
    Object.values(oldCampaign(1, i).world.presents).some((box) => box.unmarked),
  )
  assert(seed !== undefined)
  const r = await room(t, seed)
  const host = await r.join('host')
  const guest = await r.join('guest')
  await until(() => host.s.mapSeed === seed && guest.s.mapSeed === seed)
  host.send('ready')
  guest.send('ready')
  await until(() => host.s.phase === 'working' && guest.s.phase === 'working')
  const [box] = Object.values(guest.s.presents)
  assert(box?.unmarked)
  const ids = box.toys.map((t) => t.id)
  const grip = station(box.parked, 1)
  r.pose(guest.p.i, grip.x, grip.z, box.parked)
  guest.send('snatch')
  await until(() => host.s.players.guest.hand?.id === ids.at(-1) && guest.p.hand?.id === ids.at(-1))
  await r.disconnect('host')
  await until(() => guest.peer.game.coordinator)
  assert.equal(guest.s.mapSeed, seed)
  assert.deepEqual(guest.s.cannon?.parked, cannonOrigin)
  assert.deepEqual(
    toysOutsideMill(guest.s)
      .map((t) => t.id)
      .sort(),
    ids.sort(),
  )
  assert.equal(guest.s.presents[box.id].toys.length, 3)
  guest.send('restart')
  await until(() => guest.s.phase === 'waiting')
  assert(isMapSeed(guest.s.mapSeed) && guest.s.mapSeed !== seed)
  const back = await r.join('host')
  assert.equal(back.s.mapSeed, guest.s.mapSeed)
  assert.equal(back.p.i, host.p.i)
})

test('two guest drivers keep their own horses and sleds through a late join and host election', async (t) => {
  const r = await room(t, 123)
  t.after(() => selectValley(0))
  const host = await r.join('host')
  const teams = [
    { driver: await r.join('left'), x: -4, slot: 'horse' },
    { driver: await r.join('right'), x: 4, slot: 'secondHorse' },
  ] as const
  const guests = teams.map(({ driver }) => driver)
  const agree = (ok: (p: Player) => boolean) => until(() => guests.every(ok))
  await agree((p) => p.s.mapSeed === 123)
  for (const p of [host, ...guests]) p.send('ready')
  await agree((p) => p.s.phase === 'working')
  // Skip three days and stage a pair of tamed horses in clear lanes.
  // Mounting, handling the reins and leaving use normal peer commands.
  r.change((s) => {
    s.day = 4
    for (const { driver, x, slot } of teams) {
      const horse = (s[slot] = newHorse(s.now, { x, z: 20, yaw: 0 }))
      horse.tamer = driver.id
      horse.tamedAt = s.now
      horse.name = driver.id
      horse.motion.mode = 'stand'
      horse.motion.until = s.now + 60_000
      s.sleds.push({
        id: ++s.serial,
        x,
        z: 23.5,
        yaw: 0,
        vx: 0,
        vz: 0,
        riders: [],
        pusher: '',
        hitched: slot === 'horse' ? true : slot,
        cargo: [{ kind: 'axe', id: ++s.serial }],
      })
    }
  })
  await agree((p) => !!p.s.secondHorse && p.s.sleds.length === 2)
  for (const { driver, x } of teams) {
    r.pose(driver.p.i, x + 1.65, 20, -Math.PI / 2)
    driver.send('e')
  }
  await agree((p) => teams.every(({ slot, driver }) => p.s[slot]?.riders[0] === driver.id))
  function steer(z: number) {
    for (const p of guests)
      p.peer.command({ type: 'input', data: { x: 0, z, yaw: 0, seq: ++p.seq, round: p.s.round } })
  }
  const go = setInterval(() => steer(-1), 40)
  try {
    await agree((p) => teams.every(({ slot }) => p.s[slot]!.motion.z < 18))
  } finally {
    clearInterval(go)
    steer(0)
  }
  // Leave the runners time to settle after both drivers brake.
  await agree((p) =>
    teams.every(
      ({ slot }) =>
        Math.abs(p.s[slot]!.motion.vz) < 0.01 && Math.abs(hitchedSled(p.s, slot)!.vz) < 0.01,
    ),
  )
  const stopped = structuredClone(host.s)
  const aligned = (p: Player) =>
    teams.every(({ slot, driver }) => {
      const sled = hitchedSled(p.s, slot)
      const expected = hitchedSled(stopped, slot)!
      return (
        p.s[slot]?.riders[0] === driver.id &&
        dist(p.s[slot]!.motion, stopped[slot]!.motion) < 0.05 &&
        sled?.id === expected.id &&
        sled.cargo[0]?.id === expected.cargo[0].id &&
        dist(sled, expected) < 0.05
      )
    })
  guests.push(await r.join('late'))
  await agree(aligned)
  await r.disconnect(host.id)
  await agree((p) => !p.s.players.host.connected)
  assert.equal(guests.filter((p) => p.peer.game.coordinator).length, 1)
  await agree(aligned)
  teams[1].driver.send('e')
  await agree((p) => !p.s.secondHorse!.riders.length && p.s.horse!.riders[0] === 'left')
})
