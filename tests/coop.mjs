// The real compiled browser worker and WebSocket relay, with no renderer,
// clock manipulation, privileged messages or external services.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { relay } from '../scripts/relay.mjs'

const sync = await relay(0)
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({ args: ['--disable-background-timer-throttling'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('console', (e) => console.log(e.text()))
  await page.goto(server.resolvedUrls.local[0] + 'car.svg')
  await page.evaluate(
    ({ file, url }) => {
      window.clients = {}
      window.start = (id, room = '', practice = false) => {
        const worker = new Worker('/assets/' + file, { type: 'module' })
        clients[id] = worker
        worker.onerror = (e) => console.error(e.message)
        worker.onmessage = ({ data: { type, data } }) => {
          if (type === 'ready') worker.postMessage({ room, id, url, practice })
          if (type === 'snap') worker.s = data
          if (type === 'join') worker.room = data.roomId
          if (type === 'error') console.error(data)
        }
        let seq = 0
        worker.send = (type, extra) =>
          worker.postMessage({
            type,
            data: { round: worker.s.round, seq: ++seq, yaw: 0, ...extra },
          })
      }
      start('a')
    },
    { file: readdirSync('dist-game/assets').find((v) => /^worker-.*\.js$/.test(v)), url: sync.url },
  )
  const wait = (fn) => page.waitForFunction(fn)
  await wait(() => clients.a.s)
  await page.evaluate(() => start('b', clients.a.room))
  await wait(() => clients.b.s && clients.a.s.players.b)
  await page.evaluate(() => {
    for (const w of Object.values(clients)) w.send('press', { key: 'ready' })
  })
  await wait(() => Object.values(clients).every((w) => w.s.phase === 'working'))
  await page.evaluate(() => clients.b.send('input', { x: 0, z: -1 }))
  await wait(() => clients.a.s.players.b.z < 14.6)
  await page.evaluate(() => start('c', clients.a.room))
  await wait(() => clients.c.s?.players.b.z < 14.6)
  await page.evaluate(() => {
    for (const id of ['e', 'f']) start(id, clients.b.room)
  })
  await wait(() =>
    Object.values(clients).every((w) => w.s && Object.keys(w.s.players).length === 5),
  )
  console.log('Campaign started, movement reached a late joiner')
  await page.evaluate(() => clients.a.terminate())
  await wait(() => !clients.b.s.players.a.connected && !clients.c.s.players.a.connected)
  await page.evaluate(() => start('d', clients.b.room))
  await wait(() => clients.d.s?.phase === 'working' && clients.c.s.players.d)
  await page.evaluate(() => start('a', clients.b.room))
  await wait(() =>
    Object.values(clients).every(
      (w) => w.s && Object.values(w.s.players).filter((p) => p.connected).length === 6,
    ),
  )
  assert.equal(
    await page.evaluate(() => new Set(Object.values(clients.d.s.players).map((p) => p.i)).size),
    6,
  )
  console.log(
    'Surviving coordinator admitted another player and restored the original seat in a six-player room',
  )
  await page.evaluate(() => {
    for (const w of Object.values(clients)) w.terminate()
    start('red', '', true)
  })
  await wait(() => clients.red.s?.drill === 'ready')
  await page.evaluate(() => start('blue', clients.red.room))
  await wait(() => clients.blue.s && clients.red.s.players.blue)
  await page.evaluate(() => {
    for (const w of [clients.red, clients.blue]) w.send('practice', { kit: 4 })
  })
  await wait(() =>
    [clients.red, clients.blue].every((w) =>
      Object.values(w.s.players).every((p) => p.hand?.kind === 'bow'),
    ),
  )
  await page.evaluate(() => clients.red.send('practice', { start: true }))
  await wait(() => clients.blue.s.drill === 'live')
  await page.evaluate(() => {
    for (const [id, w] of [
      ['red', clients.red],
      ['blue', clients.blue],
    ]) {
      const p = w.s.players[id],
        e = w.s.enemies[0]
      w.send('press', { key: 'click', yaw: Math.atan2(e.x - p.x, p.z - e.z) })
    }
  })
  await wait(() =>
    [clients.red, clients.blue].every((w) => w.s.enemies[0]?.hp === 44 && w.s.trial.score === 48),
  )
  assert.equal(await page.evaluate(() => clients.red.s.trial.score), 48)
  await page.evaluate(() => clients.blue.send('practice', { reset: true }))
  await wait(() => clients.red.s.drill === 'ready' && clients.red.s.enemies[0]?.hp === 92)
  console.log('Simultaneous arrows merged, practice reset reached both peers')
} finally {
  await browser.close()
  await sync.close()
  await server.close()
}
