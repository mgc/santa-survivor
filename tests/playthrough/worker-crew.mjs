// The CPU comparison needs a coordinator in its own Chromium worker.
// Seed the last shift as a saved room, then use ordinary browser commands.
import { createDoc } from '../../src/coop/state.ts'
import { Shift } from '../../src/game/shift.ts'
import { newHorse } from '../../src/game/horse.ts'
import { assert, sleep } from '../driver.mjs'
import { controls } from './crew.mjs'
import { equip } from './siege.mjs'

export async function lastShift(repo, ids) {
  const game = new Shift(628)
  const now = Date.now()
  for (const id of ids) game.join(id, now)
  for (const id of ids) game.press(id, { key: 'ready', seq: 1, round: 0, yaw: 0 }, now)
  const { s } = game
  s.day = s.days
  s.deadline = now + 13500
  s.dusk = true
  s.horse = newHorse(now)
  equip(s, Object.values(s.players))
  const handle = await repo.create(createDoc(game, ids[0]))
  return handle.documentId
}

export async function drive(groups, phase, count) {
  const host = groups[0]
  const seat = async () => (await host.report())[0]
  let round = (await seat()).round,
    seq = 0
  const send = (type, data) => {
    const command = { type, data: { ...data, round, seq: ++seq } }
    return Promise.all(groups.map((g) => g.send(g.ids.map((id) => [id, command]))))
  }
  if (phase === 'working') {
    await sleep(800)
    await send('press', { key: 'ready', yaw: 0 })
  }
  const deadline = Date.now() + 30000
  while ((await seat()).phase !== phase) {
    if (Date.now() > deadline) throw Error('Missing phase ' + phase)
    await sleep(35)
  }
  const start = await seat()
  assert.equal(start.dayCrew, count)
  round = start.round
  if (phase === 'working') {
    const t0 = performance.now()
    return {
      move() {
        const x = Math.floor((performance.now() - t0 + 460) / 920) % 2 === 0 ? 1 : -1
        return send('input', { x, z: 0, yaw: (x * Math.PI) / 2 })
      },
    }
  }

  // Observe only the host's latest snapshot. Route every input to the
  // corresponding worker, including those for the host's own player.
  const room = {
    s: await host.page.evaluate(() => window.latest),
    get crew() {
      return Object.values(this.s.players).sort((a, b) => a.i - b.i)
    },
  }
  const boss = () => room.s.enemies.find((p) => p.kind === 'santa')
  assert.equal(boss().maxHp, 8980)
  assert.equal(room.s.retreat, 1437)
  const pilot = controls(room, undefined, {
    ids: groups.flatMap((g) => g.ids),
    send: (cmds) =>
      Promise.all(groups.map((g) => g.send(cmds.filter(([id]) => g.ids.includes(id))))),
  })
  return {
    hp: () => boss()?.hp,
    async move() {
      room.s = await host.page.evaluate(() => window.latest)
      if (room.s.phase === 'siege') await pilot.move()
    },
  }
}
