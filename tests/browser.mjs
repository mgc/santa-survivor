import { monitorAudio, audioReport } from './audio.mjs'
import { chromium } from 'playwright'
import { url } from '../src/endpoint.ts'
import { unpack } from 'msgpackr'
import { mkdir, writeFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { dist, bearing, diff } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { wood, berry, mill, tree } from '../src/game/yard.ts'
const folder = (process.env.EVIDENCE_DIR || 'evidence') + '/'
await mkdir(folder, { recursive: true })
const mode = process.argv[2] || 'full'
const hardware = process.env.GALLIUM_DRIVER === 'd3d12'
const browser = await chromium.launch({
  headless: !hardware,
  args: [
    ...(hardware
      ? [
          '--use-gl=angle',
          '--use-angle=gl',
          '--enable-gpu',
          '--ignore-gpu-blocklist',
          '--disable-software-rasterizer',
        ]
      : ['--enable-unsafe-swiftshader']),
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
  ],
})
const errors = []
const report = { shifts: [], replays: 0, network: false, renderer: '', errors }
async function until(fn, timeout = 8000, why = 'timeout') {
  const end = Date.now() + timeout
  while (!fn()) {
    if (Date.now() > end) throw Error(why)
    await sleep(15)
  }
}
async function open(link, i, w = 1280, h = 720) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    permissions: ['clipboard-write', 'clipboard-read'],
  })
  if (mode === 'full' && i < 2) await ctx.addInitScript(monitorAudio)
  const page = await ctx.newPage()
  const a = {
    page,
    i,
    keys: new Set(),
    get p() {
      return Object.values(this.s?.players || {}).find((p) => p.i === i)
    },
  }
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (
      i >= 2 &&
      m.text().includes('Failed to load resource') &&
      m.location().url.includes('matchmake')
    )
      return
    if (m.type() === 'error' || m.type() === 'warning') {
      console.log(i, m.text().slice(0, 1400))
      if (m.type() === 'error' || /WebGL|shader error/i.test(m.text())) errors.push(m.text())
    }
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && !(i >= 2 && r.url().includes('matchmake')))
      errors.push(r.status() + ' ' + r.url())
  })
  page.on('websocket', (sock) =>
    sock.on('framesent', ({ payload }) => {
      if (typeof payload !== 'string' && payload.toString('ascii', 2, 7) === 'input')
        a.input = unpack(payload.subarray(7))
    }),
  )
  page.on('websocket', (sock) =>
    sock.on('framereceived', ({ payload }) => {
      if (typeof payload !== 'string' && payload.toString('ascii', 2, 6) === 'snap')
        a.s = unpack(payload.subarray(6))
    }),
  )
  await page.goto(link)
  await page.waitForSelector('#invite:visible, #error:visible', { timeout: 18000 })
  if (i < 2) {
    if (await page.isVisible('#error')) throw Error(await page.textContent('#error'))
    await until(() => a.p?.ready, 5000, 'no snapshots')
  }
  return a
}
async function keys(a, k) {
  for (const key of a.keys)
    if (!k.includes(key)) {
      await a.page.keyboard.up(key)
      a.keys.delete(key)
    }
  for (const key of k)
    if (!a.keys.has(key)) {
      await a.page.keyboard.down(key)
      a.keys.add(key)
    }
}
async function go(a, x, z, tol = 0.31) {
  const end = Date.now() + 10500
  try {
    while (dist(a.p, { x, z }) > tol) {
      if (Date.now() > end)
        throw Error('route to ' + x + ',' + z + ' blocked at ' + JSON.stringify(a.p))
      const dir = Math.round((diff(bearing(a.p, { x, z }), a.p.yaw) * 4) / Math.PI)
      await keys(a, ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw'][(dir + 8) % 8])
      await sleep(24)
    }
  } finally {
    await keys(a, '')
  }
  await sleep(140)
}
async function use(a, n = 1) {
  for (let j = 0; j < n; j++) {
    await a.page.keyboard.press('e')
    await sleep(155)
  }
}
const shot = async (a, name) => {
  await a.page.screenshot({ path: folder + name + '.png', timeout: 8000 })
}
async function look(a, yaw, dy = 0) {
  const mouse = a.page.mouse
  let dx = Math.round(diff(yaw, a.p.yaw) / 0.004)
  if (Math.abs(dx) + Math.abs(dy) < 5) return
  await mouse.move(640 - dx / 2, 360 - dy / 2)
  await mouse.down()
  await mouse.move(640 + dx / 2, 360 + dy / 2, {
    steps: Math.ceil((Math.abs(dx) + Math.abs(dy)) / 120),
  })
  await mouse.up()
  await until(() => Math.abs(diff(a.p.yaw, yaw)) < 0.023, 1500, 'look ' + a.p.yaw + ' -> ' + yaw)
  await sleep(115)
}
async function face(a, pos) {
  await look(a, bearing(a.p, pos))
}
async function aimUse(a, pos, label, n = 1) {
  if (
    !(await a.page.isVisible('#prompt')) ||
    !(await a.page.textContent('#prompt span')).includes(label)
  ) {
    await face(a, pos)
    await a.page.waitForSelector('#prompt:visible', { timeout: 1500 })
  }
  assert(
    (await a.page.textContent('#prompt span')).includes(label),
    'expected ' + label + ' at ' + JSON.stringify(a.p),
  )
  await use(a, n)
}
async function gather(a, n = 3, kind = a.i ? 'berry' : 'wood') {
  if (kind === 'wood') {
    if (a.p.z < 14) {
      await go(a, -7.38, 15.84)
      await go(a, -6.46, 19.08)
    } else await go(a, -4.54, 20.87)
  } else await go(a, 11.19, 11.56)
  await aimUse(a, kind === 'wood' ? wood : berry, 'Take', n)
  await look(a, 0)
  assert.equal(a.p.bag.length, n, 'gather ' + JSON.stringify(a.p))
}
async function unload(a) {
  if (!a.i) {
    if (a.p.z > 16) await go(a, -7.7, 16)
    await go(a, -9.6, -4.55)
  } else await go(a, -7.96, -4.62)
  await aimUse(a, mill, 'Unload')
  await look(a, 0)
  assert.equal(a.p.bag.length, 0, 'unload ' + JSON.stringify(a.p))
}
async function here(a, label) {
  await a.page.waitForSelector('#prompt:visible', { timeout: 1000 })
  assert.equal(await a.page.textContent('#prompt span'), label)
}
async function take(a, n) {
  if (dist(a.p, mill) > 2.23) await go(a, -9 + (a.i ? 0.66 : -0.64), -4.55)
  await until(() => a.s.machines.mill.output?.id === n, 15500, 'car ' + n + ' not ready')
  await sleep(120)
  await aimUse(a, mill, 'Take car')
  await until(() => a.p.toy?.id === n, 2000, 'take ' + n)
  await look(a, 0)
}
async function simultaneous(name) {
  await Promise.all([shot(red, name + '-red'), shot(blue, name + '-blue')])
}
async function parked(n, carrier) {
  await until(() => [red, blue].every((a) => a.s.parked.length === n && a.s.parked[n - 1].id === n))
  await Promise.all(
    [red, blue].map((a) =>
      a.page.waitForFunction(
        (n) => document.querySelector('#count').textContent === n + ' / 6',
        n,
        { timeout: 1600 },
      ),
    ),
  )
  report.shifts.at(-1).parkedSeconds.push((carrier.p.useAt - red.s.deadline + tune.duration) / 1000)
  console.log(
    'parked',
    n,
    'elapsed',
    ((carrier.p.useAt - red.s.deadline + tune.duration) / 1000).toFixed(2),
    's',
  )
}
async function deliver(a, n) {
  await go(a, 5.23, 0.06)
  await aimUse(a, tree, 'Deliver')
  await parked(n, a)
  await look(a, 0)
}
let red, blue
try {
  red = mode === 'perf' ? await open(url, 0, 1440, 900) : await open(url, 0)
  await sleep(320)
  report.renderer = await red.page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl2')
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
  })
  console.log('waiting', red.s.phase, report.renderer)
  assert.equal(red.s.phase, 'waiting')
  const fit = await red.page.evaluate(() => {
    const rect = ['#order', '#clock', '#room', '#belt', '#controls'].map((id) =>
      document.querySelector(id).getBoundingClientRect(),
    )
    return (
      rect.every(
        (b) => b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
      ) && rect[3].right < rect[4].left
    )
  })
  assert(fit, 'clipped HUD')
  if (mode !== 'perf') await shot(red, 'spawn')
  if (mode === 'look') {
    assert.deepEqual(errors, [])
    await browser.close()
    process.exit(0)
  }
  if (mode === 'controls') {
    await red.page.mouse.click(622, 325)
    await red.page.waitForFunction(
      () => document.pointerLockElement === document.querySelector('canvas'),
      null,
      { timeout: 2500 },
    )
    await red.page.mouse.move(740, 316)
    await until(() => Math.abs(red.input?.yaw) > 0.12, 2500, 'captured mouse sent no yaw')
    await red.page.keyboard.press('Escape')
    await red.page.waitForFunction(() => !document.pointerLockElement, null, { timeout: 1800 })
    console.log('capture, mouse look and Escape')
    await red.page.context().clearPermissions()
    await red.page.context().grantPermissions([])
    await red.page.click('#invite')
    await red.page.waitForSelector('dialog[open]', { timeout: 2000 })
    assert.equal(await red.page.inputValue('#link'), red.page.url())
    assert(
      await red.page
        .locator('#link')
        .evaluate((el) => el.selectionStart === 0 && el.selectionEnd === el.value.length),
    )
    console.log('selectable fallback')
    await red.page.keyboard.press('Escape')
    await red.page.context().grantPermissions(['clipboard-write', 'clipboard-read'])
  }
  await red.page.click('#invite')
  const link = await red.page.evaluate(() => navigator.clipboard.readText())
  assert.equal(link, red.page.url())
  console.log('invite', link)
  blue = await open(link, 1)
  const both = (test, timeout, why) => until(() => [red, blue].every(test), timeout, why)
  await both((a) => a.s.phase === 'working')
  console.log('working')
  if (mode === 'controls') {
    await red.page.bringToFront()
    await red.page.keyboard.down('w')
    await until(() => red.p.z < 21)
    // Playwright force-focuses each context, even when an adjacent window
    // comes forward in Xvfb. Dispatch the same blur event the OS sends.
    await blue.page.bringToFront()
    await red.page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await sleep(550)
    assert.equal(red.p.vz, 0)
    await red.page.keyboard.up('w')
    await look(blue, 1.15)
    assert(Math.abs(diff(red.p.yaw, blue.p.yaw)) > 0.9)
    console.log('blur stopped movement, independent drag')
    await blue.page.context().setOffline(true)
    await blue.page.waitForSelector('#error:visible', { timeout: 4000 })
    assert.match(await blue.page.textContent('#error'), /Disconnected/)
    await until(() => red.s.phase === 'waiting')
    console.log('disconnect shown, survivor waiting')
    await blue.page.context().setOffline(false)
    assert.deepEqual(errors, [])
    await browser.close()
    process.exit(0)
  }
  if (mode === 'perf') {
    await Promise.all([go(red, 0.04, 9.93), go(blue, -4, 4.51)])
    await red.page.bringToFront()
    let running = true
    const moving = (async () => {
      while (running) {
        await go(blue, -9, 3)
        await go(blue, 1, 3)
      }
    })()
    await sleep(3600)
    const perf = await red.page.evaluate(async () => {
      const c = document.querySelector('canvas')
      const gl = c.getContext('webgl2'),
        renderer = gl.getParameter(
          gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL,
        )
      const times = []
      await new Promise((resolve) => {
        function sample(t) {
          times.push(t)
          if (times.length < 501) requestAnimationFrame(sample)
          else resolve()
        }
        requestAnimationFrame(sample)
      })
      const deltas = times
        .slice(1)
        .map((t, i) => t - times[i])
        .sort((a, b) => a - b)
      return {
        renderer,
        width: c.width,
        height: c.height,
        intervals: deltas.length,
        median: deltas[249],
        p95: deltas[474],
        p99: deltas[494],
        meanFPS: 500000 / (times[500] - times[0]),
        over25: deltas.filter((t) => t > 25).length,
      }
    })
    running = false
    console.log(perf)
    await shot(red, 'performance')
    await moving
    assert.deepEqual(errors, [])
    await writeFile(folder + 'performance.json', JSON.stringify(perf, null, 2) + '\n')
    await browser.close()
    process.exit(0)
  }
  if (mode === 'art') {
    await keys(red, 'w')
    await sleep(2750)
    await shot(red, 'yard')
    await keys(red, '')
    assert.deepEqual(errors, [])
    await browser.close()
    process.exit(0)
  }
  if (mode === 'full' || mode === 'network') {
    const third = await open(link, 2)
    await third.page.waitForSelector('#error:visible')
    assert.match(await third.page.textContent('#error'), /Room full/)
    await third.page.context().close()
    const closed = await open(url + '#staleRoom', 3)
    await closed.page.waitForSelector('#error:visible')
    assert.match(await closed.page.textContent('#error'), /expired/)
    await closed.page.context().close()
    console.log('third and stale refused')
    await gather(blue, 1)
    await blue.page.context().close()
    await until(() => red.s.phase === 'waiting')
    assert.equal(red.s.deadline, 0)
    assert.equal(red.page.url(), link)
    blue = await open(link, 1)
    await both((a) => a.s.phase === 'working' && !a.p.bag.length && a.s.deadline - a.s.now > 179000)
    report.network = true
    console.log('replacement ready in same room')
    if (mode === 'network') {
      assert.deepEqual(errors, [])
      await browser.close()
      process.exit(0)
    }
  }
  async function round(loss) {
    report.shifts.push({ name: loss ? 'Loss' : 'Win', parkedSeconds: [] })
    await Promise.all([gather(red), gather(blue)])
    if (!loss) {
      // Aim up the clearing from each resource, using the same drag as play.
      for (const a of [red, blue]) {
        await look(a, bearing(a.p, { x: -1.25, z: -4 }), -63)
        await shot(a, a.i ? 'berries' : 'wood')
        await look(a, 0, 63)
      }
    }
    console.log('three wood and three berries collected')
    await Promise.all([unload(red), unload(blue)])
    const finish = red.s.machines.mill.finish
    await both(
      (a) =>
        a.s.machines.mill.finish === finish &&
        a.s.machines.mill.stock.wood === 1 &&
        a.s.machines.mill.stock.berry === 2,
    )
    console.log('job', finish - red.s.now)
    if (!loss) {
      await go(red, -9.78, -2.62)
      await shot(red, 'mill')
      await go(red, -9.65, -4.54)
      await shot(red, 'chute')
      await look(red, 2.92)
      await shot(red, 'turn')
      await go(red, -9.65, -2.68)
      await shot(red, 'back-away')
      await look(red, 0)
      await go(red, -9.65, -4.54)
    }
    await go(blue, 0.18, -1.48)
    if (!loss) {
      await until(() => red.s.machines.mill.output?.id === 1, 14500, 'first car did not finish')
      await sleep(150)
      await shot(red, 'ready')
      await look(blue, bearing(blue.p, { x: -10.99, z: -10.61 }), -114)
      await shot(blue, 'beacon')
      await look(blue, 0, 114)
    }
    await take(red, 1)
    assert(red.s.now >= finish)
    await go(red, -1.12, -1.73)
    await look(blue, -0.68)
    await here(blue, 'Slap')
    if (!loss) await simultaneous('meet')
    await blue.page.keyboard.press('f')
    if (!loss) {
      await until(() => blue.p.impactAt > 0, 1000, 'no windup')
      await sleep(66)
      await simultaneous('swing')
    }
    await both((a) => a.s.dropped.length === 1 && a.s.dropped[0].toy.id === 1, 2000, 'no drop')
    if (!loss) await simultaneous('impact')
    await sleep(460)
    const drop = blue.s.dropped[0]
    if (dist(blue.p, drop) > 1.96) await go(blue, drop.x, drop.z, 0.78)
    await aimUse(blue, drop, 'Pick up')
    await both(
      (a) =>
        Object.values(a.s.players).some((p) => p.i === 1 && p.toy?.id === 1) && !a.s.dropped.length,
    )
    console.log('slap and recovery on both screens')
    if (!loss) await simultaneous('recover')
    await look(blue, 0)
    await deliver(blue, 1)
    if (mode === 'first') {
      await shot(blue, 'tree')
      for (let i = 0; i < 5; i++) {
        await look(blue, 1.045 * (i + 1))
        await shot(blue, 'orbit' + i)
      }
      return
    }
    await Promise.all([gather(red), go(blue, -8.19, -4.53)])
    await unload(red)
    await take(blue, 2)
    await deliver(blue, 2)
    await both((a) => a.s.machines.mill.finish > 0)
    await Promise.all([take(red, 3), gather(blue, 3, 'wood')])
    await Promise.all([
      go(red, -3.22, 12.77),
      go(blue, -7.4, 10.45).then(() => go(blue, -4.43, 5.82)),
    ])
    if (!loss) {
      await keys(red, 'wd')
      await keys(blue, 'aw')
      await sleep(393)
      await simultaneous('run1')
      await simultaneous('third')
      await simultaneous('run3')
      await Promise.all([keys(red, ''), keys(blue, '')])
      console.log('comparison positions', red.p.x, red.p.z, blue.p.x, blue.p.z)
    }
    await Promise.all([deliver(red, 3), unload(blue)])
    if (!loss) await shot(red, 'delivery')
    await Promise.all([gather(red), gather(blue)])
    await Promise.all([unload(red), unload(blue)])
    assert.deepEqual(red.s.machines.mill.stock, { wood: 4, berry: 2 })
    await take(red, 4)
    await deliver(red, 4)
    await take(blue, 5)
    await deliver(blue, 5)
    if (loss) {
      await take(red, 6)
      await go(red, -1.17, 8.75)
      await until(() => red.s.deadline - red.s.now < 16000, 145000, 'dusk')
      await shot(red, 'dusk')
      await until(() => red.s.phase === 'lost', 20000, 'late')
      await sleep(1000)
      await shot(red, 'sweep')
      await both((a) => a.s.phase === 'lost' && a.s.parked.length === 5, 19500, 'expiration')
      assert.equal(red.p.toy.id, 6)
      await red.page.waitForSelector('#outcome:visible')
      assert.equal(await red.page.textContent('h1'), '1 car short')
      report.loss = {
        seconds: (red.s.ended - red.s.deadline + tune.duration) / 1000,
        held: red.p.toy.id,
        heading: await red.page.textContent('h1'),
      }
      await shot(red, 'loss')
    } else {
      // Let the real deadline approach. Both players are driven through normal
      // keyboard and mouse events, including this final contested delivery.
      await Promise.all([go(red, -9.65, -4.54), go(blue, 0.18, -1.48)])
      await look(blue, -0.68, -92)
      await both(
        (a) => a.s.machines.mill.output?.id === 6 && a.s.deadline - a.s.now < 8500,
        100000,
        'final beacon',
      )
      await until(() => red.s.deadline - red.s.now < 8000, 2000)
      await shot(blue, 'eight-seconds')
      await take(red, 6)
      report.finalGrabSecondsLeft = (red.s.deadline - red.p.useAt) / 1000
      assert(report.finalGrabSecondsLeft > 6 && report.finalGrabSecondsLeft <= 8)
      await go(red, -1.12, -1.73)
      await here(blue, 'Slap')
      await blue.page.keyboard.press('f')
      await both((a) => a.s.dropped.length === 1 && a.s.dropped[0].toy.id === 6, 1200, 'last slap')
      await simultaneous('last-slap')
      await both((a) => a.s.now >= a.s.dropped[0].at + tune.flight)
      const loose = blue.s.dropped[0]
      if (dist(blue.p, loose) > 1.96) await go(blue, loose.x, loose.z, 0.78)
      await aimUse(blue, loose, 'Pick up')
      await both(
        (a) =>
          Object.values(a.s.players).some((p) => p.i === 1 && p.toy?.id === 6) &&
          !a.s.dropped.length,
      )
      await look(blue, 0, 92)
      await go(blue, 4.96, 0.43)
      await here(blue, 'Deliver car')
      await shot(blue, 'last-car')
      await aimUse(blue, tree, 'Deliver')
      await parked(6, blue)
      await both((a) => a.s.phase === 'won')
      await red.page.waitForSelector('#outcome:visible')
      assert.equal(blue.s.ended, red.s.ended)
      report.winSecondsLeft = (red.s.deadline - red.s.ended) / 1000
      console.log('Sixth car stolen and delivered,', report.winSecondsLeft, 'seconds left')
      await shot(red, 'win')
    }
  }
  async function replay(a) {
    const round = red.s.round
    await a.page.keyboard.press('e')
    await both((a) => a.s.round === round + 1 && a.s.phase === 'working')
    for (const d of [red, blue]) {
      assert.equal(d.p.toy, null)
      assert.deepEqual(d.p.bag, [])
      assert.equal(d.s.parked.length + d.s.machines.mill.finish + d.s.dropped.length + d.s.total, 0)
      assert.equal(d.s.machines.mill.output, null)
      assert.deepEqual(d.s.machines.mill.stock, { wood: 0, berry: 0 })
      assert(d.s.deadline - d.s.now > 179000)
    }
    await sleep(300)
    await shot(red, 'replay')
    report.replays++
    console.log('both views reset')
  }
  await round(mode === 'loss')
  if (mode !== 'first') await replay(blue)
  if (mode === 'full') {
    await round(true)
    await replay(red)
  }
  assert.deepEqual(errors, [])
  if (mode === 'full') {
    report.audio = {
      red: await audioReport(red.page, folder + 'mix-red'),
      blue: await audioReport(blue.page, folder + 'mix-blue'),
    }
    console.log('Audio checks', report.audio)
    await writeFile(folder + 'playtest.json', JSON.stringify(report, null, 2) + '\n')
  }
  console.log('passed', mode)
} catch (e) {
  for (const a of [red, blue])
    if (a) {
      console.log(a.s)
      await shot(a, 'debug' + a.i).catch(() => {})
    }
  throw e
} finally {
  await browser.close()
}
