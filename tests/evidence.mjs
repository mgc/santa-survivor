// Validate the curated baselines without launching a game or writing any files.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { globSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import sharp from 'sharp'
import { unzipSync } from 'fflate'
import { tune } from '../src/game/rules.ts'

const root = resolve('evidence')
const json = (name) => JSON.parse(readFileSync(join(root, name + '.json'), 'utf8'))

test('Automerge races and seat recovery', () => {
  const races = json('races')
  assert.equal(races.clients, 3)
  assert.match(races.fixture, /Automerge/)
  assert.equal(new Set(races.checks).size, 12)
  for (const subject of [/one owner/, /refund/, /delivery/, /reconnect/, /dive/])
    assert(races.checks.some((check) => subject.test(check)))
  const seats = json('seats')
  assert([6, 10].includes(seats.crew))
  assert.equal(seats.readyAtDawn, seats.crew - 1)
  assert.match(seats.fixture, /Automerge/)
  assert.equal(seats.duringReservation, 'full')
  assert.equal(seats.replacement, seats.crew === 10 ? 'Onyx' : 'Teal')
  assert(seats.reservationMs >= 29_000 && seats.reservationMs < 40_000)
  assert.equal(seats.outage.rejoined, seats.crew)
  assert(seats.outage.unchangedDeadline)
  assert.equal(seats.made, 1)
  assert(seats.sameDeadline)
  assert.deepEqual(seats.recovered, seats.dropped.map((d) => d.id).sort())
})

test('three settings each cover 30 full campaigns, 15,000 proposed orders and five fights', () => {
  const b = json('balance')
  for (const [i, r] of [b, ...b.challenges].entries()) {
    const difficulty = ['easy', 'medium', 'hard'][i]
    assert.equal(r.orders.difficulty, difficulty)
    assert.equal(r.orders.days, 15000)
    assert.equal(r.campaigns.length, 30)
    for (const run of r.campaigns) {
      assert.deepEqual(run.errors, [])
      assert.equal(run.difficulty, difficulty)
      assert.equal(run.outcome, 'vacation')
      assert.equal(run.days.length, 5)
      assert(run.days[2].offer.some((line) => /^[1-9]\d* bird$/.test(line)))
      assert(run.days.every((d) => d.finalParcel <= 300))
    }
    assert.equal(r.unprepared.length, 5)
    for (const fight of r.unprepared) {
      assert.equal(fight.outcome, 'freedom')
      assert.equal(fight.minions, i + 2)
    }
  }
  assert.equal(b.dusk.length, 192)
  assert(b.dusk.every((t) => t.margin > 0))
})

test('two complete Automerge campaigns and both restarts', () => {
  const run = json('stream')
  assert.equal(run.crew, 6)
  // A timed jump avoids the entire hit. Only actual damage leaves blood.
  // stains.mjs drives a separate burst past capacity and checks eviction.
  const fight = run.freedom.combat
  assert(fight.jumps > 200)
  assert(fight.tells.swing >= 36 && fight.tells.stomp >= 36 && fight.tells.coal >= 36)
  assert(run.peakSpills >= fight.revives && run.peakSpills <= tune.maxSpills)
  assert(run.peakCorpses > 0 && run.peakCorpses <= tune.maxCorpses)
  assert.match(run.setup, /Automerge/)
  const minimum = (10 * tune.duration) / 1000 + 8 * 90 + fight.seconds
  assert(run.seconds > minimum && run.updates > minimum * tune.hz)
  // State changes enter the document. Ordinary movement ticks stay out.
  assert(run.commits > run.phases.length && run.commits < run.updates)
  assert.equal(run.phases.filter((p) => p === '1 working').length, 3)
  assert.equal(run.phases.filter((p) => p.endsWith('tally')).length, 10)
  assert.equal(run.phases.filter((p) => p.endsWith('snowflake')).length, 8)
  const vacation = run.phases.indexOf('5 vacation')
  assert.deepEqual(run.phases.slice(vacation, vacation + 3), [
    '5 vacation',
    '1 waiting',
    '1 working',
  ])
  assert.deepEqual(run.phases.slice(-4), ['5 siege', '5 freedom', '1 waiting', '1 working'])
  assert.equal(run.freedom.combat.remaining, run.freedom.combat.retreat)
})

test('the original link survives five live shifts and the departure of its creator', () => {
  const r = json('open-house')
  assert.equal(r.client, 'Automerge')
  assert.equal(r.clock, 'live')
  const workSeconds = tune.duration / 1000
  const calendar = 5 * workSeconds + 4 * 120
  assert(r.seconds >= calendar)
  const rows = (action) => r.events.filter((e) => e.action === action)
  assert.deepEqual(
    rows('dawn').map((e) => e.here),
    [2, 3, 5, 6, 2],
  )
  assert.deepEqual(
    rows('dusk').map((e) => e.wildlife),
    [2, 3, 7, 7, 6],
  )
  for (const event of r.events) {
    const live = event.phase === 'working' && event.day >= 2 && event.day <= 4
    const dawn = rows('dawn').find((e) => e.day === event.day)
    assert(event.perched === 0 || (live && event.perched === 3))
    assert.equal(event.perched, live ? dawn.perched : 0)
  }
  assert.equal(rows('creator leaves').length, 1)
  // Older recordings were made when rooms held six elves.
  const capacity = Math.max(...r.events.map((e) => e.here))
  assert.equal(rows(capacity === 10 ? 'eleventh refused' : 'seventh refused').length, 1)
  assert.deepEqual(
    rows('reinforcements').map((e) => [e.morning, e.here, e.hp]),
    [[2, 4, 3836]],
  )
  const last = rows('join').at(-1)
  assert(last.at > calendar && last.phase === 'defeat')
  assert.equal(rows('bell').length, 5)
  for (const [index, bell] of rows('bell').entries()) {
    const elapsed = bell.at - rows('dawn')[index].at
    assert(Math.abs(elapsed - workSeconds) < 0.5)
  }
  assert.equal(rows('replay')[0].morning, 5)
})

function checkFrameTimes(measured, minimumMs) {
  const { visible, ms, count, intervals, meanFps } = measured
  assert(visible && ms >= minimumMs)
  assert.equal(count, intervals.length)
  const elapsed = intervals.reduce((a, b) => a + b, 0)
  // The browser rounds the individual intervals to hundredths of a ms.
  assert(Math.abs(elapsed - ms) < 0.005 * count + 0.05)
  assert(Math.abs(meanFps - (1000 * count) / ms) < 0.01)
  const sorted = intervals.toSorted((a, b) => a - b)
  for (const [metric, p] of [
    ['median', 0.5],
    ['p95', 0.95],
    ['p99', 0.99],
    ['worst', 1],
  ]) {
    assert.equal(measured[metric], sorted[Math.ceil(count * p) - 1])
  }
}

test('six-player yard and siege benchmarks', () => {
  for (const mode of ['perf', 'siege']) {
    const r = json(mode)
    assert.equal(r.mode, mode)
    assert.deepEqual(r.errors, [])
    assert.equal(r.players, 6)
    assert.equal(r.driver.browsers, 2)
    assert.equal(r.driver.additionalPeers, 4)
    assert.deepEqual([r.view.width, r.view.height], [1440, 900])
    assert(r.view.renderer && r.warmupMs >= 3900)
    assert(r.scene.teammatesMoving.mean >= 3.3)
    assert(r.inbound.relayBytesPerSecond > 0 && r.inbound.updatesPerSecond > 0)
    if (mode === 'siege') {
      assert(r.scene.enemies.mean >= 4 && r.scene.defenses.mean > 0)
      assert(r.scene.corpses.min >= 51)
    }
    checkFrameTimes(r.frame, 10000)
  }
})

test('both browsers report movement during the latency check', () => {
  const r = json('latency')
  assert.deepEqual(r.errors, [])
  assert.equal(r.network.length, 2)
  assert(r.network.every((peer) => peer.frames > 0 && peer.inputs > 0))
  assert.equal(r.upstreamStallMs, 1400)
  assert(r.turnMs.length >= 5 && r.turnMs.every((ms) => ms > 0))
  assert(r.localTravel > 0)
})

test('reference screenshots decode at playable resolutions', async () => {
  for (const name of ['yard', 'siege', 'workshop']) {
    const { info } = await sharp(join(root, name + '.png'))
      .raw()
      .toBuffer({ resolveWithObject: true })
    assert(info.width >= 1280 && info.height >= 720, name)
  }
})

// The earlier gallery and the winter study each have their own archived
// production and diagnostic builds. Verify both before accounting for later changes.
function releaseAssets(study) {
  const read = (name) => readFileSync(join(root, study, name), 'utf8')
  const release = JSON.parse(read('release.json'))
  const delivered = new Map(release.manifest.map((f) => [f.path, f.sha256]))
  assert(release.check)
  assert.equal(delivered.size, release.files)
  const hashes = read('assets.sha256').trim().split('\n')
  const assets = new Map()
  for (const line of hashes) {
    const [hash, name] = line.split('  ')
    assets.set(name, hash)
    const path = name.slice('public/'.length)
    assert.equal(delivered.get(path), hash, path)
    assert.equal(delivered.get('check/' + path), hash, path)
  }
  assert.equal(assets.size, hashes.length)
  assert.equal(read('models.txt').match(/0 errors 0 warnings/g)?.length, 10)
  return assets
}

test('graphics archives match their releases and current assets include the documented updates', () => {
  const historical = releaseAssets('graphics')
  const winter = releaseAssets('winter')
  assert.equal(historical.size, 91)
  assert.equal(winter.size, 92)
  assert.deepEqual(new Set(winter.keys()), new Set([...historical.keys(), 'public/bark.webp']))
  // Both archives predate the switch to a per-valley horizon grid.
  assert(winter.delete('public/horizon.webp'))
  // The turret now layers the shotgun, boom and powder recordings.
  assert(winter.delete('public/sound/shot.wav'))
  // Keep the original release hashes intact. The later kitchen, Slumber,
  // recorder and ski changes added files. All model packs now use byte
  // normals, and two procedural maps have fewer levels per channel.
  const changes = {
    'models/beasts.glb': '5c9b96b15341d9a9a7ea0f97dc6dae472f9c816ea058cb8f020899355305d49b',
    'models/cabin.glb': '31b873fc29c29523f1d5f5c1c1e4451ea886c907d679f10746cc6b309455e5ff',
    'models/cast.glb': 'ceb53c209fd22baea422c94a9293765e9d19190df2ef29e316a1a80317e87ef2',
    'models/grove.glb': '9e81dc024f765a7e7ba4e66e5a5fde7664fb5902b649551def52b0984f269b20',
    'models/heads.glb': '616743a2834aa915d312518347faf4bc080be240090b87e183480ef70cca2d86',
    'models/horse.glb': 'fab394863968230ef547a3ebc8364a7c4f660761897a4eae69701040fcc49856',
    'models/kit.glb': '66d4be0ed5bee49d72f227f3e12dff1844d26a854ad83abdb85f6bcf5b3bb2ff',
    'models/landmarks.glb': '428e92886fd1876d078c11eb351d207215b21933a0a612d277563f75ed676f01',
    'models/mill.glb': 'e204b8f10a7923b41d31978a350dc07c9beaad6d3405f9311a196c2dc6fa14b5',
    'models/outpost.glb': '87c915d986d4b7bba1c3c0acc8f40ac54d2cfd0c848eae97e36fb979f095cfdf',
    'models/shore.glb': '75e4cae1bec9b82da8a8687ff05fc4fea3e1ee1703eb9b2e1866e2a1aa2a9182',
    'models/snacks.glb': 'ea7e12ed80fc0369443792f6419f4e031a07a3893e676d815836a9aa344045c6',
    'paint.webp': '5535b00d3f78953991b4a3239c11e0b03b650c79baa672df0a5609797c8cd0dd',
    'relief.webp': 'b022730992a63799b258f218da4c208169504085a904dbeed8cddd7e5f4f57bf',
    'sound/cabin-bell.mp3': '09c17ea08e4fcdb1b9248d9f075bae2e370d56e6b8eae639193812a6b97ea696',
    'sound/recorder-king.mp3': '3f86cacf4b806f8893863b18ffd5c76d82b6b7b2a7cbffa3afa290faff5a4dac',
    'sound/recorder-nowell.mp3': 'f5dee891ebf5ba41dddfc1c9013e1fa1b55ea1cad35b6d7b49745ce16598b2b3',
    'sound/recorder-squeak.mp3': '941e4c6ad473275f76b8b2a54cd3f16bec68110160be2d4ec6d45efdba692f25',
    'sound/ski-glide.wav': 'f894c644d693ae97044787a42a4323705fe2877b378ab46f4f29d59a103f8ece',
    'sound/ski-pole.wav': '711bbc9ccdeeaeb85591e47117f8b08a165fd7d3dd35ee2e1e1d2e1211f39e76',
    'workshop.webp': 'c78818d829d306fe0f48a0811bf5e17149041fd6b2dda0a44616895c540821f2',
  }
  for (const [name, hash] of Object.entries(changes)) winter.set('public/' + name, hash)
  for (const [name, hash] of winter)
    assert.equal(createHash('sha256').update(readFileSync(name)).digest('hex'), hash, name)
  const assets = globSync([
    'public/models/*.glb',
    'public/sound/*',
    ...['paint', 'workshop', 'relief', 'ripples', 'needles', 'banks', 'bark'].map(
      (name) => 'public/' + name + '.webp',
    ),
  ])
  assert.deepEqual(
    new Set(assets.map((name) => name.replaceAll('\\', '/'))),
    new Set(winter.keys()),
  )
})

test('the 14 comparisons use aligned 1080p and 4K captures and the reported draw counts', async () => {
  const location = join(root, 'graphics')
  const meta = readFileSync(join(location, 'metrics.js'), 'utf8')
  const data = JSON.parse(meta.split('window.metrics = ')[1])
  const chartFile = readFileSync(join(location, 'timings.js'), 'utf8')
  const charts = JSON.parse(chartFile.split('window.frameSeries = ')[1])
  const files = unzipSync(readFileSync(join(location, 'samples.zip')))
  const samples = (name) => JSON.parse(new TextDecoder().decode(files[name + '.json']))
  const before = samples('before-draws'),
    after = samples('after-draws')
  const native = { before: samples('before-native'), after: samples('after-native') }
  assert.equal(Object.keys(before).length, 14)
  assert.deepEqual(Object.keys(before), Object.keys(after))
  for (const key of Object.keys(before)) {
    for (const [side, view] of [
      ['before', before[key]],
      ['after', after[key]],
    ]) {
      assert.equal(view.driver, data.driver)
      assert.deepEqual([view.width, view.height, view.samples], [1920, 1080, 4])
      const storage = view.shadowStorage
      assert(storage.every((t) => t.width === 3072 && t.height === 3072))
      assert.deepEqual(
        new Set(storage.map((t) => t.format)),
        new Set(['DEPTH_COMPONENT24', side === 'before' ? 'RGBA8' : 'R8']),
      )
      assert.equal(view.calls, data[key][side].calls)
      assert.equal(view.triangles, data[key][side].triangles)
      assert(view.calls > 0 && view.triangles > 0)
      const { info } = await sharp(join(location, 'frames', key + '-' + side + '.webp'))
        .raw()
        .toBuffer({ resolveWithObject: true })
      assert.deepEqual([info.width, info.height], [3840, 2160])
      const uhd = native[side][key]
      assert.equal(uhd.driver, data.driver)
      assert.deepEqual([uhd.width, uhd.height, uhd.samples], [3840, 2160, 4])
      const shadow = side === 'before' ? 3072 : 3840
      assert(uhd.shadowStorage.every((t) => t.width === shadow && t.height === shadow))
      assert.deepEqual(
        new Set(uhd.shadowStorage.map((t) => t.format)),
        new Set(storage.map((t) => t.format)),
      )
      assert.deepEqual(data[key][side].native, { calls: uhd.calls, triangles: uhd.triangles })
      assert(uhd.calls > 0 && uhd.triangles > 0)
    }
    const thumb = await sharp(join(location, 'frames', key + '-thumb.webp')).metadata()
    assert.deepEqual([thumb.width, thumb.height], [256, 144])
    assert(native.after[key].calls < native.before[key].calls, key)
    assert(native.after[key].triangles < native.before[key].triangles, key)
    assert(after[key].calls < before[key].calls, key)
    assert(after[key].triangles < before[key].triangles, key)
  }

  const all = [...Object.keys(before), 'lane', 'ridge', 'ascent', 'descent']
  const summary = json('graphics/summary')
  const pairs = summary['after combined'].frames / (300 * all.length)
  assert.equal(pairs, 4)
  assert.deepEqual(new Set(Object.keys(charts)), new Set(all))
  for (const side of ['before', 'after']) {
    const passes = Array.from({ length: pairs }, (_, i) =>
      samples('uncapped-' + side + '-' + (i + 1)),
    )
    for (const key of [...all, 'combined']) {
      const routes = passes.flatMap((pass) =>
        key === 'combined' ? Object.values(pass) : [pass[key]],
      )
      if (key !== 'combined') {
        const series = charts[key]
        assert.equal(series.length, pairs)
        for (const [i, r] of routes.entries()) {
          for (const stat of ['intervals', 'cpu', 'gpu']) {
            const samples = r[stat].map((ms) => Math.round(ms * (stat === 'gpu' ? 1000 : 100)))
            assert.deepEqual(series[i][side][stat], samples)
          }
        }
      }
      const gpu = routes.flatMap((r) => r.gpu)
      const meanGPU = gpu.reduce((a, b) => a + b) / gpu.length
      gpu.sort((a, b) => a - b)
      const cpu = routes.flatMap((r) => r.cpu).sort((a, b) => a - b)
      const times = routes.flatMap((r) => r.intervals)
      const mean = times.reduce((a, b) => a + b) / times.length
      times.sort((a, b) => a - b)
      const q = (xs, p) => +xs[Math.ceil(xs.length * p) - 1].toFixed(3)
      const row = summary[side + ' ' + key]
      assert.equal(row.frames, times.length)
      assert.equal(row.GPUmean, +meanGPU.toFixed(3))
      assert.equal(row.GPUp50, q(gpu, 0.5))
      assert.equal(row.GPUp95, q(gpu, 0.95))
      assert.equal(row.frameP95, q(times, 0.95))
      assert.equal(row.frameP99, q(times, 0.99))
      assert.equal(row.CPUp50, q(cpu, 0.5))
      assert.equal(row.CPUp95, q(cpu, 0.95))
      assert.equal(row.FPS, +(1000 / mean).toFixed(2))
      assert.equal(row.frameWorst, q(times, 1))
      assert.equal(row.slow, times.filter((ms) => ms > 25).length)
      const shown = data[key][side]
      for (const [metric, value] of Object.entries(row)) assert.equal(shown[metric], value)
      assert(
        routes.every(
          (r) =>
            r.driver === data.driver &&
            r.width === 1920 &&
            r.height === 1080 &&
            r.gpu.length === 300 &&
            r.cpu.length === 300 &&
            r.intervals.length === 300,
        ),
      )
    }
  }
})

test('the winter viewer matches the measured frames and paired differences', () => {
  const html = readFileSync(join(root, 'winter', 'index.html'), 'utf8')
  const block = html.match(/<script type="application\/json" id="winter-frames">([^<]+)<\/script>/)
  assert(block)
  const scenes = JSON.parse(block[1])
  const runs = unzipSync(readFileSync(join(root, 'winter', 'samples.zip')))
  const sample = (name) => JSON.parse(new TextDecoder().decode(runs[name + '.json']))
  const pairs = [sample('optimization-1'), sample('optimization-2')]
  const original = sample('original')
  const hardware = sample('high')
  const swiftShader = sample('software')
  const earlier = sample('software-before')
  for (const name of ['crew-high', 'crew-low', 'crew-software', 'onset-high', 'onset-low']) {
    const route = name.split('-')[0]
    const data = sample(name)['winter-' + route]
    const high = name.endsWith('high')
    assert.deepEqual([data.width, data.height], high ? [1920, 1080] : [480, 270])
    assert.equal(data.gpu.length, name.endsWith('software') ? 0 : 300)
    assert.equal(data.cpu.length, 300)
    assert.equal(data.intervals.length, 300)
    assert.equal(data.sampleLinks, 0)
  }
  for (const build of ['before', 'after']) {
    const first = []
    for (let i = 1; i <= 6; i++) {
      const run = sample('startup/' + build + '-' + i)
      assert(run.first >= run.snapshot && run.snapshot >= run.prepared)
      assert.equal(run.intervals.length, 300)
      first.push(run.first)
    }
    first.sort((a, b) => a - b)
    const seconds = ((first[2] + first[3]) / 2000).toFixed(2)
    assert(html.replace(/\s+/g, ' ').includes(seconds + ' seconds in '), build + ' startup time')
  }
  assert.deepEqual(
    pairs.map((run) => run.swapped),
    [false, true],
  )
  const fps = (run) => 300000 / run.intervals.reduce((sum, value) => sum + value, 0)
  const rounded = (ms) => Number(ms.toFixed(6))
  assert.deepEqual(
    scenes.map((s) => s.key),
    ['yard', 'forest', 'storm', 'drift', 'shoes', 'sled', 'fen', 'wolf'],
  )
  for (const { key, high, software } of scenes) {
    const id = 'winter-' + key
    for (const [series, data, metric] of [
      [high, hardware[id], 'gpu'],
      [software, swiftShader[id], 'intervals'],
    ]) {
      assert.equal(data.cpu.length, 300)
      assert.equal(data.intervals.length, 300)
      assert.equal(data[metric].length, 300)
      assert(data[metric].every((ms) => Number.isFinite(ms) && ms > 0))
      assert.deepEqual(series.cpu, data.cpu.map(rounded))
      assert.deepEqual(series.values, data[metric].map(rounded))
      assert.equal(series.fps, rounded(fps(data)))
    }
    assert.equal(software.earlier, rounded(fps(earlier[id])))
    function medianChange(comparisons) {
      const times = comparisons.flatMap(({ routes }) => {
        const { before, after } = routes[id]
        assert.equal(before.length, 300)
        assert.equal(after.length, 300)
        return after.map((ms, i) => ms - before[i])
      })
      return rounded(times.sort((a, b) => a - b)[times.length / 2 - 1])
    }
    assert.equal(high.delta, medianChange(pairs))
    assert.equal(high.baseline, medianChange([original]))
  }
})

test('local documentation links', () => {
  for (const path of [
    'README.md',
    'THIRD_PARTY.md',
    ...globSync('evidence/**/*.md'),
    ...globSync('docs/**/*.md'),
  ]) {
    const markdown = readFileSync(path, 'utf8')
    for (const [, link] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
      if (link.startsWith('#') || link.includes('://')) continue
      const local = resolve(dirname(path), decodeURIComponent(link.split('#')[0]))
      assert(!relative(process.cwd(), local).startsWith('..'), path + ' links out of the project')
      const info = statSync(local)
      assert(info.isDirectory() || info.size > 0, path + ' links to empty ' + link)
    }
  }
})
