// Collect independent captures and timing passes. The viewer works from
// file:// and always shows the numbers for the selected camera.
import assert from 'node:assert/strict'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { zipSync } from 'fflate'
import sharp from 'sharp'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { details: { type: 'boolean' }, before: { type: 'string' }, after: { type: 'string' } },
})
const [work = '.work', out = 'evidence/graphics'] = positionals
assert.equal(!!values.before, !!values.after, 'Give both revision labels or neither')
assert(positionals.length <= 2)
const closeups = {
  skate: [
    'Workshop yard',
    'Workshop ice',
    'Follow the blue elf’s boots down into the ice. Scratches break up the reflections of the crew and the garland.',
  ],
  lantern: [
    'Timber Run',
    'Lantern trail',
    'Watch the rim of the cap, the falling flakes and the short shadow at the elf’s feet.',
  ],
  cannon: [
    'Field gun',
    'Powder flash',
    'The muzzle flash lights the wood of the carriage and the snow below the barrel.',
  ],
  frost: [
    'Workshop ice',
    'Santa on ice',
    'Look below Santa’s boots. The gold trim of his coat and the red cap of the elf show through the scratched ice.',
  ],
  'duel-150': [
    'Santa attacks · 150',
    'Wind-up',
    'The coat folds under the raised arm. Follow the highlights along the sleeve and down the beard.',
  ],
  'duel-172': [
    'Santa attacks · 172',
    'The claw sweep',
    'Watch the highlights on the trim of the sleeve and the tips of the beard as the cloth bends.',
  ],
  'duel-240': [
    'Santa attacks · 240',
    'The raised boot',
    'Look under the boot for the changing silhouette and across the snow for the pale warning marks.',
  ],
  'duel-259': [
    'Santa attacks · 259',
    'Landing',
    'At impact the cool light reaches the beard and the coat. The next attack uses the same light source.',
  ],
  'duel-308': [
    'Santa attacks · 308',
    'Coal overhead',
    'The raised coal lights the hand and the tips of both horns.',
  ],
  'duel-319': [
    'Santa attacks · 319',
    'The coal throw',
    'Follow the warm glow across the horn, brow and beard as the coal leaves Santa’s hand.',
  ],
  'duel-329': [
    'Santa attacks · 329',
    'In flight',
    'Compare the front of the coat with the previous frame. The light travels with the projectile.',
  ],
  'duel-340': [
    'Santa attacks · 340',
    'Impact',
    'The warning ring is gone. The impact lights the ground and fades from the mask.',
  ],
}
const raw = {}
const read = async (name, path) => {
  const json = await readFile(join(work, path + '.json'))
  raw[name + '.json'] = json
  return JSON.parse(json)
}
const builds = { before: 'reference', after: 'final' }
const frames = join(out, 'frames')
await mkdir(frames, { recursive: true })
const viewer = resolve('evidence/graphics')
if (values.details || values.before)
  assert.notEqual(resolve(out), viewer, 'Use a fresh output folder for the new comparison')
if (resolve(out) !== viewer) {
  for (const file of ['index.html', 'viewer.js', 'viewer.css']) {
    await copyFile(join(viewer, file), join(out, file))
  }
}
const data = {}
for (const [side, label] of Object.entries(builds)) {
  const captures = await read(side + '-draws', 'gallery/' + label + '/draws')
  assert.equal(Object.keys(captures).length, 14)
  const native = await read(side + '-native', 'native/' + label + '/draws')
  assert.deepEqual(Object.keys(native), Object.keys(captures))
  if (values.details) {
    for (const [height, shots] of [
      [1080, captures],
      [2160, native],
    ]) {
      const extra = await read(
        side + '-details-' + height,
        'details/' + height + '/' + side + '/draws',
      )
      assert.deepEqual(new Set(Object.keys(extra)), new Set(Object.keys(closeups)))
      Object.assign(shots, extra)
    }
  }
  for (const [key, view] of Object.entries(captures)) {
    const detail = Object.hasOwn(closeups, key)
    if (!detail) assert.match(key, /^[a-z]+$/)
    const { driver, width, height, calls, triangles } = view
    data.driver ??= driver
    assert.equal(driver, data.driver)
    assert.deepEqual([width, height], [1920, 1080])
    assert(calls > 0 && triangles > 0)
    data[key] ??= {}
    const large = native[key]
    assert.equal(large.driver, driver)
    assert.deepEqual([large.width, large.height], [3840, 2160])
    assert(large.calls > 0 && large.triangles > 0)
    data[key][side] = {
      calls,
      triangles,
      native: { calls: large.calls, triangles: large.triangles },
    }
    const folder = detail ? join('details', '2160', side) : join('native', label)
    const source = sharp(join(work, folder, key + '.png'))
    const image = await source.metadata()
    assert.deepEqual([image.width, image.height], [large.width, large.height])
    if (side === 'after')
      await source
        .clone()
        .resize(256)
        .webp({ quality: 86 })
        .toFile(join(frames, key + '-thumb.webp'))
    // Identical encoding settings. No exposure, sharpening, crop or resize.
    await source
      .webp({ quality: 85, smartSubsample: true })
      .toFile(join(frames, key + '-' + side + '.webp'))
  }
}

// Publish only the production replay that covers this exact pair of builds.
const summary = JSON.parse(await readFile(join(work, 'uncapped/summary.json')))
const all = [
  ...Object.keys(data).filter((k) => k !== 'driver' && !Object.hasOwn(closeups, k)),
  'lane',
  'ridge',
  'ascent',
  'descent',
]
assert.equal(all.length, 18)
if (values.details) data.closeups = closeups
if (values.before) data.revisions = [values.before, values.after]
const plots = {}
const reps = summary['after yard'].frames / 300
assert.equal(reps, 4)
for (const side of Object.keys(builds)) {
  for (const key of [...all, 'combined']) {
    const row = summary[side + ' ' + key]
    assert.equal(row.frames, 300 * reps * (key === 'combined' ? all.length : 1))
    data[key] ??= {}
    data[key][side] = { ...data[key][side], ...row }
  }
  for (let i = 0; i < reps; i++) {
    const id = side + '-' + (i + 1)
    const routes = await read('uncapped-' + id, 'uncapped/paired-' + id)
    assert.deepEqual(new Set(Object.keys(routes)), new Set(all))
    for (const [key, values] of Object.entries(routes)) {
      assert.equal(values.driver, data.driver)
      assert.deepEqual([values.width, values.height], [1920, 1080])
      const series = (plots[key] ??= [])
      const pair = (series[i] ??= {})
      // Display hundredths of a millisecond for callbacks and microseconds
      // for GPU times. The archive retains every unrounded measurement.
      pair[side] = {}
      for (const name of ['intervals', 'cpu', 'gpu']) {
        assert.equal(values[name].length, 300)
        assert(values[name].every(Number.isFinite))
        pair[side][name] = values[name].map((ms) => Math.round(ms * (name === 'gpu' ? 1000 : 100)))
      }
    }
  }
}
for (const file of ['summary.json', 'runs.csv']) {
  await copyFile(join(work, 'uncapped', file), join(out, file))
}
await writeFile(join(out, 'timings.js'), 'window.frameSeries = ' + JSON.stringify(plots) + '\n')
await writeFile(join(out, 'samples.zip'), zipSync(raw, { level: 9, mtime: new Date(1980, 0, 1) }))
await writeFile(
  join(out, 'metrics.js'),
  '// Generated by tests/graphics-report.mjs\nwindow.metrics = ' +
    JSON.stringify(data, null, 2) +
    '\n',
)
console.log(
  'Wrote',
  14 + (values.details ? Object.keys(closeups).length : 0),
  'comparisons and 18 routes to',
  out,
)
