// Ten independent WebRTC clients in a reproducible workshop scene. Only
// player positions and the mill's long job are staged. No test hooks ship.
import { readFile, readdir } from 'node:fs/promises'
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, gpu, ready, save, shot, sleep } from './driver.mjs'
import { mill } from '../src/game/yard.ts'

const trees = process.argv.includes('--trees')
function monitor() {
  const calls = []
  window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(config) {
      super(config)
      calls.push(this)
    }
  }
  const voices = new Set()
  const reflections = new Set()
  const loops = new Set()
  const gains = new WeakMap()
  const meters = new Map()
  const samples = new Float32Array(8192)
  // Sample after panning to verify the rendered signal, including the mill.
  setInterval(() => {
    for (const tap of meters.values()) {
      tap.meter.getFloatTimeDomainData(samples)
      if (samples.some((x) => Math.abs(x) > 0.0001)) tap.heard++
    }
  }, 120)
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...args) {
    if (this instanceof AudioBufferSourceNode && this.loop) gains.set(to, this)
    if (this.type === 'lowpass' && to.type === 'bandpass') reflections.add(to)
    if (to instanceof PannerNode) {
      if (this instanceof BiquadFilterNode) voices.add(to)
      if (gains.has(this)) loops.add(to)
      if (!meters.has(to) && (voices.has(to) || loops.has(to))) {
        const meter = to.context.createAnalyser()
        meter.fftSize = samples.length
        connect.call(to, meter)
        meters.set(to, { meter, heard: 0 })
      }
    }
    return connect.call(this, to, ...args)
  }
  const disconnect = AudioNode.prototype.disconnect
  AudioNode.prototype.disconnect = function (...args) {
    reflections.delete(args[0])
    return disconnect.apply(this, args)
  }
  let frames = 0
  function tick() {
    frames++
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  window.mixing = (model) =>
    voices.size === 9 &&
    loops.size >= 2 &&
    [...voices, ...loops].every((p) => p.panningModel === model && p.rolloffFactor === 0)
  window.readMix = () => {
    const active = calls.filter((c) => c.connectionState === 'connected')
    const ctx = [...voices][0]?.context
    return {
      calls: active.length,
      reflections: reflections.size,
      frames,
      time: performance.now(),
      heard: [...voices].map((p) => meters.get(p).heard),
      mill: [...loops].map((p) => meters.get(p).heard),
      live: active.filter((c) => c.getSenders()[0]?.track?.enabled).length,
      hidden: document.hidden,
      voices: [...voices].map((n) => n.panningModel),
      effects: [...loops].map((n) => n.panningModel),
      underruns: ctx?.playbackStats?.underrunEvents,
      seconds: ctx?.currentTime,
    }
  }
}

// On Linux use the scheduler's per-thread CPU clock. Only include the
// Chromium renderers we launched. Graphics and simulation run separately.
async function audioThreads(browser) {
  if (process.platform !== 'linux') return []
  const cdp = await browser.newBrowserCDPSession()
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
  await cdp.detach()
  const tasks = []
  for (const { type, id } of processInfo) {
    if (type !== 'renderer') continue
    const path = '/proc/' + id + '/task'
    for (const tid of await readdir(path)) {
      const task = path + '/' + tid
      const name = (await readFile(task + '/comm', 'utf8').catch(() => '')).trim()
      if (/^(AudioOutputDevi|Realtime AudioW|WebAudio)/.test(name)) tasks.push({ task, name })
    }
  }
  return tasks
}
async function cpu(tasks) {
  const clocks = await Promise.all(
    tasks.map(async ({ task }) =>
      Number((await readFile(task + '/schedstat', 'utf8')).split(' ')[0]),
    ),
  )
  return { time: performance.now(), ms: clocks.reduce((a, b) => a + b, 0) / 1e6 }
}
const game = await browserGame({ staged: true })
const d = await driver(game, {
  fakeMicrophone: true,
  async prepareContext(ctx) {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write', 'microphone'])
    await ctx.addInitScript(monitor)
  },
})
const { crew, browser } = d
const each = (fn) => Promise.all(crew.map((a) => fn(a.page)))
const read = () => each((page) => page.evaluate(() => window.readMix()))
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const round = (x) => Number(x.toFixed(2))
try {
  const host = await d.open(game.url, 0, 820, 580)
  const link = await d.invite(host)
  for (let i = 1; i < 10; i += 3)
    await Promise.all([0, 1, 2].map((j) => d.open(link, i + j, 560, 420)))
  await agree(
    crew,
    (a) => Object.values(a.s.players).filter((p) => p.connected).length === 10,
    20000,
  )
  await ready(crew)
  console.log('Ten players in the yard', await gpu(host))
  // The two rows in the woods straddle standing trees within earshot of the mill.
  for (let i = 0; i < 10; i++) {
    const row = Math.floor(i / 5)
    game.room.pose(i, mill.x - 6 + 3 * (i % 5), trees ? -17 - 5 * row : mill.z + 4 + 4 * row)
  }
  game.room.change((s) => {
    const duration = 180000
    s.mill.running = {
      id: ++s.serial,
      kind: 'car',
      finish: s.now + duration,
      duration,
      lastBoost: 0,
    }
  })
  await each(async (page) => {
    await page.keyboard.press('y')
    await page.click('[data-voice=open]', { timeout: 18000 })
    await page.waitForSelector('#voice-settings', { timeout: 15000 })
    await page.keyboard.press('y')
    await page.waitForFunction(
      () => window.mixing('HRTF') && window.readMix().heard.every((n) => n > 0),
      null,
      { timeout: 50000 },
    )
  })
  console.log('Nine incoming voices and both mill loops spatialized on each client')
  await shot(host, 'workshop')
  const tasks = await audioThreads(browser)
  const report = {
    browser: browser.version(),
    graphics: await gpu(host),
    threads: tasks.map((t) => t.name),
    runs: [],
  }
  console.log('Audio threads', report.threads)
  let current = 'HRTF'
  for (const model of ['HRTF', 'equalpower', 'equalpower', 'HRTF']) {
    if (current !== model) {
      await each(async (page) => {
        await page.keyboard.press('h')
        await page.click('[data-hrtf]', { timeout: 12000 })
        await page.waitForFunction((model) => window.mixing(model), model)
        await page.keyboard.press('h')
      })
      current = model
    }
    await sleep(2400)
    const before = await read()
    const start = await cpu(tasks)
    await sleep(8000)
    const end = await cpu(tasks)
    const after = await read()
    const fps = [],
      underruns = []
    let paths = 0
    for (const [i, b] of after.entries()) {
      const a = before[i]
      assert.equal(a.calls, 9)
      assert.equal(b.calls, 9)
      assert(b.seconds - a.seconds > 7)
      assert.equal(b.voices.length, 9)
      assert(b.effects.length >= 2)
      assert([...b.voices, ...b.effects].every((m) => m === model))
      assert.equal(b.live, 9)
      assert.equal(b.hidden, false)
      paths += b.heard.filter((v, k) => v > a.heard[k]).length
      assert(b.mill.every((v, k) => v > a.mill[k]))
      fps.push((1000 * (b.frames - a.frames)) / (b.time - a.time))
      if (b.underruns !== undefined) underruns.push(b.underruns - a.underruns)
    }
    const run = {
      model,
      paths,
      reflectedPaths: after.reduce((n, client) => n + client.reflections, 0),
      seconds: round((end.time - start.time) / 1000),
      audioCpuMsPerClientSecond: tasks.length
        ? round(((end.ms - start.ms) * 1000) / (end.time - start.time) / 10)
        : null,
      meanFps: round(mean(fps)),
      fps: fps.map(round),
      underruns,
    }
    console.log(run)
    report.runs.push(run)
    await save('hrtf', report)
    if (trees) assert(run.reflectedPaths > 0 && run.reflectedPaths < paths)
    assert.equal(paths, 90, 'Every incoming track should deliver audio throughout the run')
  }
  assert.deepEqual(d.errors, [])
} catch (error) {
  console.log('First mix', await crew[0]?.page.evaluate(() => window.readMix()).catch(() => {}))
  throw error
} finally {
  await browser.close()
  await game.close()
}
