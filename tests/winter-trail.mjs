// Run with pnpm test:winter-trail. Read the
// two simulated seats at the worker port and send only ordinary keyboard input.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { folder, save, until } from './driver.mjs'

const site = await preview({
  build: { outDir: '.work/winter-preview' },
  preview: { host: '127.0.0.1', port: 0 },
})
const hardware = process.env.GALLIUM_DRIVER === 'd3d12'
const browser = await chromium.launch({
  headless: !hardware,
  args: hardware
    ? ['--use-gl=angle', '--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('websocket', (socket) => errors.push(socket.url()))
  page.on('console', (event) => {
    if (event.type() === 'error' || /WebGL.*ERROR/.test(event.text())) errors.push(event.text())
  })
  const shot = (name) => page.screenshot({ path: folder + name + '.png' })
  let round, origin, player, leader
  const samples = []
  await page.exposeFunction('observeTrail', (id, me, guide) => {
    if (round !== id) {
      origin = me
      samples.length = 0
      round = id
    }
    const x = Math.sin(origin.yaw),
      z = -Math.cos(origin.yaw)
    function read(p) {
      const u = p.x - origin.x,
        v = p.z - origin.z
      return { along: x * u + z * v, side: x * v - z * u, speed: Math.hypot(p.vx, p.vz) }
    }
    player = read(me)
    leader = guide && read(guide)
    samples.push({ player, leader })
  })
  await page.addInitScript((low) => {
    if (low) localStorage.setItem('santa-survivor:low-graphics', 'yes')
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        this.addEventListener('message', ({ data: { type, data } }) => {
          if (type !== 'snap') return
          const people = Object.values(data.players)
          window.observeTrail(
            data.round,
            people.find((p) => p.i === 0),
            people.find((p) => p.i === 1),
          )
        })
      }
    }
  }, process.env.GRAPHICS_LOW === '1')
  const pace = (key) => {
    const rows = samples.map((s) => s[key]).filter((p) => p.along >= 3 && p.along <= 7)
    assert(rows.length > 12)
    return rows.reduce((sum, p) => sum + p.speed, 0) / rows.length
  }
  await page.goto(site.resolvedUrls.local[0] + '#trail')
  await until(() => leader?.along > 4, 30000, 'guide did not start')
  const hint = page.locator('#winter strong')
  assert.match(await hint.textContent(), /step aside/)
  await shot('cut')
  await until(() => leader.side > 2 && leader.speed < 0.01)
  await hint.filter({ hasText: 'Follow the track' }).waitFor()
  await shot('clear')
  const first = round
  const guide = pace('leader')
  await page.keyboard.down('w')
  await until(() => player.along > 6)
  assert.equal(await page.locator('#winter-speed').textContent(), '5.60 m/s')
  await shot('follow')
  await until(() => player.along > leader.along + 1)
  await page.keyboard.up('w')
  assert(Math.abs(player.side) < 0.1)
  const follow = pace('player')
  await page.keyboard.press('r')
  await until(() => round > first && leader?.along < 3)
  await page.keyboard.down('a')
  await until(() => player.side < -1.15)
  await page.keyboard.up('a')
  await page.keyboard.down('w')
  await until(() => player.along > 5)
  assert.equal(await page.locator('#winter-speed').textContent(), '2.18 m/s')
  await shot('fresh')
  await until(() => player.along > 8)
  await page.keyboard.up('w')
  const fresh = pace('player')
  await page.keyboard.press('[')
  await until(() => !leader && page.url().endsWith('#drifts'))
  await page.keyboard.press(']')
  await until(() => leader?.along < 3 && page.url().endsWith('#trail'))
  await save('speeds', { guide, follow, fresh, errors })
  console.log({ guide, follow, fresh, errors })
  assert.deepEqual(errors, [])
  assert(follow > 1.1 * Math.max(guide, fresh))
} finally {
  await browser.close()
  await site.close()
}
