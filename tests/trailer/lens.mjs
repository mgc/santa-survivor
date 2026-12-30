// Live recording for the trailer. The page is the regular production
// client. Capture a marked viewport on a private X server, without the
// pointer or browser chrome, and tap that same page's Web Audio bus.
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { assert, driver, folder, gpu, ready, save, sleep, until } from '../driver.mjs'
import { recordMix } from '../audio.mjs'

export const size = [1920, 1080]
const display = process.env.PRIVATE_STAGE
const stage = [3008, 1440]
const quiet = ['-hide_banner', '-loglevel', 'error']
const fps = 60

// An opaque slate at both extremities gives exact coordinates even when
// Chromium changes the height of its toolbar. Fail closed on any clipping.
async function rectangle(page) {
  assert(
    display && display === process.env.DISPLAY && /^:\d+$/.test(display),
    'Launch with scripts/trailer.sh',
  )
  // Keep Chromium’s rounded window border outside the emulated viewport.
  const cdp = await page.context().newCDPSession(page)
  const { windowId, bounds } = await cdp.send('Browser.getWindowForTarget')
  await cdp.send('Browser.setWindowBounds', {
    windowId,
    bounds: {
      left: 40,
      top: 40,
      width: Math.max(1984, bounds.width + 32),
      height: Math.max(1250, bounds.height + 32),
    },
  })
  await cdp.detach()
  await page.bringToFront()
  await page.evaluate(() => {
    const slate = document.createElement('div')
    slate.id = 'slate'
    slate.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;background:rgb(19,239,106);pointer-events:none'
    document.body.append(slate)
  })
  await sleep(480)
  try {
    const image = execFileSync(
      'ffmpeg',
      [
        ...quiet,
        '-nostdin',
        '-f',
        'x11grab',
        '-draw_mouse',
        '0',
        '-video_size',
        stage.join('x'),
        '-i',
        display,
        '-frames:v',
        '1',
        '-pix_fmt',
        'rgb24',
        '-threads',
        '1',
        '-f',
        'rawvideo',
        'pipe:1',
      ],
      { maxBuffer: 16 << 20 },
    )
    const band = Buffer.alloc(size[0] * 3, Buffer.from([19, 239, 106]))
    const first = image.indexOf(band)
    assert(first >= 0, 'The browser does not fill the capture area')
    const left = (first / 3) % stage[0],
      top = Math.floor(first / 3 / stage[0])
    for (let y = 0; y < size[1]; y++) {
      const row = first + 3 * y * stage[0]
      assert(image.subarray(row, row + band.length).equals(band), 'Occluded capture at row ' + y)
    }
    return display + '.0+' + left + ',' + top
  } finally {
    await page.evaluate(() => document.querySelector('#slate')?.remove())
    await sleep(280)
  }
}

export async function camera(game, people, seat = 0) {
  const d = await driver(game, {
    async prepareContext(ctx, i) {
      await ctx.addInitScript(() => localStorage.setItem('no-music', 'yes'))
      if (i === seat) await ctx.addInitScript(recordMix, 256000)
      else await ctx.addInitScript(() => localStorage.setItem('santa-survivor:low-graphics', 'yes'))
    },
  })
  try {
    let link = game.url
    // Keep the off-camera peers light for three-elf scenes. A 180-degree
    // turn in the two-player takes needs 786 pixels of mouse travel.
    const guestSize = people > 2 && seat === 0 ? [504, 284] : [816, 384]
    for (let i = 0; i < people; i++) {
      const a = await d.open(link, i, ...(i === seat ? size : guestSize))
      if (!i) link = await d.invite(a)
    }
    await ready(d.crew)
    const viewer = d.crew[seat]
    const { page } = viewer
    // While the other clients connect, the lobby can switch the viewer to
    // Low. Restore High through the game's own controls before checking it.
    const warning = page.locator('#graphics-warning')
    if (await warning.isVisible()) {
      await warning.locator('[data-graphics=high]').click()
      await warning.locator('.dismiss').click()
    }
    const view = await gpu(viewer)
    assert.deepEqual([view.width, view.height], size)
    // Vite fingerprints the entry module and its imports. Keep the actual
    // module served to this camera with the take, even in a dirty checkout.
    view.client = await page.locator('script[type="module"][src]').getAttribute('src')
    assert(view.client, 'Missing game client entry point')
    assert(await page.locator('#low-graphics').evaluate((el) => el.hidden), 'Record on High')
    await page.waitForFunction(() => typeof window.takeMix === 'function')
    // Each input recipient may get window focus during play. Park the
    // other windows on the right, completely clear of the recorded view.
    for (const guest of d.crew) {
      if (guest === viewer) continue
      const client = await guest.ctx.newCDPSession(guest.page)
      const { windowId } = await client.send('Browser.getWindowForTarget')
      await client.send('Browser.setWindowBounds', {
        windowId,
        bounds: { left: 2016, top: 40 },
      })
      const { bounds } = await client.send('Browser.getWindowBounds', { windowId })
      assert(bounds.left >= 1984)
      await client.detach()
    }
    const rect = await rectangle(page)
    // For selected action shots, clear the overlays using a test-only
    // stylesheet. No edits to the game canvas, field of view or renderer.
    await page.addStyleTag({
      content: `
      body[data-frame="clear"] main {visibility:hidden!important}
      body[data-frame="trim"] :is(#order,#clock,#room,#context,#dot,#guide,#lesson,#note,#belt,#labels,#danger,#boss) {visibility:hidden!important}
      body[data-frame="desk"] :is(#room,#note) {visibility:hidden!important}
    `,
    })
    const frame = (mode = 'clear') =>
      page.evaluate((mode) => (document.body.dataset.frame = mode), mode)
    await frame()
    return { ...d, viewer, page, view, rect, seat, frame }
  } catch (e) {
    await d.browser.close()
    throw e
  }
}

export async function take(name, d, act) {
  const { page, viewer, seat, view, rect } = d
  assert(/^[a-z-]+$/.test(name))
  // X11 time stamps are wall-clock microseconds. Preserve their cadence
  // until the final edit. All frames are sampled from the live client.
  const encoder = spawn(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'info',
      '-nostats',
      '-y',
      '-thread_queue_size',
      '24',
      '-f',
      'x11grab',
      '-draw_mouse',
      '0',
      '-video_size',
      size.join('x'),
      '-framerate',
      String(fps),
      '-i',
      rect,
      '-an',
      '-c:v',
      'libx264',
      '-crf',
      '11',
      '-preset',
      'ultrafast',
      '-threads',
      '6',
      '-vf',
      'scale=out_color_matrix=bt709,format=yuv420p',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-g',
      String(fps),
      '-fps_mode',
      'passthrough',
      folder + name + '.mkv',
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] },
  )
  const closed = once(encoder, 'close')
  let raw = '',
    start = 0
  encoder.stderr.on('data', (b) => {
    raw += b
    if (!start) start = Number(raw.match(/start: ([\d.]+)/)?.[1] || 0) * 1000
  })
  const marks = {}
  const mark = (label) => {
    const at = Date.now()
    assert(!Object.hasOwn(marks, label), label)
    const s = viewer.s
    marks[label] = {
      at,
      t: +((at - start) / 1000).toFixed(3),
      phase: s.phase,
      day: s.day,
      time: s.now - s.started,
    }
    console.log(name, label, marks[label].t)
  }
  const log = {}
  let success = false
  try {
    await until(() => start || encoder.exitCode !== null, 4500, 'X11 did not open')
    assert(start && Math.abs(start - Date.now()) < 2000, raw)
    await page.evaluate(() => {
      window.paintTimes = []
      const paint = (t) => {
        window.paintTimes.push(t)
        requestAnimationFrame(paint)
      }
      requestAnimationFrame(paint)
    })
    await sleep(340)
    mark('in')
    await act(mark, log)
    mark('out')
    await sleep(400)
    success = true
  } finally {
    if (encoder.exitCode === null) encoder.stdin.end('q\n')
    const [code] = await closed
    await writeFile(folder + name + '.log', raw)
    if (success) assert.equal(code, 0, raw)
    const paint = await page.evaluate(() => window.paintTimes)
    const intervals = paint
      .slice(1)
      .map((time, i) => time - paint[i])
      .sort((a, b) => a - b)
    const displayFps = +(((paint.length - 1) * 1000) / (paint.at(-1) - paint[0])).toFixed(1)
    const { at, through, bytes } = await page.evaluate(() => window.takeMix())
    await writeFile(folder + name + '.webm', Buffer.from(bytes, 'base64'))
    const report = {
      name,
      view,
      seat,
      fps,
      displayFps,
      p95: +intervals[Math.floor(0.95 * intervals.length)]?.toFixed(1),
      start,
      at,
      through,
      marks,
      log,
      network: d.network(),
      errors: d.errors,
      success,
    }
    await save(name, report)
    console.log(name, 'renderer', displayFps, 'fps · p95', report.p95, 'ms')
    if (success) assert.deepEqual(d.errors, [])
  }
}
