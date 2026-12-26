// Six actual seats, one private invitation and the real room clock. No
// fixture room, inventory edits, direct socket messages or advanced time.
// Delay Axe, rotate the wrapping duty, carry sixteen logs on a paid sled,
// then see whether three unattended defenses can win Christmas Eve.
import {
  agree,
  assert,
  deliver,
  gpu,
  look,
  face,
  key,
  use,
  paper,
  phase,
  ready,
  replay,
  save,
  shot,
  shots,
  sleep,
  take,
  tune,
  until,
} from './driver.mjs'
import { arrive, buy, collect, equip, gather, make, seconds, store, walkTo } from './journey.mjs'
import { compare, orders, guardChute, watchRidge } from './campaign.mjs'
import { haul, pressToPlace } from './field.mjs'
import { demand } from '../src/game/orders.ts'
import { price } from '../src/game/designs.ts'
import { orderGoal } from '../src/game/planner.ts'
import { patches, spawn } from '../src/game/yard.ts'

import { frames, retained } from './sampling.mjs'

// In addition to the focused one-GPU/two-window benchmark, observe all
// six canvases sharing one workstation while this team is actually playing.
async function stress(crew, log, delay) {
  await sleep(delay)
  log.sampledAt = reportClock(crew[0].s)
  log.sixViews = await Promise.all(
    crew.map(async (a) => {
      const { intervals, ...sample } = await frames(a.page, 9000)
      return { name: a.p.name, ...sample }
    }),
  )
  console.log(
    'Six views on one GPU',
    log.sampledAt,
    log.sixViews.map((q) => [q.name, q.median, q.p95]),
  )
}

const reportClock = (s) => Math.round(seconds(s) * 1000) / 1000
export const rest = async (a) => {
  await walkTo(a, spawn[a.i], 0.5)
  await look(a, 0)
}

export async function mill(d, a, jobs, log) {
  log.courier = a.p.name
  const count = Object.values(jobs).reduce((n, q) => n + q, 0)
  // A crew shipping extras may have more orders than waiting slots.
  // Keep a second batch of cars until the first slots have opened.
  const later = Math.max(0, count - tune.queue)
  assert(later <= jobs.car && later < count / 2)
  await orders(a, { ...jobs, car: jobs.car - later })
  for (let i = 0; i < count; i++) {
    if (later && i === later) await orders(a, { car: later })
    await arrive(a, 'mill')
    await guardChute(a, log)
    const id = await take(a)
    await arrive(a, 'wrap')
    await paper(a, a.s.day > 1 ? 'ribbon' : 'basic')
    if (!i) await shot(a, 'parcel-' + log.day)
    await arrive(a, 'tree')
    const time = await deliver(a)
    const tag = a.s.parked.find((t) => t.id === id)
    assert(tag)
    await agree(d.crew, (q) =>
      q.s.parked.some((t) => t.id === id && t.wrap === tag.wrap && t.forDay === tag.forDay),
    )
    log.parcels.push({ ...tag, seconds: time })
    console.log(log.day, a.p.name, 'parcel', tag, time)
  }
  await rest(a)
}

export async function harvest(a, item, count, log, tool = false) {
  if (count < 1) return
  const loads = []
  await gather(a, item, count, loads, tool)
  log.loads.push(...loads.map((trip) => ({ ...trip, by: a.p.name })))
  console.log(
    log.day,
    a.p.name,
    item,
    loads.reduce((sum, t) => sum + t.load, 0),
    'at',
    reportClock(a.s),
  )
  await rest(a)
}
// Split the logging sites between two people to avoid double-counting
// a tree. Exhaust the loose piles on day one except for one last log.
// A tool stroke gives four. Loose wood takes one press at a time.
export async function logging(a, log, sites) {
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

async function pickCones(d, base, picker, log) {
  const site = patches.find((q) => q.id === 'cone2')
  await Promise.all([
    walkTo(base, { x: site.x, z: site.z + 1.65 }, 0.27),
    walkTo(picker, { x: site.x + 1.2, z: site.z + 1.65 }, 0.27),
  ])
  await face(base, picker.p)
  await key(base, 'q')
  await agree(d.crew, (a) => a.s.players[picker.p.id].on === base.p.id)
  await face(picker, site)
  await shots([base, picker], 'pine-' + log.day)
  for (let i = 0; i < tune.capacity; i++) {
    await use(picker)
    await until(() => picker.p.hand?.items.length === i + 1)
  }
  assert(picker.p.hand.items.every((item) => item === 'cone'))
  await key(base, 'q')
  await agree(d.crew, (a) => !a.s.players[picker.p.id].on)
  await Promise.all([rest(base), store(picker)])
  log.loads.push({
    item: 'cone',
    site: site.id,
    by: picker.p.name,
    base: base.p.name,
    load: tune.capacity,
    seconds: seconds(picker.s),
  })
  await rest(picker)
}
async function carry(a, item, x, z, yaw) {
  await make(a, item)
  await walkTo(a, { x, z }, 0.205)
  await look(a, yaw)
}
export async function defense(d, a, kind, x, z, yaw) {
  await carry(a, kind, x, z, yaw)
  await pressToPlace(d, a, kind)
  await rest(a)
}
export async function timber(d, log) {
  const [, blue, , gold, violet] = d.crew
  // Clear the Workbench before the next player approaches it.
  const pack = async (a, k, x, z, yaw) => {
    await make(a, k)
    await walkTo(a, { x: -4.45, z: -9.52 })
    await walkTo(a, { x, z }, 0.21)
    await look(a, yaw)
  }
  // Load as soon as the two woodcutters arrive. Waiting under the
  // roost for an unrelated trip to the mine can cost a whole health bar.
  async function load() {
    const cutter = async () => {
      await sleep(4600)
      await pack(blue, 'axe', 9.03, -81.53, 0)
    }
    await Promise.all([pack(gold, 'sled', 12, -81.41, Math.PI), cutter()])
    await haul(d, gold, blue, log)
    log.haul.atChest = reportClock(blue.s)
    await rest(gold)
  }
  async function mine() {
    await sleep(9700)
    await make(violet, 'pickaxe')
    await harvest(violet, 'ore', 4, log, true)
  }
  await Promise.all([load(), mine()])
}

async function shift(d, log) {
  const [red, blue, green, gold, violet, teal] = d.crew
  const jobs = demand(red.s.orders)
  assert.equal(
    Object.values(jobs).reduce((a, b) => a + b),
    orderGoal(log.day, 6, false, false),
  )
  const fruit = () => harvest(green, 'berry', jobs.train + 4 - red.s.stock.berry, log)
  if (log.day === 1) {
    assert.equal(jobs.car, 6)
    jobs.car++ // one extra pays for both Ribbon and Walk faster
    await Promise.all([
      mill(d, red, jobs, log),
      harvest(blue, 'wood', 14, log),
      harvest(green, 'stick', 12, log),
      harvest(gold, 'stone', 6, log),
      harvest(violet, 'berry', 4, log).then(() => pickCones(d, violet, teal, log)),
    ])
  } else if (log.day === 2) {
    assert(!red.s.owned.includes('axe'))
    assert.equal(jobs.bird, 8)
    await Promise.all([
      mill(d, violet, jobs, log),
      harvest(blue, 'wood', 8, log),
      harvest(green, 'stick', 16, log),
      harvest(gold, 'berry', 8, log),
      pickCones(d, red, teal, log),
    ])
    assert.equal(blue.s.stock.wood, 8)
  } else if (log.day === 3) {
    await timber(d, log)
    assert.equal(blue.s.stock.wood, 21)
    // Without either advanced design the 19, 23 and 24 basic orders
    // take two cutters. Split groves so they never claim the same tree.
    await make(red, 'axe')
    await Promise.all([
      mill(d, teal, jobs, log),
      logging(blue, log, { wood0: 16, wood1: 16, wood2: 8 }),
      logging(red, log, { wood9: 16 }),
      fruit(),
    ])
  } else if (log.day === 4) {
    await defense(d, gold, 'trap', 2.15, 6.34, 0)
    await defense(d, teal, 'barricade', -3.66, 6.211, 0)
    await Promise.all([
      mill(d, gold, jobs, log),
      logging(blue, log, { wood2: 8, wood3: 16, wood4: 8 }),
      logging(red, log, { wood5: 16 }),
      fruit(),
    ])
  } else {
    // Leave exactly one real order unpaid. Fight only with the automatic
    // defenses to check that a long wait doesn't count as victory.
    const last = jobs.car ? 'car' : 'train'
    log.unpaid = last
    jobs[last]--
    assert.equal(red.s.defenses.length, 2)
    await defense(d, green, 'turret', -0.22, 10.14, -0.43)
    const logs = 2 * (jobs.car + jobs.train) - red.s.stock.wood
    await Promise.all([mill(d, red, jobs, log), harvest(blue, 'wood', logs, log, true), fruit()])
    assert.equal(red.s.defenses.length, 3)
  }
  await sleep(380)
  compare(d)
  const debt = red.s.orders.filter((o) => o.qty > o.done)
  assert.equal(debt.length, Number(log.day === 5))
  if (debt.length) {
    assert.equal(debt[0].kind, log.unpaid)
    assert.equal(debt[0].qty - debt[0].done, 1)
  }
  log.stock = red.s.stock
  log.finished = reportClock(red.s)
  log.defenses = red.s.defenses
  await shot(red, 'ready-' + log.day)
  console.log('Finished', log.day, log.finished, log.stock)
}

async function vote(d, log, plan) {
  const [red] = d.crew,
    last = d.crew.at(-1)
  const began = red.s.started
  await phase(d.crew, 'snowflake', 23000)
  await sleep(1500)
  compare(d)
  log.purchases = []
  for (const [i, id] of plan.entries()) {
    const buyer = d.crew[(log.day - 1 + i) % d.crew.length]
    await buy(buyer, id)
    await agree(d.crew, (a) => a.s.chosen[id] === buyer.p.name)
    log.purchases.push({ design: id, price: price(red.s, id), by: buyer.p.name })
  }
  const vote = async (a) => {
    await a.page.click('[data-ready]')
    if (log.day === 1 && !plan.includes('axe')) {
      await a.page.waitForSelector('#axe-warning:visible')
      if (a === red) await shot(a, 'skip-axe')
      await a.page.click('[data-skip]')
    }
  }
  await Promise.all(d.crew.slice(0, -1).map(vote))
  await agree(
    d.crew,
    (a) => Object.values(a.s.players).filter((p) => p.ready).length === d.crew.length - 1,
  )
  await shot(last, 'cabin-' + log.day)
  console.log('Vote', log.day, log.purchases)
  await sleep(Math.max(1, began + Number(process.env.NIGHT_MS || 0) - red.s.now))
  compare(d)
  await vote(last)
  await phase(d.crew, 'working')
  log.nightSeconds = (red.s.started - began) / 1000
  for (const id of plan) assert(red.s.owned.includes(id))
}

async function watch(d, report) {
  const [red, blue] = d.crew
  await phase(d.crew, 'siege', 12000)
  compare(d)
  const observations = (report.siege = [])
  let next = 0
  const boss = () => red.s.enemies.find((e) => e.kind === 'santa')
  report.result = {
    score: red.s.score,
    delivered: red.s.delivered,
    initial: boss().hp,
    retreat: red.s.retreat,
  }
  while (red.s.phase === 'siege') {
    assert(seconds(red.s) < 240, 'defenses alone held four minutes')
    const time = reportClock(red.s)
    if (time >= next) {
      const step = {
        time,
        boss: boss().hp,
        hp: d.crew.map((q) => q.p.hp),
        defenses: red.s.defenses.map((q) => [q.kind, q.hp, q.fireAt]),
      }
      observations.push(step)
      if (!next || next === 15 || next === 30) await shots([red, blue], 'siege-' + next)
      console.log(step)
      next += 5
    }
    await sleep(162)
  }
  await phase(d.crew, 'defeat')
  compare(d)
  assert(d.crew.every((q) => q.p.hp === 0))
  report.result.phase = red.s.phase
  await Promise.all(
    d.crew.map((a) => a.page.waitForSelector('#outcome:visible', { timeout: 9500 })),
  )
  await sleep(785)
  await shots(d.crew, 'final-score')
  await replay(d, report)
  await retained(d.crew, report, 'replay')
}

export async function runCrew(d, report, { size, strategy, work, plan, missed, finale = 'siege' }) {
  const [red] = await d.pair()
  for (let i = 2; i < size; i++) await d.open(red.page.url(), i)
  const crew = d.crew
  report.view = await gpu(red)
  await agree(crew, (a) => Object.keys(a.s.players).length === size)
  await shot(red, size === 6 ? 'six-seats' : 'four-seats')
  await ready(crew)
  report.strategy = strategy
  report.days = []
  const start = Date.now() - (red.s.now - red.s.started)
  for (let day = 1; day <= 5; day++) {
    await sleep(870)
    compare(d)
    const s = red.s
    assert.equal(s.day, day)
    assert.equal(s.deadline - s.started, tune.duration)
    const log = {
      day,
      opening: s.orders,
      weather: s.weather,
      openStock: s.stock,
      score: s.score,
      bank: s.bank,
      owned: s.owned,
      parcels: [],
      loads: [],
    }
    watchRidge(d, log)
    console.log(day, 'opening', log.opening, log.openStock, s.weather)
    report.days.push(log)
    await shots(crew.slice(0, day === 1 ? size : 2), 'morning-' + day)
    await retained(crew, report, 'dawn')
    await work(d, log)
    if (red.s.deadline - red.s.now > 4500) {
      await sleep(Math.max(1, s.deadline - red.s.now - 4550))
      await shot(red, 'bell-' + day)
    }
    await phase(crew, 'tally', 10400)
    compare(d)
    log.duration = red.s.started - s.started
    assert(log.duration >= tune.duration)
    log.tally = red.s.tally
    assert.equal(log.tally.missing.length, Number(missed(day)))
    await sleep(Math.max(1, red.s.started + 3800 - red.s.now))
    await shot(red, 'tally-' + day)
    if (day < 5) await vote(d, log, plan[day - 1])
    report.network = d.network()
    await save(report.mode, report)
  }
  await phase(crew, finale, 13000)
  compare(d)
  return start
}

export async function party(d, report) {
  const start = await runCrew(d, report, {
    size: 6,
    strategy: 'Six connected browsers, skip Axe, sled haul and unattended defenses',
    work: (d, log) => Promise.all([shift(d, log), stress(d.crew, log, 22000)]),
    missed: (day) => day === 5,
    plan: [
      ['ribbon', 'walk'],
      ['axe', 'sled', 'pickaxe', 'barricade', 'trap', 'saw'],
      ['swiftMill', 'scissors'],
      ['turret', 'bow'],
    ],
  })
  await Promise.all([watch(d, report), stress(d.crew, report, 3300)])
  report.elapsedSeconds = (Date.now() - start) / 1000
  console.log(report.result, report.elapsedSeconds)
}
