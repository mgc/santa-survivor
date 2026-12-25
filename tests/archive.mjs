// Open the shipped gallery straight from disk. No game server, designs,
// network access or video editor is involved in this check.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const root = resolve(process.env.EVIDENCE_DIR || 'evidence/full', 'review')
const url = pathToFileURL(resolve(root, 'index.html')).href
const film = JSON.parse(await readFile(resolve(root, 'christmas-eve.json'), 'utf8'))
const browser = await chromium.launch({ headless: true })
try {
  const errors = []
  const page = await browser.newPage({ offline: true })
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (req) => {
    if (!req.url().startsWith('file:')) errors.push(req.url())
  })
  page.setDefaultTimeout(9000)
  await page.goto(url)
  const movie = page.locator('video')
  await page.waitForFunction(() => document.querySelector('video').readyState >= 1)
  const duration = await movie.evaluate((v) => v.duration)
  assert(Math.abs(duration - film.seconds) < 0.08)
  for (const prefix of ['robot-', 'barricade-']) {
    const shot = film.cuts.find((c) => c.shot?.startsWith(prefix))
    const seek = shot.time + shot.length / 2
    await movie.evaluate((v, t) => (v.currentTime = t), seek)
    await page.waitForFunction(() => {
      const v = document.querySelector('video')
      return v.readyState >= 2 && !v.seeking && v.videoWidth > 0
    })
    assert.equal(await movie.evaluate((v) => v.error), null)
  }
  await page.goto(url + '#descent')
  const ride = JSON.parse(await readFile(resolve(root, 'timber-run.json'), 'utf8'))
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.src.endsWith('timber-run.mp4') && v.readyState >= 1
  })
  assert(Math.abs((await movie.evaluate((v) => v.duration)) - ride.seconds) < 0.08)
  await movie.evaluate((v, t) => (v.currentTime = t), ride.marks['ride-7'])
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return !v.seeking && v.readyState >= 2 && v.videoWidth === 1280
  })
  const chapters = await page.locator('nav a').count()
  const shot = page.locator('figure img')
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto(url + '#recovery/log/1')
    await page.waitForSelector('#daily[aria-pressed=true]')
    assert.equal(await page.locator('button.day-row').count(), 5)
    assert.match(await page.locator('.tags').innerText(), /No gift/)
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    for (const hash of ['workshop', 'workshop/1', 'motion/3', 'last-log/6']) {
      await page.goto(url + '#' + hash)
      await page.waitForFunction(
        (h) =>
          location.hash === '#' + h &&
          document.querySelector('#section').value === h.split('/')[0] &&
          document.querySelector('#frame').value === (h.split('/')[1] || '0'),
        hash,
      )
      await shot.evaluate((i) => i.decode())
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        'overflow at ' + width,
      )
      if (await shot.evaluate((i) => i.classList.contains('single'))) {
        const r = await shot.boundingBox()
        assert(
          r.height > 120 && r.y + r.height <= height,
          hash + ' at ' + width + ' ' + JSON.stringify(r),
        )
      }
    }
    console.log(width + ' × ' + height + ' · sheets and complete frames fit')
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto(url + '#workshop')
  await page.waitForSelector('#sheet[aria-pressed=true]')
  await page.keyboard.press('ArrowRight')
  await page.waitForURL(url + '#workshop/1')
  await page.click('#sheet')
  await page.waitForURL(url + '#workshop')
  await page.click('#prev')
  await page.waitForURL(url + '#workshop/3')
  await page.click('#next')
  await page.waitForURL(url + '#workshop')
  await page.goto(url + '#catchup')
  await page.click('#daily')
  await page.waitForURL(url + '#catchup/log/5')
  const record = JSON.parse(await readFile(resolve(root, '../catchup/catchup.json'), 'utf8'))
  const gift = record.days[4].parcels.find((p) => p.forDay === 4)
  assert(gift)
  await page.click('[data-tag="' + gift.id + '"]')
  await page.waitForURL(url + '#catchup/log/5/' + gift.id)
  const tag = page.locator('.tags [aria-current]')
  const text = await tag.innerText()
  assert(text.includes('#' + gift.id + ' · ') && text.includes('Dec 23'))
  const [minute, second] = text.split('\n')[0].split(':').map(Number)
  assert(Math.abs(60 * minute + second - gift.seconds) < 0.0005)
  assert(
    await tag.evaluate((n) => {
      const row = n.getBoundingClientRect(),
        box = n.parentElement.getBoundingClientRect()
      return row.top >= box.top && row.bottom <= box.bottom
    }),
  )
  await page.keyboard.press('ArrowRight')
  await page.waitForURL(url + '#catchup/log/1')
  await page.click('nav a[href="#recovery/log/1"]')
  await page.waitForURL(url + '#recovery/log/1')
  await page.getByRole('button', { name: /Dec 21/ }).click()
  await page.waitForURL(url + '#recovery/log/2')
  await page.waitForSelector('.tags .makeup')
  assert.equal(await page.locator('.tags .makeup').count(), 3)
  await page.click('#sheet')
  await page.waitForURL(url + '#recovery')
  await page.waitForSelector('figure img')
  assert.deepEqual(errors, [])
  console.log(
    chapters + ' chapters · both decisions and the sled descent decoded · local navigation passed',
  )
} finally {
  await browser.close()
}
