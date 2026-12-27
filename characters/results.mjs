// Pair 60 Hz samples by frame, not by rank. The two builds alternate
// which gets the first display interval, then exchange browser slots.
import assert from 'node:assert/strict'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { join } from 'node:path'
import { sculpt } from '../src/faces/head.ts'
import { compact } from '../src/faces/light.ts'

const root = '.work/characters'
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))
const round = (x) => +x.toFixed(4)
const quantile = (xs, q) => round(xs.toSorted((a, b) => a - b)[Math.ceil(q * xs.length) - 1])
const median = (xs) => {
  const v = xs.toSorted((a, b) => a - b)
  return round((v[Math.floor((v.length - 1) / 2)] + v[Math.floor(v.length / 2)]) / 2)
}
const stats = (xs) => ({ median: median(xs), p95: quantile(xs, 0.95) })
const diff = (a, b) => a.map((v, i) => b[i] - v)

async function compare(folder) {
  const pairs = await Promise.all(
    [0, 1].map((run) => read(join(root, folder, 'pair' + run + '.json'))),
  )
  assert.deepEqual(
    pairs.map((p) => p.swapped),
    [false, true],
  )
  const result = {}
  for (const name of Object.keys(pairs[0].routes)) {
    const runs = pairs.map((p) => p.routes[name])
    const metric = (type) => {
      const a = runs.map((r) => r['before' + type]),
        b = runs.map((r) => r['after' + type])
      for (const series of [...a, ...b])
        assert(series.length === 300 && series.every(Number.isFinite))
      const deltas = a.map((v, i) => diff(v, b[i]))
      return {
        before: stats(a.flat()),
        after: stats(b.flat()),
        medianPairedChange: median(deltas.flat()),
        changeByRun: deltas.map(median),
      }
    }
    result[name] = { gpu: metric(''), frameCallback: metric('CPU') }
  }
  return { driver: pairs[0].routes.yard.driver, scenes: result }
}
async function boot() {
  const timing = async (side) => {
    const pages = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        read(join(root, 'entry', side + '-' + (i + 1) + '.json')),
      ),
    )
    return {
      firstPaint: pages.map((r) => round(r.firstPaint)),
      prepared: pages.map((r) => round(r.prepared)),
      firstFrame: pages.map((r) => round(r.first)),
      frame30: pages.map((r) => round(r.first + r.intervals.slice(0, 29).reduce((a, b) => a + b))),
      afterAssetLoad: pages.map((r) => round(r.prepared - r.assets)),
    }
  }
  const a = await timing('before'),
    b = await timing('after')
  return Object.fromEntries(
    Object.keys(a).map((k) => [
      k,
      {
        before: median(a[k]),
        after: median(b[k]),
        samplesBefore: a[k],
        samplesAfter: b[k],
      },
    ]),
  )
}
async function size(dir) {
  const path = join(dir, 'assets')
  const files = (await readdir(path)).filter((x) => /\.(js|css)$/.test(x))
  const data = await Promise.all(files.map((file) => readFile(join(path, file))))
  return {
    bytes: data.reduce((sum, b) => sum + b.length, 0),
    gzip: data.reduce((sum, b) => sum + gzipSync(b).length, 0),
  }
}
// Additional typed arrays retained by the game. Each seat owns one
// sculpt, a cap position copy, a live head and a separate vacation pose.
// This counts geometry only. It isn't a heap or driver-memory measurement.
async function geometryBytes() {
  function bytes(g) {
    return [
      g.index,
      ...Object.values(g.attributes),
      ...Object.values(g.morphAttributes).flat(),
    ].reduce((total, attribute) => total + attribute.array.byteLength, 0)
  }
  const cast = await readFile('public/models/cast.glb')
  const gltf = JSON.parse(cast.subarray(20, 20 + cast.readUInt32LE(12)))
  let shapes = 0,
    fittedCaps = 0,
    liveHeads = 0
  for (let i = 0; i < 6; i++) {
    const seat = sculpt(i, true)
    for (const part of Object.values(seat)) shapes += bytes(part)
    liveHeads += bytes(compact(seat).geometry)
    const cap = gltf.nodes.find((n) => n.name === 'Cap' + i)
    const pos = gltf.meshes[cap.mesh].primitives[0].attributes.POSITION
    fittedCaps += gltf.accessors[pos].count * 3 * Float32Array.BYTES_PER_ELEMENT
  }
  return {
    shapes,
    fittedCaps,
    liveHeads,
    vacationHeads: liveHeads,
    total: shapes + fittedCaps + 2 * liveHeads,
  }
}
const output = {
  units: 'milliseconds unless specified',
  setup: { width: 1920, height: 1080, clockHz: 60, warmup: 60, framesPerRun: 300, runs: 2 },
  headOnly: await compare('head'),
  fromGraphicsLab: await compare('branch'),
  identicalBuilds: await compare('repeat'),
  geometryBytes: await geometryBytes(),
  coldStart: await boot(),
  jsAndCss: { before: await size('.work/graphics-base/dist-game'), after: await size('dist-game') },
}
for (const group of ['headOnly', 'fromGraphicsLab', 'identicalBuilds']) {
  console.log(group, output[group].driver)
  for (const [name, { gpu, frameCallback }] of Object.entries(output[group].scenes)) {
    const row = (v) =>
      [v.before.median, v.after.median, v.medianPairedChange, v.before.p95, v.after.p95].join(' | ')
    console.log('|', name, '|', row(frameCallback), '|', row(gpu), '|')
  }
}
console.log(output.coldStart, output.jsAndCss, output.geometryBytes)
await writeFile('evidence/characters/performance.json', JSON.stringify(output, null, 2) + '\n')
