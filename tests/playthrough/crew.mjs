import { readSnapshot } from '../../src/coop/snapshot.ts'
import { fight } from '../../src/game/scripted-fight.ts'
import { bearing, dist } from '../../src/game/geometry.ts'

// Count binary WebSocket message payloads at the private relay, including
// Subduction framing and document sync. TCP and WebSocket headers are extra.
export function traffic(socket) {
  const totals = { up: 0, down: 0, packets: 0 }
  socket.on('message', (data) => (totals.up += data.byteLength))
  const send = socket.send.bind(socket)
  socket.send = (data, ...args) => {
    totals.packets++
    totals.down += data.byteLength
    return send(data, ...args)
  }
  return () => ({ ...totals })
}

// These seats use the production worker, including the separate Automerge
// replica, 30 Hz simulation, WebSocket connection and ordered snapshots.
export async function helpers(browser, url, config) {
  const page = await browser.newPage()
  if (config.watch) await page.addInitScript({ content: 'window.readSnapshot = ' + readSnapshot })
  await page.goto(url + 'LICENSE.txt')
  const ids = await page.evaluate(async ({ worker, count, room, relay, assigned, watch }) => {
    const workers = new Map()
    const seats = {}
    window.crew = seats
    window.command = (commands) => {
      for (const [id, cmd] of commands) workers.get(id).postMessage(cmd)
    }
    const ids = []
    for (let i = 0; i < count; i++) {
      const id = assigned?.[i] ?? crypto.randomUUID()
      const w = new Worker(worker, { type: 'module' })
      workers.set(id, w)
      ids.push(id)
      const seat = (seats[id] = { ticks: 0 })
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Peer timeout')), 20000)
        w.onerror = (e) => reject(Error(e.message))
        w.onmessage = ({ data: { type, data } }) => {
          if (type === 'ready') w.postMessage({ id, room, url: relay, practice: false })
          if (type === 'join') seat.room = data.roomId
          if (type === 'snap') {
            if (watch) window.latest = window.readSnapshot(data, window.latest)
            seat.round = data.round
            seat.dayCrew = data.dayCrew
            seat.ticks++
            seat.phase = data.phase
            clearTimeout(timer)
            resolve()
          }
          if (type === 'error' || type === 'drop') {
            seat.error = data ?? type
            reject(Error(seat.error))
          }
        }
      })
    }
    return ids
  }, config)
  return {
    page,
    ids,
    send: (cmds) => page.evaluate((cmds) => window.command(cmds), cmds),
    report: () => page.evaluate(() => Object.values(window.crew)),
  }
}

export function controls(room, host, bots, localId) {
  let sequence = host?.seq ?? 0
  const commands = []
  const emit = (id, type, data) => {
    if (id === localId) return
    const message = { type, data: { ...data, round: room.s.round, seq: ++sequence } }
    if (id === host?.id) host.peer.command(message)
    else commands.push([id, message])
  }
  const flush = () => bots.send(commands.splice(0))
  const direction = new Map()
  return {
    async ready() {
      if (host) emit(host.id, 'press', { key: 'ready', yaw: 0 })
      for (const id of bots.ids) emit(id, 'press', { key: 'ready', yaw: 0 })
      await flush()
    },
    async move() {
      const s = room.s
      if (s.phase === 'siege') {
        // Assign a single helper per casualty. The single-simulation pilot
        // normally notices a revive immediately. On separate workers having
        // everyone chase the same casualty can stop combat indefinitely.
        const up = room.crew.filter((p) => p.hp)
        const helping = new Set()
        for (const ally of room.crew.filter((p) => !p.hp)) {
          const helper = up
            .filter((p) => p.id !== localId && !helping.has(p.id))
            .sort((a, b) => dist(a, ally) - dist(b, ally))
          const p = helper.find((q) => q.revive?.id === ally.id) ?? helper[0]
          if (!p || helping.size >= Math.ceil(up.length / 3)) break
          helping.add(p.id)
          const yaw = bearing(p, ally)
          const near = dist(p, ally) < 1.65
          if (near && !p.revive) emit(p.id, 'press', { key: 'e', yaw })
          emit(p.id, 'input', {
            x: near ? 0 : Math.sin(yaw),
            z: near ? 0 : -Math.cos(yaw),
            yaw,
            useHeld: true,
          })
        }
        const players = Object.fromEntries(
          up.filter((p) => !helping.has(p.id)).map((p) => [p.id, p]),
        )
        // Ask the game's balance-test pilot for one decision per elf.
        // Send those inputs to the owning peers. Only the real clocks step.
        fight(
          {
            s: { ...s, players },
            sequence: 0,
            game: { input: (id, data) => emit(id, 'input', data) },
            send: (id, key, args, yaw) => emit(id, 'press', { key, yaw, ...args }),
            step() {},
          },
          1 / 30,
        )
      } else if (s.phase === 'working') {
        for (const p of room.crew) {
          if (p.id === localId) continue
          let sign = direction.get(p.id) ?? (p.i % 2 ? 1 : -1)
          if (sign * p.x > 6) sign *= -1
          direction.set(p.id, sign)
          const goal = { x: sign * 7, z: 2 + p.i }
          const yaw = bearing(p, goal)
          const d = dist(p, goal) || 1
          emit(p.id, 'input', { yaw, x: (goal.x - p.x) / d, z: (goal.z - p.z) / d })
        }
      }
      if (commands.length) await flush()
    },
  }
}
