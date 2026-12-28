// Real Subduction connections on loopback. The long test observes the complete
// grace period with no clock manipulation. Other tests seed an old document.
import assert from 'node:assert/strict'
import { describe, test, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { Presence } from '@automerge/automerge-repo'
import { fixtures, type Player } from './fixture.ts'
import { createDoc, type GameDoc } from '../src/coop/state.ts'
import { Shift } from '../src/game/shift.ts'

async function room(t: TestContext) {
  const r = await fixtures()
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

function oldCampaign() {
  const game = new Shift(42)
  game.join('red', Date.now())
  game.press('red', { key: 'solo', seq: 1, yaw: 0, round: 0 }, game.s.now)
  game.s.score = 47
  game.s.stock.wood = 33
  game.s.difficulty = 'hard'
  const doc = createDoc(game, 'red', 'automerge:package')
  doc.activeAt = Date.now() - 86_400_000
  doc.cuts = [{ source: 'tree', id: 47, available: 1 }]
  doc.owners = { '47': 'red' }
  return doc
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

  test('a reconnect while someone is waiting keeps the campaign and deadline', async (t) => {
    const r = await room(t)
    const host = await r.join()
    host.send('solo')
    await until(() => host.s.phase === 'working')
    const deadline = host.s.deadline
    await delay(600)
    await r.disconnect(host.id)
    const visitor = r.join()
    await delay(9000)
    const back = await r.join(host.id)
    const guest = await visitor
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

  test('a recent solo game only reopens after the real reservation elapses', async (t) => {
    const r = await room(t)
    const host = await r.join()
    const handle = await r.repo.find<GameDoc>(host.peer.roomId)
    host.send('solo')
    await until(() => handle.doc()?.world.phase === 'working' && !!handle.doc()?.activeAt)
    const start = Date.now()
    await r.disconnect(host.id)
    const guest = await r.join()
    const elapsed = Date.now() - start
    assert(elapsed >= 30_000 && elapsed < 40_000, 'Reconnect window ' + elapsed)
    assert.equal(guest.s.phase, 'waiting')
    assert.equal(guest.peer.roomId, handle.documentId)
    assert.equal(guest.s.day, 1)
    assert.equal(guest.s.deadline, 0)
  })
})
