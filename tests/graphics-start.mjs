// Fresh Chromium profiles on loopback. Follow the actual production loading
// bar and the first five seconds in the practice yard, before any warm-up.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { browserGame } from './browser-game.mjs'
import { driver, gpu } from './driver.mjs'

function watchEntry() {
  const times = {}
  const intervals = []
  const progress = HTMLProgressElement.prototype
  const original = Object.getOwnPropertyDescriptor(progress, 'value')
  window.entry = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Entry timeout')), 45000)
    const clock = (stamp) => {
      if (document.hidden) return reject(Error('Backgrounded during entry'))
      if (times.previous === undefined) times.first = performance.now()
      else intervals.push(+(stamp - times.previous).toFixed(2))
      times.previous = stamp
      if (intervals.length < 300) return requestAnimationFrame(clock)
      clearTimeout(timeout)
      const { assets, prepared, snapshot, first } = times
      resolve({ assets, prepared, snapshot, first, intervals })
    }
    // The 84% and 92% updates happen synchronously. A mutation observer
    // can combine them. Observe the setter itself, leaving its value alone.
    Object.defineProperty(progress, 'value', {
      ...original,
      set(value) {
        original.set.call(this, value)
        if (this.id !== 'load-progress') return
        if (value === 61) times.assets ??= performance.now()
        if (value === 92) times.prepared = performance.now()
        if (value === 100) {
          times.snapshot = performance.now()
          Object.defineProperty(progress, 'value', original)
          requestAnimationFrame(clock)
        }
      },
    })
  })
}

const [before, after] = process.argv.slice(2)
assert(before && after)
const out = process.env.EVIDENCE_DIR ?? '.work/entry'
await mkdir(out, { recursive: true })
for (let run = 1; run <= 6; run++) {
  const order = run % 2 ? ['before', 'after'] : ['after', 'before']
  for (const side of order) {
    process.env.BROWSER_BUILD = side === 'before' ? before : after
    const game = await browserGame({ practice: true })
    let d
    try {
      d = await driver(game, { prepareContext: (ctx) => ctx.addInitScript(watchEntry) })
      const seat = await d.open(game.url, 0, 1920, 1080)
      const record = await seat.page.evaluate(async () => ({
        ...(await window.entry),
        firstPaint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
      }))
      const { assets, prepared, snapshot, first, intervals } = record
      const view = await gpu(seat)
      assert(!isSoftwareRenderer(view.renderer))
      assert.deepEqual([view.width, view.height], [1920, 1080])
      assert.equal(seat.s.drill, 'ready')
      assert.deepEqual(d.errors, [])
      assert(assets > 0 && assets <= prepared && prepared <= snapshot && snapshot <= first)
      assert.equal(intervals.length, 300)
      assert(intervals.every((ms) => ms > 0 && Number.isFinite(ms)))
      const name = side + '-' + run
      await writeFile(join(out, name + '.json'), JSON.stringify({ view, ...record }) + '\n')
      console.log(name, { assets, prepared, snapshot, first, worst: Math.max(...intervals) })
    } finally {
      await d?.browser.close()
      await game.close()
    }
  }
}
