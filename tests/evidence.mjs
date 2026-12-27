// Validate the curated baselines without launching a game or writing any files.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { globSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import sharp from 'sharp'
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
  assert.equal(seats.crew, 6)
  assert.equal(seats.readyAtDawn, 5)
  assert.match(seats.fixture, /Automerge/)
  assert.equal(seats.duringReservation, 'full')
  assert.equal(seats.replacement, 'Teal')
  assert(seats.reservationMs >= 59_000 && seats.reservationMs < 70_000)
  assert.equal(seats.outage.rejoined, 6)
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
  assert(run.phases.includes('5 vacation'))
  assert.deepEqual(run.phases.slice(-3), ['5 siege', '5 freedom', '1 working'])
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
  assert.equal(rows('seventh refused').length, 1)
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

test('local assets match the independently rebuilt release with the sun meshes', () => {
  const current = (name) => readFileSync(join('evidence/performance', name), 'utf8')
  const release = JSON.parse(current('release.json'))
  const delivered = new Map(release.manifest.map((f) => [f.path, f.sha256]))
  assert(release.check)
  assert.equal(delivered.size, release.files)
  const hashes = current('assets.sha256').trim().split('\n')
  const names = new Set()
  for (const line of hashes) {
    const [hash, name] = line.split('  ')
    names.add(name)
    assert.equal(createHash('sha256').update(readFileSync(name)).digest('hex'), hash, name)
    const path = name.slice('public/'.length)
    assert.equal(delivered.get(path), hash, path)
    assert.equal(delivered.get('check/' + path), hash, path)
  }
  assert.equal(names.size, 64)
  const assets = globSync(['public/models/*.glb', 'public/sound/*', 'public/paint.png'])
  assert.deepEqual(new Set(assets.map((name) => name.replaceAll('\\', '/'))), names)
  assert.equal(current('models.txt').match(/0 errors 0 warnings/g)?.length, 8)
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
