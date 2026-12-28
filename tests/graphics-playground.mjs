import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium, firefox, webkit } from 'playwright'
import sharp from 'sharp'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { encounter, setupDuel } from '../lab/encounter.js'
import { poses, seek } from '../lab/poses.js'
import { route } from './forest-benchmark.mjs'
import { studies } from './graphics-lab.mjs'

// Compare the whole animation lead-in against the 30 Hz snapshots used by
// the fight replay. In particular, a landing must include the preceding wind-up.
function verifyPoses() {
  const initial = studies(route).watch.s
  setupDuel(initial)
  const s = structuredClone(initial)
  const fight = encounter(s, s.players.me)
  const snapshots = Array.from({ length: 180 }, (_, i) => {
    s.now = initial.now + 800 + (i * 1000) / 30
    s.deadline = s.now + 12000
    fight.update()
    return structuredClone([s.enemies, s.flashes])
  })
  for (const id of Object.keys(poses)) {
    const world = structuredClone(initial)
    const duel = encounter(world, world.players.me)
    let steps = 0
    const history = seek(world, duel, Number(id), () => steps++)
    assert.equal(steps, Number(id))
    assert.equal(history.length, 30)
    for (const [i, view] of history.entries()) {
      const tick = steps - history.length + i
      assert.deepEqual([view.enemies, view.flashes], snapshots[Math.floor(tick / 2)])
      assert.equal(view.now, initial.now + 800 + (tick * 1000) / 60)
    }
  }
}
verifyPoses()

const folder = process.env.EVIDENCE_DIR ?? '.work/playground'
await mkdir(folder, { recursive: true })
const file = pathToFileURL(resolve('graphics-playground.html'))
const platform = process.env.GRAPHICS_SMOKE ?? 'chromium'
const engine = { chromium, firefox, webkit }[platform]
const browser = await engine.launch({
  headless: false,
  args:
    engine === chromium
      ? [
          '--use-gl=angle',
          '--use-angle=gl',
          '--enable-gpu',
          '--ignore-gpu-blocklist',
          '--disable-software-rasterizer',
        ]
      : [],
})
try {
  const errors = []
  async function open(options, hash = '') {
    const page = await browser.newPage({ offline: true, ...options })
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message)
    })
    page.on('console', (m) => {
      if (m.type() === 'error' || /Shader Error|CONTEXT_LOST_WEBGL/.test(m.text())) {
        errors.push(m.text())
        console.log(m.text().slice(0, 680))
      }
    })
    page.on('request', (r) => {
      if (/^(https?|wss?):/.test(r.url())) errors.push('External asset request')
    })
    page.on('websocket', () => errors.push('Unexpected relay'))
    page.setDefaultTimeout(45000)
    await page.goto(file.href + hash)
    return page
  }
  let page = await open({ viewport: { width: 1440, height: 900 } })
  const el = (id) => page.locator('#' + id)
  await el('controls').waitFor()
  const settle = () =>
    page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(() => r())),
          ),
        ),
    )
  const shot = async (name) => {
    await settle()
    const png = await page.screenshot({ path: join(folder, name + '.png') })
    const pixels = await sharp(png).resize(96, 60).removeAlpha().raw().toBuffer()
    assert(Math.max(...pixels) - Math.min(...pixels) > 70, 'flat scene ' + name)
    return pixels
  }
  const difference = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
  const checkMSAA = async (id) => {
    const { samples, alpha, stencil } = await el(id).evaluate((canvas) => {
      const gl = canvas.getContext('webgl2')
      const { alpha, stencil } = gl.getContextAttributes()
      return { samples: gl.getParameter(gl.SAMPLES), alpha, stencil }
    })
    assert.equal(alpha, false, 'foliage coverage must not blend with the page')
    assert.equal(stencil, true)
    assert.equal(await el('aa').textContent(), samples > 1 ? samples + '× MSAA' : 'MSAA off')
    console.log(id, samples, 'samples')
  }
  await checkMSAA('lab-canvas')
  const device = await el('device').textContent()
  if (engine === chromium) {
    assert(!isSoftwareRenderer(device))
    await page.waitForFunction(() => document.getElementById('fps').textContent !== '–')
    assert(Number(await el('gpu').textContent()) > 0)
  }
  console.log('Device', device)
  const start = await shot('yard')
  await page.keyboard.press('q')
  await el('original-canvas').waitFor()
  await el('loading').waitFor({ state: 'hidden' })
  assert(await el('lab-canvas').isHidden())
  await checkMSAA('original-canvas')
  const reference = await shot('original')
  const revision = await el('revision').textContent()
  assert.match(revision, /^[a-f0-9]{7}$/)
  // A user-supplied comparison can have the same yard on both sides.
  // Retain the large lighting-difference check for the historical pair.
  if (revision === 'd4b3ecb')
    assert(difference(start, reference) > 4, 'original scene did not change')
  console.log('Original', revision, 'yard difference', difference(start, reference))
  await page.keyboard.press('2')
  await el('lab-canvas').waitFor()
  assert(await el('original-canvas').isHidden())
  await page.keyboard.down('w')
  await page.waitForTimeout(800)
  await page.keyboard.up('w')
  assert(difference(start, await shot('walk')) > 4, 'player did not move')
  await el('pause').click()
  const held = await shot('held')
  assert(difference(held, await shot('still')) < 0.05, 'paused image moved')
  await page.mouse.move(640, 450)
  await page.mouse.down()
  await page.mouse.move(970, 490, { steps: 8 })
  await page.mouse.up()
  assert(difference(held, await shot('turn')) > 6, 'camera did not turn')
  await el('reset').click()
  await el('pause').click()
  await el('scene').selectOption('fen')
  await el('weather').selectOption('storm')
  await el('light').selectOption('night')
  const storm = await shot('storm')
  await el('reset').click()
  assert(difference(storm, await shot('fen')) > 15, 'no lighting change')
  await el('guide').click()
  await el('about').waitFor()
  await page.keyboard.press('Escape')
  await el('hide').click()
  assert(await el('controls').isHidden())
  await el('restore').click()
  if (engine !== chromium) {
    await el('scene').selectOption('santa')
    const approach = await shot('santa')
    await el('portrait').click()
    await el('slow').click()
    assert.equal(await el('portrait').getAttribute('aria-pressed'), 'true')
    assert(difference(approach, await shot('portrait')) > 9, 'The boss close-up did not open')
  }
  if (engine === chromium) {
    const views = await el('scene')
      .locator('option')
      .evaluateAll((list) => list.map((option) => option.value))
    assert.equal(views.length, 21)
    for (const name of views) {
      await el('scene').selectOption(name)
      await settle()
      if (
        ['mill', 'forest', 'spruce', 'night', 'star', 'watch', 'skate', 'lantern'].includes(
          name,
        )
      )
        await shot(name)
      if (name === 'santa') {
        assert.equal(await el('light').inputValue(), 'siege')
        const first = await shot('santa')
        await page.waitForTimeout(3700)
        assert(difference(first, await shot('pursuit')) > 5, 'Santa did not approach')
        await page.keyboard.press('t')
        assert.equal(await el('slow').getAttribute('aria-pressed'), 'true')
        await el('jump').click()
        await page.waitForTimeout(470)
        await shot('jump')
        await el('slow').click()
        assert.equal(await el('slow').getAttribute('aria-pressed'), 'false')
        await el('pause').click()
        assert(
          difference(await shot('snarl'), await shot('frozen')) < 0.05,
          'Santa moved during pause',
        )
        await page.keyboard.press('c')
        assert.equal(await el('portrait').getAttribute('aria-pressed'), 'true')
        const face = await shot('portrait')
        assert(difference(face, await shot('hold-face')) < 0.05, 'Close-up moved while paused')
        await page.keyboard.press('Period')
        const step = await shot('step')
        assert(difference(face, step) > 0.05, 'Frame step did not advance the close-up')
        assert(difference(step, await shot('hold-step')) < 0.05, 'Frame step resumed playback')
        await el('portrait').click()
        assert.equal(await el('portrait').getAttribute('aria-pressed'), 'false')
        assert(
          difference(face, await shot('back-to-elf')) > 9,
          'Close-up did not change the view',
        )
        await el('pause').click()
        assert(await el('pose').isVisible())
        const shots = {}
        for (const id of Object.keys(poses)) {
          await el('pose').selectOption(id)
          assert.equal(await el('pause').getAttribute('aria-pressed'), 'true')
          assert.equal(await el('pose').inputValue(), id)
          assert.equal(new URL(page.url()).hash, '#duel-' + id)
          shots[id] = await shot('pose-' + id)
        }
        for (const [a, b] of [
          [150, 172],
          [240, 259],
          [308, 319],
          [329, 340],
        ])
          assert(difference(shots[a], shots[b]) > 1, 'Identical poses ' + a + ' and ' + b)
        await el('original').click()
        const oldImpact = await shot('impact-original')
        assert(difference(oldImpact, await shot('impact-held')) < 0.05, 'Impact kept playing')
        await el('lab').click()
        assert.equal(await el('pose').inputValue(), '340')
        await el('portrait').click()
        await el('pose').selectOption('319')
        assert.equal(await el('portrait').getAttribute('aria-pressed'), 'true')
        const release = await shot('release-face')
        await el('step').click()
        // Stepping advances the encounter on the next animation callback.
        assert(difference(release, await shot('release-step')) > 0.05)
        assert.equal(await el('pose').inputValue(), '')
        assert.equal(new URL(page.url()).hash, '#santa')
        await el('pause').click()
        await el('reset').click()
      }
      if (name === 'frost') {
        assert(await el('pose').isHidden())
        assert.equal(await el('light').inputValue(), 'siege')
        assert(await el('jump').isVisible())
        assert(await el('portrait').isVisible())
        assert(await el('fire').isHidden())
        await el('pause').click()
        await el('reset').click()
        const frozen = await shot('frost')
        await page.keyboard.press('Period')
        const step = await shot('frost-step')
        assert(difference(frozen, step) > 0.05, 'The fight on the ice did not advance')
        assert(difference(step, await shot('frost-held')) < 0.05, 'The ice fight resumed')
        await el('pause').click()
      }
      if (name === 'cannon') {
        assert(await el('fire').isVisible())
        assert(await el('jump').isHidden())
        await el('pause').click()
        await el('reset').click()
        const resting = await shot('cannon')
        await page.keyboard.press('f')
        await page.keyboard.press('Period')
        const flash = await shot('flash')
        assert(difference(resting, flash) > 1, 'No muzzle flash')
        assert(difference(flash, await shot('hold-flash')) < 0.05, 'Flash resumed playback')
        await el('pause').click()
      }
      if (name === 'christmas') {
        assert.equal(await el('light').inputValue(), 'night')
        const night = await shot('christmas')
        await el('light').selectOption('day')
        assert(difference(night, await shot('christmas-day')) > 15, 'no daylight at the tree')
        await el('reset').click()
        assert.equal(await el('light').inputValue(), 'night')
      }
      if (name === 'spruce') {
        const start = await shot('spruce-start')
        await page.keyboard.down('w')
        await page.waitForTimeout(2050)
        await page.keyboard.up('w')
        assert(difference(start, await shot('spruce-close')) > 8, 'the approach is blocked')
        await el('reset').click()
      }
      if (name === 'arch') {
        // Alpha-to-coverage should alter only the samples inside the scene.
        // Compare the same frozen treeline with black and white behind it.
        await el('pause').click()
        await settle()
        const frame = async (background) => {
          await page.evaluate(
            (bg) => (document.documentElement.style.background = bg),
            background,
          )
          return page.screenshot({ clip: { x: 0, y: 100, width: 1440, height: 430 } })
        }
        const dark = await frame('#000')
        assert(dark.equals(await frame('#fff')), 'page color leaked through the tree edges')
        await page.evaluate(() => (document.documentElement.style.background = ''))
        await el('pause').click()
      }
      if (name === 'watch') {
        assert.equal(await el('light').inputValue(), 'siege')
        await el('light').selectOption('day')
        await settle()
        await shot('watch-day')
        await el('light').selectOption('siege')
        await settle()
      }
      await el('original').click()
      await settle()
      await el('lab').click()
      await settle()
    }
    await el('scene').selectOption('santa')
    await el('pose').selectOption('308')
    for (const [width, height] of [
      [1024, 768],
      [800, 450],
      [720, 550],
      [390, 844],
      [320, 640],
    ]) {
      await page.setViewportSize({ width, height })
      await settle()
      assert(
        await page.evaluate(() =>
          [
            ...document.querySelectorAll('.rail, header>*, footer, footer button, select'),
          ].every((el) => {
            const r = el.getBoundingClientRect()
            return r.top >= 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
          }),
        ),
        'control overflow ' + width,
      )
      if ([390, 800, 320].includes(width)) await shot('layout-' + width)
    }
  }
  if (engine === chromium) {
    // Emulate touch input only. This still runs on the desktop test GPU.
    await page.close()
    page = await open({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    })
    const client = await page.context().newCDPSession(page)
    await el('controls').waitFor()
    const pad = await el('stick').boundingBox()
    assert(pad && pad.width > 0)
    assert.equal(await el('resolution').textContent(), '526 × 1139')
    const send = (type, points) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ id, x, y })),
      })
    const touchStart = await shot('touch')
    const x = pad.x + pad.width / 2,
      y = pad.y + pad.height / 2
    await send('touchStart', [[x, y]])
    await send('touchMove', [[x, y - 30]])
    await page.waitForTimeout(700)
    await send('touchEnd', [])
    await page.waitForTimeout(500)
    const walked = await shot('touch-walk')
    assert(difference(touchStart, walked) > 3)
    await el('pause').click()
    await send('touchStart', [
      [155, 300],
      [235, 300],
    ])
    await send('touchMove', [
      [85, 300],
      [305, 300],
    ])
    await send('touchEnd', [])
    assert(difference(walked, await shot('pinch')) > 6)
    await el('scene').selectOption('santa')
    await el('portrait').tap()
    await el('slow').tap()
    const duel = await el('duel').boundingBox()
    const stick = await el('stick').boundingBox()
    assert(
      duel && stick && stick.y + stick.height < duel.y,
      'Touch controls overlap the fight controls',
    )
    const close = await shot('touch-portrait')
    await send('touchStart', [[130, 280]])
    await send('touchMove', [[296, 342]])
    await send('touchEnd', [])
    assert(difference(close, await shot('touch-orbit')) > 4, 'Could not orbit the frozen boss')
    await el('pause').tap()
    await settle()
    assert.equal(
      await el('pause').getAttribute('aria-pressed'),
      'false',
      'Lost tap after orbit',
    )
    await el('jump').tap()
    assert.equal(await el('slow').getAttribute('aria-pressed'), 'true')
    await page.close()
    page = await open(
      { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
      '#duel-319',
    )
    await el('controls').waitFor()
    assert.equal(await el('scene').inputValue(), 'santa')
    assert.equal(await el('pose').inputValue(), '319')
    assert.equal(await el('pause').getAttribute('aria-pressed'), 'true')
    const paused = await shot('touch-release')
    assert(difference(paused, await shot('touch-release-held')) < 0.05)
    await el('step').tap()
    assert(difference(paused, await shot('touch-release-step')) > 0.05)
    await el('pause').tap()
    assert(await el('jump').isVisible())
  }
  assert.deepEqual(errors, [])
  console.log('Local 3D comparison passed', platform)
} finally {
  await browser.close()
}
