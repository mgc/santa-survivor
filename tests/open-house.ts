// The original room stays alive through five real 6-minute shifts. No
// fixture clock or state changes. One witness stays from lobby to replay.
import { Client } from '@colyseus/sdk'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { url } from '../src/endpoint.ts'
import { tune } from '../src/game/rules.ts'
import type { World } from '../src/game/world.ts'
import { Driver } from './peer.ts'

const members: Driver[] = []
const events: unknown[] = []
const start = performance.now()
const folder = process.env.EVIDENCE_DIR || 'evidence/full'
const sdk = new Client(url)
const seconds = () => Math.round(performance.now() - start) / 1000
const boss = (s: World) => s.enemies.find((e) => e.kind === 'santa')
const ledger = (s: World) => [
  s.phase,
  s.day,
  s.dayCrew,
  s.started,
  s.deadline,
  s.orders,
  s.crows,
  s.bank,
  s.score,
  boss(s)?.maxHp,
]
async function agree(check: (s: World) => boolean, timeout = 5000) {
  const end = performance.now() + timeout
  while (!members.every((q) => q.s && check(q.s))) {
    assert(performance.now() < end, 'Timeout waiting for ' + check)
    await wait(45)
  }
}

try {
  const creator = new Driver(await sdk.create('workshop'))
  const link = new URL('#' + creator.room.roomId, url)
  const id = link.hash.slice(1)
  members.push(creator)
  await agree((s) => s.phase === 'waiting')
  function log(action: string) {
    const s = members[0].s
    const data = {
      at: seconds(),
      action,
      day: s.day,
      phase: s.phase,
      morning: s.dayCrew,
      here: members.length,
      perched: s.crows.length,
      wildlife: s.dusk && s.phase === 'working' ? s.enemies.length : undefined,
      hp: boss(s)?.maxHp,
    }
    events.push(data)
    console.log(data.at, action, data.day, data.phase, data.morning, '→', data.here)
  }
  async function arrive() {
    const before = structuredClone(ledger(members[0].s))
    const guest = new Driver(await sdk.joinById(id))
    members.push(guest)
    await agree((s) => Object.keys(s.players).length === members.length)
    assert.equal(guest.room.roomId, id)
    assert(!guest.p.ready)
    for (const q of members) assert.deepEqual(ledger(q.s), before)
    log('join')
    return guest
  }
  async function leave(elf: Driver) {
    const before = structuredClone(ledger(members[0].s))
    members.splice(members.indexOf(elf), 1)
    await elf.room.leave(true)
    await agree((s) => !s.players[elf.room.sessionId])
    for (const q of members) assert.deepEqual(ledger(q.s), before)
    log(elf === creator ? 'creator leaves' : 'leave')
  }
  const witness = await arrive()
  const vote = () => members.forEach((q) => q.send('ready'))
  vote()
  const crew = [2, 3, 5, 6, 2]
  const dusk = [2, 3, 5, 5, 4]
  for (let day = 1; day <= 5; day++) {
    await agree((s) => s.phase === 'working' && s.day === day)
    const size = crew[day - 1]
    const shift = witness.s
    assert.equal(size, members.length)
    assert.equal(size, shift.dayCrew)
    const count = shift.crows.length
    assert(!count || (day >= 2 && day <= 4 && count === 3))
    for (const q of members) assert.deepEqual(q.s.crows, shift.crows)
    assert.equal(shift.deadline - shift.started, tune.duration)
    log('dawn')
    const after = (seconds: number) =>
      agree(
        (s) => s.day === day && s.phase === 'working' && s.now - shift.started >= seconds * 1000,
        tune.duration + 3000,
      )
    await after(79)
    if (day === 4) {
      while (members.length > 2) await leave(members.at(-1)!)
    } else if (day !== 5) await arrive()
    if (day === 1) {
      await after(210)
      await arrive()
      await leave(creator)
    }
    await after((tune.duration - tune.duskStart) / 1000 + 5)
    for (const q of members) {
      assert.equal(q.s.enemies.length, dusk[day - 1])
      assert.equal(q.s.dayCrew, size)
      assert.equal(q.s.deadline, shift.deadline)
      assert.deepEqual(q.s.orders, shift.orders)
    }
    log('dusk')
    if (day === 3) {
      await assert.rejects(sdk.joinById(id), /full|locked/i)
      log('seventh refused')
    }
    if (day === 5) {
      await after(tune.duration / 1000 - 30)
      await arrive()
    }
    await agree((s) => s.phase === 'tally', 184000)
    const bell = witness.s.started
    assert(bell >= shift.deadline)
    log('bell')
    if (day === 5) break
    // Keep the first point in the bank, leaving all four votes available.
    await agree((s) => s.phase === 'snowflake', 11000)
    await agree((s) => s.now - bell >= 59000, 63000)
    if (day === 2) await arrive()
    await agree((s) => s.now - bell >= 120000, 65000)
    vote()
  }
  await agree((s) => s.phase === 'siege', 8500)
  assert.equal(boss(witness.s)?.maxHp, 12046)
  await arrive()
  log('reinforcements')
  await agree((s) => s.phase === 'defeat', 120000)
  await wait(7200)
  await arrive()
  vote()
  await agree((s) => s.day === 1 && s.phase === 'working' && s.dayCrew === 5 && s.score === 0)
  log('replay')
  assert(seconds() >= (5 * tune.duration) / 1000 + 4 * 120)
  assert(members.includes(witness))
  assert(members.every((q) => !q.blocked.length))
  await mkdir(folder, { recursive: true })
  const report = { clock: 'live', client: 'Colyseus SDK', seconds: seconds(), crew, dusk, events }
  await writeFile(folder + '/open-house.json', JSON.stringify(report, null, 2) + '\n')
} finally {
  await Promise.allSettled(members.map((q) => q.room.leave(true)))
}
