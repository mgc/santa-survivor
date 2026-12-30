import { shiftDuration } from '../src/game/campaign.ts'
// Observe commands and snapshots at the browser's worker boundary.
import { monitorAudio, recordMix } from './audio.mjs'
import { chromium } from 'playwright'
import { mkdir, writeFile, rename } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { dist, bearing, diff } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { bowMat, chest, mill, paperMat, wrap, tree, bench } from '../src/game/yard.ts'
import { target } from '../src/game/interaction.ts'
export { sleep, dist, bearing, diff, assert, tune, target }

export const folder = (process.env.EVIDENCE_DIR || '.work/evidence') + '/'
await mkdir(folder, { recursive: true })
export const save = (name, data) =>
  writeFile(folder + name + '.json', JSON.stringify(data, null, 2) + '\n')
export async function until(fn, timeout = 8000, why = 'timeout') {
  const end = Date.now() + timeout
  while (!fn()) {
    if (Date.now() > end) throw Error(typeof why === 'function' ? why() : why)
    await sleep(15)
  }
}
export const agree = (crew, test, timeout, why) => until(() => crew.every(test), timeout, why)
export const phase = (crew, name, timeout = 5000) =>
  agree(
    crew,
    (a) => a.s?.phase === name,
    timeout,
    () => 'not ' + name + ' · ' + crew.map((a) => a.s?.phase),
  )
export async function driver(
  game,
  {
    audio = false,
    fakeMicrophone = false,
    survey = false,
    prepareSeat,
    prepareContext,
    autoplayPolicy,
    relay,
    disableGpu = false,
  } = {},
) {
  const url = game.url
  const hardware = !disableGpu && process.env.GALLIUM_DRIVER === 'd3d12'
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
        : [disableGpu ? '--disable-gpu' : '--enable-unsafe-swiftshader']),
      ...(autoplayPolicy ? ['--autoplay-policy=' + autoplayPolicy] : []),
      ...(fakeMicrophone ? ['--use-fake-device-for-media-stream'] : []),
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  })
  const errors = [],
    crew = [],
    refusals = []
  const reel = process.env.CAPTURE_CREW === '1'
  const motion = reel || process.env.CAPTURE_MOTION === '1'
  async function open(link, i, w = 1280, h = 720, refused = false) {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      ...(motion && (reel || i < 2)
        ? { recordVideo: { dir: '.work/video', size: { width: w, height: h } } }
        : {}),
      permissions: ['clipboard-write', 'clipboard-read'],
    })
    if (reel) await ctx.addInitScript(recordMix)
    await prepareContext?.(ctx, i)
    if (audio && i < 2) await ctx.addInitScript(monitorAudio)
    else if (survey && i === 0) await ctx.addInitScript(monitorAudio, true)
    const page = await ctx.newPage()
    page.setDefaultTimeout(5500)
    const a = {
      page,
      ctx,
      i,
      keys: new Set(),
      frames: 0,
      inputs: 0,
      presses: 0,
      get p() {
        return this.s?.players[this.id]
      },
    }
    if (!refused) crew.push(a)
    function fault(message) {
      if (a.offline && message.includes('ERR_INTERNET_DISCONNECTED')) {
        a.interruptions = (a.interruptions || 0) + 1
        return
      }
      if (errors.length < 20) {
        console.error('Client ' + i + ' · ' + message)
        errors.push(message)
      }
    }
    page.on('pageerror', (e) => fault(e.stack || e.message))
    page.on('console', (m) => {
      // Chromium reports compositor readbacks on the CPU path as driver
      // performance messages. Keep shader errors and GL faults fatal.
      if (
        disableGpu &&
        m.type() === 'warning' &&
        /GL Driver Message .*GPU stall due to ReadPixels/.test(m.text())
      )
        return
      if (a.forcingLoss && m.type() === 'warning' && /CONTEXT_LOST_WEBGL/.test(m.text())) {
        a.lossWarnings = (a.lossWarnings || 0) + 1
        return
      }
      if (
        m.type() === 'error' ||
        (!a.forcingLoss && /WebGLRenderer: Context Lost/i.test(m.text())) ||
        (m.type() === 'warning' && /WebGL|shader error|failed to|unable to/i.test(m.text()))
      )
        fault(m.text().slice(0, 1400))
    })
    page.on('requestfailed', (r) => {
      // Chromium can start a favicon fetch for the new fragment, then
      // cancel it when the game's hashchange handler reloads the document.
      if (
        a.followingInvite &&
        r.failure().errorText === 'net::ERR_ABORTED' &&
        ['smirk-16.png', 'smirk-32.png'].some((name) => r.url() === new URL(name, url).href)
      )
        return
      if (!a.offline && !page.isClosed() && !refused) fault(r.failure().errorText + ' ' + r.url())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) fault(r.status() + ' ' + r.url())
    })
    prepareSeat?.(a)
    await game.attach(
      page,
      ({ type, data }) => {
        if (type === 'join') a.id = data.sessionId
        if (type === 'snap') {
          a.frames++
          a.s = data
          a.observe?.(data)
        }
        if (type === 'input' || type === 'press') {
          a[type] = data
          if (type === 'input') a.inputs++
          else a.presses++
        }
        if (type === 'error') {
          if (refused) refusals.push(data)
          else fault(data)
        }
      },
      relay,
    )
    // A Playwright selector query can count as a user gesture in Chromium.
    // For autoplay checks, wait for the audio graph before touching the DOM.
    if (autoplayPolicy)
      await Promise.all([page.waitForRequest('**/sound/*', { timeout: 27000 }), page.goto(link)])
    else await page.goto(link)
    // The local lobby can share an existing invite before it owns a seat.
    await page.waitForSelector('#lobby:not([aria-busy]) ~ #room #invite:visible, #error:visible', {
      timeout: 27000,
    })
    if (!refused) {
      if (await page.isVisible('#error')) throw Error(await page.textContent('#error'))
      await until(() => a.p?.connected, 5000, 'no snapshots')
    }
    return a
  }
  const invite = async (a) => {
    await a.page.bringToFront()
    await a.page.click('#invite')
    const link = await a.page.evaluate(() => navigator.clipboard.readText())
    assert.equal(link, a.page.url())
    return link
  }
  const pair = async (w, h) => {
    const red = await open(url, 0, w, h)
    assert.equal(red.s.phase, 'waiting')
    const link = await invite(red)
    const blue = await open(link, 1)
    await agree(crew, (a) => Object.keys(a.s.players).length === 2)
    console.log('invite · ' + link, red.p.name, '+', blue.p.name)
    return [red, blue]
  }
  const debug = async () => {
    for (const a of crew)
      if (!a.page.isClosed()) {
        console.log(
          a.i,
          a.s?.phase,
          a.p,
          a.s?.mill,
          await a.page
            .locator('#prompt')
            .textContent({ timeout: 800 })
            .catch(() => '-'),
        )
        await shot(a, 'debug' + a.i).catch(() => {})
      }
  }
  const network = () =>
    crew.map(({ i, frames, inputs, presses }) => ({
      i,
      frames,
      inputs,
      presses,
    }))
  const finishVideo = async () => {
    if (!motion) return
    await save('cues', cues)
    await Promise.all(
      crew.slice(0, reel ? crew.length : 2).map(async (a) => {
        const recording = a.page.video()
        if (!recording) return
        const name = ['red', 'blue', 'green', 'gold', 'violet', 'teal'][a.i]
        if (reel) {
          const { at, through, bytes } = await a.page.evaluate(() => window.takeMix())
          await writeFile(folder + 'sound-' + name + '.webm', Buffer.from(bytes, 'base64'))
          await save('sound-' + name, { at, through })
        }
        await a.ctx.close()
        await rename(await recording.path(), folder + 'motion-' + name + '.webm')
      }),
    )
  }
  return {
    browser,
    room: game.room,
    open,
    invite,
    debug,
    crew,
    pair,
    errors,
    refusals,
    network,
    url,
    finishVideo,
  }
}
export async function ready(crew) {
  const [last, ...rest] = [...crew].reverse()
  await Promise.all(rest.map((a) => a.page.click('#ready')))
  await agree(rest, (a) => a.s.phase === 'waiting' && a.p.ready, 2000, 'missing ready vote')
  await last.page.click('#ready')
  await phase(crew, 'working')
  await agree(
    crew,
    (a) => a.s.deadline === crew[0].s.deadline && a.s.deadline - a.s.started === shiftDuration(a.s.days),
  )
  await Promise.all(crew.map((a) => a.page.waitForSelector('#play:visible')))
  await sleep(230)
}
export function gpu(a) {
  return a.page.evaluate(() => {
    const c = document.querySelector('#yard'),
      gl = c.getContext('webgl2')
    return {
      renderer: gl.getParameter(
        gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL,
      ),
      width: c.width,
      height: c.height,
    }
  })
}
export async function fit(a, ids) {
  const bounds = await a.page.evaluate(
    (ids) =>
      ids.map((id) => {
        const b = document.querySelector(id).getBoundingClientRect()
        return {
          id,
          left: b.left,
          top: b.top,
          width: b.width,
          height: b.height,
          inside:
            b.left >= -1 &&
            b.top >= -1 &&
            b.right <= innerWidth + 1 &&
            b.bottom <= innerHeight + 1 &&
            b.height > 0,
        }
      }),
    ids,
  )
  assert(
    bounds.every((b) => b.inside),
    'clipped HUD ' + JSON.stringify(bounds),
  )
  return bounds
}
export async function keys(a, letters = '') {
  for (const key of a.keys)
    if (!letters.includes(key)) {
      await a.page.keyboard.up(key)
      a.keys.delete(key)
    }
  for (const key of letters)
    if (!a.keys.has(key)) {
      await a.page.keyboard.down(key)
      a.keys.add(key)
    }
}
export async function go(a, x, z, tol = 0.38) {
  const goal = { x, z },
    end = Date.now() + Math.max(5200, dist(a.p, goal) * 460 + 2500)
  try {
    while (dist(a.p, goal) > tol) {
      if (Date.now() > end)
        throw Error(a.p.name + ' route to ' + x + ',' + z + ' stopped at ' + a.p.x + ',' + a.p.z)
      const dir = Math.round((diff(bearing(a.p, goal), a.p.yaw) * 4) / Math.PI)
      await keys(a, ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw'][(dir + 8) % 8])
      await sleep(24)
    }
  } finally {
    await keys(a)
  }
  await sleep(155)
}
export async function route(a, ...path) {
  for (const p of path) await go(a, ...p)
}
export const key = (a, k) => a.page.keyboard.press(k)
export const revive = (a) => a.page.keyboard.press('e', { delay: tune.reviveHold + 110 })
export async function use(a, n = 1) {
  for (let j = 0; j < n; j++) {
    await key(a, 'e')
    await sleep(181)
  }
}
// Drag gestures use absolute positions. Release any automatic capture
// before testing this input path so a drag cannot fire a weapon.
export async function freeMouse(a) {
  if (await a.page.evaluate(() => !!document.pointerLockElement)) {
    await key(a, 'Escape')
    await a.page.waitForFunction(() => !document.pointerLockElement)
  }
}
export async function look(a, yaw, dy = 0) {
  const mouse = a.page.mouse
  const { width, height } = a.page.viewportSize()
  for (let j = 0; j < 3; j++) {
    const dx = Math.round(diff(yaw, a.p.yaw) / 0.004)
    if (Math.abs(dx) + Math.abs(dy) < 5) return
    if (!j) await freeMouse(a)
    await mouse.move(width / 2 - dx / 2, height * 0.48 - dy / 2)
    await mouse.down()
    await mouse.move(width / 2 + dx / 2, height * 0.48 + dy / 2, {
      steps: Math.ceil((Math.abs(dx) + Math.abs(dy)) / (a.dragStep || 110)),
    })
    if (a.p.hand?.kind === 'bow') {
      await mouse.down({ button: 'right' })
      await mouse.up({ button: 'right' })
    }
    await mouse.up()
    await sleep(150)
    if (Math.abs(diff(a.p.yaw, yaw)) < 0.024) return
    dy = 0
  }
  throw Error('look ' + a.p.yaw + ' -> ' + yaw)
}
export const face = (a, pos, dy = 0) => look(a, bearing(a.p, pos), dy)
const cues = {}
export const shot = async (a, name) => {
  const at = Date.now()
  const data = await a.page.screenshot({ path: folder + name + '.png', timeout: 9000 })
  if (process.env.CAPTURE_MOTION === '1' || process.env.CAPTURE_CREW === '1')
    cues[name] = { at, end: Date.now(), seat: a.i }
  return data
}
export const shots = async (crew, name) =>
  Promise.all(
    crew.map((a) => shot(a, name + '-' + ['red', 'blue', 'green', 'gold', 'violet', 'teal'][a.i])),
  )
export async function action(a, kind) {
  await until(
    () => target(a.p, a.s)?.kind === kind,
    1600,
    () => a.p.name + ' expected ' + kind + ' got ' + JSON.stringify(target(a.p, a.s)),
  )
  if (kind === 'revive') await revive(a)
  else await use(a)
}
export async function station(a, id, x, z, tol) {
  const site = { chest, mill, wrap, tree, bench }[id]
  await go(a, x ?? site.x, z ?? site.z + 1.9, tol)
  await face(a, site)
}
export async function menu(a, kind, choice, qty = 1) {
  await key(a, 'Tab')
  const host = a.page.locator('#modal')
  await host.waitFor({ state: 'visible' })
  for (let i = 1; i < qty; i++) {
    await host.locator('[data-quantity="1"]').click()
    await untilAsync(async () => (await host.locator('#quantity').textContent()) === String(i + 1))
  }
  await host.locator('[data-' + kind + '="' + choice + '"]').click()
  await host.waitFor({ state: 'hidden' })
  await sleep(175)
}
export async function untilAsync(fn, timeout = 2000) {
  const end = Date.now() + timeout
  while (!(await fn())) {
    if (Date.now() > end) throw Error('UI timeout')
    await sleep(30)
  }
}
export async function take(a) {
  await until(() => a.s.mill.output.length, 32000, 'chute still empty')
  const id = a.s.mill.output[0].id
  // A received frame may still be waiting for its first paint. A player
  // reacts to a visible Take prompt, not to the network notification.
  await a.page.locator('#prompt').filter({ hasText: /Take / }).waitFor({ state: 'visible' })
  await action(a, 'mill')
  await until(() => a.p.hand?.id === id, 2100, 'take toy #' + id)
  return id
}
export async function paper(a, finish = 'basic', addBow = false) {
  const id = a.p.hand.id
  if (a.s.owned.includes('ribbon')) await face(a, paperMat)
  // E repeats this elf's paper. Open the station only for a change,
  // including when switching back to basic from a premium finish.
  const prompt = a.page.locator('#prompt:visible [data-paper]')
  if ((await prompt.getAttribute('data-paper')) === finish) await action(a, 'wrap')
  else await menu(a, 'wrap', finish)
  if (a.s.owned.includes('ribbon')) {
    await until(() => a.s.fold?.toy.wrap === finish, 5300, 'fold toy #' + id)
    await action(a, 'wrap')
  }
  await until(() => a.p.hand?.wrap === finish, 5300, 'wrap toy #' + id)
  assert.equal(a.p.hand.id, id)
  if (addBow) {
    await face(a, bowMat)
    await action(a, 'tie')
    await until(() => a.s.tying?.toy.bow, 4000, 'tie bow #' + id)
    await action(a, 'tie')
    await until(() => a.p.hand?.bow && a.p.hand.id === id, 2100, 'collect gift #' + id)
  }
}
export async function deliver(a) {
  const { id, wrap } = a.p.hand
  await action(a, 'tree')
  await until(
    () => !a.p.hand && a.s.parked.some((t) => t.id === id && t.wrap === wrap),
    1800,
    'deliver toy #' + id,
  )
  return (a.p.useAt - a.s.started) / 1000
}

export async function replay(d, report) {
  const crew = d.crew
  const [a, ...others] = crew
  const ended = a.s.phase
  const difficulty = a.s.difficulty
  const days = a.s.days
  const before = a.page.url()
  await Promise.all(others.map((q) => q.page.click('#again')))
  await agree(others, (q) => q.p.ready, 3500, 'replay pending')
  assert.equal(a.s.phase, ended)
  await a.page.click('#again')
  await phase(crew, 'waiting')
  for (const q of crew) {
    await q.page.waitForSelector('#outcome', { state: 'hidden' })
    await q.page.waitForSelector('#lobby [data-difficulty=easy][aria-pressed=true]')
    assert.equal(q.page.url(), before)
    assert.equal(q.s.difficulty, 'easy')
    assert.equal(q.s.deadline, 0)
    assert.equal(q.s.orders.length, 0)
    assert(Object.values(q.s.players).every((p) => !p.ready))
  }
  await shot(a, 'lobby-after-' + ended)
  if (difficulty !== 'easy') {
    await a.page.click('[data-difficulty=' + difficulty + ']')
    await agree(crew, (q) => q.s.difficulty === difficulty)
  }
  if (a.s.days !== days) {
    await a.page.click('[data-days="' + days + '"]')
    await agree(crew, (q) => q.s.days === days)
  }
  await ready(crew)
  for (const q of crew) {
    const s = q.s
    assert.equal(s.days, days)
    assert.equal(q.page.url(), before)
    assert.equal(s.day, 1)
    assert.equal(s.difficulty, difficulty)
    assert.equal(s.defeated, undefined)
    assert.equal(s.score + s.delivered + s.made + s.bank, 0)
    assert.equal(s.tally, null)
    assert.deepEqual(s.blood, [])
    assert.equal(s.barrels.length, 4)
    assert(s.barrels.every((b) => b.explodeAt === undefined))
    assert.equal(s.mill.running, null)
    assert.equal(s.fold, null)
    assert.equal(s.tying, null)
    assert.deepEqual(s.owned, ['basic', 'wooden', 'axe'])
    assert.deepEqual(s.orders.map((o) => o.kind), ['car', 'train', 'bird'])
    assert(s.orders.every((o) => o.done === 0))
    assert.equal(
      s.sleds.length +
        s.defenses.length +
        s.enemies.length +
        s.dropped.length +
        s.shelf.length +
        s.parked.length +
        s.mill.output.length +
        s.mill.queue.length,
      0,
    )
    assert(
      Object.values(s.players).every(
        (p) => p.hp === 100 && !p.hand && p.pack.every((i) => !i) && !p.ready && !p.sled && !p.on,
      ),
    )
    assert(Object.values(s.stock).every((v) => !v))
    assert(s.patches.wood > 0)
    assert.equal(s.deadline - s.started, shiftDuration(s.days))
  }
  await sleep(540)
  await shot(a, 'after-' + ended)
  ;(report.replay ??= []).push(ended)
  console.log('clean same-room replay · ' + ended)
}
