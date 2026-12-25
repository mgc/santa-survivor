// Check the saved outputs offline. Running this command never launches a
// client, opens a port, regenerates media or writes into an evidence folder.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'
import sharp from 'sharp'
import { crafts, recipes } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'

const root = resolve(process.env.EVIDENCE_DIR || 'evidence/full')
const file = (name) => readFileSync(join(root, name), 'utf8')
const json = (name) => JSON.parse(file(name + '.json'))
function present(path) {
  const info = statSync(path)
  assert(info.isDirectory() || info.size > 0, path + ' is empty')
}
function browser(name, clock) {
  const run = json(name)
  assert.deepEqual(run.errors, [], name + ' reported a client error')
  if (clock) {
    assert.equal(run.clock, clock, name)
    assert.equal(run.mode, name.split('/').at(-1), name)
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
      assert.equal(total.day, d.day)
      assert(d.duration >= 540000 && d.duration < 541000)
      calendar += d.duration / 1000
      assert.equal(d.score, score)
      assert.equal(d.bank, bank)
      for (const p of d.parcels) {
        assert(p.seconds > 0 && p.seconds < 540)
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
    if (n === 4) {
      // Count from the starting sites to the final two competing recipes.
      // These four-player strategies deliver every finished toy the day
      // it is made and never leave a paid job, shelf item or log behind.
      let stock = 0,
        forest = 190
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
      assert.equal(last.openStock.wisp, 2)
      const missed = previous.tally.missing
      assert.equal(missed.length, 1)
      assert.equal(missed[0].kind, 'robot')
      assert.equal(missed[0].day, 4)
      assert.equal(missed[0].qty - missed[0].done, 1)
      assert.equal(last.tally.today, last.tally.target)
      const choice = last.decision
      checkSolder(choice, 18000)
      if (choice.count === 2) checkSolder(choice.penultimate, 18000)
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
        assert.equal(r.active.retreat, r.active.remaining)
        assert(r.active.retreat > 0)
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
      assert(last.parcels.some((p) => p.kind === 'console' && p.seconds < 360))
    }
  })
}

test('SDK races, model runs and controlled rules', () => {
  assert.equal(json('races').checks.length, 11)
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
    assert.equal(sample.runs.length, 25)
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
  assert(run.seconds > 6400 && run.updates > 190000)
  assert(run.maxFullInterval <= 4034 && run.baselines > 1500)
  assert(run.totalBytes > run.maxBytes && run.maxBytes > 0)
  assert.equal(run.phases.filter((p) => p === '1 working').length, 3)
  assert.equal(run.phases.filter((p) => p.endsWith('tally')).length, 10)
  assert.equal(run.phases.filter((p) => p.endsWith('snowflake')).length, 8)
  assert(run.phases.includes('5 vacation'))
  assert.deepEqual(run.phases.slice(-3), ['5 siege', '5 freedom', '1 working'])
  assert.equal(run.freedom.combat.remaining, run.freedom.combat.retreat)
})

test('rebuilt local 3D, texture and audio files match the supplied checksums', () => {
  const hashes = file('checks/assets.sha256').trim().split('\n')
  assert.equal(hashes.length, 29)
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
    const actual = createHash('sha256').update(readFileSync(name)).digest('hex')
    assert.equal(actual, hash, name)
    const path = name.slice('public/'.length)
    assert.equal(delivered.get(path), hash, path)
    if (release.check) assert.equal(delivered.get('check/' + path), hash, path)
  }
  assert.equal(file('checks/models.txt').match(/0 errors 0 warnings/g)?.length, 8)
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
    assert(counts.mill && counts.wrap && counts.slap === 1 && counts.chime === 1)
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
  assert.equal(shift.wisps.revives, 1)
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
  for (const choice of [eve.robot, eve.barricade]) {
    checkSolder(choice, 24000)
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
  for (const mode of ['perf', 'siege']) {
    const r = browser('performance/' + mode, mode === 'perf' ? 'live' : 'isolated fixture')
    assert.equal(r.players, 6)
    assert.equal(r.view.width, 1440)
    assert.equal(r.view.height, 900)
    assert(r.view.renderer && r.warmupMs >= 3900)
    assert.equal(r.driver.browsers, 2)
    assert.equal(r.driver.browsers + r.driver.additionalSdk, r.players)
    assert(r.scene.teammatesMoving.mean >= 3.3)
    if (mode === 'siege') assert(r.scene.enemies.mean >= 4 && r.scene.defenses.mean > 0)
    checkFrameTimes(r.frame, 10000)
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
  for (const path of originals) {
    const info = await sharp(path).metadata()
    assert(info.format === 'png' && info.width >= 1280 && info.height >= 720, path)
  }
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
  assert.deepEqual(film.run.errors, [])
  assert.deepEqual(film.run.replay, ['vacation', 'defeat'])
  assert.equal(film.cuts.filter((cut) => cut.title).length, 2)
  let time = 0
  for (const cut of film.cuts) {
    assert(Math.abs(cut.time - time) < 0.01)
    time += cut.length
  }
  assert(Math.abs(time - film.seconds) < 0.01)
  t.diagnostic(
    items.length +
      ' chapters, ' +
      originals.size +
      ' original frames, ' +
      film.seconds +
      ' s of edited footage',
  )
})

test('local documentation links', () => {
  for (const path of [
    'README.md',
    'THIRD_PARTY.md',
    'docs/simulation.md',
    'docs/playtest.md',
    join(root, 'README.md'),
  ]) {
    const markdown = readFileSync(path, 'utf8')
    for (const [, link] of markdown.matchAll(/\]\(([^)]+)\)/g)) {
      if (!link.startsWith('#') && !link.includes('://')) {
        const local = resolve(dirname(path), decodeURIComponent(link.split('#')[0]))
        assert(!relative(process.cwd(), local).startsWith('..'), path + ' links out of the project')
        present(local)
      }
    }
  }
})
