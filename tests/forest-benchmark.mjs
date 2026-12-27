// Run the production bundle with a fixed 60 Hz game clock and isolated snapshots.
// The browser still presents at its real refresh rate. Time GPU commands separately
// so the vsync cap cannot hide a regression. Never read pixels inside a sample.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { Shift } from '../src/game/shift.ts'
import { routes } from '../src/game/terrain.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'

function replay() {
  let seed = 4711
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const raf = window.requestAnimationFrame.bind(window)
  const time = performance.now.bind(performance)
  let worker,
    tick = 10000,
    frame
  window.Worker = class {
    constructor() {
      worker = this
      queueMicrotask(() => this.onmessage({ data: { type: 'ready' } }))
    }
    postMessage(m) {
      if (!m.url) return
      performance.now = () => tick
      window.requestAnimationFrame = (fn) => {
        frame = fn
        return 1
      }
      this.onmessage({ data: { type: 'join', data: { roomId: 'replay', sessionId: 'me' } } })
    }
    terminate() {}
  }
  window.booted = () => !!frame
  window.measure = async ({ s, poses }) => {
    const gl = document.querySelector('#yard').getContext('webgl2')
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!ext) throw Error('This benchmark requires WebGL 2 GPU timers')
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    const driver = gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)
    const queries = [],
      gpu = [],
      cpu = [],
      intervals = []
    function collect() {
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) throw Error('GPU timer disjoint')
      while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = queries.shift()
        gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
        gl.deleteQuery(q)
      }
    }
    let previous
    for (let i = -60; i < poses.length; i++) {
      const stamp = await new Promise(raf)
      tick += 1000 / 60
      s.now += 1000 / 60
      if (i % 2 === 0) {
        const pose = poses[Math.max(i, 0)]
        Object.assign(s.players.me, pose)
        if (s.sleds[0]) Object.assign(s.sleds[0], pose)
        worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
      }
      if (i >= 0) {
        intervals.push(stamp - previous)
        const q = gl.createQuery()
        queries.push(q)
        gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
      }
      const start = time()
      frame(tick)
      if (i >= 0) {
        cpu.push(time() - start)
        gl.endQuery(ext.TIME_ELAPSED_EXT)
      }
      previous = stamp
      collect()
    }
    for (let i = 0; queries.length && i < 60; i++) {
      await new Promise(raf)
      collect()
    }
    if (gl.getError() || queries.length || !gpu.some((ms) => ms > 0))
      throw Error('Incomplete GPU sample')
    return {
      driver,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      gpu,
      cpu,
      intervals,
    }
  }
}

function route(points, yaw, sled, round) {
  const game = new Shift(8127),
    now = 1734999236000
  for (const id of ['me', 'friend']) game.join(id, now)
  for (const id of ['me', 'friend']) game.press(id, { round: 0, key: 'ready', seq: 1, yaw }, now)
  const s = game.s
  assert.equal(s.phase, 'working')
  Object.assign(s, { weather: 'sun', round, started: now - 60000, deadline: now + 240000 })
  Object.assign(s.players.me, { yaw, aim: yaw, face: yaw, ack: 100000 })
  if (sled) {
    s.players.me.sled = ++s.serial
    s.players.me.y = 0.57
    s.sleds.push({ id: s.serial, cargo: [], riders: ['me'], pusher: '', yaw })
  }
  // Traverse each segment in proportion to its length, using the same
  // camera yaw on every run. The chase camera handles the slopes and walls.
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z))
  const length = lengths.reduce((a, b) => a + b)
  const step = length / 300
  let segment = 0,
    pos = 0
  const poses = Array.from({ length: 300 }, (_, i) => {
    while (i * step - pos > lengths[segment]) pos += lengths[segment++]
    const a = points[segment],
      b = points[segment + 1]
    const dx = (b.x - a.x) / lengths[segment],
      dz = (b.z - a.z) / lengths[segment]
    return {
      x: a.x + dx * (i * step - pos),
      z: a.z + dz * (i * step - pos),
      vx: dx * 60 * step,
      vz: dz * 60 * step,
    }
  })
  return { s, poses }
}

const cases = {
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
const [outDir = 'dist-game', label = 'current'] = process.argv.slice(2)
const results = process.env.EVIDENCE_DIR ?? '.work/forest'
const hardware = process.env.GALLIUM_DRIVER === 'd3d12'
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0 } })
let browser
try {
  browser = await chromium.launch({
    headless: !hardware,
    args: hardware
      ? [
          '--use-gl=angle',
          '--use-angle=gl',
          '--enable-gpu',
          '--ignore-gpu-blocklist',
          '--disable-software-rasterizer',
        ]
      : [],
  })
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 1000))
  })
  await page.addInitScript(replay)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => window.booted(), null, { polling: 100 })
  const report = {}
  for (const [key, data] of Object.entries(cases)) {
    const sample = await page.evaluate((input) => window.measure(input), data)
    assert.deepEqual(errors, [])
    assert.equal(sample.gpu.length, 300)
    assert.equal(sample.width, 1920)
    assert.equal(sample.height, 1080)
    assert(!isSoftwareRenderer(sample.driver), sample.driver)
    const q = (a, p) => +a.toSorted((a, b) => a - b)[Math.ceil(p * a.length) - 1].toFixed(3)
    console.log(label, key, sample.driver, {
      gpu: q(sample.gpu, 0.5),
      gpu95: q(sample.gpu, 0.95),
      cpu: q(sample.cpu, 0.5),
      frame95: q(sample.intervals, 0.95),
    })
    report[key] = sample
  }
  await mkdir(results, { recursive: true })
  await writeFile(join(results, label + '.json'), JSON.stringify(report) + '\n')
} finally {
  await browser?.close()
  await server.close()
}
