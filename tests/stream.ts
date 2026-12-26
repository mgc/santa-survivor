// Long, transport-independent check for an omitted field in the patch stream.
// Keep one decoder and one sender alive across two complete campaigns. Never
// let the client reuse object references from the authoritative simulation.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pack, unpack } from 'msgpackr'
import { Frames, receive } from '../src/wire.ts'
import { tune } from '../src/game/rules.ts'
import type { World } from '../src/game/world.ts'
import { Expedition } from './expedition.ts'
import { Trial } from './simulation.ts'
import { fight } from './scripted-fight.ts'

class Stream extends Trial {
  readonly frames = new Frames()
  private view?: World
  private lastFull = 0
  private previous = -1
  stats = {
    updates: 0,
    baselines: 0,
    totalBytes: 0,
    maxBytes: 0,
    maxFullInterval: 0,
    peakFlashes: 0,
    peakSpills: 0,
    peakCorpses: 0,
    patchFalls: 0,
    phases: [] as string[],
  }
  sample() {
    const { s, stats } = this
    const delta = this.frames.next(s)
    const bytes = pack(delta ?? s)
    const data = unpack(bytes)
    if (this.previous !== s.round) {
      assert.equal(delta, null)
      stats.phases.push(s.day + ' ' + s.phase)
      this.previous = s.round
    }
    if (delta) {
      stats.patchFalls += delta.falls?.length ?? 0
      assert(this.view)
      this.view = receive(this.view, data)
    } else {
      if (this.lastFull)
        stats.maxFullInterval = Math.max(stats.maxFullInterval, Math.round(s.now - this.lastFull))
      this.view = data as World
      this.lastFull = s.now
      stats.baselines++
    }
    // Ignore the distinction between -0 and 0 in motion data. All world
    // values are JSON-safe and have a stable declaration order.
    assert.equal(
      JSON.stringify(this.view),
      JSON.stringify(s),
      'World divergence at frame ' + stats.updates,
    )
    stats.updates++
    stats.totalBytes += bytes.length
    stats.maxBytes = Math.max(stats.maxBytes, bytes.length)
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
function opening() {
  stream.sample()
  const s = stream.s
  assert.equal(s.phase, 'working')
  assert.equal(s.day, 1)
  assert.equal(s.blood.length, 0)
  assert.equal(s.orders.length, 1)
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
stream.unanimous()
opening()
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
stream.unanimous()
opening()

const seconds = +((stream.s.now - start) / 1000).toFixed(2)
// Both five-day calendars run at full speed, with eight 90-second votes.
const calendars = 10 * (tune.duration / 1000) + 8 * 90
assert(seconds > calendars + combat.seconds)
assert(stream.stats.updates > (calendars + combat.seconds) * tune.hz)
assert(stream.stats.maxFullInterval <= 4000 + Math.ceil(1000 / tune.hz))
const report = {
  setup:
    'Two six-seat runs at 30 Hz in the TypeScript simulation with same-room replays. Every decoded MessagePack field compared to the server on each update. Sizes count the encoded payload before Colyseus framing.',
  crew,
  seed,
  seconds,
  vacation,
  freedom,
  ...stream.stats,
}
const directory = process.env.EVIDENCE_DIR || 'evidence/full'
await mkdir(directory, { recursive: true })
await writeFile(join(directory, 'stream.json'), JSON.stringify(report, null, 2) + '\n')
console.log(report)
