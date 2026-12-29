// Replay two campaigns through the local snapshot and Automerge projection.
// The motion suite covers the separate network stream of poses and effects.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { replica } from './replica.ts'
import { Snapshots, readSnapshot } from '../src/coop/snapshot.ts'
import { tune } from '../src/game/rules.ts'
import type { World } from '../src/game/world.ts'
import { Expedition } from './expedition.ts'
import { Trial } from './simulation.ts'
import { fight } from './scripted-fight.ts'

// Compare durable game data for both a connected peer and a freshly loaded
// document. Normalize absent optional fields just as the projection does.
function compare(view: World, world: World, tick: number) {
  const wildlife = (s: World) =>
    s.corpses.filter((b) => b.kind !== 'minion').sort((a, b) => a.at - b.at || a.id - b.id)
  assert.deepEqual(
    JSON.parse(JSON.stringify(wildlife(view))),
    JSON.parse(JSON.stringify(wildlife(world))),
    'harvestable bodies at tick ' + tick,
  )
  for (const key of [
    'phase',
    'round',
    'day',
    'dayCrew',
    'difficulty',
    'weather',
    'dusk',
    'started',
    'deadline',
    'stock',
    'patches',
    'timber',
    'axeStrokes',
    'orders',
    'made',
    'delivered',
    'mill',
    'shelf',
    'fold',
    'dropped',
    'owned',
    'chosen',
    'bank',
    'tally',
    'score',
    'crows',
    'crowns',
    'defenses',
    'grenades',
    'snowballs',
    'retreat',
  ] as const) {
    assert.deepEqual(
      JSON.parse(JSON.stringify(view[key])),
      JSON.parse(JSON.stringify(world[key])),
      key + ' at tick ' + tick,
    )
  }
}

class Stream extends Trial {
  readonly remote = replica(this.game)
  private snapshots = new Snapshots()
  private rendered?: World
  private previous = -1
  stats = {
    updates: 0,
    commits: 0,
    peakFlashes: 0,
    peakSpills: 0,
    peakCorpses: 0,
    phases: [] as string[],
  }
  sample() {
    const { s, stats } = this
    stats.updates++
    const view = this.remote.sync()
    // Exercise the same structured clone as the local worker. A later
    // mutation of a retained row must never leave the renderer behind.
    this.rendered = readSnapshot(structuredClone(this.snapshots.encode(s)), this.rendered)
    assert.deepEqual(this.rendered, s, 'local snapshot at tick ' + stats.updates)
    if (this.previous !== s.round) {
      stats.phases.push(s.day + ' ' + s.phase)
      this.previous = s.round
      compare(this.remote.join(), s, stats.updates)
    }
    if (stats.commits !== this.remote.commits) {
      stats.commits = this.remote.commits
      compare(view, s, stats.updates)
    }
    stats.peakFlashes = Math.max(stats.peakFlashes, s.flashes.length)
    stats.peakSpills = Math.max(stats.peakSpills, s.blood.length)
    stats.peakCorpses = Math.max(stats.peakCorpses, s.corpses.length)
    assert(s.corpses.length <= tune.maxCorpses)
    assert(s.blood.length <= tune.maxSpills)
    assert(s.flashes.length <= tune.maxFlashes)
    assert(s.mill.queue.reduce((n, j) => n + j.qty, 0) <= tune.queue)
    assert(s.shelf.length <= tune.shelf)
  }
  override step(n = 1) {
    for (let i = 0; i < n; i++) {
      super.step()
      this.sample()
    }
  }
  override advance(ms: number) {
    const end = this.s.now + ms
    while (this.s.now + 1000 / tune.hz < end - 0.001) this.step()
    this.game.advance(end)
    this.sample()
  }
  override ok(...[id, key, args, yaw, delay = 150]: Parameters<Trial['ok']>) {
    // Run the network clock between separate purchases, too. The default
    // Trial fast-forwards these short pauses in ordinary unit tests.
    if (delay) this.advance(delay)
    super.ok(id, key, args, yaw, 0)
  }
  override bell() {
    assert.equal(this.s.phase, 'working')
    this.advance(this.s.deadline - this.s.now)
  }
  override reveal() {
    assert.equal(this.s.phase, 'tally')
    this.advance(this.s.deadline - this.s.now)
  }
}

const crew = 6
const seed = 553
const route = new Expedition(crew, seed, 'bankWisps')
const stream = new Stream(crew, seed)
route.t = stream
const start = stream.s.now
function replay() {
  stream.unanimous()
  stream.sample()
  assert.equal(stream.s.phase, 'waiting')
  assert(Object.values(stream.s.players).every((p) => !p.ready))
  stream.unanimous()
  opening()
}
function opening() {
  stream.sample()
  const s = stream.s
  assert.equal(s.phase, 'working')
  assert.equal(s.day, 1)
  assert.equal(s.blood.length, 0)
  assert.equal(s.orders.length, 3)
  assert.equal(
    s.delivered + s.score + s.bank + s.dropped.length + s.enemies.length + s.corpses.length,
    0,
  )
  assert(Object.values(s.players).every((p) => !p.hand && !p.pack.some(Boolean)))
}
opening()
const first = route.campaign()
assert.deepEqual(first.errors, [])
assert.equal(first.outcome, 'vacation')
const vacation = { score: first.score, delivered: stream.s.delivered }
console.log('First run · Vacation', vacation, stream.stats.updates)
replay()
route.strategy = 'mechanical'
for (let i = 1; i <= 4; i++) route.day()
assert.deepEqual(route.errors, [])
// Leave Christmas Eve empty. Stand still at spawn until the bell, then
// respond to the assault using ordinary movement, slaps and revives.
stream.bell()
stream.reveal()
assert.equal(stream.s.phase, 'siege')
const combat = fight(stream)
assert.equal(combat.outcome, 'freedom')
const freedom = { score: stream.s.score, delivered: stream.s.delivered, combat }
replay()

const seconds = +((stream.s.now - start) / 1000).toFixed(2)
// Both five-day calendars run at full speed, with eight 90-second votes.
const calendars = 10 * (tune.duration / 1000) + 8 * 90
assert(seconds > calendars + combat.seconds)
assert(stream.stats.updates > (calendars + combat.seconds) * tune.hz)
assert(stream.stats.commits > 100)
const report = {
  setup:
    'Two six-seat runs at 30 Hz in the TypeScript simulation with same-room replays. Reconstructed shared state after each Automerge change and loaded a fresh replica at every phase.',
  crew,
  seed,
  seconds,
  vacation,
  freedom,
  ...stream.stats,
}
const directory = process.env.EVIDENCE_DIR || '.work/stream'
await mkdir(directory, { recursive: true })
await writeFile(join(directory, 'stream.json'), JSON.stringify(report, null, 2) + '\n')
console.log(report)
