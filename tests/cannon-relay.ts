// Six independent Automerge peers. Use the same motion encoder and coordinator
// election as a browser room, with a local relay for repeatable testing.
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { fixtures, type Player } from './fixture.ts'
import { breech, cannonSite, station, offset } from '../src/game/cannon-body.ts'
import { dist, forward } from '../src/game/geometry.ts'

const room = await fixtures()
const crew: Player[] = []
async function until(ok: (p: Player) => boolean) {
  const end = Date.now() + 8000
  while (!crew.every(ok)) {
    if (Date.now() > end) {
      for (const p of crew) console.error(p.p.i, p.p.x, p.p.z, p.blocked, p.s.cannon)
      throw Error('Cannon relay timeout · ' + ok)
    }
    await delay(20)
  }
}
try {
  for (let i = 0; i < 6; i++) crew.push(await room.join())
  await until((p) => Object.keys(p.s.players).length === 6)
  for (const p of crew) p.send('ready')
  await until((p) => p.s.phase === 'working')
  room.change((s) => {
    s.enemies = []
  })
  for (const p of crew) {
    const at = station(cannonSite, p.p.i)
    room.pose(p.p.i, at.x, at.z, cannonSite.yaw)
  }
  await until((p) =>
    Object.values(p.s.players).every((q) => dist(q, station(cannonSite, q.i)) < 0.1),
  )
  const guests = crew.filter((p) => !p.peer.game.coordinator)
  guests[0].send('e')
  guests[1].send('e')
  await until((p) => !!p.s.cannon?.liftedAt)
  for (const p of crew) if (!p.s.cannon?.grips[p.id]) p.send('e')
  await until((p) => new Set(Object.values(p.s.cannon!.grips).map((g) => g.slot)).size === 6)
  console.log('✓ Guest-only lift followed by four helpers. All peers agree on six ropes.')
  const yaw = cannonSite.yaw
  function pull(p: Player, active: boolean) {
    const v = active ? forward(yaw) : { x: 0, z: 0 }
    p.peer.command({ type: 'input', data: { round: p.s.round, seq: ++p.seq, yaw, ...v } })
  }
  const tugging = setInterval(() => pull(guests[0], true), 45)
  try {
    await until((p) => dist(p.s.cannon!.motion, cannonSite) > 0.5)
    for (const p of crew) {
      const m = p.s.cannon!.motion
      assert.ok(!m.tension && Math.hypot(m.vx, m.vz) < 0.7)
    }
  } finally {
    clearInterval(tugging)
  }
  console.log('✓ One guest can tug the other five along without dropping.')
  const walking = setInterval(() => crew.forEach((p) => pull(p, true)), 45)
  try {
    await until((p) => dist(p.s.cannon!.motion, cannonSite) > 2)
    room.change((s) => s.stock.wood++)
    await until((p) => dist(p.s.cannon!.motion, cannonSite) > 3)
  } finally {
    clearInterval(walking)
    for (const p of crew) pull(p, false)
  }
  await until((p) => !p.s.cannon?.motion.vx && !p.s.cannon?.motion.vz)
  for (const p of crew) {
    const c = p.s.cannon!
    assert.ok(dist(c.motion, room.s.cannon!.motion) < 0.01)
    for (const q of crew)
      assert.ok(
        dist(p.s.players[q.id], station(c.motion, c.grips[q.id].slot, c.motion.pulls[q.id])) < 0.02,
      )
  }
  console.log('✓ All six walk and stop together through a concurrent stock edit.')
  const leaving = guests.pop()!
  crew.splice(crew.indexOf(leaving), 1)
  await room.disconnect(leaving.id)
  await until((p) => Object.keys(p.s.cannon!.grips).length === 5)
  const stopped = { ...room.s.cannon!.motion }
  const host = crew.find((p) => p.peer.game.coordinator)!
  crew.splice(crew.indexOf(host), 1)
  await room.disconnect(host.id)
  await until((p) => Object.keys(p.s.cannon!.grips).length === 4 && !p.s.cannon!.grips[host.id])
  for (const p of crew) assert.ok(dist(p.s.cannon!.motion, stopped) < 0.02)
  console.log('✓ A new coordinator keeps the raised load in place after the host leaves.')
  const remaining = crew.filter((p) => !p.peer.game.coordinator)
  remaining[0].send('x')
  await until((p) => !Object.keys(p.s.cannon!.grips).length)
  assert.ok(dist(room.s.cannon!.parked, cannonSite) > 3)
  console.log('✓ Disconnected carrier releases and another guest sets down for the group.')
  const gun = room.s.cannon!.parked
  const aft = { ...breech(gun), yaw: gun.yaw }
  for (const [index, p] of remaining.entries()) {
    const pos = offset(aft, index % 2 ? 0.43 : -0.43, index < 2 ? 0 : -0.86)
    room.pose(p.p.i, pos.x, pos.z, yaw)
  }
  await until((p) => remaining.every((q) => dist(p.s.players[q.id], aft) < 1.12))
  for (const p of remaining) p.send('e')
  await until((p) => !!p.s.cannon?.shot?.impact)
  for (const p of crew) {
    const c = p.s.cannon!
    assert.equal(c.shot!.id, room.s.cannon!.shot!.id)
    assert.equal(c.readyAt, c.shot!.at + 60_000)
    assert.equal(c.readyAt, room.s.cannon!.readyAt)
    assert.ok(remaining.some((q) => q.id === c.shot!.owner))
  }
  console.log('✓ Simultaneous guest shots converge on one owner, impact and reload clock.')
} finally {
  await room.close()
}
