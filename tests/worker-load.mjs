// Isolate the tick's document comparison and local snapshot transport. No
// renderer, WebSocket, Automerge commits or browser automation per message.
import { Snapshots, readSnapshot } from '../src/coop/snapshot.ts'
import { Shift } from '../src/game/shift.ts'
import { Projection } from '../src/coop/state.ts'
import { tune } from '../src/game/rules.ts'

function run(port, { world, ticks, paced, baseline }) {
  const game = new Shift(553)
  game.s = world
  const s = game.s
  const snapshots = new Snapshots()
  const projection = new Projection()
  projection.remember(game)
  const crew = Object.values(s.players)
  const project = new Float64Array(ticks)
  const post = new Float64Array(ticks)
  const sent = new Float64Array(ticks)
  const start = performance.now()
  let i = 0,
    changed = 0
  function tick() {
    // Repeat motion, new effects, collection and expiry against a fixed
    // population. Never include scene generation in the measured stages.
    do {
      s.now += 1000 / tune.hz
      s.serial += 4096
      for (const p of crew) {
        p.ack++
        p.yaw += 0.001
        p.x += 0.01
      }
      for (const e of s.enemies) e.z += 0.01
      if (i % 45 === 0) s.patches.wood ^= 1
      if (s.flashes.length && i % 3 === 0) {
        s.flashes.push({ ...s.flashes.shift(), id: s.serial, at: s.now })
      }
      if (s.blood.length && i % 90 === 0) {
        s.blood.shift()
        s.blood.push([++s.serial, s.now, 10, 10, 0, 0, 15])
      }
      if (s.corpses.length && i % 240 === 0) {
        s.corpses.push({ ...s.corpses.shift(), id: ++s.serial, at: s.now })
      }
      const a = performance.now()
      if (projection.changes(game).length) changed++
      const b = performance.now()
      port.postMessage({ type: 'snap', data: baseline ? s : snapshots.encode(s) })
      const c = performance.now()
      project[i] = b - a
      post[i] = c - b
      sent[i] = performance.timeOrigin + b
      i++
    } while (!paced && i < ticks && i % 8)
    if (i === ticks) {
      port.onmessage = ({ data }) => run(port, data)
      port.postMessage({ project, post, changed, sent })
    } else if (paced) setTimeout(tick, start + (i * 1000) / tune.hz - performance.now())
  }
  port.onmessage = tick
  tick()
}

if (typeof window === 'undefined') {
  self.onmessage = ({ data }) => run(self, data)
  self.postMessage('ready')
} else {
  let worker
  window.profile = (options) =>
    new Promise((resolve, reject) => {
      const { ticks, paced, loopback, baseline } = options
      const channel = loopback && new MessageChannel()
      // Reuse the warmed worker so Wasm and module startup stay out of the trace.
      const ready = !!worker
      const port = channel ? channel.port1 : (worker ??= new Worker('/load.js', { type: 'module' }))
      if (!channel) port.onerror = (e) => reject(Error(e.message))
      const read = new Float64Array(ticks)
      const received = new Float64Array(ticks)
      const gaps = new Float64Array(ticks - 1)
      let i = 0,
        last,
        snapshot
      port.onmessage = (event) => {
        const t = performance.now()
        const message = event.data
        if (message === 'ready') return port.postMessage(options)
        if (message.type === 'snap') {
          snapshot = baseline ? message.data : readSnapshot(message.data, snapshot)
          const end = performance.now()
          read[i] = end - t
          received[i] = performance.timeOrigin + end
          if (i) gaps[i - 1] = t - last
          last = t
          if (++i % 8 === 0 && !paced && i < ticks) port.postMessage(null)
        } else {
          if (channel) {
            channel.port1.close()
            channel.port2.close()
          }
          // Read samples back via Playwright only after the GC trace ends.
          window.results = () => ({
            count: i,
            changed: message.changed,
            last: snapshot.now,
            read: [...read],
            delivery: Array.from(received, (t, i) => t - message.sent[i]),
            project: [...message.project],
            post: [...message.post],
            gaps: [...gaps],
          })
          resolve()
        }
      }
      if (channel) run(channel.port2, structuredClone(options))
      else if (ready) port.postMessage(options)
    })
}
