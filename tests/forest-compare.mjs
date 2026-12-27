// Alternate the first build in each pair. Each pass gets a fresh browser.
// With no directories supplied, summarize previously recorded pairs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [reference, current = 'dist-game'] = process.argv.slice(2)
const folder = process.env.EVIDENCE_DIR ?? '.work/forest'
const pairs = Number(process.env.FOREST_PAIRS ?? 6)
assert(Number.isSafeInteger(pairs) && pairs > 0, 'FOREST_PAIRS must be a positive integer')
const height = Number(process.env.GRAPHICS_HEIGHT ?? 1080)
assert([720, 1080, 2160].includes(height))
const builds = { before: reference, after: current }
const runs = { before: [], after: [] }
let driver
for (let i = 1; i <= pairs; i++) {
  const order = i % 2 ? ['before', 'after'] : ['after', 'before']
  for (const build of order) {
    const label = `paired-${build}-${i}`
    if (reference) {
      execFileSync('bash', ['scripts/browser.sh', 'forest', builds[build], label], {
        stdio: 'inherit',
      })
    }
    const data = JSON.parse(await readFile(join(folder, label + '.json'), 'utf8'))
    for (const route of Object.values(data)) {
      driver ??= route.driver
      assert.equal(route.driver, driver, 'The GPU must match across paired runs')
      assert.equal(route.width, (height * 16) / 9)
      assert.equal(route.height, height)
      for (const samples of [route.gpu, route.cpu, route.intervals]) {
        assert.equal(samples.length, 300, 'Incomplete pass ' + label)
        assert(samples.every(Number.isFinite), 'Invalid time in ' + label)
      }
    }
    runs[build].push(data)
  }
}

function summary(samples) {
  const gpu = samples.flatMap((s) => s.gpu)
  const cpu = samples.flatMap((s) => s.cpu)
  const intervals = samples.flatMap((s) => s.intervals)
  const q = (v, p) => +v.toSorted((a, b) => a - b)[Math.ceil(v.length * p) - 1].toFixed(3)
  const mean = (v) => v.reduce((a, b) => a + b, 0) / v.length
  return {
    frames: gpu.length,
    GPUp50: q(gpu, 0.5),
    GPUp95: q(gpu, 0.95),
    GPUmean: +mean(gpu).toFixed(3),
    CPUp50: q(cpu, 0.5),
    CPUp95: q(cpu, 0.95),
    FPS: +(1000 / mean(intervals)).toFixed(2),
    frameP95: q(intervals, 0.95),
    frameP99: q(intervals, 0.99),
    slow: intervals.filter((ms) => ms > 25).length,
    frameWorst: q(intervals, 1),
  }
}

const rows = [],
  totals = {}
for (const course of [...Object.keys(runs.before[0]), 'combined']) {
  for (const [build, passes] of Object.entries(runs)) {
    const groups = passes.map((data) =>
      course === 'combined' ? Object.values(data) : [data[course]],
    )
    groups.forEach((group, i) =>
      rows.push({ run: `${build}-${i + 1}`, course, ...summary(group) }),
    )
    // Pool individual frames. Percentiles of per-run medians lose the tails.
    totals[build + ' ' + course] = summary(groups.flat())
  }
}
console.log(driver, '· times in ms · slow counts intervals above 25 ms')
console.table(totals)
const csv = [Object.keys(rows[0]), ...rows.map((row) => Object.values(row))]
await writeFile(join(folder, 'runs.csv'), csv.map((row) => row.join(',')).join('\n') + '\n')
await writeFile(join(folder, 'summary.json'), JSON.stringify(totals, null, 2) + '\n')
