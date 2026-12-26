// Production room, no clock or fixture access. Build the Christmas Eve
// decision from the actual orders, with four independent inventories.
import { agree, assert, face, replay, shot, shots, sleep, until } from './driver.mjs'
import { demand } from '../src/game/orders.ts'
import { east, mill as chute, patches } from '../src/game/yard.ts'
import { goalSize } from '../src/game/planner.ts'
import { collect, equip, make, seconds, store, stow, walkTo } from './journey.mjs'
import { compare, finishShift, trip } from './campaign.mjs'
import { runCrew, rest, harvest, mill, defense } from './party.mjs'
import { decision, ironSpot } from './christmas.mjs'
import { retained } from './sampling.mjs'
import { armed } from './volley.mjs'

async function gear(a, kind, log) {
  await make(a, kind)
  log.gear.push({ by: a.p.name, ...a.p.hand })
  await stow(a)
  await rest(a)
}

// Split the logging sites between two people to avoid double-counting
// a tree. Exhaust the loose piles on day one except for one last log.
// A tool stroke gives four. Loose wood takes one press at a time.
async function logging(a, log, sites) {
  for (const [id, total] of Object.entries(sites)) {
    const site = patches.find((q) => q.id === id)
    assert(site && site.item === 'wood' && a.s.patches[id] >= total, id)
    for (let left = total; left > 0; left -= 4) {
      const n = Math.min(left, 4)
      if (site.tool) await equip(a, site.tool)
      await collect(a, site, n)
      assert.deepEqual(a.p.hand.items, Array(n).fill('wood'))
      if (!log.loads.some((e) => e.item === 'wood' && e.by === a.p.name))
        await shot(a, 'wood-' + a.p.name.toLowerCase() + '-' + log.day)
      await store(a)
      log.loads.push({ item: 'wood', site: id, load: n, by: a.p.name, seconds: seconds(a.s) })
    }
  }
  await rest(a)
  console.log(log.day, a.p.name, 'timber trips complete', seconds(a.s))
}

async function eve(d, log, jobs, fruit, repay) {
  const [red, blue, green, gold] = d.crew
  const count = jobs.console - red.s.stock.wisp
  assert.equal(red.s.stock.wisp, 2)
  assert([1, 2].includes(count))
  jobs.console -= count
  const need = (jobs.car + jobs.train) * 2 + jobs.robot
  // Make extra cars with every pair of spare logs. With an odd log left
  // in storage, make a spare bow so Gold can also cover long distances.
  const surplus = red.s.stock.wood - need
  assert(surplus >= 0)
  const extras = Math.floor(surplus / 2)
  jobs.car += extras
  await Promise.all([mill(d, red, jobs, log), fruit()])
  if (surplus % 2) await gear(gold, 'bow', log)
  await agree(d.crew, (a) => !a.s.stock.wood && !a.s.stock.wisp)
  const { s } = red
  assert(s.stock.stick && s.stock.ore >= count * 2 + 3)
  const owing = s.orders.filter((q) => q.qty !== q.done)
  assert.deepEqual(
    owing.map((q) => [q.day, q.kind, q.qty - q.done]),
    [
      [4, 'robot', 1],
      [5, 'console', count],
    ],
  )
  await make(green, 'iron')
  log.gear.push({ by: green.p.name, ...green.p.hand })
  await equip(gold, 'shotgun')
  const spot = async (a, x, z, q) => {
    await walkTo(a, { x, z }, 0.23)
    if (q) await face(a, q)
  }
  await Promise.all([
    spot(red, -8, -18),
    spot(blue, -2, -4),
    spot(green, ironSpot.x, ironSpot.z, chute),
    spot(gold, 17, 5.3, east),
  ])
  log.beforeDecision = { seconds: seconds(red.s), stock: red.s.stock, owing }
  console.log('One trip to go', log.beforeDecision)
  await shots(d.crew, 'positions')
  // Keep the decision open until the last 90 or 105 seconds.
  // Reserve more time for the second return to the wrapping table.
  await sleep(Math.max(1, s.deadline - red.s.now - (count === 1 ? 90000 : 105000)))
  assert(red.s.dusk)
  const remaining = (s) =>
    patches.filter((q) => q.item === 'wood' && s.patches[q.id]).map((q) => [q.id, s.patches[q.id]])
  log.beforeDecision.sites = remaining(red.s)
  assert.deepEqual(log.beforeDecision.sites, [['fallen0', 1]])
  assert.equal(s.mill.queue.length, 0)
  const record = (log.decision = { count })
  await decision(d.crew, record, repay ? 'robot' : 'barricade', count)
  if (repay) log.parcels.push(record.repaid)
  if (record.prior) log.parcels.push(record.prior)
  log.parcels.push(record.last)
  assert.equal(log.parcels.length, goalSize(5, 4) + extras + Number(repay))
  assert.deepEqual(remaining(red.s), [])
  assert.equal(red.s.stock.wood, 0)
  assert.equal(red.s.stock.wisp, 0)
}

async function work(d, log, repay) {
  const [red, blue, green, gold] = d.crew
  const day = log.day
  log.gear = []
  const jobs = demand(red.s.orders.filter((q) => q.day === day))
  assert.equal(
    Object.values(jobs).reduce((n, k) => n + k),
    goalSize(day, 4),
  )
  assert.equal(jobs.bird, 0)
  const fruit = () => harvest(gold, 'berry', jobs.train + 3 - log.openStock.berry, log)
  // Keep making extras alongside the named lines, including a mismatch
  // after the team has deliberately left one robot unmade on December 23.
  jobs.car += [6, 14, 10, 10, 0][day - 1]
  if (day === 1) {
    await Promise.all([
      mill(d, red, jobs, log),
      logging(blue, log, { wood: 10, fallen0: 3, fallen2: 8 }),
      harvest(green, 'stick', 20, log),
      harvest(gold, 'stone', 8, log),
    ])
  } else if (day === 2) {
    await gear(blue, 'axe', log)
    await gear(green, 'pickaxe', log)
    await gear(gold, 'axe', log)
    await Promise.all([
      mill(d, red, jobs, log),
      logging(blue, log, { wood0: 16, wood1: 16, wood2: 8 }),
      harvest(green, 'ore', 16, log, true),
      fruit().then(() => logging(gold, log, { wood9: 16 })),
    ])
  } else if (day === 3) {
    await Promise.all([
      mill(d, red, jobs, log),
      logging(blue, log, { wood2: 8, wood3: 16, wood4: 8 }),
      harvest(green, 'ore', 12, log, true),
      fruit().then(() => logging(gold, log, { wood5: 16, wood6: 8 })),
    ])
    for (const a of [red, blue, green]) await gear(a, 'bow', log)
    await defense(d, gold, 'trap', -6.48, 2.9, 0)
  } else if (day === 4) {
    assert(jobs.robot > 0 && !jobs.console)
    jobs.robot--
    await gear(gold, 'shotgun', log)
    await Promise.all([
      mill(d, red, jobs, log),
      // Finish the six trips each before the ridge wolf wakes up.
      logging(blue, log, { wood4: 8, wood7: 16 }),
      logging(gold, log, { wood6: 8, wood8: 16 }),
      defense(d, green, 'trap', 2.15, 6.34, 0).then(() =>
        harvest(green, 'berry', jobs.train + 3 - log.openStock.berry, log),
      ),
    ])
    await until(() => red.s.dusk, 360000)
    await trip(blue, 2, (log.wisps = { quantity: 2, needed: 0 }))
    await agree(d.crew, (a) => a.s.stock.wisp === 2)
  } else await eve(d, log, jobs, fruit, repay)
  compare(d)
  const missing = red.s.orders.filter((q) => q.qty > q.done)
  assert.equal(missing.length, Number(day === 4 || (day === 5 && !repay)))
  if (missing.length) {
    assert.equal(missing[0].kind, 'robot')
    assert.equal(missing[0].day, 4)
    assert.equal(missing[0].qty - missing[0].done, 1)
  }
  log.harvestableWood = patches
    .filter((q) => q.item === 'wood')
    .reduce((n, q) => n + red.s.patches[q.id], 0)
  assert.equal(log.harvestableWood, [161, 105, 49, 1, 0][day - 1])
  log.stock = red.s.stock
  log.finished = seconds(red.s)
  log.defenses = red.s.defenses
  await shot(red, 'ready-' + day)
  console.log('Finished', day, log.finished, log.stock)
  if (day === 4) await finishShift(d, log)
}

export async function quartet(d, report) {
  // Use exactly the same purchase plan in both rooms. The opening
  // inventories, orders, weather and timing vary with the room seed.
  const repay = report.mode === 'holiday'
  const start = await runCrew(d, report, {
    size: 4,
    strategy:
      'Three bows, shotgun, traps and the last log for ' +
      (repay ? 'the robot from December 23.' : 'the east gate.'),
    missed: (day) => day === 4 || (day === 5 && !repay),
    finale: repay ? 'vacation' : 'siege',
    work: (d, log) => work(d, log, repay),
    plan: [
      ['axe', 'ribbon', 'pickaxe', 'barricade'],
      ['mechanical', 'walk', 'bow', 'trap'],
      ['shotgun', 'swiftMill'],
      ['electronic', 'iron', 'shoes'],
    ],
  })
  const last = report.days.at(-1)
  assert.equal(last.tally.today, last.tally.target)
  assert.equal(last.tally.makeup, Number(repay))
  assert.equal(report.days[3].purchases.at(-1).price, 19)
  if (repay) {
    const crew = d.crew
    const { s } = crew[0]
    assert.equal(s.score, last.tally.score)
    report.result = { delivered: s.delivered, score: s.score, phase: s.phase }
    await sleep(780)
    await shot(crew[0], 'beach')
    await Promise.all(
      crew.map((a) => a.page.waitForSelector('#outcome:visible', { timeout: 9500 })),
    )
    await sleep(780)
    await shots(crew, 'final-score')
    await replay(d, report)
  } else await armed(d, report)
  await retained(d.crew, report, 'replay')
  report.elapsedSeconds = (Date.now() - start) / 1000
  console.log(report.result, report.elapsedSeconds)
}
