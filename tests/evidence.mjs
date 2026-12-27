// Check the saved outputs offline. Running this command never launches a
// client, opens a port, regenerates media or writes into an evidence folder.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import sharp from 'sharp'
import { crafts, recipes } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { sceneId, trailerCaptions } from './trailer/captions.mjs'

const root = resolve(process.env.EVIDENCE_DIR || 'evidence/full')
const file = (name) => readFileSync(join(root, name), 'utf8')
const json = (name) => JSON.parse(file(name + '.json'))
function present(path) {
  const info = statSync(path)
  assert(info.isDirectory() || info.size > 0, path + ' is empty')
}
function browser(name, clock, mode = name.split('/').at(-1)) {
  const run = json(name)
  assert.deepEqual(run.errors, [], name + ' reported a client error')
  if (clock) {
    assert.equal(run.clock, clock, name)
    assert.equal(run.mode, mode, name)
    assert(run.network.length > 0)
    for (const client of run.network) {
      assert(client.frames > 0 && client.bytes > 0, name + ' had a silent client')
    }
  }
  return run
}

// The final stroke can finish early in its time step. The browser samples
// accepted boosts after each key press, so allow a late frame at completion.
function checkSolder(work, duration) {
  assert(work.strokes > 0 && work.strokes <= work.attempts)
  assert(work.workMs < duration * 0.82)
  const simulated = work.workMs + work.strokes * tune.clickGain
  assert(simulated >= duration - 75 && simulated < duration + 900)
}

// Red keeps the original page in each two-player campaign. These are
// measured AudioBufferSource starts and gains, independent of scoreAt().
function checkMusic({ counts, passages }, siege) {
  const cues = (name) => passages.filter((p) => p.name === name)
  const seconds = (p) => p.last - p.first
  const dawn = cues('daybreak').filter((p) => seconds(p) > 20)
  // The replay also starts the morning theme, then the browser closes.
  assert.equal(dawn.length, 5)
  assert(dawn.every((p) => !p.loop && seconds(p) < 25 && p.peak <= 0.19))
  const dusk = cues('blue-hour')
  assert.equal(dusk.length, 10)
  for (let day = 0; day < 5; day++) {
    const [first, last] = dusk.slice(day * 2)
    assert(first.at > dawn[day].last + 210, 'Leave most daylight to the forest')
    assert(first.offset < 1.5 && seconds(first) > 17 && seconds(first) < 21)
    assert(last.offset >= 35.75 && last.offset < 37.5 && seconds(last) > 29 && seconds(last) < 33)
    assert(last.at > first.last + 8, 'Keep the wildlife break at dusk')
  }
  const nights = cues('dreams').filter((p) => p.at > dawn[0].at)
  assert.equal(nights.length, 4)
  assert(nights.every((p) => p.loop && seconds(p) >= 108 && p.peak > 0.12 && p.peak <= 0.15))
  assert.equal(counts.bell, 5)
  assert.deepEqual([counts.howl, counts.december, counts.chorus], [2, 2, 1])
  assert(counts.birds && counts.raven && counts.snowdrift && counts.snowfall)
  assert.equal(cues('victory').length, 1)
  assert.equal(cues('loss').length, 0)
  const danger = cues('last-stand')
  assert.equal(danger.length, siege ? 1 : 0)
  if (siege) {
    assert(danger[0].loop && Math.abs(seconds(danger[0]) - siege.seconds) < 1.5)
    assert(danger[0].peak > 0.3 && danger[0].peak < 0.41)
    assert(danger[0].at < cues('victory')[0].at)
  }
}

const campaigns = {
  campaign: 'vacation',
  recovery: 'freedom',
  catchup: 'vacation',
  party: 'defeat',
  quartet: 'freedom',
  holiday: 'vacation',
}

for (const [name, ending] of Object.entries(campaigns)) {
  test(name + ' · five live days, four nights, one ending and replay', () => {
    const r = browser(name + '/' + name, 'live')
    const n = name === 'party' ? 6 : name === 'quartet' || name === 'holiday' ? 4 : 2
    assert.equal(r.network.length, n)
    assert.deepEqual(
      r.days.map((d) => d.day),
      [1, 2, 3, 4, 5],
    )
    const tags = new Set()
    let score = 0,
      bank = 0,
      calendar = 0
    for (const d of r.days) {
      const total = d.tally
      if (d.ridge) {
        const { perched, calls, dives, hits } = d.ridge
        assert(perched === 0 || (d.day >= 2 && d.day <= 4 && perched === 3))
        if (!perched) assert.equal(calls, 0)
        assert(calls >= dives && dives >= hits.length)
        if (d.ridge.arrived !== undefined) {
          const { departed, arrived, returned } = d.ridge
          assert(departed >= d.filled && arrived > departed && returned > arrived)
          assert(returned < (tune.duration - tune.duskStart) / 1000)
          assert.equal(hits.length, Number(!!perched))
          if (perched) assert.equal(hits[0].elf, 'Red')
        }
        assert(
          hits.every((h) => h.seconds > 0 && h.seconds < tune.duration / 1000 && h.crow < perched),
        )
      }
      assert.equal(total.day, d.day)
      assert(d.duration >= tune.duration && d.duration < tune.duration + 1000)
      calendar += d.duration / 1000
      assert.equal(d.score, score)
      assert.equal(d.bank, bank)
      for (const p of d.parcels) {
        assert(p.seconds > 0 && p.seconds < tune.duration / 1000)
        assert(p.wrap && p.id && !tags.has(p.id), 'Unwrapped or repeated gift on day ' + d.day)
        tags.add(p.id)
      }
      const count = (match) => d.parcels.filter(match).length
      assert.equal(
        total.today,
        count((p) => p.forDay === d.day),
      )
      assert.equal(
        total.makeup,
        count((p) => p.forDay > 0 && p.forDay < d.day),
      )
      assert.equal(
        total.extra,
        count((p) => p.forDay === 0),
      )
      assert.equal(
        total.fancy,
        count((p) => ['ribbon', 'fancy'].includes(p.wrap)),
      )
      assert.equal(total.award, Number(d.day === 1))
      assert.equal(total.earned, total.made + total.award + total.extra + total.fancy)
      score += total.earned
      bank += total.earned
      assert.equal(total.score, score)
      assert.equal(total.bank, bank)
      if (d.day < 5) {
        assert(d.nightSeconds >= 120, 'Use NIGHT_MS=120000 for the full record')
        calendar += d.nightSeconds
        for (const p of d.purchases) {
          assert(r.days[d.day].owned.includes(p.design))
          bank -= p.price
        }
        assert(bank >= 0)
      } else {
        assert.equal(d.purchases, undefined)
        assert.equal(total.missing.length === 0, ending === 'vacation')
      }
      if (n === 6) {
        assert.equal(d.sixViews.length, 6)
        assert(d.sixViews.every((q) => q.visible && q.ms >= 9000 && q.p95 >= q.median))
      }
    }
    assert(r.elapsedSeconds >= calendar - 1)
    assert.equal(r.result.phase, ending)
    assert.equal(r.result.delivered, tags.size)
    assert.equal(r.result.score, score)
    assert.deepEqual(r.replay, [ending])
    if (n === 2) checkMusic(r.sound, r.active)
    if (ending === 'freedom') {
      // Each prepared and unarmed fight must play through the boss's own
      // attack rotation and end at the retreat line with the tally intact.
      const fight = r.active
      assert.equal(fight.crew, n)
      assert.equal(fight.score, score)
      assert.equal(fight.remaining, Math.ceil(fight.initial * 0.16))
      assert.equal(fight.retreat, fight.remaining)
      assert(fight.jumps > 0 && fight.retreat > 0)
      for (const move of ['swing', 'stomp', 'coal']) assert(fight.attacks[move] > 0)
      assert(Math.abs(fight.elapsed - fight.seconds) < 2)
      assert(r.elapsedSeconds >= calendar + fight.seconds - 1)
      let previous = fight.initial
      for (const sample of fight.details) {
        assert(sample.hp <= previous && sample.hp >= fight.remaining)
        assert.equal(sample.crew.length, n)
        previous = sample.hp
      }
    }
    if (n === 4) {
      // Count from the starting sites to the final two competing recipes.
      // These four-player strategies deliver every finished toy the day
      // it is made and never leave a paid job, shelf item or log behind.
      let stock = 0,
        forest = 182
      for (const d of r.days) {
        assert.equal(d.openStock.wood, stock)
        const haul = d.loads.filter((q) => q.item === 'wood').reduce((n, q) => n + q.load, 0)
        const logs = haul + Number(d.day === 5)
        const toys = d.parcels.reduce((n, q) => n + (recipes[q.kind].inputs.wood || 0), 0)
        const gear = d.gear.reduce((n, q) => n + (crafts[q.kind].wood || 0), 0)
        forest -= logs
        stock += logs - toys - gear - Number(!!d.decision?.defense)
        assert.equal(d.stock.wood, stock)
        assert.equal(d.harvestableWood, forest)
        assert.equal(d.tally.made, d.parcels.length)
      }
      assert.equal(forest, 0)
      assert.equal(stock, 0)
      const [previous, last] = r.days.slice(3)
      assert.equal(last.beforeDecision.stock.wood, 0)
      assert.deepEqual(last.beforeDecision.sites, [['fallen0', 1]])
      assert.equal(previous.purchases.at(-1).price, 19)
      assert.equal(last.openStock.wisp, 1)
      const missed = previous.tally.missing
      assert.equal(missed.length, 1)
      assert.equal(missed[0].kind, 'robot')
      assert.equal(missed[0].day, 4)
      assert.equal(missed[0].qty - missed[0].done, 1)
      assert.equal(last.tally.today, last.tally.target)
      const choice = last.decision
      checkSolder(choice, recipes.console.duration * 0.75)
      if (choice.count === 2) checkSolder(choice.penultimate, recipes.console.duration * 0.75)
      assert([1, 2].includes(choice.count))
      assert.equal(choice.last.kind, 'console')
      assert.equal(choice.last.forDay, 5)
      assert.equal(choice.last.wrap, 'ribbon')
      assert.equal(last.stock.wood + last.stock.wisp, 0)
      assert(choice.chase.length === 3 && choice.chase.every((p) => p.gap < 6.1))
      assert.equal(choice.chase.at(-1).where, 'gate')
      assert.equal(choice.last.id, choice.parcel.id)
      assert(
        choice.recovered > choice.deliveredWith &&
          choice.deliveredWith > 0 &&
          choice.deliveredWith < 2000,
      )
      if (name === 'quartet') {
        assert.deepEqual(last.tally.missing, missed)
        assert.equal(choice.defense.kind, 'barricade')
        assert(r.active.firstHit > 0 && r.active.weapons.every((q) => q.shots > 0))
      } else {
        assert.equal(last.tally.makeup, 1)
        assert.equal(choice.repaid.kind, 'robot')
        assert.equal(choice.repaid.forDay, 4)
        assert(choice.repaid.seconds < choice.last.seconds)
        assert.equal(choice.defense, undefined)
        assert.equal(r.active, undefined)
      }
    }
    if (r.retained) {
      assert.deepEqual(
        r.retained.map((m) => m.day),
        [1, 2, 3, 4, 5, 1],
      )
      assert.equal(r.retained.at(-1).when, 'replay')
      for (const { views } of r.retained) {
        assert.equal(new Set(views.map((q) => q.name)).size, n)
        assert(
          views.every(
            (q) => q.usedSize > 0 && q.backingStorageSize > 0 && q.documents === 1 && q.nodes > 0,
          ),
        )
      }
    }
    if (name === 'catchup') {
      for (const day of r.days) {
        assert.equal(day.countdown.length, 2)
        assert.equal(day.countdown[0], day.countdown[1])
        assert.equal(day.countdown[0].match(/[0-9]/)?.[0], String(5 - day.day))
      }
      const stored = r.days[3].stored
      const last = r.days[4]
      assert(last.openStock.wisp > 0)
      assert(last.parcels.some((p) => p.id === stored.id && p.forDay === 5))
      assert(last.parcels.some((p) => p.kind === 'robot' && p.forDay === 4))
      assert(
        last.parcels.some(
          (p) => p.kind === 'console' && p.seconds < (tune.duration - tune.duskStart) / 1000,
        ),
      )
    }
  })
}

test('SDK races, model runs and controlled rules', () => {
  const races = json('races')
  assert.equal(races.clients, 3)
  assert.equal(races.checks.length, 12)
  const seats = json('seats')
  assert.equal(seats.crew, 6)
  assert.equal(seats.readyAtDawn, 5)
  assert.equal(seats.previousToken, 'expired')
  assert(seats.reservationMs >= 59_000 && seats.reservationMs < 68_000)
  assert.equal(seats.outage.rejoined, 6)
  assert(seats.outage.unchangedDeadline && seats.outage.tokenRotation)
  assert(seats.outage.offlineMs >= 4000)
  assert.deepEqual(seats.outage.droppedAgain, seats.recovered)
  assert.equal(seats.made, 1)
  assert(seats.sameDeadline)
  assert.deepEqual(seats.recovered, seats.dropped.map((d) => d.id).sort())
  const b = json('balance')
  assert.deepEqual(
    b.summary.map((q) => q.crew),
    [2, 3, 4, 5, 6],
  )
  assert.equal(b.campaigns.length, 30)
  assert.equal(b.finalVotes.length, 20)
  for (const [crew, either, both] of [
    [2, 11, 9],
    [3, 13, 11],
    [4, 15, 13],
    [5, 17, 15],
    [6, 18, 16],
  ]) {
    const votes = b.finalVotes.filter((q) => q.crew === crew)
    assert.deepEqual(
      votes.map((q) => q.choices),
      [[], ['mechanical'], ['electronic'], ['mechanical', 'electronic']],
    )
    assert.deepEqual(
      votes.map((q) => q.goal),
      [2 * either - both, either, either, both],
    )
    for (const v of votes) {
      assert.deepEqual(v.firstFour, votes[0].firstFour)
      assert.deepEqual(v.stock, votes[0].stock)
      assert.equal(v.outcome, 'vacation')
      assert(v.finalParcel > 0 && v.finalParcel < tune.duration / 1000)
      assert.equal(v.due.robot > 0, v.choices.includes('mechanical'))
      assert.equal(v.due.console > 0, v.choices.includes('electronic'))
      assert.equal(v.goal, v.basic + v.due.robot + v.due.console)
    }
  }
  assert.equal(b.advancedRecovery.length, 16)
  assert.equal(b.orders.days, 15000)
  const { rows } = b.pace
  assert.equal(rows.length, 16)
  for (const units of [11, 20]) {
    const group = rows.filter((r) => r.units === units && r.crew === 6)
    const sample = (kind) => group.find((r) => r.pace === kind)
    const one = sample('steady')
    for (const mode of ['rotate', 'together']) {
      assert.equal(sample(mode).strokes, one.strokes)
      assert.equal(sample(mode).lastDelivery, one.lastDelivery)
    }
    assert.equal(sample('together').attempts, 5 * one.strokes)
    assert.equal(sample('four').strokes, 4 * units)
    assert(one.lastDelivery < sample('consoles').lastDelivery)
    assert(sample('four').lastDelivery < sample('automatic').lastDelivery)
  }
  const { former, flat, current } = b.farming
  assert.deepEqual([former.cost, flat.cost, current.cost], [100, 175, 355])
  for (const sample of [former, flat, current]) {
    assert.equal(sample.runs.length, 26)
    assert.equal(sample.stress.length, 3)
    for (const run of [...sample.runs, ...sample.stress]) {
      assert.equal(run.spent + run.bank, run.score)
      assert.equal(run.owedAfterFour, 0)
      assert.equal(run.outcome, 'vacation')
      assert.deepEqual(run.errors, [])
      if (sample === current) assert(run.locked > 0)
    }
  }
  assert(flat.stress.every((r) => !r.locked))
  for (const c of [...b.campaigns, ...b.advancedRecovery]) {
    assert.deepEqual(c.errors, [])
    assert.equal(c.outcome, 'vacation')
  }
  const tests = file('checks/rules.txt')
  assert.match(tests, /tests [1-9]\d+/)
  assert.match(tests, /fail 0/)
})

test('two complete serialized streams and both restarts', () => {
  const run = json('stream')
  assert.equal(run.crew, 6)
  // A timed jump avoids the entire hit. Only actual damage leaves blood.
  // stains.mjs drives a separate burst past capacity and checks eviction.
  const fight = run.freedom.combat
  assert(fight.jumps > 200)
  assert(fight.tells.swing >= 36 && fight.tells.stomp >= 36 && fight.tells.coal >= 36)
  assert(run.peakSpills >= fight.revives && run.peakSpills <= tune.maxSpills)
  assert(run.peakCorpses > 0 && run.peakCorpses <= tune.maxCorpses)
  assert(run.patchFalls > 0)
  const minimum = (10 * tune.duration) / 1000 + 8 * 90 + fight.seconds
  assert(run.seconds > minimum && run.updates > minimum * tune.hz)
  // At least one baseline per four seconds of actual play, allowing
  // one tick for the publish boundary and the unfinished interval.
  const interval = 4000 + Math.ceil(1000 / tune.hz)
  assert(run.maxFullInterval <= interval)
  assert(run.baselines >= Math.floor((run.seconds * 1000) / interval))
  assert(run.totalBytes > run.maxBytes && run.maxBytes > 0)
  assert.equal(run.phases.filter((p) => p === '1 working').length, 3)
  assert.equal(run.phases.filter((p) => p.endsWith('tally')).length, 10)
  assert.equal(run.phases.filter((p) => p.endsWith('snowflake')).length, 8)
  assert(run.phases.includes('5 vacation'))
  assert.deepEqual(run.phases.slice(-3), ['5 siege', '5 freedom', '1 working'])
  assert.equal(run.freedom.combat.remaining, run.freedom.combat.retreat)
})

test('the archived release served the recorded 3D, texture and audio files', () => {
  const hashes = file('checks/assets.sha256').trim().split('\n')
  assert.equal(hashes.length, 63)
  assert.equal(hashes.filter((s) => s.endsWith('.mp3')).length, 16)
  assert.equal(hashes.filter((s) => s.endsWith('.wav')).length, 38)
  assert.equal(file('checks/reproducibility.txt').match(/: OK/g)?.length, hashes.length)
  const release = json('checks/release')
  assert.equal(release.files, new Set(release.manifest.map((f) => f.path)).size)
  assert.equal(
    release.bytes,
    release.manifest.reduce((n, f) => n + f.bytes, 0),
  )
  const delivered = new Map(release.manifest.map((f) => [f.path, f.sha256]))
  assert(delivered.has('index.html'))
  assert.equal(delivered.has('check/index.html'), release.check)
  for (const line of hashes) {
    const [hash, name] = line.split('  ')
    const path = name.slice('public/'.length)
    assert.equal(delivered.get(path), hash, path)
    if (release.check) assert.equal(delivered.get('check/' + path), hash, path)
  }
  assert.equal(file('checks/models.txt').match(/0 errors 0 warnings/g)?.length, 8)
})

test('local assets match the independently rebuilt release with the sun meshes', () => {
  // The saved campaign predates the extra shadow indices. Keep its original
  // manifest intact and check today's files against the build that includes them.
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
  for (const line of file('checks/assets.sha256').trim().split('\n')) {
    assert(names.has(line.split('  ')[1]))
  }
  assert.equal(current('models.txt').match(/0 errors 0 warnings/g)?.length, 8)
})

test('opening route, invitations, controls and recovery', () => {
  const crew = browser('crew/crew', 'live')
  assert.equal(crew.four.names.length, 4)
  assert.equal(crew.six.names.length, 6)
  assert.equal(crew.refusals.length, 2)
  const controls = browser('controls/controls', 'live')
  assert(controls.fallback && controls.pointerLock && controls.independentLook && controls.blurStop)
  assert(controls.socketResume && controls.reloadResume && controls.departure)
  const context = browser('context/context', 'live')
  assert(context.sameSeat && context.sameDeadline && context.stopped)
  assert(context.noBlindDrop && context.noDuplicate)
  const lag = browser('latency/latency', 'live')
  assert(lag.first.slap && lag.first.toy.wrap === 'basic')
  assert.equal(lag.ackMs.length, 2)
  for (const a of lag.ackMs) assert(a.count >= 200 && a.median > 60 && a.p95 >= a.median)
  assert(lag.stall.sameDeadline && lag.stall.inputResumed)
  assert(lag.stall.travelToStop > 0 && lag.stall.travelToStop < 3.6)
  assert(lag.stall.travelAfterFlush < 0.36)
  const graphics = browser('graphics/software')
  assert(graphics.unavailable && graphics.recovered && graphics.warning && graphics.dismissed)
  const yard = browser('yard/full', 'live')
  assert(yard.first.slap && yard.first.toy.wrap === 'basic')
  assert.equal(yard.first.duration, recipes.car.duration)
  assert([...yard.daily, ...yard.lobby].every((q) => q.inside))
  for (const colour of ['red', 'blue']) {
    const { counts, snowTakes } = yard.audio[colour]
    assert.equal(snowTakes, 8)
    assert(
      counts.mill &&
        counts.clockwork &&
        counts.flywheel &&
        counts.wrap &&
        counts.slap === 1 &&
        counts.chime === 1,
    )
    present(join(root, 'yard', 'mix-' + colour + '.webm'))
  }
  const hud = browser('hud/hud')
  assert(hud.viewports.some((q) => q.width === 1280 && q.height === 720))
  assert(hud.checks.length >= 27)
  assert(hud.checks.some((s) => s.includes('trap reset times')))
})

test('the same car on three and five screens, from the first chute through delivery', () => {
  const r = browser('relay/relay', 'live')
  assert.deepEqual(r.initial, ['Red', 'Blue', 'Green'])
  assert.equal(r.network.length, 5)
  assert.deepEqual(r.final, { id: r.id, kind: 'car', wrap: 'basic', forDay: 1 })
  assert.deepEqual(
    r.events.map((e) => e.at),
    [
      'chute',
      'Red',
      'Red',
      'snow',
      'snow',
      'Blue',
      'Blue',
      'snow',
      'Gold',
      'snow',
      'Violet',
      'fir',
      'fir',
    ],
  )
  for (const [i, e] of r.events.entries()) {
    assert.equal(Object.keys(e.lessons).length, i < 4 ? 3 : 5)
    const hints = Object.values(e.lessons).filter(Boolean)
    assert.equal(e.delivered, Number(e.at === 'fir'))
    if (e.at === 'snow' || e.at === 'chute') {
      assert.equal(hints.length, Object.keys(e.lessons).length)
      assert.equal(new Set(hints).size, 1)
    } else if (e.at === 'fir') assert.equal(hints.length, 0)
    else assert.deepEqual(hints, [e.lessons[e.at]])
    assert.equal(e.wrap, i < 6 ? undefined : 'basic')
    if (i) assert(e.seconds >= r.events[i - 1].seconds)
  }
})

function fixture(path) {
  return browser(path.includes('/') ? path : path + '/' + path, 'isolated fixture')
}

test('mouse look and the first swing on a click', () => {
  const r = browser('mouse/mouse')
  assert.equal(r.mode, 'mouse')
  assert.equal(r.checks.length, 7)
  assert.deepEqual(r.paper, { Red: ['ribbon', 'fancy', 'fancy', 'basic'], Blue: ['bag'] })
})

test('two mill listeners, a saw stroke, independent mute and a complete recording', () => {
  const r = browser('mill-sound/mill-sound')
  const a = r.readings
  assert.equal(r.network.length, 2)
  assert.equal(r.counts.length, 2)
  assert.deepEqual(r.layers, ['clockwork', 'flywheel'])
  for (const c of r.counts) {
    assert.equal(c.clockwork, 1)
    assert.equal(c.flywheel, 1)
    assert.equal(c.mill, 2)
    assert(c.chop > 1)
  }
  for (const i of [0, 1]) {
    assert(a.chute.level[i] > a.west.level[i] && a.west.level[i] > a.receding.level[i])
    assert(a.west.pan[i] > 0 && a.east.pan[i] < 0 && a.turned.pan[i] > 0)
    assert(a.saw.pitch[i] > a.chute.pitch[i])
    assert(a.heardSaw.pitch[i] > a.east.pitch[i])
    for (const frame of [a.stopped, a.alsoStopped, a.distant]) assert(frame.level[i] < 0.001)
  }
  assert(a.muted.mixRms < 0.0001 && a.otherSeat.mixRms > 0.001 && a.restored.mixRms > 0.001)
  assert(r.mix.frames > 20 * r.mix.seconds)
  assert(r.mix.seconds > 15 && r.mix.seconds > r.mix.cues.mill.at(-1))
  assert.equal(statSync(join(root, 'mill-sound', r.mix.file)).size, r.mix.bytes)
})

test('boots, fixed tree branches, mill cycle, sled loads and two moving barrel collisions', () => {
  const r = fixture('details')
  assert.equal(r.network.length, 2)
  assert.equal(r.views.length, 28)
  assert.deepEqual(
    r.impacts.map((h) => h.button),
    ['g', 'v'],
  )
  for (const h of r.impacts) assert(h.ms > 0 && h.ms < 1900 && h.damage === 44)
})

test('one invitation from the lobby through the siege and the next game', () => {
  const r = browser('invite/invite')
  assert.deepEqual(r.copies, ['waiting', 'working', 'tally', 'dream', 'siege', 'ending', 'replay'])
  assert(r.switchedRooms && r.creatorReturnedAfterMs >= 59000)
  assert(Object.values(r.capacity).every(Boolean))
  assert.deepEqual(r.nightVote, { waitedMinutes: 15, keptAxe: true, nextDayCrew: 3 })
  assert.deepEqual(r.siege, { morningCrew: 2, hp: 12009, maxHp: 12046 })
  assert.deepEqual(
    new Set(r.arrivals.map((e) => e.phase)),
    new Set(['waiting', 'working', 'tally', 'snowflake', 'siege', 'freedom']),
  )
  assert(r.arrivals.some((e) => e.via === 'return after expiry'))
  if (json('checks/release').check) assert(r.publicFromCheck)
})

test('the original link survives five real days and the departure of its creator', () => {
  const r = json('open-house')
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
    [[2, 4, 12046]],
  )
  const last = rows('join').at(-1)
  assert(last.at > calendar && last.phase === 'defeat')
  for (const [index, bell] of rows('bell').entries()) {
    const elapsed = bell.at - rows('dawn')[index].at
    assert(Math.abs(elapsed - workSeconds) < 0.5)
  }
  assert.equal(rows('replay')[0].morning, 5)
})

test('voting changes the next order, paired wolves arrive and fallen enemies stay until dawn', () => {
  const r = fixture('nightfall')
  assert.deepEqual(r.preview, [10, 8, 6, 8])
  assert.equal(
    r.orders.reduce((total, o) => total + o.qty, 0),
    6,
  )
  assert(r.orders.some((o) => o.kind === 'robot') && r.orders.some((o) => o.kind === 'console'))
  const wolves = r.wildlife.filter((q) => q.kind === 'wolf')
  const pack = wolves.filter((q) => Math.hypot(q.x + 49, q.z + 19) < 7)
  assert.equal(wolves.length, 4)
  assert.equal(pack.length, 2)
  assert(Math.abs(pack[0].delay - pack[1].delay) > 600)
  assert.deepEqual(
    r.falls.map((group) => group.map((c) => c.kind)),
    [
      ['wolf', 'bear', 'wolf'],
      ['minion', 'minion'],
    ],
  )
  for (const group of r.falls) {
    assert.equal(new Set(group.map((c) => c.id)).size, group.length)
    assert(group.every((c) => c.at === group[0].at))
  }
  assert.equal(r.network.length, 3)
  assert(r.joinedAfterMs > 700)
})

test('the three attacks, two responses to a throw and the live siege score', () => {
  const hit = fixture('krampus').attacks
  const dodge = fixture('feedback').siege.combo
  for (const attempt of [hit, dodge]) {
    assert.deepEqual(
      attempt.moves.map((move) => move.kind),
      ['swing', 'stomp', 'coal'],
    )
    assert.deepEqual(
      attempt.moves.map((move) => move.damage),
      [100, 100, 100],
    )
    assert.deepEqual(
      attempt.moves.map((move) => move.windup),
      [525, 700, 785],
    )
    assert(attempt.backstep > 1.5)
    assert(attempt.jumpMs > 0 && attempt.jumpMs <= 375)
    assert.equal(attempt.afterSwing, 100)
    assert.equal(attempt.afterStomp, 100)
    assert(attempt.throwMetres > 6 && attempt.late >= 0 && attempt.late < 128)
    assert.equal(attempt.sounds.length, 2)
    for (const mix of attempt.sounds)
      assert.deepEqual(mix, [
        'cowbells',
        'stomp',
        'pitch',
        ...(attempt === hit ? ['elf-cry'] : []),
        'cinder',
      ])
  }
  assert.deepEqual(fixture('feedback').siege.downs, [
    { victim: 'Red', move: 'swing', damage: 100, hp: 0 },
    { victim: 'Blue', move: 'stomp', damage: 100, hp: 0 },
  ])
  assert(hit.afterCoal === 0 && hit.moved < 0.18)
  assert(dodge.afterCoal === 100 && dodge.moved > 3.8)
  const { active, waiting, sound, assaults } = fixture('skirmish')
  assert.equal(active.remaining, active.retreat)
  assert.equal(active.outcome, 'freedom')
  assert.equal(waiting.outcome, 'defeat')
  assert.equal(waiting.remaining, waiting.initial)
  assert(active.jumps >= 40 && Object.values(active.attacks).every((n) => n >= 35))
  const { counts, passages } = sound
  assert.equal(counts['last-stand'], 2)
  assert.equal(counts.victory, 1)
  assert.equal(counts.loss, 1)
  assert.deepEqual(
    assaults.map((r) => r.outcome),
    ['freedom', 'defeat'],
  )
  assert.deepEqual(assaults[0].warnings, active.attacks)
  for (const kind of ['stomp', 'coal']) {
    for (const round of assaults) {
      const canceled = round.last.kind === kind && round.last.due > round.end
      assert.equal(round.impacts[kind], round.warnings[kind] - Number(canceled))
    }
    const heard = counts[kind === 'coal' ? 'cinder' : 'stomp']
    assert.equal(heard, assaults[0].impacts[kind] + assaults[1].impacts[kind])
  }
  const [fight, idle] = passages.filter((e) => e.name === 'last-stand')
  for (const [song, run] of [
    [fight, active],
    [idle, waiting],
  ]) {
    assert(song.loop && song.peak > 0.2 && song.peak < 0.41)
    assert(Math.abs(song.last - song.first - run.seconds) < 1)
  }
})

test('three perched crows, a hit, an escape and a quiet morning', () => {
  const r = fixture('crows')
  assert.deepEqual(
    r.days.map((day) => [day.day, day.count]),
    [
      [1, 0],
      [2, 3],
      [3, 0],
    ],
  )
  assert.equal(r.perches.length, 3)
  assert(r.perches.every(([, y, z]) => y > 3 && z < -75))
  assert.equal(r.hit.victim, 'Red')
  assert.equal(r.hit.damage, 15)
  assert.equal(r.hit.spill.at(-1), r.hit.damage)
  assert(Math.abs(r.hit.timingErrorMs) < 120)
  assert(r.dodge.movedMetres > 1.44 && r.dodge.dives >= 2)
  assert.equal(r.dodge.hp, 85)
  assert.equal(r.runner.speed, tune.speed)
  assert(r.runner.travelled > 5 && r.runner.correction > 4)
  assert(r.runner.finalApproachMs > 280 && r.runner.finalApproachMs <= 460)
  assert.equal(r.runner.damage, 15)
  assert.deepEqual(
    r.renderers.map((q) => [q.width, q.height]),
    [
      [1440, 900],
      [1280, 720],
    ],
  )
  assert.equal(r.shared.windows.length, 2)
  for (const view of r.shared.windows) checkFrameTimes(view, 10000)
  assert(r.shared.hits.length >= 4)
  for (const [i, hit] of r.shared.hits.entries()) {
    const previous = r.shared.hits[i - 1]
    assert(['Blue', 'Red'].includes(hit.elf))
    if (!previous) continue
    assert.notEqual(hit.bird, previous.bird)
    assert.notEqual(hit.elf, previous.elf)
    assert(hit.seconds - previous.seconds >= 2.25)
  }
  const view = (name) => r.views.find((v) => v.name === name)
  assert.deepEqual(view('perched').modes, ['perch', 'perch', 'perch'])
  assert.deepEqual(view('settled').modes, view('perched').modes)
  assert(view('swoop').modes.includes('dive'))
  assert.equal(view('hit').hp, 85)
  assert.equal(r.sounds.length, 2)
  assert(r.sounds.every((a) => a.caws >= 2))
  assert(r.sounds[0].wings > 0)
  assert(r.mix.frames > r.mix.seconds * 20)
  assert.equal(statSync(join(root, 'crows', r.mix.file)).size, r.mix.bytes)
})

test('six browsers agree on a full sled and a return through the flock', () => {
  const r = fixture('woodcutters')
  assert.equal(r.day, 2)
  assert.equal(r.network.length, 6)
  assert.equal(r.ridge.perched, 3)
  assert.equal(r.ridge.calls, 3 + r.ridge.dives)
  assert(r.ridge.hits.length >= 3 && r.ridge.hits.length <= r.ridge.dives)
  for (const elf of ['Gold', 'Blue']) {
    assert(r.lowest[elf] > 0 && r.lowest[elf] < 100)
    assert.equal(r.lowest[elf], 100 - r.ridge.hits.filter((h) => h.elf === elf).length * 15)
  }
  assert.equal(r.haul.load, tune.sledCapacity)
  assert.equal(r.stock.wood, 8 - crafts.sled.wood + r.haul.load)
  assert.equal(r.stock.ore, 4)
  assert(r.haul.ride > 0 && r.haul.peak > 6)
  assert(r.haul.atChest > r.ridge.hits.at(-1).seconds)
})

test('a wolf, the crowned bear and the live stereo mix on both pages', () => {
  const wildlife = fixture('wolves')
  const beast = (name) => wildlife.views.find((v) => v.name === name)
  assert.equal(beast('canines').kind, 'wolf')
  assert.equal(beast('paper').kind, 'bear')
  assert.equal(beast('pack-1').count, 3)
  assert.equal(wildlife.packFps.length, 2)
  const [mittens, axe] = wildlife.duels
  assert.deepEqual(
    mittens.states.map((h) => [h.elf, h.wolf]),
    [
      [64, 74],
      [28, 56],
      [0, 38],
    ],
  )
  assert.deepEqual(
    axe.states.map((h) => h.wolf),
    [67, 42, 17, 0],
  )
  assert(axe.states.at(-1).elf > 0)
  const f = fixture('feedback')
  assert.equal(f.events.length, 2)
  assert.deepEqual(f.replay, ['freedom', 'defeat'])
  assert.deepEqual(f.wolf, { wounded: 38, hp: 64, damage: 36 })
  assert.deepEqual(f.bear, { hp: 50, damage: 29 })
  assert(f.gains.solo[0][1] > 0.99 && f.gains.solo[1][1] < 0.001 && f.gains.solo[1][2] > 0.8)
  assert(f.gains.muted[1][2] < 0.001 && f.gains.restored[1][2] > 0.8)
  assert(f.siege.surge > f.siege.calm + 0.032)
  for (const events of f.events) {
    const clips = (name) => events.filter((e) => e.name === name)
    assert(events.every((e) => e.state === 'running' && e.name))
    for (const name of ['forest', 'gust', 'dreams', 'last-stand']) {
      assert(clips(name).length)
      assert(clips(name).every((e) => e.loop && e.channels === 2))
    }
    for (const name of [
      'snarl',
      'howl',
      'wolf-bite',
      'wolf-fall',
      'wolf-whine',
      'glitter',
      'daybreak',
    ])
      assert(clips(name).length, name)
    assert.equal(clips('elf-yell').length, 2)
    assert.equal(clips('wallop').length, 1)
    assert.equal(clips('stomp').length, 2)
    for (const name of ['elf-cry', 'bear-bite', 'victory', 'loss'])
      assert.equal(clips(name).length, 1, name)
    assert(clips('blue-hour').some((e) => e.offset >= 25))
    assert(clips('forest')[0].seconds > 80 && clips('gust')[0].seconds > 60)
    assert(['snowfall', 'snowdrift', 'birds', 'raven', 'flake'].some((n) => clips(n).length))
    assert.equal(clips('wick').length, 2)
    assert.equal(clips('powder').length, 2)
  }
})

test('stains after a hit, WebGL restoration, two rejoins and a new dawn', () => {
  const stains = fixture('stains')
  assert.equal(stains.capacity, tune.maxSpills)
  const { snow } = stains
  assert(snow.before < 100 && snow.dawn < snow.before + 120)
  assert(snow.stained > snow.before + 800)
  for (const count of [snow.restored, snow.rejoined])
    assert(Math.abs(count - snow.stained) < 0.21 * snow.stained)
  assert(snow.saturated > 2 * snow.stained)
  assert(Math.abs(snow['saturated-rejoined'] - snow.saturated) < 0.08 * snow.saturated)
})

test('all ten timber pines offer a chop and both clients see the last cut', () => {
  const { sites, cut } = fixture('trees')
  assert.deepEqual(
    sites.map((site) => site.id).sort(),
    Array.from({ length: 10 }, (_, i) => 'wood' + i),
  )
  assert(sites.every((site) => site.label === 'Chop timber' && site.left === 16))
  assert.equal(cut.site, 'wood0')
  assert.deepEqual(cut.loads, [4, 4, 4, 4])
  assert.deepEqual(cut.remaining, [16, 12, 8, 4, 0])
})

test('two carriers relocate a Split Crown barrel and ignite the other one', () => {
  const r = fixture('relocate')
  assert.equal(r.network.length, 2)
  assert.equal(r.initial.length, 4)
  const north = r.initial.filter((b) => b.z < -70)
  assert.equal(north.length, 2)
  const first = north.find((b) => b.id === r.placed.id)
  assert(first && Math.hypot(first.x - r.placed.x, first.z - r.placed.z) > 4)
  assert.equal(r.placed.id, r.dropped.id)
  assert.equal(r.blast.barrelId, r.placed.id)
  assert.equal(r.chain.barrelId, north.find((b) => b !== first).id)
  assert(r.blast.at >= r.due && r.blast.at < r.due + 200)
  assert.equal(r.blast.x, r.dropped.x)
  assert.equal(r.blast.z, r.dropped.z)
  assert(
    r.chain.at >= r.blast.at + tune.barrelFuse && r.chain.at < r.blast.at + tune.barrelFuse + 200,
  )
})

test('timed explosions from an attack, a mitten and a shot, with two and six full-size views', () => {
  const onTime = (ms) => ms >= tune.barrelFuse && ms < tune.barrelFuse + 200
  const { bars } = fixture('feedback')
  assert.deepEqual(
    bars.map((b) => b.ignition),
    ['wolf', 'mitten'],
  )
  assert(bars.every((b) => b.health === bars[0].health && onTime(b.duration)))
  for (const mode of ['aim', 'field']) {
    const p = fixture(mode).powder
    assert.equal(p.deadline - p.ignition, tune.barrelFuse)
    assert.equal(p.detonation - p.ignition, p.elapsedMs)
    assert(onTime(p.elapsedMs))
    assert.deepEqual(p.after, [p.before[0], p.before[1] - 44])
    assert(p.timers.first.every((t, i) => t > p.timers.last[i]))
  }
  for (const size of [2, 6]) {
    const r = browser(size === 2 ? 'powder/pair' : 'powder/powder', 'isolated fixture', 'powder')
    assert.equal(r.network.length, size)
    assert.equal(r.views.length, size)
    assert(r.views.every((v) => v.width === 1440 && v.height === 900 && v.renderer))
    assert.equal(r.first.spills, size)
    assert.equal(r.warm.spills, 2 * size)
    for (const trial of [r.first, r.warm]) {
      assert.equal(trial.elapsed.length, 2)
      assert(trial.elapsed.every(onTime))
      assert.equal(trial.frames.length, size)
      for (const f of trial.frames) checkFrameTimes(f, 6400)
    }
  }
})

test('shortened reveal, Dream Upgrades and a sweep of the alpine sky', () => {
  const { days } = fixture('dream')
  assert.deepEqual(
    days.map((d) => d.tally.day),
    [1, 2, 3, 5],
  )
  assert.deepEqual(
    days.map((d) => d.next),
    ['Dream Upgrades', 'Dawn', 'Dream Upgrades', 'Siege'],
  )
  assert(days.every((d) => d.seconds * 1000 === (d.tally.day === 5 ? tune.lastTally : tune.tally)))
  const sky = fixture('sky'),
    original = json('sky-before/sky')
  assert(sky.views.length >= 34)
  assert(sky.orange < 50, 'porch lantern obstructing the sky')
  for (const key of ['southwest', 'west-on-bridge', 'east']) {
    const view = (f) => f.views.find((v) => v.name === key)
    for (const k of ['width', 'height', 'x', 'z', 'weather'])
      assert.equal(view(sky)[k], view(original)[k], key + ' ' + k)
    assert(Math.abs(view(sky).yaw - view(original).yaw) < 0.01)
    assert(sky.cyan[key] < 24 && sky.cyan[key] < original.cyan[key])
  }
})

test('both routes, harvests, a storm with no saved wisps and a two-console rescue', () => {
  const { circuits, downhill } = fixture('trails')
  assert.deepEqual(
    circuits.map((r) => r.from),
    ['west', 'east'],
  )
  assert(circuits.every((r) => r.waypoints === 51 && r.metres > 350 && r.seconds > 0))
  assert.deepEqual(
    downhill.map((r) => r.from),
    ['timber', 'split'],
  )
  const { patches } = fixture('landmarks')
  assert.deepEqual(
    patches.map((p) => p.held.items[0]),
    ['wood', 'ore', 'cone', 'berry', 'wisp'],
  )
  for (const p of patches) assert.equal(p.before - p.after, p.held.items.length)
  const { dusk } = fixture('trails/advanced')
  assert.equal(dusk.weather, 'storm')
  assert.equal(dusk.stock, 0)
  assert(dusk.delivered < tune.duration / 1000)
  assert(dusk.delivered - dusk.atChest >= recipes.console.duration / 1000)
  assert.equal(dusk.duskToTree, dusk.delivered - (tune.duration - tune.duskStart) / 1000)
  const { shift } = fixture('rescue')
  assert.equal(shift.wisps.quantity, 2)
  assert(shift.wisps.revives >= 1)
  for (const group of [shift.wisps, shift]) {
    assert.equal(group.revives || 0, group.rescues?.length || 0)
    for (const e of group.rescues || []) {
      assert.equal(e.by, group === shift.wisps ? 'Blue' : 'Red')
      assert.equal(e.elf, e.by === 'Blue' ? 'Red' : 'Blue')
      assert.equal(e.hp, 50)
      assert(e.at >= shift.wisps.atChest && e.at < shift.filled)
    }
  }
  assert(shift.axe)
  if (shift.wisps.recoveredAxe) assert.equal(shift.wisps.recoveredAxe, shift.axe)
  assert.equal(new Set(shift.parcels.map((p) => p.id)).size, 2)
  for (const p of shift.parcels) {
    assert(p.kind === 'console' && p.wrap === 'ribbon' && p.forDay === shift.day)
    assert(p.seconds > shift.wisps.atChest && p.seconds < tune.duration / 1000)
  }
})

test('camera, combat and the two last-log choices', () => {
  for (const name of ['framing', 'corners', 'edges']) fixture(name)
  const field = fixture('field')
  assert.equal(field.morning.defenses, field.placement.units.length)
  assert.equal(field.morning.sleds, 1)
  assert(field.fire.menuSafe && field.fire.crawl > 0 && field.fire.revive === 50)
  assert.equal(field.haul.load, tune.sledCapacity)
  assert.equal(field.lift.harvest.by, 'Teal')
  assert.deepEqual(field.lift.recovered, field.lift.harvest.item)
  assert(field.lift.airtime > 1000)
  const aim = fixture('aim')
  assert.deepEqual(aim.damage, { spread: 25, chain: 44, self: 62 })
  assert.equal(aim.warnings.filter((q) => q.label.length).length, 4)
  const endings = new Set(fixture('scenes').replay)
  assert.deepEqual(endings, new Set(['vacation', 'freedom', 'defeat']))
  assert.deepEqual(fixture('skirmish').replay, ['freedom', 'defeat'])
  const eve = fixture('christmas')
  assert.deepEqual(eve.replay, ['vacation', 'defeat'])
  assert.equal(eve.robot.tally.makeup, 1)
  assert.equal(eve.barricade.tally.makeup, 0)
  const gate = eve.barricade.siege
  assert.equal(gate.firstDamage, 18)
  assert(gate.firstHitSeconds > 0 && gate.firstHitSeconds < gate.brokenSeconds)
  assert.equal(gate.wallRemaining, 0)
  for (const choice of [eve.robot, eve.barricade]) {
    assert.equal(new Set(choice.pack).size, 2)
    assert.deepEqual(
      choice.chase.map((p) => p.where),
      ['stones', 'trail', 'gate'],
    )
    assert(choice.chase.every((p) => choice.pack.includes(p.id) && p.gap < 6.1))
    assert(choice.shells >= 2)
    checkSolder(choice, recipes.console.duration)
    assert(choice.deliveredWith > 0 && choice.deliveredWith < 2000)
    assert.equal(choice.tally.today, choice.tally.target)
  }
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

test('full-size benchmark, busy siege, four trail pairs and the optional check panel', () => {
  function checkRoom(path, mode) {
    const r = browser(path + mode, mode === 'perf' ? 'live' : 'isolated fixture')
    assert.equal(r.players, 6)
    assert.equal(r.view.width, 1440)
    assert.equal(r.view.height, 900)
    assert(r.view.renderer && r.warmupMs >= 3900)
    assert.equal(r.driver.browsers, 2)
    assert.equal(r.driver.browsers + r.driver.additionalSdk, r.players)
    assert(r.scene.teammatesMoving.mean >= 3.3)
    if (mode === 'siege') {
      assert(r.scene.enemies.mean >= 4 && r.scene.defenses.mean > 0)
      if (path === 'performance/') assert(r.scene.corpses.min >= json('stream').peakCorpses)
    }
    checkFrameTimes(r.frame, 10000)
  }
  const runs = ['performance/']
  for (const item of readdirSync(join(root, 'performance'))) {
    if (/^repeat-\d+$/.test(item)) runs.push('performance/' + item + '/')
  }
  for (const path of runs) {
    checkRoom(path, 'perf')
    checkRoom(path, 'siege')
  }
  const regions = browser('performance/regions', 'isolated fixture')
  assert.equal(Object.keys(regions.regions).length, 4)
  for (const region of Object.values(regions.regions)) {
    assert.equal(region.length, 2)
    for (const view of region) checkFrameTimes(view, 5200)
  }
  const panel = browser('performance/panel', 'live')
  assert.equal(panel.restored.width, 1440)
  assert.deepEqual(
    panel.layout.map((r) => r.width),
    [1440, 1280],
  )
  for (const fit of panel.layout)
    assert([fit.above, fit.right, fit.below, fit.actions].every((n) => n >= 4))
})

test('gameplay gallery, original screenshots, motion strips and the cut list', async (t) => {
  const content = file('review/index.html')
  const groups = JSON.parse(content.match(/const groups = (\[.*\])$/m)[1])
  const items = groups.flatMap((q) => q.items)
  assert.equal(new Set(items.map((q) => q.id)).size, items.length)
  const sheets = json('review/frames')
  const media = new Set()
  assert.equal(items.find((x) => x.id === 'mill').files[0][0], '../mill-sound/mill-sound.webm')
  assert.equal(items.find((x) => x.id === 'flock').files[0][0], '../crows/crows.webm')
  for (const item of items) {
    for (const report of item.reports) present(join(root, report + '.json'))
    for (const [file] of item.files) {
      const path = join(root, 'review', file)
      present(path)
      media.add(path)
    }
  }
  for (const name of [
    'workshop',
    'mill',
    'flock',
    'crows',
    'woodcutters',
    'nightfall',
    'trees',
    'relocate',
    'flywheel',
    'footwear',
    'hauling',
    'collision',
    'mouse',
    'valley',
    'glass',
    'endings',
    'last-log',
    'crossfire',
    'handoff',
    'relay',
    'load',
    'motion',
    'film',
    'trailer',
    'winter',
    'invite',
    'krampus',
    'coal',
    'pack',
    'duel',
    'crown',
    'blood',
    'fuses',
    'payout',
    'ridge',
    'clouds',
    'descent',
    ...Object.keys(campaigns),
  ]) {
    assert(
      items.some((item) => item.id === name),
      name + ' is missing from the gallery',
    )
  }
  for (const id of Object.keys(campaigns)) {
    const r = json(id + '/' + id)
    const log = items.find((q) => q.id === id).log
    assert.equal(log.crew, r.network.length)
    assert.equal(log.score, r.result.score)
    assert.equal(log.outcome, r.result.phase)
    assert.equal(log.delivered, r.result.delivered)
    assert.equal(log.days.length, 5)
    for (const d of r.days) {
      const row = log.days[d.day - 1]
      assert.deepEqual(row.ridge, d.day >= 2 && d.day <= 4 ? d.ridge : undefined)
      assert.equal(row.bank, d.tally.bank - (d.purchases || []).reduce((s, q) => s + q.price, 0))
      for (const k of ['made', 'today', 'makeup', 'fancy', 'extra', 'earned', 'target'])
        assert.equal(row[k], d.tally[k])
      const tags = (entries) => entries.map((p) => [p.id, p.forDay, p.seconds])
      assert.deepEqual(tags(row.parcels), tags(d.parcels.toSorted((a, b) => a.seconds - b.seconds)))
    }
  }
  const originals = new Set()
  for (const page of sheets) {
    assert(media.has(join(root, 'review', page.name + '.webp')), page.name)
    for (const f of page.frames.filter((f) => !f.ref)) {
      const path = join(root, f.file + '.png')
      assert(media.has(path), path)
      originals.add(path)
    }
  }
  const motion = json('review/motion')
  for (const player of [motion.red, motion.blue]) {
    present(join(root, 'yard', 'motion-' + (player === motion.red ? 'red' : 'blue') + '.webm'))
    for (const mark of player.marks) originals.add(join(root, 'yard', mark.key + '.png'))
  }
  for (const { label } of motion.timings)
    assert(media.has(join(root, 'review', 'motion-' + label + '.webp')))
  // The sky comparison includes a 4:3 screen and an ultrawide one.
  // Check their actual captured dimensions against the viewport records.
  const skyViews = new Map()
  for (const dir of ['sky', 'sky-before']) {
    for (const view of json(dir + '/sky').views)
      skyViews.set(join(root, dir, view.name + '.png'), [view.width, view.height])
  }
  for (const path of originals) {
    const info = await sharp(path).metadata()
    assert.equal(info.format, 'png', path)
    if (skyViews.has(path)) assert.deepEqual([info.width, info.height], skyViews.get(path), path)
    else assert(info.width >= 1280 && info.height >= 720, path)
  }
  const trailer = json('review/santa-survivor-trailer')
  assert(
    trailer.seconds > 0 &&
      trailer.seconds <= 90 &&
      trailer.fps === 60 &&
      trailer.width === 1920 &&
      trailer.height === 1080,
  )
  assert(Math.abs(trailer.seconds - trailer.frames / trailer.fps) < 0.001)
  const mp4 = readFileSync(join(root, 'review/santa-survivor-trailer.mp4'))
  assert.equal(mp4.length, trailer.bytes)
  assert.equal(createHash('sha256').update(mp4).digest('hex'), trailer.sha256)
  present(join(root, 'review/santa-survivor-trailer.jpg'))
  for (const q of trailer.takes) {
    assert.deepEqual(q.errors, [])
    assert(q.network.length >= 2 && q.network.every((p) => p.frames > 0))
  }
  const find = (take) => trailer.takes.find((q) => q.name === take).log
  assert.deepEqual(find('timber').logs, Array(4).fill('wood'))
  assert.equal(find('pine-cone').cone.held.items[0], 'cone')
  assert(find('pine-cone').cone.height >= 1.76)
  for (const name of ['sled', 'crossing', 'riders']) {
    const path = find(name).path
    assert(path.length >= 10 && path.every((v) => v.riders === 2 && v.load === 16))
    assert(path.some((q) => q.speed > 10))
  }
  assert.equal(find('workshop').present.forDay, 4)
  assert.equal(find('workshop').present.kind, 'robot')
  assert.equal(find('workshop').present.wrap, 'basic')
  assert.equal(find('hurry').present.wrap, 'ribbon')
  assert.equal(find('window').points, 7)
  assert.equal(find('fen').light.items[0], 'wisp')
  // Compare health with the rules when the footage was captured.
  // The original gallery trailer includes the hill run and no sled crash.
  const crash = trailer.takes.some((q) => q.name === 'collision')
  assert.equal(find('wolf').hp, crash ? 64 : 85)
  if (crash) {
    assert.equal(find('collision').hp, 56)
    assert.equal(find('collision').cargo, 16)
  }
  assert.equal(find('bear').damage, 29)
  assert(find('powder').ms >= tune.barrelFuse)
  assert.deepEqual(find('jump').health, crash ? [56, 100] : [68, 100])
  assert.deepEqual(find('fireball').health, crash ? [56, 60] : [68, 72])
  // Each requested moment has to appear in the edit, even if there
  // are other perfectly good recordings of it in the source directory.
  const shots = trailer.cuts.map((q) => q.take + '/' + q.anchor)
  for (const shot of [
    'timber/axe',
    'orchard/lift',
    'pine-cone/pick',
    'sled/push',
    ...(crash ? ['collision/run'] : []),
    'workshop/fold',
    'workshop/gift',
    'bear/bite',
    'rescue/rescue',
    'arrival/lane',
    'horns/hit',
    'jump/wave',
    'arrival/throw',
    'fireball/coal-hit',
  ])
    assert(shots.includes(shot), shot)
  assert.equal(trailer.cuts.at(-1).plate, 'title')
  const trailerPage = items.find((item) => item.id === 'trailer')
  assert.deepEqual(
    trailerPage.chapters,
    trailer.cuts.map((cut) => ({ id: sceneId(cut), time: cut.time, label: cut.label })),
  )
  assert.equal(new Set(trailerPage.chapters.map((q) => q.id)).size, trailer.cuts.length)
  assert.equal(trailerPage.captions, trailerCaptions(trailer.cuts))
  assert.equal(file('review/santa-survivor-trailer.vtt'), trailerPage.captions)
  let frame = 0
  for (const q of trailer.cuts) {
    assert.equal(q.frame, frame)
    assert(q.soundSeek >= 0 && q.videoSeek >= 0 && q.frames > 0)
    assert(Math.abs(q.time - frame / trailer.fps) < 0.0001)
    assert(trailer.takes.some((t) => q.take === t.name && q.seat === t.seat))
    frame += q.frames
  }
  assert.equal(frame, trailer.frames)
  const ride = json('review/timber-run')
  assert.deepEqual(ride.run.errors, [])
  assert.equal(ride.run.clock, 'isolated fixture')
  assert.equal(ride.run.network.length, 2)
  assert(ride.run.haul.route.length >= 10)
  assert(ride.run.haul.route.every((q) => q.load === 16 && q.riders === 2))
  assert(
    ride.marks['sled-plan'] < ride.marks['ride-0'] &&
      ride.marks['ride-0'] < ride.marks['chest-side'] &&
      ride.marks['chest-side'] < ride.seconds,
  )
  present(join(root, 'review/timber-run.png'))
  const film = json('review/christmas-eve')
  // A recording must match the clients that actually made it, even when
  // later gameplay tests have been repeated with new rules.
  const recorded = (name) =>
    readdirSync(join(root, 'review')).includes('recorded-' + name + '.json')
      ? browser('review/recorded-' + name, 'isolated fixture', name)
      : fixture(name)
  assert.deepEqual(film.run, recorded('christmas'))
  assert.deepEqual(film.run.replay, ['vacation', 'defeat'])
  assert.equal(film.cuts.filter((cut) => cut.title).length, 2)
  const winter = json('review/winter-in-the-yard')
  assert.deepEqual(winter.run, recorded('feedback'))
  for (const key of ['dusk', 'crown-red', 'ambush-blue', 'impact-blue', 'lullaby', 'strike'])
    assert(winter.cuts.some((cut) => cut.shot === key))
  for (const movie of [film, winter]) {
    assert(movie.seconds > 0 && movie.seconds <= 90)
    let time = 0
    for (const cut of movie.cuts) {
      assert(Math.abs(cut.time - time) < 0.01)
      if (cut.shot) assert(cut.videoSeek >= 0 && cut.soundSeek >= 0)
      time += cut.length
    }
    assert(Math.abs(time - movie.seconds) < 0.01)
  }
  t.diagnostic(
    items.length +
      ' chapters, ' +
      originals.size +
      ' original frames, ' +
      (
        trailer.seconds +
        film.seconds +
        winter.seconds +
        ride.seconds +
        json('mill-sound/mill-sound').mix.seconds +
        json('crows/crows').mix.seconds
      ).toFixed(2) +
      ' s of footage',
  )
})

test('local documentation links', () => {
  const data = file('review/index.html').match(/const groups = (\[.*\])$/m)
  const pages = JSON.parse(data[1]).flatMap((group) => group.items)
  // A staging folder may be several levels deeper than evidence/full.
  // Check cross-links against the eventual layout and read every capture
  // from the chosen run, even if an older gallery is still installed.
  const published = resolve('evidence/full')
  const record = join(root, 'README.md')
  for (const path of [
    'README.md',
    'THIRD_PARTY.md',
    'PROGRESS.md',
    'docs/simulation.md',
    'docs/playtest.md',
    record,
  ]) {
    const markdown = readFileSync(path, 'utf8')
    for (const [, link] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
      if (!link.startsWith('#') && !link.includes('://')) {
        const base = path === record ? published : dirname(path)
        const local = resolve(base, decodeURIComponent(link.split('#')[0]))
        assert(!relative(process.cwd(), local).startsWith('..'), path + ' links out of the project')
        const name = relative(published, local)
        present(name.startsWith('..') ? local : join(root, name))
        if (link.includes('review/index.html#')) {
          const [id, part, day, tag] = link.split('#')[1].split('/')
          const page = pages.find((p) => p.id === id)
          assert(page, link)
          if (id === 'trailer' && part)
            assert(
              page.chapters.some((c) => c.id === part),
              link,
            )
          if (part === 'log') {
            const row = page.log.days[Number(day) - 1]
            assert(row && (!tag || row.parcels.some((q) => q.id === Number(tag))), link)
          }
        }
      }
    }
  }
})
