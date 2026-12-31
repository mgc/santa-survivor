// Production room, no clock or fixture access. Build the Christmas Eve
// decision from the actual orders, with four independent inventories.
import { drawTime } from '../src/game/bow.ts'
import {
  agree,
  assert,
  bearing,
  dist,
  face,
  key,
  replay,
  shot,
  shots,
  sleep,
  until,
} from './driver.mjs'
import { pan } from './skirmish.mjs'
import { shotTargets, weaponStats } from '../src/game/damage.ts'
import { demand } from '../src/game/orders.ts'
import { east, mill as chute, patches } from '../src/game/yard.ts'
import { goalSize, orderGoal } from '../src/game/planner.ts'
import { equip, make, pickCones, seconds, stow, walkTo } from './journey.mjs'
import { compare, finishShift, trip } from './campaign.mjs'
import { runCrew, rest, harvest, mill, defense, logging } from './party.mjs'
import { decision, guardSpot, wandSpot } from './christmas.mjs'
import { retained } from './sampling.mjs'
import { armed } from './volley.mjs'

async function gear(a, kind, log) {
  await make(a, kind)
  log.gear.push({ by: a.p.name, ...a.p.hand })
  await stow(a)
  await rest(a)
}

async function eve(d, log, jobs, fruit, repay) {
  const [red, blue, green, gold] = d.crew
  // Keep one of yesterday's two wisps for Green's wand.
  assert.equal(red.s.stock.wisp, 2)
  const count = jobs.console - 1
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
  await agree(d.crew, (a) => !a.s.stock.wood && a.s.stock.wisp === 1)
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
  await make(green, 'wand')
  await agree(d.crew, (a) => a.s.stock.wisp === 0)
  log.gear.push({ by: green.p.name, ...green.p.hand })
  await equip(gold, 'shotgun')
  const spot = async (a, x, z, q) => {
    await walkTo(a, { x, z }, 0.23)
    if (q) await face(a, q)
  }
  await Promise.all([
    spot(red, -8, -18),
    spot(blue, -2, -4),
    spot(green, wandSpot.x, wandSpot.z, chute),
    spot(gold, guardSpot.x, guardSpot.z, east),
  ])
  log.beforeDecision = { seconds: seconds(red.s), stock: red.s.stock, owing }
  console.log('One trip to go', log.beforeDecision)
  await shots(d.crew, 'positions')
  // Set out before the first glow. Blue can get to the shore ahead of the wolves.
  await sleep(Math.max(1, s.deadline - red.s.now - 83200))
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

// Escort the dusk courier from the east gate. Waiting at spawn leaves
// enough time for the pursuing pack to knock down the entire workshop.
async function coverGate(a, log, weapon, x, z) {
  await equip(a, weapon)
  await walkTo(a, { x, z })
  await face(a, east)
  await until(() => a.s.dusk, 250000, 'watch for the returning courier')
  const shots = []
  const stat = weaponStats[weapon]
  while (a.s.phase === 'working' && a.s.deadline - a.s.now > 30000 && a.p.hp) {
    const { p, s } = a
    const closest = s.enemies
      .filter((q) => q.hp && dist(q, p) < stat.range + 1)
      .sort((q, r) => dist(q, p) - dist(r, p))[0]
    if (closest) {
      if (weapon === 'bow' && !p.drawing) await a.page.keyboard.down('c')
      await pan(a, bearing(p, closest), 0.022)
      const line = shotTargets(a.s, a.p, weapon)
      if (line.length && line.every((q) => 'kind' in q) && a.s.now - a.p.fireAt >= stat.cooldown) {
        if (weapon === 'bow') {
          if (!a.p.drawing || a.s.now - a.p.drawing.at < drawTime) {
            await sleep(44)
            continue
          }
          await a.page.keyboard.up('c')
        } else await key(a, 'c')
        shots.push(seconds(a.s))
        await sleep(96)
      }
    }
    await sleep(44)
  }
  log.cover.push({ name: a.p.name, weapon, shots, hp: a.p.hp })
  if (a.p.hp) await stow(a)
  if (weapon === 'bow') await a.page.keyboard.up('c')
}

async function work(d, log, repay) {
  const [red, blue, green, gold] = d.crew
  const day = log.day
  log.gear = []
  const jobs = demand(red.s.orders.filter((q) => q.day === day))
  const goal = orderGoal(day, 4, log.owned.includes('mechanical'), log.owned.includes('electronic'))
  assert.equal(
    Object.values(jobs).reduce((n, k) => n + k),
    goal,
  )
  assert.equal(jobs.bird, Number(day === 1 || day === 3))
  const fruit = () => harvest(gold, 'berry', jobs.train + 3 - log.openStock.berry, log)
  // Keep making extras alongside the named lines, including a mismatch
  // after the team has deliberately left one robot unmade on December 23.
  // Until Electronic is purchased, part of the same production run
  // goes to the larger basic quota instead of earning extra points.
  // Include a pine bird on days one and three while preserving the timber
  // budget that leaves exactly one log and one owed robot on Christmas Eve.
  if (day < 5) jobs.car += [11, 20, 21, 23][day - 1] - goal
  if (day === 1) {
    await pickCones(d, green, gold, log, jobs.bird)
    await Promise.all([
      mill(d, red, jobs, log),
      logging(blue, log, { wood: 10, fallen0: 3, fallen2: 8 }),
      harvest(green, 'stick', 22, log),
      harvest(gold, 'berry', 1, log).then(() => harvest(gold, 'stone', 8, log)),
    ])
  } else if (day === 2) {
    await gear(blue, 'axe', log)
    await gear(green, 'pickaxe', log)
    await gear(gold, 'axe', log)
    await Promise.all([
      mill(d, red, jobs, log),
      logging(blue, log, { wood0: 16, wood1: 16, wood2: 8 }),
      (async () => {
        await Promise.all([
          harvest(green, 'ore', 16, log, true),
          fruit().then(() => logging(gold, log, { wood9: 16 })),
        ])
        // Pick the guaranteed cone on the previous afternoon to leave the
        // two cutters free for full ridge trips on the third day.
        await pickCones(d, green, gold, log, 1)
        await Promise.all([rest(green), rest(gold)])
      })(),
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
    log.cover = []
    await Promise.all([
      mill(d, red, jobs, log).then(() => coverGate(red, log, 'bow', 11, -1)),
      // Finish the six trips each before the ridge wolf wakes up.
      (async () => {
        await logging(blue, log, { wood4: 8, wood7: 16 })
        await until(() => red.s.deadline - red.s.now < 86000, 300000)
        await trip(blue, 2, (log.wisps = { quantity: 2, needed: 0 }))
      })(),
      logging(gold, log, { wood6: 8, wood8: 16 }).then(() =>
        coverGate(gold, log, 'shotgun', guardSpot.x, guardSpot.z),
      ),
      defense(d, green, 'trap', 2.15, 6.34, 0)
        .then(() => harvest(green, 'berry', jobs.train + 3 - log.openStock.berry, log))
        .then(() => coverGate(green, log, 'bow', 13, 3.5)),
    ])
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
      ['ribbon', 'pickaxe', 'barricade', 'cane'],
      ['mechanical', 'walk', 'bow', 'trap', 'swiftMill'],
      ['sword', 'shotgun'],
      ['electronic', 'saw', 'wand', 'shoes'],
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
