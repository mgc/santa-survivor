// Time the production game without shipping profiling code in the client.
// Each pass gets a new Chromium process, a private relay and the same map.
import { browserGame } from './browser-game.mjs'
import { assert, driver, gpu, save } from './driver.mjs'

function observe() {
  const stages = []
  const tasks = []
  const loadingFrames = []
  const frames = []
  const marks = {}
  let links = 0
  let used = 0
  const mark = (key) => (marks[key] ??= performance.now())
  const long = new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) tasks.push([startTime, duration])
  })
  long.observe({ type: 'longtask' })
  // Consecutive writes to the progress bar can share one DOM mutation.
  const bar = HTMLProgressElement.prototype
  const original = Object.getOwnPropertyDescriptor(bar, 'value')
  Object.defineProperty(bar, 'value', {
    ...original,
    set(value) {
      original.set.call(this, value)
      if (this.id !== 'load-progress') return
      stages.push({ value, time: mark(value), links, used })
    },
  })
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args)
      mark('worker')
      this.addEventListener('message', ({ data }) => {
        if (['ready', 'join', 'snap'].includes(data.type)) mark(data.type)
      })
    }
    postMessage(message, ...args) {
      if (message?.url && 'practice' in message) mark('open')
      super.postMessage(message, ...args)
    }
  }
  const gl = WebGL2RenderingContext.prototype
  const seen = new WeakSet()
  const fences = []
  const waits = new Map()
  for (const name of ['linkProgram', 'useProgram', 'fenceSync', 'deleteSync']) {
    const fn = gl[name]
    gl[name] = function (...args) {
      const value = fn.apply(this, args)
      if (this.canvas.id !== 'yard') return value
      const [first] = args
      if (name === 'linkProgram') links++
      if (name === 'useProgram' && first && !seen.has(first)) {
        seen.add(first)
        used++
      }
      if (name === 'fenceSync' && value) {
        const record = { start: performance.now(), links }
        fences.push(record)
        waits.set(value, record)
      }
      if (name === 'deleteSync' && waits.has(first)) waits.get(first).end = performance.now()
      return value
    }
  }
  window.startup = new Promise((resolve) => {
    function frame() {
      const now = performance.now()
      if (marks[100]) frames.push(now)
      else loadingFrames.push(now)
      if (frames.length < 60 || !marks.snap) return requestAnimationFrame(frame)
      long.disconnect()
      const resources = performance.getEntriesByType('resource').map((r) => ({
        path: new URL(r.name).pathname,
        start: r.startTime,
        end: r.responseEnd,
        bytes: r.encodedBodySize,
        transfer: r.transferSize,
      }))
      resolve({ marks, stages, fences, loadingFrames, frames, tasks, resources, links, used })
    }
    requestAnimationFrame(frame)
  })
}

const runs = Number(process.env.STARTUP_RUNS ?? 3)
const mbps = Number(process.env.STARTUP_MBPS ?? 0)
const mapSeed = Number(process.env.STARTUP_SEED ?? 25)
const practice = process.env.PRACTICE === '1'
assert(Number.isInteger(runs) && runs >= 1 && mbps >= 0)
const builds = process.argv.slice(2)
if (!builds.length) builds.push('dist-game')
const rows = []
for (let run = 1; run <= runs; run++) {
  const order = run % 2 ? builds : [...builds].reverse()
  for (const build of order) {
    process.env.BROWSER_BUILD = build
    const game = await browserGame({ practice, mapSeed })
    let d
    try {
      const workerFiles = []
      d = await driver(
        {
          ...game,
          async attach(page, ...args) {
            await game.attach(page, ...args)
            // Throttled transfers can exceed the driver’s normal navigation timeout.
            page.setDefaultNavigationTimeout(45000)
            await page.addInitScript(observe)
            // Worker subrequests are absent from the window's resource timeline.
            page.context().on('response', (response) => {
              const path = new URL(response.url()).pathname
              if (path.endsWith('.wasm'))
                workerFiles.push(
                  response
                    .request()
                    .sizes()
                    .then((sizes) => ({ path, ...sizes })),
                )
            })
            if (mbps) {
              const session = await page.context().newCDPSession(page)
              await session.send('Network.enable')
              await session.send('Network.emulateNetworkConditions', {
                offline: false,
                latency: 30,
                downloadThroughput: mbps * 125000,
                uploadThroughput: -1,
              })
            }
          },
        },
        { disableGpu: process.env.GPU_MODE === 'cpu' },
      )
      const seat = await d.open(game.url, 0, 1920, 1080)
      const { page } = seat
      for (const warm of process.env.STARTUP_WARM === '1' ? [false, true] : [false]) {
        if (warm) {
          workerFiles.length = 0
          await page.goto(game.url + (practice ? '&new' : '?new'))
        }
        const data = await page.evaluate(() =>
          Promise.race([
            window.startup,
            new Promise((_, reject) =>
              setTimeout(() => reject(Error('Startup did not finish')), 45000),
            ),
          ]),
        )
        const { marks: m, loadingFrames, frames, stages, tasks, resources } = data
        const view = await gpu(seat)
        assert.deepEqual(d.errors, [])
        assert(m[61] <= m[75] && m[75] <= m[84] && m[84] <= m[92] && m[92] <= m[100])
        // Some blocking driver calls don't produce a browser long-task entry.
        function maxGap(times) {
          return Math.round(Math.max(0, ...times.slice(1).map((t, i) => t - times[i])))
        }
        const row = {
          build,
          run,
          warm,
          models: resources
            .filter((r) => r.start <= m[100] && r.path.includes('/models/'))
            .reduce((n, r) => n + r.bytes, 0),
          to5: Math.round(m[5]),
          to61: Math.round(m[61]),
          to75: Math.round(m[75]),
          to84: Math.round(m[84]),
          to92: Math.round(m[92]),
          yard: Math.round(m[100]),
          nextFrame: Math.round(frames[0]),
          snap: Math.round(m.snap),
          longestTask: Math.max(0, ...tasks.filter(([t]) => t < m[100]).map(([, d]) => d)),
          loadingGap: maxGap([...loadingFrames, frames[0]]),
          maxGap: maxGap(frames.slice(0, 60)),
          links: stages.find((r) => r.value === 100).links,
        }
        rows.push(row)
        const name = 'startup-' + (builds.indexOf(build) + 1) + '-' + run + (warm ? '-warm' : '')
        await save(name, {
          ...data,
          row,
          view,
          mapSeed,
          mbps,
          practice,
          browser: d.browser.version(),
          workerFiles: await Promise.all(workerFiles),
        })
        console.log(name, build, row.yard + ' ms', view.renderer)
      }
    } finally {
      await d?.browser.close()
      await game.close()
    }
  }
}
console.table(rows)
