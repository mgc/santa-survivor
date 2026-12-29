import { fixtures, type Player } from './fixture.ts'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import type { World } from '../src/game/world.ts'
import { mill, bench, tree } from '../src/game/yard.ts'
import { bearing } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'

const t = await fixtures()
const folder = process.env.EVIDENCE_DIR ?? '.work/race'
const checks: string[] = []
function passed(name: string) {
  console.log('✓', name)
  checks.push(name)
}
try {
  const red = await t.join()
  let blue = await t.join()
  const until = async (test: (d: Player) => boolean, both = true) => {
    const deadline = Date.now() + 9500
    while (!(both ? [red, blue] : [red]).every((r) => r.s && test(r))) {
      if (Date.now() >= deadline) throw Error('Race timeout · ' + test)
      await delay(12)
    }
  }
  await until((d) => Object.keys(d.s.players).length === 2)
  red.send('ready')
  await until((d) => d.s.players[red.p.id].ready)
  assert.equal(t.s.phase, 'waiting')
  blue.send('ready')
  await until((d) => d.s.phase === 'working')
  passed('Explicit readiness ignores unoccupied seats')
  const startRound = red.s.round
  // Two peers can spend before seeing the other debit. Verify that both
  // station actions and their costs converge with enough wood for both.
  t.change((s) => {
    s.owned.push('barricade', 'mechanical', 'pickaxe')
    Object.assign(s.stock, { wood: 2, ore: 1, stick: 1 })
  })
  t.pose(0, mill.x, mill.z + 1.82, mill)
  t.pose(1, bench.x, bench.z + 1.72, bench)
  await until((d) => d.s.stock.wood === 2)
  red.send('queue', { choice: 'robot', qty: 1 })
  blue.send('craft', { choice: 'barricade', qty: 1 })
  await until((d) => d.s.stock.wood === 0)
  for (const d of [red, blue]) {
    assert.equal(d.s.mill.running?.kind, 'robot')
    assert.equal(d.s.players[blue.id].hand?.kind, 'barricade')
    assert.equal(d.s.stock.stick + d.s.stock.ore, 0)
  }
  assert.deepEqual(red.s.stock, blue.s.stock)
  assert.deepEqual(red.s.mill, blue.s.mill)
  passed('Two simultaneous station purchases debit both recipes and converge')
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
  function owner(s: World) {
    return Object.values(s.players).find((p) => p.hand?.id === gift)?.id
  }
  async function agreedOwner() {
    // Both replicas can predict a successful pickup before the merge.
    await until((d) => !!owner(d.s) && owner(d.s) === owner(red.s))
    for (const d of [red, blue]) {
      assert.equal(Object.values(d.s.players).filter((p) => p.hand?.id === gift).length, 1)
    }
    return owner(red.s)!
  }
  await until((d) => !d.s.mill.output.length)
  const firstOwner = await agreedOwner()
  passed('Repeated and concurrent chute grabs have one owner')
  t.change((s) => {
    const p = s.players[firstOwner]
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
  const recovered = await agreedOwner()
  assert.deepEqual(t.s.players[recovered].hand, { id: gift, kind: 'car', wrap: 'ribbon' })
  passed('One intact ribbon parcel after a slap and contested recovery')
  const carrier = red.p.hand ? red : blue
  t.pose(carrier.p.i, tree.x, tree.z + 2.32, tree)
  await delay(210)
  carrier.send('e', { yaw: 0 })
  await until((d) => d.s.parked[0]?.id === gift)
  for (const d of [red, blue]) {
    assert.equal(d.s.parked.length, 1)
    assert.equal(d.s.delivered, 1)
    assert.equal(owner(d.s), undefined)
  }
  t.change((s) => {
    s.bank = 0
  })
  t.advance(t.s.deadline - t.s.now)
  await until((d) => d.s.phase === 'tally')
  for (const d of [red, blue]) assert.equal(d.s.tally!.fancy, 1)
  passed('Duplicate delivery input credits the parcel and ribbon bonus once')
  t.advance(tune.tally)
  await until((d) => d.s.phase === 'snowflake')
  t.change((s) => {
    s.bank = 1
    s.owned = ['basic', 'wooden', 'axe']
  })
  await until((d) => d.s.bank === 1)
  red.send('buy', { choice: 'barricade' })
  await until((d) => d.s.bank === 0 && !!d.s.chosen.barricade)
  blue.send('buy', { choice: 'cane' })
  await until(() => blue.blocked.some((reason) => reason.includes('Need 1 more point')))
  assert.deepEqual(red.s.chosen, blue.s.chosen)
  assert.deepEqual(Object.keys(red.s.chosen), ['barricade'])
  passed('A replica rejects a purchase after the last point is spent')
  const blueId = blue.id
  await t.disconnect(blueId)
  await until((d) => !d.s.players[blueId].connected, false)
  blue = await t.join(blueId)
  await until((d) => !!d.s.players[blueId]?.connected)
  assert.equal(blue.id, blueId)
  assert.equal(blue.p.ready, false)
  assert.equal(blue.s.bank, 0)
  passed('Reservation reconnect during voting keeps the seat and shared edit')
  blue.send('ready')
  await until((d) => d.s.players[blueId].ready && d.s.deadline > 0)
  const dawn = red.s.deadline
  red.send('undo', { choice: 'barricade' })
  await until((d) => d.s.bank === 1 && !d.s.chosen.barricade)
  red.send('buy', { choice: 'barricade' })
  await until((d) => d.s.bank === 0)
  for (const d of [red, blue]) {
    assert(d.s.players[blueId].ready)
    assert.equal(d.s.deadline, dawn)
  }
  red.send('ready')
  await until((d) => d.s.phase === 'working' && d.s.day === 2)
  assert.equal(t.s.owned.filter((k) => k === 'barricade').length, 1)
  assert(t.s.started < dawn)
  passed('Edits preserve readiness and the deadline. Unanimous readiness installs exactly once.')

  // A late joiner sees the same scheduled dive. Presence expiry is slower
  // than a dive, so check the actual hit rather than forcing a disconnect.
  const morning = [red.s.orders, red.s.deadline, red.s.dayCrew]
  t.pose(1, 11.4, -78.6)
  await until((d) => d.s.crows.some((q) => q.mode === 'dive'))
  const dive = red.s.crows.find((q) => q.mode === 'dive')!
  const guest = await t.join()
  try {
    await until((d) => !!guest.s && !!d.s.players[guest.id]?.connected)
    assert.deepEqual([guest.s.orders, guest.s.deadline, guest.s.dayCrew], morning)
    assert.deepEqual(guest.s.crows, red.s.crows)
    assert.equal(guest.s.crows[dive.id].hitAt, dive.hitAt)
    await until((d) => !!d.s.crows[dive.id].mark)
    await until((d) => d.s.blood.length === 1 && guest.s.blood.length === 1)
    assert.equal(blue.p.hp, 85)
    assert.deepEqual(blue.s.blood, guest.s.blood)
    assert.deepEqual(guest.s.crows, red.s.crows)
    passed('A guest joins mid-dive and sees the scheduled hit once')
  } finally {
    await t.disconnect(guest.id)
  }
  await until((d) => !d.s.players[guest.id]?.connected)

  t.change((s) => {
    s.day = s.days
    for (const o of s.orders) o.done = o.qty
  })
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.lastTally)
  await until((d) => d.s.phase === 'vacation')
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'waiting')
  assert(!red.p.ready && !blue.p.ready)
  assert.equal(blue.s.difficulty, 'easy')
  blue.send('difficulty', { choice: 'medium' })
  await until((d) => d.s.difficulty === 'medium')
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'working' && d.s.day === 1)
  assert.equal(red.s.difficulty, 'medium')
  blue.send('jump')
  await until((d) => d.s.players[blue.id].y > 0)
  red.send('jump', { round: startRound })
  await delay(140)
  assert.equal(t.crew[0].y, 0)
  assert.equal(t.s.score, 0)
  assert.equal(t.s.shelf.length + t.s.dropped.length + t.s.parked.length, 0)
  passed('Same-room replay resets the campaign and rejects stale actions')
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
      'cane',
      'boneKnife',
      'bow',
      'sword',
      'shotgun',
      'scissors',
    )
  })
  await until((d) => d.s.bank === 60)
  red.blocked = []
  blue.blocked = []
  red.send('buy', { choice: 'walk', price: 4 })
  await until((d) => !!d.s.chosen.walk && d.s.bank === 56)
  blue.send('buy', { choice: 'barricade', price: 0 })
  await until(() => blue.blocked.some((r) => r.startsWith('Price changed')))
  assert.deepEqual(red.s.chosen, blue.s.chosen)
  assert.deepEqual(Object.keys(red.s.chosen), ['walk'])
  blue.send('buy', { choice: 'barricade', price: 1 })
  await until((d) => d.s.bank === 55)
  red.send('undo', { choice: 'walk' })
  await until((d) => d.s.bank === 59 && !d.s.chosen.walk)
  blue.send('undo', { choice: 'barricade' })
  await until((d) => d.s.bank === 60)
  passed('A stale quote requires a retry and both peers see the exact refund')
  red.send('ready')
  blue.send('ready')
  await until((d) => d.s.phase === 'working')
  t.change((s) => (s.day = s.days))
  t.advance(t.s.deadline - t.s.now)
  t.advance(tune.lastTally)
  await until((d) => d.s.phase === 'siege')
  t.change((_, [down]) => (down.hp = 0))
  t.pose(0, 0, 9)
  t.pose(1, 1, 9)
  await until((d) => d.s.players[red.p.id].hp === 0)
  const siegeRound = t.s.round
  await t.disconnect(blueId)
  await until((d) => !d.s.players[blueId].connected, false)
  await delay(280)
  assert.equal(red.s.phase, 'siege')
  blue = await t.join(blueId)
  await until((d) => d.s.players[blueId]?.connected)
  // Positions are ephemeral. A returning player starts back at spawn.
  t.pose(1, red.p.x + 1, red.p.z, red.p)
  await until((d) => Math.abs(d.s.players[blueId].x - red.p.x - 1) < 0.05)
  blue.send('e', { yaw: bearing(blue.p, red.p) })
  for (let i = 0; i < 8; i++) {
    await delay(100)
    blue.peer.command({
      type: 'input',
      data: { x: 0, z: 0, yaw: blue.p.yaw, seq: ++blue.seq, round: siegeRound, useHeld: i < 7 },
    })
  }
  await until((d) => d.s.players[red.p.id].hp === 50)
  assert.equal(red.s.round, siegeRound)
  assert.equal(blue.id, blueId)
  passed('The last standing elf reconnects during the siege and revives a downed friend')
  await mkdir(folder, { recursive: true })
  await writeFile(
    folder + '/races.json',
    JSON.stringify(
      {
        clients: 3,
        fixture: 'Isolated clock and stock, independent Automerge peers, duplicate packets',
        checks,
      },
      null,
      2,
    ) + '\n',
  )
} finally {
  await t.close()
}
