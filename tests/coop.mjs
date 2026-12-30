// The real compiled browser worker and WebSocket relay, with no renderer,
// clock manipulation, privileged messages or external services.
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { relay } from '../scripts/relay.ts'
import { Shift } from '../src/game/shift.ts'
import { readSnapshot } from '../src/coop/snapshot.ts'
import { createDoc } from '../src/coop/state.ts'

const sync = await relay(0)
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch({ args: ['--disable-background-timer-throttling'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(12000)
  page.on('console', (e) => console.log(e.text()))
  await page.addInitScript({ content: `window.readSnapshot = ${readSnapshot}` })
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
          if (type === 'snap') worker.s = readSnapshot(data, worker.s)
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
  const runId = await page.evaluate(() => clients.a.s.runId)
  assert.ok(runId && runId !== (await page.evaluate(() => clients.a.room)))
  assert.equal(await page.evaluate(() => clients.b.s.runId), runId)
  assert.equal(await page.evaluate(() => clients.b.s.startCrew), 2)
  await page.evaluate(() => clients.b.send('input', { x: 0, z: -1 }))
  await wait(() => clients.a.s.players.b.z < 14.6)
  // Both workers have processed real packets. A connection span per
  // message would grow the browser's performance timeline all game.
  assert.equal(page.workers().length, 2)
  for (const worker of page.workers()) {
    const spans = await worker.evaluate(
      () =>
        performance
          .getEntriesByType('measure')
          .filter((e) => e.name.includes('subduction_core::connection::manager')).length,
    )
    assert.equal(spans, 0)
  }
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
  assert.deepEqual(
    await page.evaluate(() => [...new Set(Object.values(clients).map((w) => w.s.runId))]),
    [runId],
  )
  assert.equal(await page.evaluate(() => clients.d.s.startCrew), 2)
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
  await page.evaluate(() => clients.red.send('practice', { foe: 'bear' }))
  await wait(() => clients.blue.s.trial.kind === 'bear')
  await page.evaluate(() => clients.red.send('practice', { start: true }))
  await wait(() => clients.blue.s.drill === 'live')
  const fight = await page.evaluate(() => clients.blue.s.runId)
  assert.ok(fight && fight === (await page.evaluate(() => clients.red.s.runId)))
  await page.evaluate(() => {
    for (const w of [clients.red, clients.blue]) w.send('press', { key: 'draw' })
  })
  await wait(() =>
    [clients.red, clients.blue].every(
      (w) =>
        w.s.players.red.drawing &&
        w.s.players.blue.drawing &&
        w.s.now - Math.max(w.s.players.red.drawing.at, w.s.players.blue.drawing.at) >= 1500,
    ),
  )
  await page.evaluate(() => {
    for (const [id, w] of [
      ['red', clients.red],
      ['blue', clients.blue],
    ]) {
      const p = w.s.players[id],
        e = w.s.enemies[0]
      w.send('press', { key: 'loose', yaw: Math.atan2(e.x - p.x, p.z - e.z) - 0.05 })
    }
  })
  await wait(() =>
    [clients.red, clients.blue].every(
      (w) =>
        w.s.enemies[0]?.hp === 48 &&
        w.s.trial.score === 96 &&
        Object.values(w.s.arrows).filter((a) => a.impact?.enemy).length === 2,
    ),
  )
  assert.equal(await page.evaluate(() => clients.red.s.trial.score), 96)
  await page.evaluate(() => clients.blue.send('practice', { reset: true }))
  await wait(() =>
    [clients.red, clients.blue].every(
      (w) =>
        w.s.drill === 'ready' &&
        w.s.enemies[0]?.hp === 144 &&
        !Object.keys(w.s.arrows).length &&
        Object.values(w.s.players).every((p) => !p.drawing),
    ),
  )
  console.log('Simultaneous arrows merged, practice reset reached both peers')
  assert.equal(await page.evaluate(() => clients.blue.s.runId), undefined)
  await page.evaluate(() => clients.blue.send('practice', { start: true }))
  await wait(() => clients.red.s.runId && clients.blue.s.runId === clients.red.s.runId)
  assert.notEqual(await page.evaluate(() => clients.blue.s.runId), fight)

  // Seed a working shift with a placed sled within reach of both spawns.
  // Once the workers join, all changes come through normal game controls.
  const game = new Shift(42)
  const now = Date.now()
  for (const id of ['red', 'blue']) game.join(id, now)
  for (const id of ['red', 'blue']) game.press(id, { key: 'ready', seq: 1, round: 0, yaw: 0 }, now)
  game.s.sleds.push({
    id: ++game.s.serial,
    x: (game.s.players.red.x + game.s.players.blue.x) / 2,
    z: 14.9,
    vx: 0,
    vz: 0,
    yaw: 0,
    riders: [],
    pusher: '',
    cargo: [],
  })
  const seeded = await sync.repo.create(createDoc(game, 'red'))
  await page.evaluate((room) => {
    for (const w of Object.values(clients)) w.terminate()
    window.clients = {}
    start('red', room)
    start('blue', room)
  }, seeded.documentId)
  await wait(() => Object.values(clients).every((w) => w.s?.sleds.length === 1))
  await page.evaluate(() => {
    for (const w of Object.values(clients)) w.send('press', { key: 'ride' })
  })
  await wait(() =>
    Object.values(clients).every(({ s }) => s.sleds.length === 1 && s.sleds[0].riders.length === 2),
  )
  await page.evaluate(() => start('watch', clients.red.room))
  await wait(() => clients.watch.s?.sleds[0].riders.length === 2)
  const seats = await page.evaluate(() =>
    Object.values(clients).map(({ s }) => ({
      order: s.sleds[0].riders,
      gap: Math.abs(s.players.red.x - s.players.blue.x),
    })),
  )
  for (const { order, gap } of seats) {
    assert.deepEqual(order, seats[0].order)
    assert.ok(gap > 0.79)
  }
  await page.evaluate(() => {
    clients.red.send('press', { key: 'ride' })
    clients.blue.send('press', { key: 'ride' })
  })
  await wait(() =>
    Object.values(clients).every(
      ({ s }) => !s.players.blue.sled && !s.players.red.sled && !s.sleds[0].riders.length,
    ),
  )
  await page.evaluate(() => {
    clients.red.send('press', { key: 'ride' })
    clients.blue.send('press', { key: 'push' })
  })
  await wait(() =>
    Object.values(clients).every(
      ({ s }) =>
        s.sleds[0].pusher === 'blue' && s.players.blue.pushing && s.sleds[0].riders[0] === 'red',
    ),
  )
  await page.evaluate(() => {
    window.driving = setInterval(() => {
      clients.blue.send('input', { x: 0, z: -1 })
      clients.red.send('input', { x: 1, z: 0 })
    }, 65)
  })
  await wait(() => Object.values(clients).every(({ s }) => s.sleds[0].z < 11))
  await page.evaluate(() => {
    clearInterval(window.driving)
    clients.blue.send('input', { x: 0, z: 0 })
    clients.blue.send('press', { key: 'push' })
    window.driving = setInterval(() => clients.red.send('input', { x: 1, z: 0 }), 65)
  })
  await wait(() => Object.values(clients).every(({ s }) => s.sleds[0].x - s.players.blue.x > 4))
  await page.evaluate(() => {
    clearInterval(window.driving)
    clients.red.send('input', { x: 0, z: 0 })
  })
  await wait(() =>
    Object.values(clients).every(({ s }) => s.sleds[0].vx === 0 && s.sleds[0].vz === 0),
  )
  const positions = await page.evaluate(() =>
    Object.values(clients).map(({ s }) => {
      const [v] = s.sleds
      return {
        count: s.sleds.length,
        x: v.x,
        z: v.z,
        riders: v.riders,
        pusher: v.pusher,
        attached: s.players.blue.sled,
        pushing: s.players.blue.pushing,
      }
    }),
  )
  for (const v of positions) {
    assert.deepEqual(v, positions[0])
    assert.equal(v.count, 1)
    assert.deepEqual(v.riders, ['red'])
    assert.equal(v.pusher, '')
    assert.equal(v.attached, 0)
    assert.equal(v.pushing, false)
  }
  console.log(
    'Two riders, guest pushing, G release and steering handoff agreed across three workers',
  )
} finally {
  await browser.close()
  await sync.close()
  await server.close()
}
