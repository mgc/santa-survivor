// Exercise the local file, including deep links. No preview server needed.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { access, mkdir } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { details: { type: 'boolean' } },
})
assert(positionals.length <= 1)
const url = positionals.length
  ? pathToFileURL(positionals[0])
  : new URL('../evidence/graphics/index.html', import.meta.url)
const extra = values.details
await mkdir('.work', { recursive: true })
const browser = await chromium.launch({ args: ['--disable-gpu'] })
const errors = []
try {
  for (const [width, height] of [
    [1440, 900],
    [1280, 720],
    [768, 1024],
    [390, 844],
    [320, 710],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 500 })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('requestfailed', (r) => errors.push(r.url()))
    page.setDefaultTimeout(5000)
    await page.goto(url.href + '#hearth')
    const el = (selector) => page.locator(selector)
    const text = (selector) => el(selector).innerText()
    assert.equal(await text('#title'), 'The last lamp')
    assert.equal(await el('.reel a').count(), extra ? 25 : 14)
    assert.equal(await el('#times tbody tr').count(), 19)
    await el('.prev').click()
    await page.waitForURL('**#mill')
    await page.keyboard.press('ArrowRight')
    await page.waitForURL('**#hearth')
    await el('.reel a').first().click()
    await page.waitForURL('**#yard')
    await el('#title').filter({ hasText: 'First light' }).waitFor()
    assert.equal(await text('#title'), 'First light')
    const expected = await page.evaluate(() => {
      const shot = window.metrics.yard.after
      return [shot.FPS.toFixed(1) + ' fps', String(shot.calls)]
    })
    const cells = await el('#stats tbody tr td:last-child').allTextContents()
    assert.deepEqual([cells[0], cells[4]], expected)
    await el('#controls').click()
    assert(await el('#help').isVisible())
    await page.keyboard.press('a')
    assert.equal(await el('#wipe').inputValue(), '350')
    await page.keyboard.press('Escape')
    assert(!(await el('#help').isVisible()))
    const wipe = el('#wipe')
    await el('[data-pos="0"]').click()
    assert.equal(await wipe.inputValue(), '0')
    await page.keyboard.press('b')
    assert.equal(await wipe.inputValue(), '1000')
    await page.keyboard.press('s')
    assert.equal(await wipe.inputValue(), '500')
    await wipe.focus()
    await page.keyboard.press('ArrowLeft')
    assert.equal(await wipe.inputValue(), '475')
    const box = await wipe.boundingBox()
    await page.mouse.move(box.x + box.width * 0.475, box.y + box.height * 0.43)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.41, { steps: 3 })
    await page.mouse.up()
    assert(Math.abs(Number(await wipe.inputValue()) - 300) < 5)
    await el('#zoom').click()
    assert.equal(await el('#zoom').getAttribute('aria-pressed'), 'true')
    const scale = await el('#slide img').evaluateAll((imgs) =>
      imgs.map((img) => [getComputedStyle(img).transform, getComputedStyle(img).transformOrigin]),
    )
    assert.deepEqual(scale[0], scale[1])
    assert(scale[0][0].startsWith('matrix(2,'))
    await page.keyboard.press('z')
    assert.equal(await el('#zoom').getAttribute('aria-pressed'), 'false')
    await el('#focus').click()
    assert(await el('#stage.large').count())
    await page.keyboard.press('Escape')
    assert.equal(await el('#stage.large').count(), 0)
    await el('#benchmarks').click()
    assert(await el('#report').isVisible())
    assert((await text('#intro')).includes('Uncapped'))
    const speed = await page.evaluate(() => window.metrics.combined.after.FPS.toFixed(2))
    assert((await text('#times tbody tr:first-child')).includes(speed))
    const p99 = await page.evaluate(() => window.metrics.combined.after.frameP99.toFixed(2))
    assert((await text('#latency')).includes(p99 + ' ms'))
    const metric = el('#metric')
    assert.equal(await metric.isVisible(), width <= 975)
    if (width <= 975) {
      for (const name of [
        'frameP95',
        'frameP99',
        'CPUp50',
        'GPUp50',
        'GPUp95',
        'frameWorst',
        'FPS',
      ]) {
        await metric.selectOption(name)
        const cells = el('#times tbody tr:first-child td')
        assert.equal(await cells.count(), 2)
        const expected = await page.evaluate((name) => {
          const row = window.metrics.combined
          return [row.before[name], row.after[name]].map((n) => n.toFixed(2))
        }, name)
        assert.deepEqual(await cells.allInnerTexts(), expected)
        const fits = await el('.scroll').evaluate((e) => e.scrollWidth <= e.clientWidth)
        assert(fits, 'mobile table overflow at ' + width)
      }
    } else {
      assert.equal(await el('#times thead th').count(), 7)
    }
    assert.equal(await el('#series-file').count(), 0)
    await el('#frames summary').click()
    await el('#plot').waitFor()
    assert.equal(await el('#route').inputValue(), 'yard')
    assert.equal(await el('#pass option').count(), 4)
    const verifyPeak = async (side) => {
      const probe = el('#sample')
      const [n, label] = await page.evaluate((side) => {
        const value = (id) => document.getElementById(id).value
        const stat = value('quantity')
        const values = window.frameSeries[value('route')][value('pass')][side][stat]
        const max = Math.max(...values)
        return [
          values.indexOf(max) + 1,
          (max / (stat === 'gpu' ? 1000 : 100)).toFixed(stat === 'gpu' ? 3 : 2) + ' ms',
        ]
      }, side)
      await el('#peak-' + side).click()
      assert.equal(await probe.inputValue(), String(n))
      assert.equal(await text('#value-' + side), label)
      await page.keyboard.press(n === 300 ? 'ArrowLeft' : 'ArrowRight')
      assert.equal(await probe.inputValue(), String(n === 300 ? 299 : n + 1))
    }
    await verifyPeak('before')
    await el('#pass').selectOption('3')
    await el('#route').selectOption('descent')
    await el('#quantity').selectOption('gpu')
    await verifyPeak('after')
    await el('#route').selectOption('fen')
    await el('#quantity').selectOption('cpu')
    await verifyPeak('before')
    await el('#route').selectOption('yard')
    await el('#pass').selectOption('0')
    await el('#quantity').selectOption('intervals')
    await verifyPeak('after')
    const graph = await el('#graphs').boundingBox()
    await page.mouse.click(graph.x + graph.width * 0.5, graph.y + graph.height * 0.55)
    assert(Math.abs(Number(await el('#sample').inputValue()) - 150.5) < 3)
    await el('#peak-after').click()
    assert(
      await el('#report').evaluate((e) => e.scrollWidth <= e.clientWidth),
      'report overflow at ' + width,
    )
    if (width === 1440 || width === 390) {
      await el('#report').evaluate((e) => {
        e.scrollTop = 0
      })
      await page.screenshot({ path: '.work/times-' + width + '.png' })
    }
    await el('#frames summary').click()
    await page.keyboard.press('Escape')
    assert(!(await el('#report').isVisible()))
    for (const anchor of await page.locator('a:not([href^="#"])').all()) {
      await access(
        fileURLToPath(await anchor.getAttribute('href').then((path) => new URL(path, url))),
      )
    }
    const w = await page.evaluate(() => document.documentElement.scrollWidth)
    assert.equal(w, width, 'page overflow at ' + width)
    if (width === 1440 || width === 390) {
      await page.evaluate(async () => {
        scrollTo(0, 0)
        await Promise.all(Array.from(document.images, (i) => i.decode()))
      })
      await page.screenshot({ path: '.work/dashboard-' + width + '.png', fullPage: true })
    }
    if (extra) {
      await el('a[href="#duel-319"]').click()
      await el('#title').filter({ hasText: 'The coal throw' }).waitFor()
      assert.equal(await el('#stats thead th:first-child').textContent(), '1080p still')
      assert.deepEqual(await el('#stats tbody th').allTextContents(), ['Draw calls', 'Triangles'])
      await el('#benchmarks').click()
      assert.equal(await el('#route option').count(), 18)
      assert.equal(await el('#times tbody tr').count(), 19)
      assert(!(await el('#route').inputValue()).startsWith('duel'))
      await page.keyboard.press('Escape')
    }
    if (width === 1440) {
      await el('#zoom').click()
      for (const thumb of await el('.reel a').all()) {
        await thumb.click()
        await page.waitForURL('**' + (await thumb.getAttribute('href')))
        await thumb.and(el('[aria-current="true"]')).waitFor()
        await page.evaluate(async () => {
          for (const img of document.querySelectorAll('#slide img')) {
            await img.decode()
            if (img.naturalWidth !== 3840 || img.naturalHeight !== 2160)
              throw Error('Bad image ' + img.src)
          }
        })
        assert.equal(await thumb.getAttribute('aria-current'), 'true')
        assert.equal(await el('#zoom').getAttribute('aria-pressed'), 'true')
        const key = (await thumb.getAttribute('href')).slice(1)
        assert((await el('#lab-link').getAttribute('href')).endsWith('/' + key + '-after.webp'))
      }
      const last = await el('#route').inputValue()
      await el('#benchmarks').click()
      assert.equal(await el('#route').inputValue(), extra ? last : 'watch')
      await page.keyboard.press('Escape')
      await el('.next').click()
      await page.waitForURL('**#yard')
    }
    assert.deepEqual(errors, [])
    console.log('Comparison passed', width, height)
    await page.close()
  }
} finally {
  await browser.close()
}
