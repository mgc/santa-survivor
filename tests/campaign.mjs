// Normal-clock run. Playwright only, with no test room or access to the
// worker's clock, seed, inventory, mutable world or future orders.
import {
  agree,
  action,
  assert,
  bearing,
  dist,
  face,
  freeMouse,
  key,
  keys,
  look,
  menu,
  paper,
  phase,
  save,
  shot,
  shots,
  sleep,
  take,
  target,
  tune,
  until,
  deliver,
} from './driver.mjs'
import {
  arrive,
  buy,
  collect,
  equip,
  gather,
  pickCones,
  make,
  stow,
  store,
  walkTo,
  seconds,
} from './journey.mjs'
import { designs, buyBlock } from '../src/game/designs.ts'
import { demand } from '../src/game/orders.ts'
import { ingredients, emptyStock } from '../src/game/items.ts'
import { recipes, crafts } from '../src/game/recipes.ts'
import { east, fen, inSquare, mill, patches } from '../src/game/yard.ts'
import { replay } from './driver.mjs'
import { shotTargets, weaponStats } from '../src/game/damage.ts'
import { dodgeDelay, guardDelay, guarding, mittenDelay } from '../src/game/duel.ts'
import { slapTarget } from '../src/game/slap.ts'
import { danger, dodge, steer } from './skirmish.mjs'

const round = (t) => Math.round(t * 1000) / 1000
const asClock = (s) => round(seconds(s))
const beforeBell = (s) => s.deadline - s.now
// Capture the actual roll shared by this crew, including mornings when
// the flock was present but no one went close enough to disturb it.
export function watchRidge({ crew }, log) {
  const first = crew[0]
  const birds = first.s.crows
  const eligible = log.day >= 2 && log.day <= 4
  assert(birds.length === 0 || (eligible && birds.length === 3))
  for (const a of crew) assert.deepEqual(a.s.crows, birds)
  const ridge = (log.ridge = { perched: birds.length, calls: 0, dives: 0, hits: [] })
  if (!birds.length) return
  const { round, started } = first.s
  let latest = 0
  first.observe = (s) => {
    if (s.round !== round) {
      first.observe = undefined
      return
    }
    for (const f of s.flashes) {
      if (f.id <= latest) continue
      latest = f.id
      if (f.kind === 'caw') {
        ridge.calls++
        if (s.crows[f.crowId]?.mode === 'dive') ridge.dives++
      }
      if (f.kind === 'crowHit')
        ridge.hits.push({
          elf: s.players[f.victimId].name,
          crow: f.crowId,
          seconds: (f.at - started) / 1000,
        })
    }
  }
}
export function compare(d) {
  const { s } = d.crew[0]
  for (const a of d.crew.slice(1)) {
    for (const name of [
      'phase',
      'day',
      'round',
      'started',
      'deadline',
      'weather',
      'difficulty',
      'score',
      'delivered',
      'orders',
      'owned',
      'chosen',
      'bank',
      'tally',
    ]) {
      assert.deepEqual(a.s[name], s[name], name + ' mismatch')
    }
  }
}
async function waitDay(a, test, end = tune.duration + 5000) {
  const limit = Date.now() + end
  while (!test()) {
    if (Date.now() >= limit || a.s.phase !== 'working')
      throw Error('day changed unexpectedly · ' + a.s.phase)
    await sleep(124)
  }
}
async function ensureTool(a, tool, log) {
  if (a.p.pack.some((item) => item?.kind === tool)) return
  for (const [item, amount] of Object.entries(crafts[tool]))
    await gather(a, item, amount - a.s.stock[item], log)
  await make(a, tool)
  await shot(a, 'made-' + tool)
  await stow(a)
}
export async function orders(a, jobs) {
  await arrive(a, 'mill')
  // Leave expensive jobs waiting in front so ready lines must pass them.
  for (const k of ['console', 'robot', 'train', 'car', 'bird']) {
    if (jobs[k]) await menu(a, 'queue', k, jobs[k])
  }
}
async function dropOff(d, day) {
  const [red] = d.crew
  const { id } = red.p.hand
  await arrive(red, 'tree')
  const elapsed = await deliver(red)
  await agree(d.crew, (q) => q.s.parked.some((t) => t.id === id), 3500, 'staging mismatch')
  const parcel = red.s.parked.find((t) => t.id === id)
  day.parcels.push({ ...parcel, seconds: elapsed })
  console.log('day', day.day, '· parcel', parcel, 'at', elapsed)
  return parcel
}

async function retrieve(d, day, parcel) {
  const [red] = d.crew
  assert.equal(day.openStock.wisp, 1)
  assert.deepEqual(red.s.shelf, [parcel])
  await arrive(red, 'chest')
  await menu(red, 'take', parcel.id)
  await agree(d.crew, (a) => a.s.players[red.p.id].hand?.id === parcel.id && !a.s.shelf.length)
  assert.deepEqual(red.p.hand, parcel)
  await shot(red, 'retrieved-robot')
  const staged = await dropOff(d, day)
  // A matching new line takes priority, even with yesterday's tag.
  assert.deepEqual(staged, { ...parcel, forDay: 5 })
  await shot(red, 'today-first')
}

async function assembly(d, n, day) {
  const [red] = d.crew
  for (let j = 0; j < n; j++) {
    await arrive(red, 'mill')
    await guardChute(red, day)
    const id = await take(red)
    const kind = red.p.hand.kind
    await arrive(red, 'wrap')
    await paper(red, red.s.owned.includes('ribbon') ? 'ribbon' : 'basic')
    if (!j || kind === 'console') await shot(red, 'present-' + day.day + '-' + kind)
    // In the two debt runs Red sets one finished, wrapped robot aside.
    // Only the physical delivery earns credit, even on the final day.
    if (day.reserve && kind === 'robot' && !day.stored) {
      const parcel = red.p.hand
      await store(red)
      await agree(d.crew, (q) => q.s.shelf.some((t) => t.id === id))
      day.stored = parcel
      await shot(red, 'on-shelf')
      console.log('Shelved', parcel, 'at', asClock(red.s))
      continue
    }
    await dropOff(d, day)
  }
}

// A wolf may chase the courier straight through the east gate, then
// switch to the stationary elf at the mill. Look behind before swinging.
const closest = (a) =>
  a.s.enemies.filter((e) => e.hp).sort((x, y) => dist(a.p, x) - dist(a.p, y))[0]
const fallen = (a) =>
  Object.values(a.s.players).find((q) => q.id !== a.p.id && q.connected && !q.hp)

// The Hard pair meets both waves on open snow. Fight with paired mittens,
// turning to parry a bite with the axe or backing out of the red mark.
async function defendYard(a, record) {
  const { p, s } = a
  const friend = Object.values(s.players).find((q) => q.id !== p.id && q.connected)
  if (!friend) return
  if (!p.hp) return steer(a, friend, bearing(p, friend))
  const threat = danger(s, p)
  const wolf = s.enemies
    .filter((e) => e.hp && inSquare(e))
    .sort((x, y) => dist(p, x) - dist(p, y))[0]
  const rally = { x: 6 + a.i, z: 0.4 + a.i }
  const help = !friend.hp && !wolf && target(p, s)?.kind === 'revive'
  const focus = threat ?? wolf ?? (!friend.hp ? friend : rally)
  const block = p.hand?.kind === 'axe' && s.now - p.guardAt >= guardDelay
  record.evasions ??= 0
  const goal = threat && !block ? dodge(a, threat, threat, record, 1.65) : focus
  const stop = threat && !block ? 0.2 : focus === rally ? 0.5 : 1.48
  const yaw = await steer(a, goal, bearing(p, focus), stop, help)
  if (help || p.impactAt || guarding(p, s.now)) return
  if (threat) {
    if (threat.attackAt - s.now < 164) {
      if (block) await a.page.mouse.click(640, 360, { button: 'right' })
      else if (s.now - p.dodgeAt >= dodgeDelay) await key(a, 'Shift')
    }
  } else if (wolf && s.now - p.swingAt >= mittenDelay && slapTarget({ ...p, yaw }, s)?.kind) {
    await key(a, 'f')
    record.defended = (record.defended ?? 0) + 1
  }
}

async function protect(a, record) {
  if (!a.p.hp) return
  const friend = fallen(a)
  if (friend) {
    await walkTo(a, friend, 1.38)
    await action(a, 'revive')
    await until(() => a.s.players[friend.id].hp > 0, 2000, 'revive ' + friend.name)
    const up = a.s.players[friend.id]
    assert.equal(up.hp, 50)
    record.rescues ??= []
    record.rescues.push({ by: a.p.name, elf: up.name, hp: up.hp, at: asClock(a.s) })
    record.revives = record.rescues.length
    await shot(a, 'rescue-' + a.s.day)
    return
  }
  const enemy = closest(a)
  if (!enemy) return
  const axe = a.p.hand?.kind === 'axe'
  if (dist(a.p, enemy) > (axe ? 2.4 : 2.25)) return
  if (axe ? a.s.now - a.p.fireAt < weaponStats.axe.cooldown : a.s.now - a.p.swingAt < mittenDelay)
    return
  await face(a, enemy)
  if (axe) {
    if (shotTargets(a.s, a.p, 'axe')[0]?.id !== enemy.id) return
    await key(a, 'c')
  } else {
    if (slapTarget(a.p, a.s)?.id !== enemy.id) return
    await key(a, 'f')
  }
  record.defended = (record.defended || 0) + 1
  if (record.defended === 1) await shot(a, 'defend-' + a.s.day + '-' + a.p.name)
}
export async function guardChute(a, day) {
  // Do not reach for a console when under attack, or leave a buddy down.
  const stop = Date.now() + beforeBell(a.s) + 2000
  while (a.s.phase === 'working') {
    const e = closest(a)
    // The tree sits beside the east gate. Clear the first rush before
    // carrying the next parcel across the square with both hands full.
    const watch = a.s.difficulty === 'hard' && beforeBell(a.s) <= tune.duskStart + 10_000
    const raid = watch && (!a.s.dusk || a.s.enemies.some((q) => q.raider && q.hp))
    if (!raid && a.p.hp && !fallen(a) && a.s.mill.output.length && (!e || dist(a.p, e) > 4.5)) break
    assert(Date.now() < stop, 'waiting for chute')
    if (watch) {
      if (a.p.hp && !a.p.hand && a.p.pack.some((v) => v?.kind === 'axe')) await equip(a, 'axe')
      await defendYard(a, day)
      await sleep(30)
      continue
    }
    if (a.s.dusk) await protect(a, day)
    await sleep(123)
  }
  await keys(a)
  assert.equal(a.s.phase, 'working')
  if (dist(a.p, mill) <= tune.reach.mill) await face(a, mill)
  if (target(a.p, a.s)?.kind !== 'mill') await arrive(a, 'mill')
}
export async function trip(a, n, record) {
  const start = a.s.now
  record.departure = asClock(a.s)
  await walkTo(a, { x: 12, z: 1.36 })
  await walkTo(a, east)
  await walkTo(a, fen)
  record.arrival = asClock(a.s)
  await waitDay(a, () => a.s.dusk)
  for (let j = 0; j < n; j++) {
    const choices = patches.filter((q) => q.item === 'wisp' && a.s.patches[q.id])
    choices.sort((p, q) => dist(a.p, p) - dist(a.p, q))
    const q = choices[0]
    if (j === 0) {
      await face(a, q)
      await shot(a, 'fen-' + a.s.day)
    }
    await collect(a, q)
  }
  assert.equal(a.p.hand.items.length, n)
  record.gathered = asClock(a.s)
  await shot(a, 'wisps-' + a.s.day)
  record.wildlife = a.s.enemies.map((e) => ({ kind: e.kind, distance: round(dist(e, a.p)) }))
  await walkTo(a, east)
  await walkTo(a, { x: 9.7, z: 1.5 })
  await store(a)
  record.atChest = asClock(a.s)
  record.trip = (a.s.now - start) / 1000
  console.log('Wisp Fen, returning', n, 'in', record.trip, 's')
  // The wolf can outrun the base runner and down the maker at the
  // chute in two or three bites. Unload first, then bring the axe across the
  // deck. A second pair of mittens can also interrupt the wolf.
  const end = Date.now() + 15000
  const axe = a.p.pack.find((q) => q?.kind === 'axe')
  if (axe && a.p.hp) await equip(a, 'axe')
  while (Date.now() < end && a.s.phase === 'working') {
    if (a.s.difficulty === 'hard') {
      await defendYard(a, record)
      await sleep(30)
      continue
    }
    const e = closest(a)
    if (a.p.hp && !fallen(a) && e && dist(a.p, e) > 2.2 && dist(a.p, e) < 14 && dist(e, mill) < 5) {
      await walkTo(a, { x: mill.x - 0.8, z: mill.z + 2 }, 1.15, false)
    }
    await protect(a, record)
    // A second wolf can down the rescuer as well. Once both elves
    // are back up, recover the same axe before it blocks the chute.
    const lost = axe && !a.p.hand && a.s.dropped.find((q) => q.item.id === axe.id)
    const threat = closest(a)
    if (lost && a.p.hp && !fallen(a) && (!threat || dist(a.p, threat) > 4.5)) {
      await walkTo(a, lost, 1.38)
      await face(a, lost)
      if (target(a.p, a.s)?.drop?.item.id === axe.id) {
        await action(a, 'drop')
        await until(() => a.p.hand?.id === axe.id, 1800, 'lost axe')
        record.recoveredAxe = axe.id
        await shot(a, 'recovered-axe-' + a.s.day)
      }
    }
    await sleep(110)
  }
  await keys(a)
  if (axe && a.p.hp && a.p.hand?.id === axe.id && a.s.phase === 'working') await stow(a)
}
async function openingHaul(a, jobs, log) {
  await gather(a, 'wood', 2 * jobs.car, log)
  // Bring back sticks for the bird as well as the axe and pickaxe.
  await gather(a, 'stick', 3 + 2 * jobs.bird, log)
  await gather(a, 'stone', 3, log)
}
function suppliesFor(jobs, stock) {
  const needs = emptyStock()
  for (const [k, n] of Object.entries(jobs))
    for (const [item, amount] of Object.entries(recipes[k].inputs)) {
      needs[item] += n * amount
    }
  // Subtract existing stock after tool crafts and before starting the queue.
  for (const item of Object.keys(ingredients)) {
    needs[item] = Math.max(0, needs[item] - stock[item])
  }
  return needs
}
async function supply(a, needs, day, byMaker) {
  for (const item of ['wood', 'berry', 'stick', 'cone', 'ore']) {
    if (!byMaker.includes(item)) await gather(a, item, needs[item], day.loads, true)
  }
  day.stockTime = asClock(a.s)
  console.log('raw inputs, day', day.day, needs, day.stockTime)
  if (needs.wisp) {
    // Leave on the approach cue. The fen starts glowing at dusk.
    await waitDay(a, () => beforeBell(a.s) <= tune.duskStart + 26000)
    const quantity = needs.wisp + Number(!!day.saveWisp)
    assert(quantity <= tune.capacity)
    const record = (day.wisps = { quantity, needed: needs.wisp })
    await trip(a, quantity, record)
  }
}
export async function work(d, day, recovery) {
  const [red, blue] = d.crew
  const hard = red.s.difficulty === 'hard'
  if (hard) {
    for (const a of d.crew) if (a.p.hand?.kind === 'axe') await stow(a)
  }
  // The alternative strategy repays the whole empty first day. On the fifth
  // date, fill only today's lines, leaving yesterday's robot in the chest.
  const jobs = demand(red.s.orders.filter((o) => !recovery || day.day !== 5 || o.day === 5))
  if (day.reserve) assert(jobs.robot > 0)
  const n = Object.values(jobs).reduce((x, y) => x + y)
  if (day.day === 1 && recovery) {
    await shot(red, 'untouched-yard')
    return
  }
  if (day.day === 1) {
    // The opening queued three cars and delivered one. The train uses
    // the last two starter logs and a berry from the opening haul.
    await pickCones(d, red, blue, day, jobs.bird)
    await Promise.all([
      openingHaul(blue, jobs, day.loads),
      (async () => {
        await orders(red, { ...jobs, car: jobs.car - 2 })
        await assembly(d, n, day)
      })(),
    ])
  } else {
    for (const tool of ['axe', 'pickaxe'])
      if (blue.s.owned.includes(tool))
        await ensureTool(hard && tool === 'pickaxe' ? red : blue, tool, day.loads)
    if (day.day === 3) assert(jobs.bird > 0)
    while (jobs.bird > blue.s.stock.cone) {
      await pickCones(d, red, blue, day, Math.min(tune.capacity, jobs.bird - blue.s.stock.cone))
    }
    day.millStock = blue.s.stock
    const needs = suppliesFor(jobs, day.millStock)
    // On Hard both elves gather while the first loads run. Red can have
    // the ordinary parcels delivered before Blue leaves for Wisp Fen.
    const byMaker = hard ? ['berry', 'stick', 'ore'] : []
    await Promise.all([
      supply(blue, needs, day, byMaker),
      (async () => {
        await orders(red, jobs)
        for (const item of byMaker) await gather(red, item, needs[item], day.loads, true)
        await assembly(d, n, day)
      })(),
    ])
  }
  await sleep(208)
  compare(d)
  const outstanding = red.s.orders.filter((o) => o.done !== o.qty)
  if (day.reserve || (recovery && day.day === 5)) {
    assert.equal(outstanding.length, 1)
    const [line] = outstanding
    assert.equal(line.kind, 'robot')
    assert.equal(line.day, 4)
    assert.equal(line.qty - line.done, 1)
    assert(red.s.shelf.some((t) => t.kind === 'robot' && t.wrap === 'ribbon'))
  } else assert.equal(outstanding.length, 0)
  day.filled = asClock(red.s)
  console.log('last delivery day', day.day, 'at', day.filled)
  await shot(red, (outstanding.length && day.day === 5 ? 'owing-' : 'lit-') + day.day)
}

async function visitRidge(d, day) {
  // Spend part of a real shift's spare time in the northern clearing.
  // Blue stays in the yard. The approach is identical on a quiet day.
  const [red, blue] = d.crew
  const ridge = day.ridge
  ridge.departed = asClock(red.s)
  await walkTo(red, { x: 12, z: -71.5 })
  await walkTo(red, { x: 10.9, z: -74.2 }, 0.25, false)
  await look(red, 0.36, -94)
  await shot(red, 'roost-' + day.day)
  await walkTo(red, { x: 12, z: -77.6 }, 0.31, false)
  ridge.arrived = asClock(red.s)
  if (ridge.perched) {
    await agree(d.crew, (a) => a.s.blood.length > 0, 6500, 'hit in the clearing')
    assert.equal(red.p.hp, 85)
    assert.deepEqual(red.s.blood, blue.s.blood)
    assert.equal(red.s.blood.at(-1)[6], 15)
    await sleep(232)
  } else {
    await sleep(3500)
    assert.deepEqual(red.s.crows, [])
    assert.equal(red.p.hp, 100)
  }
  await shot(red, 'clearing-' + day.day)
  await walkTo(red, { x: 12, z: -68.5 }, 0.41, false)
  await look(red, Math.PI, 94)
  await walkTo(red, { x: 1.4, z: 10.65 })
  assert(red.s.crows.every((q) => q.mode === 'perch'))
  ridge.returned = asClock(red.s)
  console.log('Timber Run', day.day, JSON.stringify(ridge))
}

export async function finishShift(d, day) {
  const [red] = d.crew
  if (red.s.difficulty === 'hard') {
    if (day.day === 1) await ensureTool(red, 'axe', day.loads)
    await Promise.all(
      d.crew.map(async (a) => {
        await freeMouse(a)
        if (a.p.hp && !a.p.hand && a.p.pack.some((v) => v?.kind === 'axe')) await equip(a, 'axe')
        await walkTo(a, { x: 6 + a.i, z: 0.4 + a.i })
      }),
    )
    const untilClear = Date.now() + beforeBell(red.s) + 90_000
    while (red.s.phase === 'working' || red.s.phase === 'clearing') {
      assert(Date.now() < untilClear, 'no end to the gate fight')
      if (red.s.dusk) await Promise.all(d.crew.map((a) => defendYard(a, day)))
      await sleep(red.s.dusk ? 30 : 250)
    }
    await Promise.all(d.crew.map((a) => keys(a)))
    day.health = d.crew.map((a) => a.p.hp)
    return
  }
  await walkTo(red, { x: 1.4, z: 10.65 })
  await look(red, 0)
  // A wolf can follow the runner through the east gate and catch an
  // idle crew. Keep watch until the real bell; an all-down closes early.
  let evening = false
  day.defended ??= 0
  const untilBell = Date.now() + beforeBell(red.s) + 8000
  while (red.s.phase === 'working' && beforeBell(red.s) > 4900) {
    assert(Date.now() < untilBell, 'no final countdown')
    if (!evening && beforeBell(red.s) < tune.duskStart - 5500) {
      evening = true
      await shot(red, 'evening-' + day.day)
    }
    if (red.s.dusk) {
      await Promise.all(d.crew.map((a) => protect(a, day)))
    }
    await sleep(red.s.dusk ? 132 : 452)
  }
  day.health = d.crew.map((a) => a.p.hp)
  day.early = red.s.phase !== 'working'
  if (!day.early) await shot(red, 'last-' + day.day)
}

async function decide(d, day, recovery) {
  const [red, blue] = d.crew
  await phase(d.crew, 'snowflake', 23500)
  await sleep(1720)
  compare(d)
  assert.equal(red.s.day, day.day)
  await shot(red, 'night-' + day.day)
  const revealStarted = red.s.started - tune.tally
  if (day.day === 1) {
    const selection = recovery ? 'cane' : 'walk'
    await buy(red, selection)
    await blue.page.click('[data-ready]')
    await agree(d.crew, (a) => a.s.players[blue.p.id].ready)
    await buy(red, selection, true)
    await agree(d.crew, (a) => a.s.players[blue.p.id].ready && !a.s.chosen[selection])
    await blue.page.click('[data-ready]')
    await agree(d.crew, (a) => !a.s.players[blue.p.id].ready)
  }
  if (day.day === 2 && recovery) {
    // A tab refresh while voting must restore the same seat and the same
    // workshop, including the axe. An absent voter must not keep a ballot.
    const session = blue.p.id
    const score = red.s.score
    const stamp = blue.s.now
    await blue.page.click('[data-ready]')
    await agree(d.crew, (q) => q.s.players[session].ready)
    await blue.page.reload()
    await blue.page.waitForSelector('[data-ready]:visible', { timeout: 16000 })
    await agree(
      d.crew,
      (q) => q.s.now > stamp && q.s.players[session]?.connected && !q.s.players[session]?.ready,
    )
    assert.equal(blue.p.id, session)
    assert.equal(blue.s.score, score)
    assert(blue.p.pack.some((item) => item?.kind === 'axe'))
    await shot(blue, 'voting-again')
    day.rejoined = true
  }
  const preferences = recovery
    ? [[], ['pickaxe', 'mechanical'], ['ribbon'], []][day.day - 1]
    : [
        ['walk', 'sled'],
        ['ribbon'],
        ['pickaxe', 'mechanical', 'electronic', 'bag'],
        ['swiftMill', 'shoes', 'bigChute', 'saw'],
      ][day.day - 1]
  day.purchases = []
  if (day.day === 3 && red.s.difficulty === 'hard') preferences.push('shoes')
  for (const id of preferences) {
    if (buyBlock(red.s, id)) continue
    const actor = day.purchases.length % 2 ? blue : red
    await buy(actor, id)
    await agree(d.crew, (a) => a.s.chosen[id] === actor.p.name)
    day.purchases.push({ design: id, price: designs[id].price, by: actor.p.name })
  }
  await shot(blue, 'plan-' + day.day)
  // Leave at least two people planning until the optional soak is over.
  const planTime = Number(process.env.NIGHT_MS || 0)
  if (planTime > 0) await sleep(Math.max(1, revealStarted + planTime - red.s.now))
  await red.page.click('[data-ready]')
  await agree(d.crew, (a) => a.s.players[red.p.id].ready)
  await blue.page.click('[data-ready]')
  await phase(d.crew, 'working')
  await settleCrew(d)
  day.nightSeconds = round((red.s.started - revealStarted) / 1000)
  for (const { design } of day.purchases) assert(red.s.owned.includes(design))
  console.log('day', red.s.day, 'bank', red.s.bank, 'learned', day.purchases)
}
async function settleCrew(d) {
  await sleep(1110)
  compare(d)
  assert(d.crew.every((p) => p.p.hp === 100))
}
export async function campaign(d, report) {
  const [red] = d.crew
  const recovery = report.mode === 'recovery'
  const catchup = report.mode === 'catchup'
  if (catchup)
    report.strategy =
      'Real clock. Keep a ribbon robot and spare wisp overnight, take the parcel back out and repay the debt on Christmas Eve.'
  if (recovery)
    report.strategy =
      'Real clock, no opening harvest. Repay the opening order, reload during voting, deliberately shelve one robot through Christmas Eve and fight unarmed.'
  const begin = Date.now() - (red.s.now - red.s.started)
  report.days = []
  const sessions = await Promise.all(d.crew.map((a) => a.ctx.newCDPSession(a.page)))
  const sample = async (label) => {
    const heaps = await Promise.all(
      sessions.map(async (session) => {
        const { usedSize, totalSize } = await session.send('Runtime.getHeapUsage')
        return { usedSize, totalSize }
      }),
    )
    ;(report.samples ??= []).push({
      label,
      elapsed: round((Date.now() - begin) / 1000),
      heaps,
      network: d.network(),
    })
  }
  await sample('opening')
  for (let day = 1; day <= 5; day++) {
    await phase(d.crew, 'working')
    await settleCrew(d)
    const s = red.s
    assert.equal(s.day, day)
    assert.equal(s.deadline - s.started, tune.duration)
    const current = {
      day,
      duration: s.deadline - s.started,
      weather: s.weather,
      opening: s.orders,
      openStock: s.stock,
      deliveriesAtStart: s.delivered,
      owned: s.owned,
      score: s.score,
      bank: s.bank,
      loads: [],
      parcels: [],
    }
    watchRidge(d, current)
    if (day === 1 && !recovery) {
      current.opening = report.initial.orders
      current.openStock = report.initial.stock
      current.parcels.push({ ...report.first.toy, seconds: report.first.seconds })
    }
    report.days.push(current)
    console.log('workday', day, s.orders, 'weather', s.weather)
    await shots(d.crew, 'morning-' + day)
    if (day === 4 && (recovery || catchup)) {
      current.reserve = true
      current.saveWisp = catchup
    }
    if (day === 5 && catchup) await retrieve(d, current, report.days[3].stored)
    await work(d, current, recovery)
    if (report.mode === 'campaign' && (day === 2 || day === 3) && current.filled < 168)
      await visitRidge(d, current)
    await finishShift(d, current)
    await phase(d.crew, 'tally', 9400)
    compare(d)
    current.tally = red.s.tally
    const missed = (recovery && (day === 1 || day >= 4)) || (catchup && day === 4)
    assert.equal(current.tally.missing.length, recovery && day === 1 ? 3 : Number(missed))
    if (recovery && day === 1) {
      assert.equal(current.tally.earned, 1)
      assert.equal(current.tally.made, 0)
      assert.equal(current.tally.today, 0)
      assert(Object.values(red.s.stock).every((q) => !q))
    }
    if (recovery && day === 2) assert.equal(current.tally.makeup, report.days[0].tally.target)
    if (catchup && day === 5) {
      assert.equal(current.tally.makeup, 1)
      const makeup = current.parcels.filter((t) => t.forDay === 4)
      assert.equal(makeup.length, 1)
      assert.equal(makeup[0].kind, 'robot')
      assert.notEqual(makeup[0].id, report.days[3].stored.id)
      assert(
        current.parcels.some(
          (t) => t.kind === 'console' && t.seconds * 1000 < tune.duration - tune.duskStart,
        ),
      )
    }
    if (recovery && day === 5) {
      assert.equal(current.tally.makeup, 0)
      assert.equal(current.tally.target, current.tally.today)
      assert.deepEqual(red.s.shelf, [report.days[3].stored])
    }
    current.finishedClock = red.s.started - s.started
    await sample('bell-' + day)
    console.log(
      'cutoff',
      current.finishedClock,
      'crew HP',
      current.health,
      'dusk swings',
      current.defended,
    )
    await sleep(Math.max(1, red.s.started + 3800 - red.s.now))
    const expected = [
      '4 days until Christmas Eve',
      '3 days until Christmas Eve',
      '2 days until Christmas Eve',
      '1 day until Christmas Eve',
      'Christmas Eve · 0 days remaining',
    ][day - 1]
    current.countdown = await Promise.all(
      d.crew.map(async (a) => {
        const header = a.page.locator('#tally header')
        assert(await header.isVisible())
        assert.equal(await header.locator('h1').textContent(), 'Day ' + day + ' complete')
        const label = await header.locator('.eyebrow').textContent()
        assert.equal(label, expected)
        return label
      }),
    )
    await shot(red, 'tally-' + day)
    if (day < 5) await decide(d, current, recovery)
    report.network = d.network()
    await save(report.mode, report)
  }
  if (recovery) {
    await phase(d.crew, 'siege', 15000)
    compare(d)
    assert(
      red.s.owned.every((k) => !['Weapons', 'Defenses', 'Mobility'].includes(designs[k].family)),
    )
    const { play } = await import('./skirmish.mjs')
    const record = (report.active = {
      initial: red.s.enemies.find((e) => e.kind === 'santa').hp,
      retreat: red.s.retreat,
      crew: d.crew.length,
      score: red.s.score,
      presses: 0,
      revives: 0,
      evasions: 0,
      damage: 0,
      hits: 0,
      details: [],
    })
    const total = red.s.delivered
    report.beforeSiege = round((Date.now() - begin) / 1000)
    await sample('siege')
    await play(d, report, record)
    report.result = { phase: record.outcome, score: record.score, delivered: total }
    report.elapsedSeconds = round(report.beforeSiege + record.seconds)
    await sample('replay')
    console.log(report.result, report.elapsedSeconds)
    return
  }
  await phase(d.crew, 'vacation', 15000)
  compare(d)
  report.elapsedSeconds = round((Date.now() - begin) / 1000)
  report.result = { phase: red.s.phase, score: red.s.score, delivered: red.s.delivered }
  await sleep(985)
  await shots(d.crew, 'holiday')
  await red.page.waitForSelector('#outcome:visible', { timeout: 7350 })
  await sleep(1270)
  await shot(red, 'final-score')
  await replay(d, report)
  await sample('replay')
  console.log(report.result, report.elapsedSeconds)
}
