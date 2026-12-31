// Run the production bundle with a fixed 60 Hz game clock and isolated snapshots.
// The browser still presents at its real refresh rate. Time GPU commands separately
// so the vsync cap cannot hide a regression. Never read pixels inside a sample.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { preview } from 'vite'
import { setupDuel, encounter } from '../lab/encounter.js'
import { Shift } from '../src/game/shift.ts'
import { fell, timberById, timberLead } from '../src/game/timber.ts'
import { studies, auditGraphics, pairedRuns } from './graphics-lab.mjs'
import { winterCrew, winterRoutes } from './winter-routes.mjs'
import { routes } from '../src/game/terrain.ts'
import { birchTrees } from '../src/game/yard.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'

export function replay() {
  // Match the fixed snapshots. A different seed triggers a full async
  // valley rebuild in the middle of the synchronous benchmark.
  const random = crypto.getRandomValues.bind(crypto)
  crypto.getRandomValues = (out) => {
    if (!(out instanceof Uint32Array) || out.length !== 1) return random(out)
    delete crypto.getRandomValues
    out[0] = 1
    return out
  }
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
  window.measure = async ({
    s,
    poses,
    capture,
    slot,
    smoke,
    walk,
    frameOnly,
    fight,
    repeatFalls,
  }) => {
    const gl = document.querySelector('#yard').getContext('webgl2')
    const ext = !frameOnly && gl.getExtension('EXT_disjoint_timer_query_webgl2')
    if (!capture && !frameOnly && !ext)
      throw Error('This benchmark requires WebGL 2 GPU timers')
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
    if (capture) {
      // Capture composited browser images separately. The reference
      // uses an alpha channel, so a raw PNG would unpremultiply the
      // coverage around needles and produce a false bright fringe.
      const atStart = window.programLinks
      if (walk || fight) {
        let i = 0
        const move = () => {
          if (fight) {
            Object.assign(s, fight[i / 2])
            return
          }
          Object.assign(s.players.me, poses[i])
          if (s.sleds[0]) Object.assign(s.sleds[0], poses[i])
        }
        if (walk && !fight) move()
        window.travel = (until) => {
          for (; i < until; i++) {
            // Three also uses Math.random for object IDs. Keep spray
            // from sleds and boots comparable when a batch replaces
            // individual meshes in one build. Only affects stills.
            seed = Math.imul(i + 1, 0x9e3779b9) >>> 0
            tick += 1000 / 60
            s.now += 1000 / 60
            if (i % 2 === 0) {
              move()
              worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
            }
            window.draws = { calls: 0, triangles: 0 }
            frame(tick)
          }
          if (gl.getError()) throw Error('WebGL failure during visibility test')
          return {
            ...window.draws,
            buffers: window.bufferTraffic,
            postLoadLinks: window.programLinks - atStart,
          }
        }
      }
      // The duel uses the same 60 warm-up ticks and 30 Hz snapshots as
      // the timed replay. Never feed it the static siege's walking poses.
      if (fight) window.travel(60)
      else {
        for (let i = 0; i < (smoke ? 4 : 36); i++) {
          tick += 1000 / 60
          s.now += 1000 / 60
          worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
          window.draws = { calls: 0, triangles: 0 }
          frame(tick)
        }
      }
      if (capture === 'movie') {
        // Render two actual game updates per film frame. This path is
        // separate from both the stills and the performance samples.
        window.advance = (pose, players) => {
          if (players) s.players = players
          Object.assign(s.players.me, pose)
          for (let i = 0; i < 2; i++) {
            tick += 1000 / 60
            s.now += 1000 / 60
            if (!i) worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
            frame(tick)
          }
          if (gl.getError()) throw Error('WebGL failure in motion capture')
        }
      }
      if (gl.getError()) throw Error('WebGL failure during capture')
      return {
        driver,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
        samples: gl.getParameter(gl.SAMPLES),
        alpha: gl.getContextAttributes().alpha,
        postLoadLinks: window.programLinks - atStart,
        shadowStorage: window.shadowStorage,
        buffers: window.bufferTraffic,
        ...window.draws,
      }
    }
    // Count links in scripted snapshots without instrumenting every draw call.
    let links = 0
    let warmLinks = 0
    const link = gl.linkProgram
    if (fight) {
      gl.linkProgram = (program) => {
        links++
        link.call(gl, program)
      }
    }
    let previous
    for (let i = -60; i < poses.length; i++) {
      if (i === 0) warmLinks = links
      const stamp = await new Promise(
        slot === undefined ? raf : (fn) => parent.nextFrame(slot, fn),
      )
      tick += 1000 / 60
      s.now += 1000 / 60
      if (i % 2 === 0) {
        if (fight) {
          Object.assign(s, fight[(i + 60) / 2])
        } else {
          // Repeat the animated half of a mass knockout so the timed
          // frames exercise moving rigs, separate from the settled pile.
          if (repeatFalls)
            for (const body of s.corpses) body.at = s.now - 100 - ((i + 60) % 40) * (1000 / 60)
          const pose = poses[Math.max(i, 0)]
          Object.assign(s.players.me, pose)
          if (s.sleds[0]) Object.assign(s.sleds[0], pose)
        }
        worker.onmessage({ data: { type: 'snap', data: structuredClone(s) } })
      }
      if (i >= 0) {
        intervals.push(stamp - previous)
        if (ext) {
          const q = gl.createQuery()
          queries.push(q)
          gl.beginQuery(ext.TIME_ELAPSED_EXT, q)
        }
      }
      const start = time()
      frame(tick)
      if (i >= 0) {
        cpu.push(time() - start)
        if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT)
      }
      previous = stamp
      if (ext) collect()
    }
    if (fight) gl.linkProgram = link
    // Uncapped animation callbacks can fire many times before the GPU has
    // finished the last query. Drain outside the timed interval in wall time.
    gl.flush()
    const deadline = time() + 5000
    while (queries.length && time() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 4))
      collect()
    }
    const error = gl.getError()
    if (error || queries.length || (ext && !gpu.some((ms) => ms > 0)))
      throw Error('Incomplete GPU sample, error ' + error + ', pending ' + queries.length)
    return {
      driver,
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      gpu,
      cpu,
      intervals,
      ...(fight ? { postLoadLinks: links, sampleLinks: links - warmLinks } : {}),
      // For optional correlation with a separate local telemetry log.
      lastCallback: performance.timeOrigin + previous,
    }
  }
}

export function route(points, yaw, sled, round) {
  const game = new Shift(8127, 1),
    now = 1734999236000
  for (const id of ['me', 'friend']) game.join(id, now)
  for (const id of ['me', 'friend'])
    game.press(id, { round: 0, key: 'ready', seq: 1, yaw }, now)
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
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p.x - points[i].x, p.z - points[i].z))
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

// At the hinge the tree leaves its standing batch. The same moving stem
// must still appear in the sun's view when it falls behind the camera.
function timberViews() {
  const views = {}
  let round = 315
  for (const [name, id, yaw] of [
    // Forest IDs change with the valley. An old fixed ID selected a spruce.
    ['birch', birchTrees[0].id, -0.17],
    ['pine', 'wood0', 0.13],
    ['spruce', 'forest39', 0.4],
  ]) {
    const site = timberById.get(id)
    const here = {
      x: site.x - 3.8 * Math.sin(yaw),
      z: site.z + 3.8 * Math.cos(yaw),
    }
    const stages = {
      standing: null,
      chipped: null,
      falling: 0.72,
      landing: 0.98,
      down: 2,
      cut: 3,
    }
    for (const [stage, fraction] of Object.entries(stages)) {
      const data = route([here, { x: here.x + 1, z: here.z }], yaw, false, round++)
      views[name + '-' + stage] = data
      const { s } = data
      delete s.players.friend
      Object.assign(s.players.me, here)
      if (stage === 'standing') continue
      const tree = { notch: -0.98, at: s.now - 3000 }
      s.patches[id] = stage === 'cut' ? 0 : site.capacity - 1
      s.timber[id] = tree
      if (fraction === null) continue
      // Stills advance 36 ticks. Match the real time to ground contact
      // on each slope, including the pause before the hinge releases.
      const fall = fell(site, tree, 1, s.now)
      const age = fraction * (fall.impact - fall.at)
      tree.fall = fell(site, tree, 1, s.now + 600 - timberLead - age)
    }
  }
  return views
}

const capture = process.env.GRAPHICS_CAPTURE
const selected = process.env.GRAPHICS_ONLY?.split(',').filter(Boolean)
const travel = process.env.GRAPHICS_WALK === '1'
const visibility = travel && !selected?.length
const buffers = process.env.GRAPHICS_BUFFERS === '1'
if (buffers) assert(visibility, 'Buffer counts use the complete untimed walk')
const views =
  capture || process.env.GRAPHICS_ROUTES || selected?.length
    ? studies(route, visibility || !!selected?.length)
    : {}
if (visibility || selected?.some((key) => /^(birch|pine|spruce)-/.test(key)))
  Object.assign(views, timberViews())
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
if (selected?.some((name) => name.startsWith('siege-'))) {
  const { siegeView } = await import('./siege-view.mjs')
  for (const key of selected.filter((name) => name.startsWith('siege-')))
    allCases[key] = siegeView(key.slice(6))
}
if (selected?.some((name) => name.startsWith('winter-')))
  Object.assign(allCases, winterRoutes(route))
if (selected?.includes('winter-crew')) allCases['winter-crew'] = winterCrew()
// Software WebGL has no reliable GPU timer. Keep this run separate from
// hardware measurements and report presentation intervals on Low.
const software = process.env.GRAPHICS_SOFTWARE === '1'
const frameOnly = software || process.env.GRAPHICS_FRAME_ONLY === '1'
if (frameOnly) assert(!capture && !process.env.GRAPHICS_PAIR)
if (visibility || selected?.includes('duel')) {
  // Supply the identical 30 Hz approach, swipe, stomp and throw to
  // both renderers. Advance Battle outside the browser timing loop.
  assert(!process.env.GRAPHICS_MOVIE)
  const { s, poses } = studies(route).watch
  setupDuel(s)
  const start = s.now
  const duel = encounter(s, s.players.me)
  const fight = Array.from({ length: 180 }, (_, i) => {
    s.now = start + 800 + (i * 1000) / 30
    s.deadline = s.now + 12000
    duel.update()
    return structuredClone({
      now: s.now,
      deadline: s.deadline,
      enemies: s.enemies,
      flashes: s.flashes,
    })
  })
  assert.deepEqual(
    [...new Set(fight.map((f) => f.enemies[0].attack).filter(Boolean))],
    ['swing', 'stomp', 'coal'],
  )
  s.now = start
  allCases.duel = { s, poses, fight }
}
const cases = selected?.length
  ? Object.fromEntries(
      selected.map((k) => {
        assert(Object.hasOwn(allCases, k), 'No such view ' + k)
        return [k, allCases[k]]
      }),
    )
  : allCases

if (import.meta.main) {
  const [outDir = 'dist-game', label = 'current'] = process.argv.slice(2)
  const pair = process.env.GRAPHICS_PAIR
  const results = process.env.EVIDENCE_DIR ?? '.work/forest'
  const hardware = !software && process.env.GALLIUM_DRIVER === 'd3d12'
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
  assert(height === 1080 || (uncapped && height === 720) || (height === 2160 && !smoke && !pngs))
  // Cap the viewport at Low's starting resolution. The automatic scaler
  // then holds both clients at the same size throughout a matched replay.
  const low = software || process.env.GRAPHICS_LOW === '1'
  const viewport = low
    ? { width: 480, height: 270 }
    : smoke
      ? { width: 960, height: 540 }
      : { width: (height * 16) / 9, height }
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
            : software
              ? ['--disable-gpu', '--enable-unsafe-swiftshader']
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
      await page.route(/\/(paint|needles|bark|relief|ripples|workshop|banks)\.webp$/, (route) => {
        const file = new URL(route.request().url()).pathname.slice(1).replace(/\.webp$/, '.png')
        return route.fulfill({ path: join(pngs, file), contentType: 'image/png' })
      })
    }
    if (low)
      await page.addInitScript(() => localStorage.setItem('santa-survivor:low-graphics', 'yes'))
    if (capture) await page.addInitScript(auditGraphics, buffers)
    await page.addInitScript(replay)
    if (pair) {
      assert(!capture)
      await pairedRuns(page, server.resolvedUrls.local[0], pair, cases, errors, results, label)
    } else {
      await page.goto(server.resolvedUrls.local[0])
      try {
        await page.waitForFunction(() => window.booted(), null, {
          polling: 100,
          timeout: smoke ? 90000 : 30000,
        })
      } catch (e) {
        assert.deepEqual(errors, [])
        throw e
      }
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
          // Frame counts include the warm-up. Sample the wind-up, slash,
          // raised boot, landing, coal in hand, flight and impact.
          const stops = data.fight
            ? [150, 172, 240, 259, 308, 319, 329, 340]
            : walk
              ? [60, 120, 180, 240, 300]
              : [0]
          for (const n of stops) {
            const id = n ? key + '-' + n : key
            if (n) Object.assign(counts, await page.evaluate((i) => window.travel(i), n))
            assert.deepEqual(errors, [])
            report[id] = { ...counts }
            if (!buffers) await page.screenshot({ path: join(results, label, id + '.png') })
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
        assert.equal(isSoftwareRenderer(sample.driver), software, sample.driver)
        const q = (a, p) => +a.toSorted((a, b) => a - b)[Math.ceil(p * a.length) - 1].toFixed(3)
        console.log(label, key, sample.driver, {
          gpu: frameOnly ? null : q(sample.gpu, 0.5),
          gpu95: frameOnly ? null : q(sample.gpu, 0.95),
          fps: +(300000 / sample.intervals.reduce((a, b) => a + b, 0)).toFixed(2),
          slow: sample.intervals.filter((ms) => ms > 25).length,
          cpu: q(sample.cpu, 0.5),
          frame95: q(sample.intervals, 0.95),
          ...(data.fight ? { links: sample.sampleLinks, peakCpu: Math.max(...sample.cpu) } : {}),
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
}
