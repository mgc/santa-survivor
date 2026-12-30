// Inspect the actual messages delivered by the in-memory relay. A visitor
// with just the original presence channels represents an older tab.
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { Presence } from '@automerge/automerge-repo'
import { fixtures } from './fixture.ts'
import { readMotion, type WireMotion } from '../src/coop/pose-wire.ts'

const room = await fixtures()
try {
  const a = await room.join()
  const b = await room.join()
  const handle = await room.repo.find(a.peer.roomId)
  const poses = new Map<string, WireMotion>()
  handle.on('ephemeral-message', ({ message }) => {
    const m = message as WireMotion
    if (m.type === 'motion' && (m.pose || m.pose1)) poses.set(m.id, m)
  })
  async function wait(check: () => boolean, why: string) {
    const end = Date.now() + 9000
    while (!check()) {
      if (Date.now() > end) throw Error(why)
      await sleep(20)
    }
  }
  async function expectCompact(compact: boolean) {
    poses.clear()
    await wait(
      () =>
        [a, b].every(({ id }) => {
          const m = poses.get(id)
          return m && !!m.pose1 === compact && !!m.pose !== compact
        }),
      compact ? 'No compact poses' : 'Missing legacy fallback',
    )
  }
  await expectCompact(true)
  const decoded = readMotion(poses.get(a.id)!)!.pose!
  assert.equal(decoded.roaming, false)
  assert(Object.hasOwn(decoded, 'knockId'))
  assert.equal(decoded.knockId, undefined)

  const visitor = new Presence<{ id: string; loadingId: string }>({ handle })
  try {
    visitor.start({ heartbeatMs: 1000, initialState: { id: '', loadingId: 'old' } })
    await expectCompact(false)
    visitor.broadcast('id', 'old')
    await wait(() => !!room.s.players.old?.connected, 'Legacy visitor did not join')
    await expectCompact(false)
    const last = poses.get(a.id)!
    const x = last.pose!.x! + 2
    // Old tabs send a plain pose even in a room created by the new build.
    handle.broadcast({
      type: 'motion',
      round: last.round,
      tick: 1,
      id: 'old',
      pose: { ...last.pose, x },
    })
    await wait(() => [a, b].every((p) => p.s.players.old?.x === x), 'Legacy motion not received')
  } finally {
    visitor.stop()
  }
  await expectCompact(true)

  a.send('ready')
  b.send('ready')
  await wait(() => room.s.phase === 'working', 'Shift did not start')
  const x = a.p.x
  a.peer.command({ type: 'input', data: { x: 1, z: 0, yaw: 0, round: room.s.round, seq: 10 } })
  await wait(() => b.s.players[a.id].x > x + 0.05, 'No movement')
  await sleep(700)
  assert(Math.abs(b.s.players[a.id].x - a.p.x) < 0.02)
  console.log('Compact poses, mixed-version fallback, legacy motion and recovery passed.')
} finally {
  await room.close()
}
