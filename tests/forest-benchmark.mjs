// Run the production bundle with a fixed 60 Hz game clock and isolated snapshots.
// The browser still presents at its real refresh rate. Time GPU commands separately
// so the vsync cap cannot hide a regression. Never read pixels inside a sample.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'
import { replay, route } from './graphics-replay.mjs'
import { studies, auditGraphics, pairedRuns } from './graphics-lab.mjs'
import { routes } from '../src/game/terrain.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'

const capture = process.env.GRAPHICS_CAPTURE
const views = capture || process.env.GRAPHICS_ROUTES ? studies(route) : {}
const travel = process.env.GRAPHICS_WALK === '1'
if (travel) assert.equal(capture, 'all')
const allCases =
  capture && !travel
    ? views
    : {
        ...views,
        lane: route(
          [
            { x: -6.5, z: 1 },
            { x: -6.5, z: -27 },
          ],
          0,
          false,
          101,
        ),
        ridge: route(routes.ridge.slice(4).reverse(), Math.PI, false, 102),
        ascent: route(routes.timber.slice().reverse(), 0, false, 104),
        descent: route([...routes.timber, ...routes.lane.slice(1)], Math.PI, true, 103),
      }
const frameOnly = process.env.GRAPHICS_FRAME_ONLY === '1'
if (frameOnly) assert(!capture && !process.env.GRAPHICS_PAIR)
const selected = process.env.GRAPHICS_ONLY?.split(',').filter(Boolean)
const cases = selected?.length
  ? Object.fromEntries(
      selected.map((k) => {
        assert(Object.hasOwn(allCases, k), 'No such view ' + k)
        return [k, allCases[k]]
      }),
    )
  : allCases
const [outDir = 'dist-game', label = 'current'] = process.argv.slice(2)
const pair = process.env.GRAPHICS_PAIR
const results = process.env.EVIDENCE_DIR ?? '.work/forest'
const hardware = process.env.GALLIUM_DRIVER === 'd3d12'
// Optional compatibility captures use the same production entry point.
// Timing and the full-resolution gallery always use the same Chromium setup.
const smoke = process.env.GRAPHICS_SMOKE
const uncapped = process.env.GRAPHICS_UNCAPPED === '1'
const pngs = process.env.GRAPHICS_PNG
if (uncapped) assert(hardware && !capture && !pair, 'Uncapped test needs one hardware client')
if (pngs) assert(capture && !pair, 'Texture substitution is only allowed in the capture pass')
const engines = { firefox, webkit, chromium }
if (smoke) assert(capture && !pair && Object.hasOwn(engines, smoke))
const height = Number(process.env.GRAPHICS_HEIGHT ?? 1080)
assert(
  height === 1080 ||
    (uncapped && height === 720) ||
    (height === 2160 && !pair && !smoke && !pngs),
)
const viewport = smoke ? { width: 960, height: 540 } : { width: (height * 16) / 9, height }
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = smoke
    ? await engines[smoke].launch({ headless: false })
    : await chromium.launch({
        headless: !hardware,
        args: hardware
          ? [
              '--use-gl=angle',
              '--use-angle=gl',
              '--enable-gpu',
              '--ignore-gpu-blocklist',
              '--disable-software-rasterizer',
              ...(uncapped ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
            ]
          : [],
      })
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.text().includes('GL_INVALID')) errors.push(m.text().slice(0, 1000))
    if (m.type() === 'error') errors.push(m.text().slice(0, 1000))
  })
  if (pngs) {
    await page.route(
      /\/(paint|horizon|needles|relief|ripples|workshop|banks)\.webp$/,
      (route) => {
        const file = new URL(route.request().url()).pathname.slice(1).replace(/\.webp$/, '.png')
        return route.fulfill({ path: join(pngs, file), contentType: 'image/png' })
      },
    )
  }
  if (capture) await page.addInitScript(auditGraphics)
  await page.addInitScript(replay)
  if (pair) {
    assert(!capture)
    await pairedRuns(page, server.resolvedUrls.local[0], pair, cases, errors, results, label)
  } else {
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => window.booted(), null, {
      polling: 100,
      timeout: smoke ? 90000 : 30000,
    })
    const report = {}
    if (capture) {
      await page.addStyleTag({
        content: 'body > :not(#yard) { visibility: hidden !important; }',
      })
      await mkdir(join(results, label), { recursive: true })
    }
    for (const [key, data] of Object.entries(cases)) {
      if (capture) {
        if (capture !== 'all' && !capture.split(',').includes(key)) continue
        const walk = travel && !Object.hasOwn(views, key)
        const counts = await page.evaluate((input) => window.measure(input), {
          ...data,
          capture,
          smoke,
          walk,
        })
        assert.deepEqual(errors, [])
        assert(counts.calls > 0 && counts.triangles > 0)
        assert.equal(counts.width, viewport.width)
        assert.equal(counts.height, viewport.height)
        for (const n of walk ? [60, 120, 180, 240, 300] : [0]) {
          const id = walk ? key + '-' + n : key
          if (walk) Object.assign(counts, await page.evaluate((i) => window.travel(i), n))
          assert.deepEqual(errors, [])
          report[id] = { ...counts }
          await page.screenshot({ path: join(results, label, id + '.png') })
          console.log('Captured', id, counts.calls, counts.triangles)
        }
        if (smoke) console.log(counts.driver, counts.samples + 'x MSAA')
        continue
      }
      const sample = await page.evaluate((input) => window.measure(input), {
        ...data,
        frameOnly,
      })
      assert.deepEqual(errors, [])
      assert.equal(sample.gpu.length, frameOnly ? 0 : 300)
      assert.equal(sample.intervals.length, 300)
      assert.equal(sample.cpu.length, 300)
      if (!process.env.GRAPHICS_STAMPS) delete sample.lastCallback
      assert.equal(sample.width, viewport.width)
      assert.equal(sample.height, viewport.height)
      assert(!isSoftwareRenderer(sample.driver), sample.driver)
      const q = (a, p) => +a.toSorted((a, b) => a - b)[Math.ceil(p * a.length) - 1].toFixed(3)
      console.log(label, key, sample.driver, {
        gpu: frameOnly ? null : q(sample.gpu, 0.5),
        gpu95: frameOnly ? null : q(sample.gpu, 0.95),
        slow: sample.intervals.filter((ms) => ms > 25).length,
        cpu: q(sample.cpu, 0.5),
        frame95: q(sample.intervals, 0.95),
      })
      report[key] = sample
    }
    await mkdir(results, { recursive: true })
    const file = capture ? join(results, label, 'draws.json') : join(results, label + '.json')
    await writeFile(file, JSON.stringify(report) + '\n')
  }
} finally {
  await browser?.close()
  await server.close()
}
