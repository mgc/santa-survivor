// Local, synthetic transport delay with real browsers and the normal room.
// Delay ordered bytes in each direction. The relay never decodes the payload.
import { createServer, connect } from 'node:net'
import { once } from 'node:events'
import { browserGame } from './browser-game.mjs'
import {
  driver,
  ready,
  sleep,
  keys,
  look,
  shots,
  until,
  agree,
  assert,
  save,
  dist,
} from './driver.mjs'

const host = '127.0.0.1'
const links = new Set()
let stallUntil = 0
const relay = createServer((downstream) => {
  const upstream = connect({ host, port })
  function direction(from, to, client) {
    from.setNoDelay(true)
    links.add(from)
    let seq = 0
    const queue = []
    function flush() {
      while (queue.length && queue[0].due <= performance.now()) {
        const { chunk } = queue.shift()
        if (!to.destroyed) to.write(chunk)
      }
      if (queue.length) setTimeout(flush, Math.max(1, Math.ceil(queue[0].due - performance.now())))
    }
    from.on('data', (chunk) => {
      // Each leg takes 32–48 ms, varying out of phase with the other leg.
      // All pending bytes in a stalled stream resume in order.
      const delay = 40 + 8 * Math.sin(++seq * (client ? 0.69 : 0.57))
      const now = performance.now()
      const due = Math.max(now + delay, client ? stallUntil : 0)
      queue.push({ chunk, due })
      if (queue.length === 1) flush()
    })
    from.on('error', () => from.destroy())
    from.on('close', () => {
      links.delete(from)
      to.destroy()
    })
  }
  direction(downstream, upstream, true)
  direction(upstream, downstream, false)
})
relay.listen(0, host)
await once(relay, 'listening')

const audience = host + ':' + relay.address().port
const game = await browserGame({ audience })
const port = Number(new URL(game.room.url).port)
const d = await driver(game, { relay: 'ws://' + audience })
try {
  const [red, blue] = await d.pair()
  await ready(d.crew)
  const deadline = red.s.deadline
  const other = () => blue.s.players[red.p.id]
  // Acknowledgements are local. Measure what the other browser actually sees.
  const samples = []
  for (const yaw of [0.55, -0.5, 0.8, -0.3, Math.PI]) {
    const start = performance.now()
    await look(red, yaw)
    await until(() => Math.abs(Math.sin((other().yaw - yaw) / 2)) < 0.02, 3500, 'remote turn')
    samples.push(Math.round(performance.now() - start))
  }
  await keys(red, 'w')
  await until(() => red.p.vz > 4 && other().vz > 4)
  const start = red.p
  const pause = 1400
  stallUntil = performance.now() + pause
  await sleep(400)
  await keys(red)
  await until(() => red.p.vz === 0, 800, 'local stop')
  const stopped = red.p
  assert(dist(stopped, start) > 1)
  assert(dist(stopped, other()) > 0.5, 'remote peer should lag while upstream is stalled')
  assert(performance.now() < stallUntil)
  await agree(
    d.crew,
    (a) => {
      const p = a.s.players[red.p.id]
      return p.vz === 0 && dist(p, stopped) < 0.02
    },
    4500,
    'peers did not converge after the stall',
  )
  await shots(d.crew, 'after-stall')
  await keys(red, 's')
  await until(() => other().vz < -4)
  await keys(red)
  await until(() => red.p.vz === 0 && other().vz === 0 && dist(red.p, other()) < 0.02)
  assert(dist(stopped, red.p) > 0.1)
  assert(d.crew.every((q) => q.s.deadline === deadline))
  assert.deepEqual(d.errors, [])
  const report = {
    mode: 'latency',
    setup: '32–48 ms each way between each browser worker and the local relay',
    turnMs: samples,
    upstreamStallMs: pause,
    localTravel: dist(stopped, start),
    network: d.network(),
    errors: d.errors,
  }
  await save('latency', report)
  console.log('Local stop, remote recovery and resumed input passed', report)
} catch (error) {
  console.error(error)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  relay.close()
  for (const socket of links) socket.destroy()
  await game.close()
}
