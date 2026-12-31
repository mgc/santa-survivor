import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import wasm from 'vite-plugin-wasm'
import { tune } from '../src/game/rules.ts'
import { Trial } from './simulation.ts'
import { fight } from './scripted-fight.ts'

const outDir = '.work/worker-bench'
const baseline = process.env.BASE_REF || ''
const paced = process.env.BURST !== '1'
const ticks = Number(process.env.TICKS || (paced ? 450 : 6000))
const rate = Number(process.env.RATE || 1)
const dir =
  process.env.EVIDENCE_DIR ||
  `.work/worker/${baseline ? 'base' : 'current'}-${rate}x-${paced ? 'paced' : 'burst'}`
assert(Number.isInteger(ticks) && ticks > 1 && Number.isFinite(rate) && rate >= 1)
await mkdir(dir, { recursive: true })
// Compare against the pre-cache projection and full postMessage payload
// in the same harness without switching the working tree or shipping probes.
const plugins = [wasm()]
if (baseline)
  plugins.push({
    name: 'baseline-projection',
    load(id) {
      if (id === resolve('src/coop/state.ts'))
        return execFileSync('git', ['show', baseline + ':src/coop/state.ts'], { encoding: 'utf8' })
    },
  })
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  plugins,
  build: {
    outDir,
    lib: { entry: 'tests/worker-load.mjs', formats: ['es'], fileName: () => 'load.js' },
  },
})
await writeFile(outDir + '/index.html', '<script type="module" src="/load.js"></script>')
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: {
    host: '127.0.0.1',
    port: 0,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
})
const browser = await chromium.launch({ args: ['--disable-background-timer-throttling'] })

async function scenes() {
  const shift = new Trial(2, 553)
  const siege = new Trial(6, 553)
  siege.siege()
  fight(siege, 170)
  assert.equal(siege.s.phase, 'siege')
  const stress = structuredClone(siege.s)
  for (const [key, max] of [
    ['blood', tune.maxSpills],
    ['corpses', tune.maxCorpses],
    ['flashes', tune.maxFlashes],
  ]) {
    const rows = stress[key]
    assert(rows.length)
    for (let i = 0; rows.length < max; i++) {
      const row = structuredClone(rows[i])
      if (key === 'blood') row[0] = ++stress.serial
      else row.id = ++stress.serial
      rows.push(row)
    }
  }
  const worlds = { shift: shift.s, siege: siege.s, stress }
  for (const s of Object.values(worlds)) {
    // Keep clock and serial in the same numeric range as a live peer.
    s.now += 1_800_000_000_000
    s.serial += 800_000_000_000_000
  }
  if (process.env.DIFFICULTY === 'hard') {
    const { siegeView } = await import('./siege-view.mjs')
    worlds.hard = siegeView('limit').s
  }
  return worlds
}
function summary(samples) {
  const sorted = samples.toSorted((a, b) => a - b)
  const q = (p) => sorted[Math.ceil(p * samples.length) - 1]
  const round = (v) => +v.toFixed(4)
  return {
    mean: round(samples.reduce((a, b) => a + b) / samples.length),
    p50: round(q(0.5)),
    p95: round(q(0.95)),
    p99: round(q(0.99)),
    max: round(q(1)),
  }
}
function gcSummary(events) {
  const gc = events.filter((e) => ['MinorGC', 'MajorGC'].includes(e.name) && e.ph === 'X')
  const names = new Map(
    events.filter((e) => e.name === 'thread_name').map((e) => [e.tid, e.args.name]),
  )
  const stats = {}
  for (const e of gc) {
    const key = names.get(e.tid)
    if (key !== 'CrRendererMain' && key !== 'DedicatedWorker thread') continue
    const row = (stats[key] ??= { minor: 0, major: 0, ms: 0, maxMs: 0, reclaimed: 0 })
    if (e.name === 'MinorGC') row.minor++
    else row.major++
    row.ms = +(row.ms + e.dur / 1000).toFixed(3)
    row.maxMs = Math.max(row.maxMs, e.dur / 1000)
    row.reclaimed += e.args.usedHeapSizeBefore - e.args.usedHeapSizeAfter
  }
  return stats
}
try {
  const report = {
    baseline,
    browser: browser.version(),
    cpu: cpus()[0].model,
    rate,
    ticks,
    paced,
    scenes: {},
  }
  for (const [name, world] of Object.entries(await scenes())) {
    const page = await browser.newPage()
    page.on('pageerror', console.error)
    const cdp = await page.context().newCDPSession(page)
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => window.profile && window.crossOriginIsolated)
    // CDP throttles the page but leaves dedicated workers at native speed.
    const options = { world, loopback: rate > 1, ticks, paced, baseline: !!baseline }
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await page.evaluate((o) => window.profile({ ...o, ticks: 500, paced: false }), options)
    const events = []
    cdp.on('Tracing.dataCollected', ({ value }) => events.push(...value))
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline',
      transferMode: 'ReportEvents',
    })
    await page.evaluate((o) => window.profile(o), options)
    const end = new Promise((resolve) => cdp.once('Tracing.tracingComplete', resolve))
    await cdp.send('Tracing.end')
    await end
    if (process.env.TRACE)
      await writeFile(dir + '/' + name + '.trace.json', JSON.stringify({ traceEvents: events }))
    const { count, changed, last, read, project, post, delivery, gaps } = await page.evaluate(() =>
      window.results(),
    )
    assert.equal(count, ticks)
    // worker-load changes a wood patch every 45 ticks and rotates one
    // body every 240. Harvestable wildlife also changes the shared
    // document. Count a tick with both kinds of edit only once.
    let expected = Math.ceil(ticks / 45)
    if (!world.drill && world.corpses.length) {
      for (let i = 240; i < ticks; i += 240) {
        const body = world.corpses[(i / 240) % world.corpses.length]
        if (i % 45 && body.kind !== 'minion') expected++
      }
    }
    assert.equal(changed, expected)
    assert(Math.abs(last - world.now - (ticks * 1000) / tune.hz) < ticks * 0.001)
    const result = (report.scenes[name] = {
      jsonBytes: Buffer.byteLength(JSON.stringify(world)),
      changed,
      effects: [world.blood.length, world.corpses.length, world.flashes.length],
      project: summary(project),
      post: summary(post),
      read: summary(read),
      delivery: summary(delivery),
      gaps: summary(gaps),
      total: summary(project.map((x, i) => x + post[i] + read[i])),
      gc: gcSummary(events),
    })
    console.log(name, result)
    await page.close()
  }
  const path = dir + '/profile.json'
  await writeFile(path, JSON.stringify(report, null, 2) + '\n')
  console.log('Timings in milliseconds and reclaimed bytes saved to', path)
} finally {
  await browser.close()
  await server.close()
}
