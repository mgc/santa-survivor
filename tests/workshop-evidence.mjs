// Audit saved workshop playtests without starting a room or rewriting captures.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import sharp from 'sharp'

const root = resolve(process.env.EVIDENCE_DIR || 'evidence/workshop')
const read = (path) => readFileSync(resolve(root, path), 'utf8')
const json = (path) => JSON.parse(read(path + '.json'))

function play(name, clients) {
  const r = json('browser/' + name)
  assert.deepEqual(r.errors, [], name)
  if (clients) {
    assert.equal(r.network.length, clients, name)
    for (const c of r.network) {
      assert(c.frames > 0 && c.inputs >= 0 && c.presses >= 0, name)
      if ('maxSize' in c) assert(c.bytes >= c.maxSize && c.maxSize > 0, name)
    }
  }
  return r
}

test('the served build includes the rebuilt resources and the paper loop on both pages', () => {
  const r = json('checks/release')
  assert(r.check)
  const assets = read('checks/assets.sha256').trim().split('\n')
  const files = new Map(r.manifest.map((v) => [v.path, v.sha256]))
  assert.equal(files.size, r.files)
  assert.equal(
    r.bytes,
    r.manifest.reduce((n, v) => n + v.bytes, 0),
  )
  assert.equal(assets.length, 64)
  assert(
    files.has('sound/paper.wav') &&
      files.has('santa-letter.webp') &&
      files.has('shift-ribbon.webp'),
  )
  for (const line of assets) {
    const [hash, path] = line.split('  public/')
    assert.equal(files.get(path), hash, path)
    assert.equal(files.get('check/' + path), hash, path)
  }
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

test('both browsers agree on the early pickup, folding, independent audio and every replay', () => {
  const { earlyByMs, sound, checks } = play('workshop')
  assert.equal(checks.length, 6)
  assert(earlyByMs > 0 && earlyByMs <= 850)
  assert(sound.near.loop && sound.near.level > sound.west.level && sound.near.rms > 0)
  assert(sound.stillFolding.mix > sound.muted.mix && sound.restored.mix > sound.muted.mix)
  assert(sound.finished.level < 0.001 && sound.bell.level < 0.001)
  const { jobs, shared } = play('folding', 2)
  assert.equal(new Set(jobs.map((j) => j.finish)).size, 4)
  assert.equal(new Set(jobs.map((j) => j.kind)).size, 5)
  assert.equal(shared.receiver, 1)
  const live = play('wipeout', 2)
  assert.equal(live.clock, 'live')
  assert.equal(live.difficulty, 'medium')
  assert(live.secondsLeft > 0 && live.secondsLeft < 60)
  assert.deepEqual(
    live.bites.map((q) => q.hp),
    [57, 14, 0, 57, 14, 0],
  )
  assert.deepEqual(live.replay, ['defeat'])
  const defeat = play('aftermath', 3)
  assert.deepEqual(defeat.replay, ['trail', 'table', 'bridge', 'apart', 'siege'])
  assert.deepEqual(
    defeat.scenes.map((q) => q.name),
    defeat.replay,
  )
  for (const scene of defeat.scenes) {
    assert.equal(scene.fallen.length, 2)
    assert.match(scene.scorecard, /Defeat/)
    if (scene.name !== 'siege') {
      assert.match(scene.scorecard, /before the bell/)
      assert(scene.started < scene.deadline)
    }
  }
})

test('five elves keep guidance after two deliveries and can feed the mill directly', () => {
  const hud = play('hud')
  assert(hud.checks.length >= 32 && hud.viewports.length === 3)
  const relay = play('relay', 5)
  assert.equal(relay.clock, 'live')
  assert.equal(relay.second.guideActive, 5)
  assert.deepEqual(relay.second.inputs, ['wood', 'wood'])
  assert.notEqual(relay.second.id, relay.id)
  assert(relay.second.seconds > relay.seconds)
  assert(play('mouse').checks.length >= 6)
  const c = play('controls', 2)
  assert(c.pointerLock && c.blurStop && c.socketResume && c.reloadResume)
  assert(play('full', 2).first.slap)
  assert.equal(play('trees', 2).sites.length, 10)
  assert.equal(play('woodcutters', 6).haul.load, 16)
  const field = play('field', 6)
  assert.equal(field.haul.load, 16)
  assert.equal(field.lift.count, 6)
  assert.equal(field.fire.revive, 50)
  assert.equal(play('crew', 6).refusals.length, 2)
  const wolf = play('wolves', 2)
  assert.equal(wolf.duels[0].states.at(-1).elf, 0)
  assert.equal(wolf.duels[1].states.at(-1).wolf, 0)
  assert.deepEqual(play('nightfall', 3).preview, [10, 8, 6, 8])
  assert.deepEqual(play('feedback', 2).replay, ['freedom', 'defeat'])
  assert.deepEqual(play('christmas', 4).replay, ['vacation', 'defeat'])
})

test('the day-one goal celebrates once per witness, including the elf still reading the map', () => {
  const r = play('day-one', 4)
  assert.equal(r.checks.length, 7)
  assert(r.extraCar > r.lastCar)
  assert.deepEqual(r.ribbonMs.Gold, [])
  for (const elf of ['Red', 'Green', 'Blue']) {
    assert.equal(r.ribbonMs[elf].length, 1)
    assert(r.ribbonMs[elf][0] >= 5000)
  }
})

test('the same invitation survives departures, expired seats, five shifts and replay', () => {
  const recovery = play('context', 2)
  assert(recovery.sameSeat && recovery.sameDeadline && recovery.noDuplicate)
  assert(recovery.noBlindDrop && recovery.stopped)
  assert([...recovery.restored, ...recovery.rejoined].every((n) => n > 14))
  assert(play('invite').creatorReturnedAfterMs >= 59000)
  const seats = json('../full/seats')
  assert.match(seats.fixture, /Automerge/)
  assert(seats.reservationMs >= 59000 && seats.sameDeadline)
  assert.equal(seats.outage.rejoined, 6)
  const races = json('../full/races')
  assert.match(races.fixture, /Automerge/)
  assert.equal(new Set(races.checks).size, 12)
  const stream = json('../full/stream')
  assert.match(stream.setup, /Automerge/)
  assert.equal(stream.crew, 6)
  assert(stream.commits > stream.phases.length && stream.commits < stream.updates)
  assert.equal(stream.phases.filter((p) => p.endsWith('tally')).length, 10)
  const house = json('../full/open-house')
  assert.equal(house.client, 'Automerge')
  assert(house.seconds >= 1980 && house.clock === 'live')
  assert.equal(house.events.at(-1).action, 'replay')
  assert(house.events.some((e) => e.action === 'seventh refused'))
})

test('the full live runs reach all three endings and reset in the same room', () => {
  for (const [mode, size, end] of [
    ['campaign', 2, 'vacation'],
    ['hard', 2, 'vacation'],
    ['quartet', 4, 'freedom'],
    ['party', 6, 'defeat'],
  ]) {
    const r = play(mode, size)
    assert.equal(r.clock, 'live')
    assert.equal(r.result.phase, end)
    assert.deepEqual(r.replay, [end])
    assert.equal(r.days.length, 5)
    assert(r.elapsedSeconds >= 1500)
    assert(r.days.every((day) => day.duration >= 300000))
    const third = r.days[2]
    assert(third.opening.some((o) => o.kind === 'bird' && o.qty > 0))
    assert(third.parcels.some((p) => p.kind === 'bird' && p.forDay === 3))
    const deliveries = r.days.reduce((count, day) => count + day.parcels.length, 0)
    assert.equal(r.result.delivered, deliveries)
    assert.equal(r.result.score, r.days.at(-1).tally.score)
    if (size === 4) {
      assert.equal(r.active.remaining, r.active.retreat)
      assert(r.active.weapons.every((w) => w.shots))
      assert(Object.values(r.active.attacks).every((n) => n > 0))
    }
    if (size === 2) {
      assert.equal(r.difficulty, mode === 'hard' ? 'hard' : 'easy')
      assert.equal(r.days[0].opening[0].qty, mode === 'hard' ? 5 : 3)
    }
  }
})

test('frame samples used full-size moving six-player rooms', () => {
  for (const name of ['perf', 'siege']) {
    const r = play(name, 2)
    assert.equal(r.players, 6)
    assert.equal(r.driver.browsers, 2)
    assert.equal(r.driver.additionalPeers ?? r.driver.additionalSdk, 4)
    assert.deepEqual([r.view.width, r.view.height], [1440, 900])
    assert(r.warmupMs >= 3900 && r.scene.teammatesMoving.mean > 3)
    assert(r.frame.ms >= 10000 && r.frame.intervals.length > 100)
    assert.equal(r.frame.intervals.length, r.frame.count)
    assert(r.frame.p95 >= r.frame.median && r.frame.p95 <= r.frame.worst)
    assert(r.frame.meanFps > 0 && r.frame.over50 === 0)
    if (name === 'siege') assert(r.scene.enemies.mean > 4 && r.scene.corpses.min >= 51)
  }
})

test('the linked views are readable original-size PNG frames', async () => {
  const views = readdirSync(resolve(root, 'views'))
  assert(views.length >= 18)
  const record = read('README.md')
  for (const name of views) {
    const image = sharp(resolve(root, 'views', name))
    const { format, width, height } = await image.metadata()
    assert(format === 'png' && width >= 1152 && height >= 720, name)
    assert(record.includes('views/' + name), name)
  }
})
