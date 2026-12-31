// Run the production game in Chromium. Serve every URL from disk, replace
// the sync endpoint with loopback, and ingest only into a disposable D1.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { getPlatformProxy } from 'wrangler'
import { relay } from '../scripts/relay.ts'
import worker from '../worker/index.ts'
import { report, filters } from '../worker/report.ts'

const site = 'https://santa.horse'
const sync = await relay(0)
const local = await getPlatformProxy({ persist: false, remoteBindings: false, envFiles: [] })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  const db = local.env.ANALYTICS
  const migration = await readFile('migrations/0001_milestones.sql', 'utf8')
  await db.batch(
    migration
      .split(';')
      .filter((s) => s.trim())
      .map((s) => db.prepare(s)),
  )
  const context = await browser.newContext({
    // Allow the simulated HTTPS page to use the in-memory WebSocket relay.
    permissions: ['local-network-access'],
    serviceWorkers: 'block',
    viewport: { width: 960, height: 620 },
  })
  const posts = [],
    errors = []
  await context.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== site) return route.abort()
    if (url.pathname === '/api/events') {
      const headers = await req.allHeaders()
      const body = req.postData()
      const request = new Request(url, {
        method: req.method(),
        body,
        headers: {
          ...headers,
          'Content-Length': String(Buffer.byteLength(body)),
        },
      })
      const res = await worker.fetch(request, local.env)
      posts.push({ headers, packet: JSON.parse(body), status: res.status })
      return route.fulfill({ status: res.status })
    }
    const path = 'dist' + (url.pathname === '/' ? '/index.html' : url.pathname)
    await route.fulfill({ path }).catch(() => route.abort())
  })
  await context.addInitScript((url) => {
    Object.defineProperty(navigator, 'webdriver', { value: false })
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('error', (e) => console.error('Worker error', e.message))
        this.addEventListener('message', ({ data }) => {
          if (data?.type === 'error') console.error(data.data)
        })
      }
      postMessage(message, ...args) {
        if (message?.url && 'practice' in message) message = { ...message, url }
        super.postMessage(message, ...args)
      }
    }
  }, sync.url)
  const page = await context.newPage()
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e.message)
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 500))
  })
  page.on('requestfailed', (r) => console.error('failed', r.url(), r.failure()))
  page.setDefaultTimeout(60000)
  const lobby = '#lobby:not([aria-busy]) ~ #room #invite'
  await page.goto(site + '/?new')
  await page.locator(lobby + ':visible, #error:not([hidden])').waitFor()
  assert.equal(
    await page.locator('#error').isHidden(),
    true,
    await page.locator('#error').innerText(),
  )
  const room = new URL(page.url()).hash.slice(1)
  assert.ok(room)
  const player = await page.evaluate(() => localStorage.getItem('santa-survivor:analytics'))
  assert.ok(player && player !== 'off')
  await page.locator('#ready').click()
  await page.locator('#solo-continue').click()
  const read = () => report(db, filters(new URLSearchParams(), Math.floor(Date.now() / 1000)))
  await waitFor(async () => (await read()).games.length)
  const first = await read()
  assert.equal(first.visits.played, 1)
  assert.equal(first.games[0].games, 1)
  assert.equal(first.players[0].players, 1)
  // Only accelerate the local test room. Let the real coordinator settle
  // bedtime, advance to the morning, and resolve the last elf falling.
  const handle = await sync.repo.find(room)
  await waitFor(() => handle.doc().world.phase === 'working')
  assert(!JSON.stringify(handle.doc()).includes(player))
  await handle.change((doc) => {
    doc.world.players[doc.coordinator].sleepRound = doc.world.round
  })
  await waitFor(async () => (await read()).games[0].night === 1)
  await handle.change((doc) => {
    doc.world.deadline = doc.world.started
    doc.world.bank = 0
  })
  await waitFor(() => handle.doc().world.phase === 'working' && handle.doc().world.day === 2)
  await handle.change((doc) => {
    doc.world.players[doc.coordinator].hp = 0
  })
  await page.locator('#again').click()
  await waitFor(async () => (await read()).games[0].again === 1)
  assert.equal((await read()).games[0].outcome, 'defeat')
  await page.locator('#ready').click()
  await page.locator('#solo-continue').click()
  await waitFor(async () => (await read()).games.length === 2)
  const replay = await read()
  assert.equal(replay.players[0].players, 1)
  assert.equal(replay.players[0].repeaters, 0)
  // Opting out in Controls must disable the other tab, too.
  const second = await context.newPage()
  await second.goto(site + '/?new')
  await second.locator(lobby).waitFor()
  assert.equal(
    await second.evaluate(() => localStorage.getItem('santa-survivor:analytics')),
    player,
  )
  await second.locator('#info').click()
  await second.locator('#about').waitFor()
  assert.doesNotMatch(await second.locator('#about').innerText(), /analytics|share game statistics/i)
  await second.keyboard.press('Escape')
  await page.bringToFront()
  await page.keyboard.press('h')
  await page.locator('[data-analytics][aria-checked="true"]').click()
  await page.locator('[data-analytics][aria-checked="false"]').waitFor()
  assert.equal(await second.evaluate(() => localStorage.getItem('santa-survivor:analytics')), 'off')
  await second.bringToFront()
  await page.waitForTimeout(450)
  const before = posts.length
  await second.locator('#ready').click()
  await second.locator('#solo-continue').click()
  await second.locator('#lobby').waitFor({ state: 'hidden' })
  await second.keyboard.press('h')
  await second.locator('[data-analytics][aria-checked="false"]').waitFor()
  await page.evaluate(() => dispatchEvent(new Event('error')))
  await page.waitForTimeout(750)
  assert.equal(posts.length, before)
  assert.deepEqual(errors, [])
  for (const { headers, packet, status } of posts) {
    assert.equal(status, 204)
    assert.equal(headers.referer, undefined)
    assert.equal(headers.cookie, undefined)
    assert(!JSON.stringify(packet).includes(room))
    assert(!JSON.stringify(packet).includes(site))
    assert.notEqual(packet.build, 'unknown')
  }
  console.log(
    'One player, two games, one night, one defeat and one replay vote. Opt-out suppressed the next start.',
  )
} finally {
  await browser.close()
  await sync.close()
  await local.dispose()
}

async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw Error('Timed out waiting for analytics test step ' + check)
}
