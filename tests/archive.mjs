// Open the shipped gallery straight from disk. No game server, designs,
// network access or video editor is involved in this check.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sceneId } from './trailer/captions.mjs'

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
  const trailer = JSON.parse(await readFile(resolve(root, 'santa-survivor-trailer.json'), 'utf8'))
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.src.endsWith('santa-survivor-trailer.mp4') && v.readyState >= 1
  })
  assert(
    trailer.seconds <= 90 &&
      Math.abs((await movie.evaluate((v) => v.duration)) - trailer.seconds) < 0.05,
  )
  assert.equal(await page.locator('#scene option').count(), trailer.cuts.length + 1)
  for (const event of ['axe', 'pick', 'gift', 'bite', 'push', 'lane', 'throw']) {
    const frame = trailer.cuts.find((q) => q.anchor === event)
    await page.selectOption('#scene', String(frame.time))
    await page.waitForFunction((time) => {
      const v = document.querySelector('video')
      return (
        v.readyState >= 2 &&
        !v.seeking &&
        v.videoWidth === 1920 &&
        Math.abs(v.currentTime - time) < 0.04
      )
    }, frame.time)
    assert.equal(await movie.evaluate((v) => v.error), null)
    assert.equal(page.url(), url + '#trailer/' + sceneId(frame))
  }
  // A shared link must land on the requested shot from a cold load. Check
  // native CC offline, including the scream on the bear's impact.
  await page.goto(url + '#trailer/bear')
  await page.reload()
  const bear = trailer.cuts.find((q) => q.take === 'bear')
  await page.waitForFunction((t) => {
    const v = document.querySelector('video')
    return v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - t) < 0.04
  }, bear.time)
  assert.equal(await movie.evaluate((v) => v.paused), true)
  await movie.evaluate((v) => {
    v.textTracks[0].mode = 'showing'
    v.currentTime += 3
  })
  await page.waitForFunction(() => {
    const c = document.querySelector('video').textTracks[0]
    return c.activeCues?.[0]?.text === '[Elf screams]'
  })
  const cc = await movie.evaluate((v) =>
    Array.from(v.textTracks[0].cues, (cue) => [cue.startTime, cue.endTime]),
  )
  assert.equal(cc.length, trailer.cuts.some((cut) => cut.take === 'collision') ? 27 : 26)
  for (const [i, [start, end]] of cc.entries()) {
    assert(start >= (cc[i - 1]?.[1] ?? 0) && end > start && end <= trailer.seconds)
  }
  for (const [chapter, id] of [
    ['mill', 'mill-sound'],
    ['flock', 'crows'],
  ]) {
    const proof = JSON.parse(await readFile(resolve(root, '..', id, id + '.json'), 'utf8'))
    await page.goto(url + '#' + chapter)
    await page.waitForFunction((file) => {
      const sample = document.querySelector('video')
      return sample?.src.endsWith(file) && sample.readyState >= 1
    }, proof.mix.file)
    const clip = await movie.evaluate((v) => ({
      duration: v.duration,
      width: v.videoWidth,
      height: v.videoHeight,
    }))
    assert(Math.abs(clip.duration - proof.mix.seconds) < 0.35)
    assert(clip.width >= 1280 && clip.height >= 720)
    const seek =
      chapter === 'mill'
        ? proof.mix.cues.mill[0]
        : proof.views.find((v) => v.name === 'hit').seconds
    await movie.evaluate((v, t) => (v.currentTime = t), seek)
    await page.waitForFunction(() => {
      const v = document.querySelector('video')
      return !v.seeking && v.readyState >= 2
    })
    assert.equal(await movie.evaluate((v) => v.error), null)
  }

  await page.goto(url + '#film')
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.src.endsWith('christmas-eve.mp4') && v.readyState >= 1
  })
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
  await page.goto(url + '#winter')
  const winter = JSON.parse(await readFile(resolve(root, 'winter-in-the-yard.json'), 'utf8'))
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.src.endsWith('winter-in-the-yard.mp4') && v.readyState >= 1
  })
  assert(Math.abs((await movie.evaluate((v) => v.duration)) - winter.seconds) < 0.08)
  for (const key of ['dusk', 'impact-blue', 'lullaby', 'strike']) {
    const clip = winter.cuts.find((c) => c.shot === key)
    await movie.evaluate((v, t) => (v.currentTime = t), clip.time + clip.length / 2)
    await page.waitForFunction(() => {
      const v = document.querySelector('video')
      return !v.seeking && v.readyState >= 2 && v.videoWidth === 1280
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
  await page.goto(url + '#holiday/log/5')
  await page.waitForSelector('.scale .duskmark')
  // Exercise the minimum timeline width on either side of each layout change.
  for (const width of [556, 790, 791, 1000, 1001, 1280]) {
    await page.setViewportSize({ width, height: 720 })
    const [start, dusk, end] = await page
      .locator('.scale span')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()))
    assert(start.right + 4 <= dusk.left && dusk.right + 4 <= end.left, 'Scale at ' + width)
  }
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [390, 844],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto(url + '#trailer')
    await page.waitForSelector('#scene')
    for (const selector of ['video', '#scene', '#original']) {
      const box = await page.locator(selector).boundingBox()
      assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1)
      assert(box.y + box.height <= height + 1, selector + ' below ' + width + '×' + height)
    }
    await page.goto(url + '#recovery/log/1')
    await page.waitForSelector('#daily[aria-pressed=true]')
    assert.equal(await page.locator('button.day-row').count(), 5)
    assert.equal(await page.locator('.scale span:last-child').innerText(), '5:00')
    assert.equal(
      await page.locator('.ledger').evaluate((el) => el.style.getPropertyValue('--dusk')),
      '80%',
    )
    assert.match(await page.locator('.tags').innerText(), /No gift/)
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
    for (const hash of [
      'workshop',
      'workshop/1',
      'flywheel',
      'collision/2',
      'trees/5',
      'relocate/3',
      'nightfall/9',
      'motion/3',
      'last-log/6',
      'crown/1',
      'fuses',
      'payout/3',
    ]) {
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
  assert.match(
    await page.locator('.day-summary').innerText(),
    /Timber Run · (No crows|Three crows)/,
  )
  assert.equal(await page.locator('.tags .makeup').count(), 3)
  await page.click('#sheet')
  await page.waitForURL(url + '#recovery')
  await page.waitForSelector('figure img')
  assert.deepEqual(errors, [])
  console.log(chapters + ' chapters · all six videos decoded · local navigation passed')
} finally {
  await browser.close()
}
