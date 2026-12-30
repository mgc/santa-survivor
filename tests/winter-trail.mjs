// Read the simulated seats at the worker port and use the preview's own controls.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { folder, save, until } from './driver.mjs'
import { squall } from '../src/game/snowpack.ts'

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
  let round, origin, player, leader, outfit
  const samples = []
  await page.exposeFunction('observeTrail', (id, me, guide, gear) => {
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
      return {
        x: p.x,
        z: p.z,
        along: x * u + z * v,
        side: x * v - z * u,
        speed: Math.hypot(p.vx, p.vz),
      }
    }
    player = read(me)
    leader = guide && read(guide)
    outfit = gear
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
            {
              shoes: data.owned.includes('shoes'),
              hitched: !!data.sleds[0]?.hitched,
              day: data.day,
              weather: data.weather,
              lastStormDay: data.lastStormDay,
              phase: data.phase,
              started: data.started,
              deadline: data.deadline,
              now: data.now,
            },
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

  // Compare the same untracked section of Timber Run across five dawns.
  // The first click must leave the mouse free to select the next morning.
  await page.evaluate(() => document.exitPointerLock())
  await page.locator('#winter a[href="#timber"]').click()
  await until(() => !leader && origin.x === 11 && origin.z === -69.5)
  const depth = page.locator('#winter-depth')
  const days = page.locator('#winter-days')
  await depth.filter({ hasText: '1.32 m deep' }).waitFor()
  const morning = async (day, expected) => {
    const before = round,
      at = origin
    if (day === 5) await page.keyboard.press('5')
    else
      await days.getByRole('button', { name: 'Day ' + day, exact: true }).click({ timeout: 5000 })
    await until(() => round > before)
    await depth.filter({ hasText: expected + ' m deep' }).waitFor()
    assert.equal(outfit.day, day)
    assert.equal(await days.locator('[aria-pressed="true"]').textContent(), String(day))
    assert(Math.hypot(origin.x - at.x, origin.z - at.z) < 1e-6)
  }
  await morning(4, '1.32')
  await morning(5, '0.71')
  await morning(6, '0.32')
  await morning(7, '0.00')
  await morning(12, '0.00')
  await morning(1, '0.00')
  await morning(2, '0.00')
  assert.equal(outfit.weather, 'storm')
  assert(squall(outfit) < 0.1)
  await morning(3, '1.32')
  const toggleStorm = async (day) => {
    const before = round
    await page
      .locator('#winter-weather')
      .getByRole('button', { name: 'Day ' + day + ' storm' })
      .click()
    await until(() => round > before)
  }
  await toggleStorm(3)
  assert.equal(outfit.lastStormDay, 2)
  assert.equal(squall(outfit), 1, 'full blizzard from the first frame')
  await page.locator('#winter strong').filter({ hasText: 'Day 3 · Second blizzard' }).waitFor()
  await depth.filter({ hasText: '1.32 m deep' }).waitFor()
  await shot('back-to-back')
  await toggleStorm(2)
  assert.equal(outfit.lastStormDay, undefined)
  assert(squall(outfit) < 0.1)
  await toggleStorm(2)
  await morning(5, '1.32')
  await morning(6, '0.71')
  await toggleStorm(3)
  await morning(3, '1.32')
  await page.locator('#winter a[href="#drifts"]').click()
  await until(() => origin.x === 13.5 && origin.z === -44)
  await page.keyboard.down('w')
  await until(() => player.along >= 4)
  await page.keyboard.up('w')
  await until(() => player.speed < 0.01)
  assert.equal(await depth.textContent(), '1.62 m deep')
  await shot('ridge')
  // Switch equipment on top of the same crest. Combining the two vehicles
  // must put the elf in front with the sled on the traces, ready to ride.
  await page.evaluate(() => document.exitPointerLock())
  const kit = page.locator('#winter-gear')
  const equip = async (name, key) => {
    const before = round
    const { x, z } = player
    if (key) await page.keyboard.press(key)
    else await kit.getByRole('button', { name }).click({ timeout: 5000 })
    await until(() => round > before)
    assert(Math.hypot(origin.x - x, origin.z - z) < 0.03)
  }
  await equip('Snowshoes')
  assert(outfit.shoes && !origin.pushing)
  await equip('Sled')
  assert(outfit.shoes && origin.pushing && origin.sled)
  await equip('Horse')
  assert(outfit.hitched && origin.horse === 'front' && !origin.sled)
  await morning(5, '0.87')
  assert(outfit.hitched && outfit.shoes && origin.horse === 'front')
  await shot('tow')
  await equip('Sled', 'Shift+2')
  assert(!outfit.hitched && origin.horse === 'front')
  await page.keyboard.down('w')
  await until(() => player.speed > 4 && player.along > 1)
  await page.keyboard.up('w')
  await until(() => player.speed < 0.01)
  await equip('Boots', 'b')
  assert(!outfit.shoes && !origin.sled && !origin.horse)
  await page.keyboard.press('r')
  await until(() => origin.z === -44)
  assert.equal(outfit.day, 5)
  await save('speeds', { guide, follow, fresh, errors })
  console.log({ guide, follow, fresh, errors })
  assert.deepEqual(errors, [])
  assert(follow > 1.1 * Math.max(guide, fresh))
} finally {
  await browser.close()
  await site.close()
}
