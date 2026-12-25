// Local, synthetic transport delay with real browsers and the normal room.
// Delay ordered bytes in each direction. The relay never decodes the payload.
import { createServer, connect } from 'node:net'
import { once } from 'node:events'
import { port } from '../src/endpoint.ts'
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
import { start } from './parcel.mjs'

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

const samples = []
function observe(a, socket) {
  const waiting = new Map()
  const elapsed = []
  samples[a.i] = elapsed
  let last = 0
  socket.on('framesent', () => {
    if (a.input && last < a.input.seq) {
      last = a.input.seq
      waiting.set(last, performance.now())
    }
  })
  socket.on('framereceived', () => {
    if (!a.p?.ack) return
    const ack = a.p.ack
    if (waiting.has(ack)) elapsed.push(performance.now() - waiting.get(ack))
    for (const seq of waiting.keys()) {
      if (seq > ack) break
      waiting.delete(seq)
    }
  })
}
function timings(values) {
  const sorted = values.toSorted((a, b) => a - b)
  const ms = (q) => +sorted[Math.ceil(q * sorted.length) - 1].toFixed(1)
  assert(sorted.length >= 200)
  assert(ms(0.5) > 60 && ms(0.5) < 250)
  return { count: sorted.length, median: ms(0.5), p95: ms(0.95), worst: ms(1) }
}

let d
try {
  d = await driver('http://' + host + ':' + relay.address().port + '/', { onSocket: observe })
  const [red, blue] = await d.pair()
  const report = {
    mode: 'latency',
    clock: 'live',
    setup:
      'Production room through a local delay of 32–48 ms each way. Input to observed server acknowledgement includes simulation and browser scheduling. The final upstream stall is excluded from those timings.',
    errors: d.errors,
  }
  await ready(d.crew)
  await start(d, report)
  report.ackMs = samples.map(timings)
  assert.deepEqual(red.s.parked, blue.s.parked)
  console.log('Movement acknowledgements (ms)', report.ackMs)

  // While Red walks away from the deck, stall ONLY the upstream path. Both
  // clients still receive the room's positions, timer and acknowledgements.
  await look(red, Math.PI)
  await keys(red, 'w')
  await until(() => red.p.vz > 4)
  const startPose = red.p
  const pause = 1400
  stallUntil = performance.now() + pause
  const other = () => blue.s.players[red.p.id]
  await sleep(850)
  const stopped = red.p
  const ack = stopped.ack
  const travelled = dist(startPose, stopped)
  assert(travelled > 1 && travelled < 3.6)
  assert.equal(stopped.vz, 0)
  assert.equal(dist(other(), stopped), 0)
  const before = red.s.now
  await keys(red)
  await sleep(345)
  assert.equal(red.p.ack, ack)
  assert.equal(dist(stopped, red.p), 0)
  assert(red.s.now > before + 200)
  const quiet = red.s.now - before
  await agree(d.crew, (q) => q.s.players[red.p.id].ack > ack && q.s.players[red.p.id].vz === 0)
  await sleep(500)
  assert.equal(dist(red.p, other()), 0)
  assert(dist(red.p, stopped) < 0.36)
  const late = dist(red.p, stopped)
  await shots(d.crew, 'after-stall')
  // Fresh movement still works on the original seat and old deadline.
  const prev = red.p
  await keys(red, 's')
  await until(() => other().vz < -4)
  await keys(red)
  await agree(d.crew, (q) => q.s.players[red.p.id].vz === 0)
  assert(dist(prev, red.p) > 0.1)
  assert.equal(red.s.deadline, blue.s.deadline)
  assert.deepEqual(red.s.parked, blue.s.parked)
  assert.deepEqual(d.errors, [])
  report.stall = {
    upstreamMs: pause,
    travelToStop: +travelled.toFixed(3),
    observedStillMs: quiet,
    travelAfterFlush: +late.toFixed(3),
    inputResumed: true,
    sameDeadline: true,
  }
  report.network = d.network()
  await save('latency', report)
  console.log('passed latency', report.stall)
} catch (error) {
  console.error(error)
  if (d) await d.debug()
  process.exitCode = 1
} finally {
  if (d) await d.browser.close()
  relay.close()
  for (const socket of links) socket.destroy()
}
