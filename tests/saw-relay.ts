// A coordinator and two independent pairs. Every action edge goes over
// the real peer protocol twice, as in the cannon relay test.
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { newSaw, sawSlots, station } from '../src/game/cannon-body.ts'
import { dist } from '../src/game/geometry.ts'
import { sawDelay, sawWindow, sawWork } from '../src/game/saw.ts'
import { timberSites } from '../src/game/timber.ts'
import { fixtures, type Player } from './fixture.ts'

const room = await fixtures()
const crew: Player[] = []
async function all(ok: (p: Player) => boolean) {
  const end = Date.now() + 8000
  while (!crew.every(ok)) {
    if (Date.now() > end) {
      for (const p of crew) console.error(p.p.i, p.blocked, p.s.saws)
      throw Error('Saw relay timeout · ' + ok)
    }
    await delay(20)
  }
}

try {
  for (let i = 0; i < 5; i++) crew.push(await room.join())
  await all((p) => Object.keys(p.s.players).length === crew.length)
  for (const p of crew) p.send('ready')
  await all((p) => p.s.phase === 'working')
  const host = crew.find((p) => p.peer.game.coordinator)!
  const carriers = crew.filter((p) => p !== host)
  const pairs = [carriers.slice(0, 2), carriers.slice(2)]
  const trees = timberSites.slice(0, 2)
  const ids: number[] = []
  room.change((s) => {
    s.enemies = []
    for (const tree of trees) {
      const saw = newSaw(++s.serial, { x: tree.x, z: tree.z + 4, yaw: 0 })
      ids.push(saw.id)
      s.saws[saw.id] = saw
    }
  })
  await all((p) => ids.every((id) => !!p.s.saws[id]))
  for (const [i, pair] of pairs.entries())
    for (const [j, p] of pair.entries()) {
      const at = station(room.s.saws[ids[i]].motion, sawSlots[j])
      room.pose(p.p.i, at.x, at.z)
    }
  await all((p) => carriers.every((q) => dist(p.s.players[q.id], q.p) < 0.1))
  for (const p of carriers) p.send('e')
  await all((p) =>
    pairs.every((pair, i) => {
      const c = p.s.saws[ids[i]]
      return c.liftedAt !== null && pair.every((q, j) => c.grips[q.id]?.slot === sawSlots[j])
    }),
  )
  function pull(z: number) {
    for (const p of carriers)
      p.peer.command({
        type: 'input',
        data: { round: p.s.round, seq: ++p.seq, yaw: 0, x: 0, z },
      })
  }
  const walking = setInterval(() => pull(-1), 45)
  try {
    await all((p) => ids.every((id, i) => sawWork(p.s, p.s.saws[id])?.site === trees[i].id))
  } finally {
    clearInterval(walking)
    pull(0)
  }
  await all((p) => ids.every((id) => Math.abs(p.s.saws[id].motion.vz) < 0.005))
  console.log('✓ Both guest pairs lift and steer their own saw to a different oak.')
  const tap = (i: number, j: number) =>
    pairs[i][j].send('click', { id: ids[i], choice: trees[i].id })
  tap(0, 0)
  tap(1, 1)
  await all((p) => ids.every((id) => !!p.s.saws[id].waiting))
  await delay(sawWindow + 60)
  assert.ok(trees.every((tree) => !room.s.timber[tree.id]))
  for (const i of [0, 1]) {
    tap(i, 0)
    tap(i, 1)
  }
  await all((p) =>
    trees.every(
      (tree, i) =>
        p.s.saws[ids[i]].stroke?.count === 1 &&
        p.s.patches[tree.id] === tree.capacity - 1 &&
        p.s.dropped.filter((d) => d.source === tree.id).length === 1,
    ),
  )
  console.log('✓ A press on another saw cannot help. Each matched pair produces exactly one log.')
  crew.splice(crew.indexOf(host), 1)
  await room.disconnect(host.id)
  await all(
    (p) => !p.s.players[host.id]?.connected && p.s.now > p.s.saws[ids[0]].stroke!.at + sawDelay,
  )
  for (const i of [0, 1]) {
    tap(i, 0)
    tap(i, 1)
  }
  await all((p) => trees.every((tree) => !!p.s.timber[tree.id]?.fall))
  const leaving = carriers.find((p) => !p.peer.game.coordinator)!
  const lost = pairs.findIndex((pair) => pair.includes(leaving))
  crew.splice(crew.indexOf(leaving), 1)
  await room.disconnect(leaving.id)
  await all(
    (p) =>
      !Object.keys(p.s.saws[ids[lost]].grips).length &&
      Object.keys(p.s.saws[ids[1 - lost]].grips).length === 2,
  )
  console.log('✓ Both cuts survive a host change. A carrier leaving lowers just their saw.')
} finally {
  await room.close()
}
