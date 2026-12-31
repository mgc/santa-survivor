// Isolated scenarios in a test-only room serving the regular distribution.
// Fixture changes are confined to this process. No hooks in the built client.
import { drawTime } from '../src/game/bow.ts'
import { cabinOffset, workshopOffset } from '../src/game/outpost.ts'
import {
  replay,
  action,
  agree,
  assert,
  bearing,
  diff,
  dist,
  face,
  fit,
  go,
  gpu,
  key,
  keys,
  look,
  menu,
  paper,
  phase,
  ready,
  route,
  shot,
  shots,
  sleep,
  station,
  take,
  tune,
  until,
  use,
  deliver,
} from './driver.mjs'
import { chest, mill, bench, tree, wrap, patches, routes, spawn } from '../src/game/yard.ts'
import { recipes } from '../src/game/recipes.ts'
import { designIds } from '../src/game/designs.ts'
import { stage } from '../src/game/orders.ts'
import { free, clear } from '../src/game/movement.ts'
import { pathTo } from '../src/game/navigation.ts'

function upgrade(s) {
  s.owned = [...designIds]
  s.day = 5
  s.orders = [
    { day: 4, kind: 'robot', done: 2, qty: 3 },
    { day: 5, kind: 'robot', done: 2, qty: 4 },
    { day: 5, kind: 'console', done: 0, qty: 1 },
  ]
  s.delivered = 21
  s.made = 2
  s.score = 37
  s.bank = 3
  for (const group of ['wood', 'berry']) s.patches[group] = 0
}
async function settle(ms = 640) {
  await sleep(ms)
}
export async function preview(d, report, t) {
  const [red, blue] = d.crew
  t.pose(1, -4, 13)
  for (const [i, [x, z, yaw]] of [
    [0.9, 16.4, 0],
    [3.8, 14.8, -0.13],
    [5.3, 14.4, -0.193],
    [6.7, 15.1, -0.24],
    [-3.25, 14.99, 0.164],
  ].entries()) {
    t.pose(0, x, z, yaw)
    await look(red, yaw)
    await settle(710)
    await shot(red, 'wide' + i)
  }
  t.change((s, [p]) => {
    upgrade(s)
    p.hand = { kind: 'wand', id: ++s.serial }
    s.mill.output = [
      { id: ++s.serial, kind: 'robot' },
      { id: ++s.serial, kind: 'car' },
    ]
    s.mill.running = {
      kind: 'robot',
      id: ++s.serial,
      finish: s.now + 13400,
      duration: 15750,
      lastBoost: 0,
    }
    for (let i = 0; i < 6; i++)
      s.parked.push({
        id: ++s.serial,
        kind: i % 2 ? 'robot' : 'car',
        wrap: i % 2 ? 'fancy' : 'ribbon',
        forDay: 5,
      })
  })
  t.pose(0, 4.55, 14.59, -0.16)
  await look(red, -0.16)
  await settle()
  await shot(red, 'advanced')
  for (const [i, [x, z, yaw]] of [
    [7.3, -4.6, 0],
    [7.3, -5.44, 0],
    [6.12, -4.86, 0.608],
    [8.44, -4.96, -0.61],
    [7.32, -3.45, 0.01],
    [12.4, -5, 0],
  ].entries()) {
    t.pose(0, x + workshopOffset, z, yaw)
    await look(red, yaw)
    await settle(820)
    await shot(red, 'close' + i)
  }
}

export async function eve(d, t, paid = false) {
  const [a] = d.crew
  t.change((s, [p]) => {
    upgrade(s)
    s.weather = 'sun'
    s.stock.berry = 7
    s.shelf = [{ kind: 'saw', id: ++s.serial }]
    p.pack[0] = { kind: 'axe', id: ++s.serial }
    s.parked = []
    s.orders.forEach((o) => (o.done = paid ? o.qty : Math.max(0, o.qty - 1)))
    if (paid) s.parked = [{ id: ++s.serial, kind: 'console', wrap: 'ribbon', forDay: 5 }]
    s.made = 4
    s.defenses = [
      { x: 20, z: 0.11, kind: 'barricade', hp: 36, id: ++s.serial, yaw: 1.57, hitAt: 0, fireAt: 0 },
    ]
  })
  t.advance(t.s.deadline - t.s.now + 55)
  await phase(d.crew, 'tally')
  assert.equal(a.s.tally.day, 5)
  t.advance(tune.lastTally + 70)
  await phase(d.crew, paid ? 'vacation' : 'siege')
}

async function ending(d, report, t, name, prefix = '') {
  const [red, blue] = d.crew
  await eve(d, t, name === 'vacation')
  const ledger = { score: red.s.score, bank: red.s.bank, delivered: red.s.delivered }
  if (name !== 'vacation') {
    t.change((s, crew) => {
      if (name === 'freedom') s.enemies.find((e) => e.kind === 'santa').hp = s.retreat
      else for (const p of crew) p.hp = 0
    })
    t.advance(56)
  }
  await phase(d.crew, name)
  if (name === 'freedom') assert(red.s.enemies.some((e) => e.kind === 'santa' && e.hp > 0))
  if (name === 'defeat') assert(d.crew.every((a) => a.p.hp === 0))
  await settle(630)
  const frame = await shot(red, prefix + name)
  if (name === 'vacation') {
    // Look between the parasol and the islet. A short far plane once
    // clipped the entire sky while the crew and beach still rendered.
    const { default: sharp } = await import('sharp')
    const sky = await sharp(frame)
      .resize(100, 100, { fit: 'fill' })
      .extract({ left: 80, top: 11, width: 8, height: 6 })
      .removeAlpha()
      .raw()
      .toBuffer()
    assert(sky.filter((v, i) => i % 3 === 2 && v > 100).length > 24, 'Missing beach sky')
  }
  t.advance(1420)
  await settle(283)
  await shot(blue, prefix + name + '-motion')
  t.advance(name === 'defeat' ? 2960 : 1090)
  await settle(134)
  await shot(red, prefix + name + '-hold')
  t.advance(2270)
  // Socket receipt can precede a paint, particularly with six independent
  // GPU contexts. Check the visible card on every screen. A hidden h1 may
  // still refer to the previous game while this ending is playing.
  await Promise.all(d.crew.map((q) => q.page.waitForSelector('#outcome:visible')))
  await settle(900)
  await shot(red, prefix + name + '-score')
  for (const q of d.crew) {
    assert.deepEqual({ score: q.s.score, bank: q.s.bank, delivered: q.s.delivered }, ledger)
    assert.equal((await q.page.textContent('#closing-score h1:visible')).toLowerCase(), name)
  }
  ;(report.outcomes ??= []).push({ name, players: d.crew.length, ...ledger })
  await replay(d, report)
}
export async function cinema(d, report, t) {
  for (const name of ['vacation', 'freedom', 'defeat']) {
    console.log('shot · ' + name)
    await ending(d, report, t, name)
  }
}

import { walkTo, arrive, gather, stow, make, buy } from './journey.mjs'
import { guardChute, trip, work } from './campaign.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import {
  split,
  timber,
  holly,
  bridge,
  fen,
  east,
  west,
  arch,
  crane,
  pond,
  fork,
  lane,
} from '../src/game/yard.ts'

export async function landmarks(d, report, t) {
  await inviteOthers(d, 3)
  t.change((s) => {
    upgrade(s)
    s.weather = 'sun'
    const trunk = patches.find((p) => p.id === 'wood3')
    runner(s, trunk.x + 4, trunk.z - 2.9, Math.PI)
  })
  await (await import('./landmarks.mjs')).harvest(d, report, t)
}

export async function trails(d, report, t) {
  const [red, blue] = d.crew
  t.change((s, crew) => {
    upgrade(s)
    for (const p of crew) p.hand = { kind: p.i ? 'pickaxe' : 'axe', id: ++s.serial }
  })
  const path = [...routes.west, ...routes.ridge.slice(1), ...routes.east.slice(1)]
  async function loop(a, trail) {
    const begin = a.s.now
    let length = 0
    const views = []
    const vantage = async (name, yaw, dy = 0) => {
      await look(a, yaw, dy)
      await settle(347)
      views.push({ name, x: a.p.x, z: a.p.z, yaw: a.p.yaw })
      await shot(a, name)
    }
    for (let i = 0; i < trail.length; i++) {
      const q = trail[i]
      length += dist(a.p, q)
      await walkTo(a, q, 0.71)
      assert(dist(a.p, q) < 1.25, 'missed trail waypoint ' + JSON.stringify(q))
      if (q === west && a === red) await vantage('west', -1.36)
      if (q === holly && a === red) await vantage('orchard', 2.56)
      if (q.x === -31.5 && a === red) await vantage('bridge', -1.57, -18)
      if (q.x === -42.5 && a === blue) await vantage('holly', 1.57)
      if (q.x === -48 && q.z === -44 && a === red) await vantage('quarry', -1.42)
      if (q === split) await vantage(a === red ? 'split' : 'crown', a === red ? 0.99 : 1.358)
      if (q.x === -13 && q.z === -87 && a === blue) await vantage('ridge', -2.27)
      if (q === timber) await vantage(a === red ? 'timber' : 'run', a === red ? Math.PI : 2.621)
      if (q === fen) await vantage(a === red ? 'fen' : 'marsh', a === red ? 0 : -0.302)
      if (q === east && a === red) await vantage('east', -1.18)
      if (i % 11 === 0) console.log(a.p.name, i + 1, 'of', trail.length)
    }
    const record = {
      from: a === red ? 'west' : 'east',
      waypoints: trail.length,
      metres: Math.round(length),
      seconds: (a.s.now - begin) / 1000,
      views,
    }
    await walkTo(a, a === red ? { x: 12, z: 1.7 } : { x: -11, z: 1.01 })
    return record
  }
  report.circuits = await Promise.all([loop(red, path), loop(blue, [...path].reverse())])
  console.log(
    'both circuits returned',
    report.circuits.map((o) => o.seconds),
  )
  // Traverse both returns from their actual summit trailheads. Reset only
  // the approach to each peak, then use standard movement to reach the yard.
  t.pose(0, timber.x, timber.z, Math.PI)
  t.pose(1, split.x, split.z, Math.PI)
  await settle(470)
  const downhill = async (a, track) => {
    const begin = a.s.now
    for (const q of [...track.slice(1), ...routes.lane.slice(1)]) {
      await walkTo(a, q, 0.73)
      if (q.z === -72 && a === red) await shot(a, 'spruce-arch')
      if (q === fork || q === lane) {
        await look(a, Math.PI)
        await settle(214)
        await shot(a, (q === fork ? 'fork-' : 'return-') + a.i)
      }
    }
    return { from: a === red ? 'timber' : 'split', seconds: (a.s.now - begin) / 1000 }
  }
  report.downhill = await Promise.all([downhill(red, routes.timber), downhill(blue, routes.split)])
  assert(d.crew.every((a) => a.s.phase === 'working' && a.s.day === 5))
}

// Reproduce a failed storm trip. Isolate the attack as well as the
// starting stock so a perfect dodge cannot skip the revive check.
export async function rescue(d, report, t) {
  const [red, blue] = d.crew
  report.setup =
    'Two ordinary consoles on day four. Down Red at the first mill start, ensuring a wolf threatens the deck.'
  t.change((s, [, b]) => {
    s.owned.push('ribbon', 'axe', 'walk', 'pickaxe', 'mechanical', 'electronic', 'bag')
    s.day = 4
    s.weather = 'storm'
    s.orders = [{ day: 4, kind: 'console', done: 0, qty: 2 }]
    s.stock.ore = 4
    b.pack[0] = { kind: 'axe', id: ++s.serial }
    b.pack[1] = { kind: 'pickaxe', id: ++s.serial }
  })
  t.pose(0, 7.22, -4.51)
  t.pose(1, -1.66, -4.38)
  // Start at the Fen reminder so Blue can use daylight for the outbound
  // trip. Both mill cycles, rescue and handoffs still run on the room clock.
  t.advance(t.s.deadline - t.s.now - tune.duskStart - 28000)
  await agree(d.crew, (a) => a.s.day === 4)
  const stats = (report.shift = { day: 4, loads: [], parcels: [] })
  await Promise.all([
    work(d, stats, false),
    (async () => {
      await until(() => red.s.mill.running?.kind === 'console', 80000)
      assert.equal(red.s.mill.running.duration, recipes.console.duration)
      t.change((s, [p]) => {
        hurt(s, p, 100)
        // At first glow the Fen wolf often follows Blue home and is
        // already attacking Red. Only stage a threat if the deck is clear.
        if (!s.enemies.some((e) => e.kind === 'wolf' && e.hp && dist(e, p) < 14))
          spawnEnemy(s, 'wolf', { x: 6.4, z: -0.2 })
      })
      await agree(d.crew, (a) => !a.s.players[red.p.id].hp)
      await shot(blue, 'rescue-needed')
      await agree(d.crew, (a) => a.s.players[red.p.id].hp === 50, 12000)
    })(),
  ])
  // Red always needs a rescue. The wolf can knock either player down again.
  assert(stats.wisps.revives >= 1)
  assert(stats.wisps.rescues.every((e) => e.by === 'Blue' && e.elf === 'Red' && e.hp === 50))
  const axeId = blue.p.pack.find((t) => t?.kind === 'axe')?.id
  assert(axeId, 'Blue brought the axe home')
  if (stats.wisps.recoveredAxe) assert.equal(axeId, stats.wisps.recoveredAxe)
  stats.axe = axeId
  assert((stats.defended || 0) + (stats.wisps.defended || 0) >= 3)
  assert(d.crew.every((a) => a.p.hp > 0 && a.s.parked.length === 2))
  assert.equal(new Set(stats.parcels.map((t) => t.id)).size, 2)
  assert(stats.parcels.every((t) => t.kind === 'console' && t.bow && t.forDay === 4))
  console.log('rescued, last console at', stats.filled)
}

export async function advanced(d, report, t) {
  const [red, blue] = d.crew
  t.change((s, crew) => {
    upgrade(s)
    s.weather = 'storm'
    s.stock.ore = 2
    s.owned = s.owned.filter((id) => id !== 'swiftMill')
    s.orders = [{ day: 5, kind: 'console', qty: 1, done: 0 }]
  })
  await arrive(red, 'mill')
  await menu(red, 'queue', 'console')
  await agree(d.crew, (a) => a.s.mill.queue[0]?.kind === 'console' && !a.s.mill.running)
  await arrive(blue, 'chest')
  t.advance(t.s.deadline - t.s.now - tune.duskStart + 55)
  await agree(d.crew, (a) => a.s.dusk)
  const record = (report.dusk = { weather: 'storm', quantity: 1, stock: blue.s.stock.wisp })
  await shot(blue, 'storm-dusk')
  await Promise.all([
    trip(blue, 1, record),
    (async () => {
      await until(() => red.s.mill.running?.kind === 'console', 128000, 'ore or wisp missing')
      const job = red.s.mill.running
      assert.equal(job.duration, recipes.console.duration)
      await shot(red, 'storm-console')
      await guardChute(red, record)
      await take(red)
      assert(red.s.now >= job.finish)
      await arrive(red, 'wrap')
      await paper(red)
      await arrive(red, 'tree')
      const time = await deliver(red)
      record.delivered = time
      record.duskToTree = time - (tune.duration - tune.duskStart) / 1000
      assert(record.duskToTree < tune.duskStart / 1000)
      await shot(red, 'storm-delivery')
    })(),
  ])
  await agree(d.crew, (a) => a.s.parked.length === 1 && a.s.orders[0].done === 1)
  console.log(record)
}

async function emptyOpening(d, report, t) {
  const [red, blue] = d.crew
  // Bell without a single delivery or production. Let both clients
  // watch the reveal at 1x and use the guaranteed point.
  t.advance(t.s.deadline - t.s.now - 4210)
  await agree(d.crew, (q) => q.s.dusk)
  await shot(red, 'last-seconds')
  await phase(d.crew, 'tally', 7000)
  assert.equal(red.s.tally?.earned, 1)
  assert.equal(blue.s.tally?.made, 0)
  assert.equal(blue.s.orders[0].done, 0)
  await sleep(1040)
  await shot(red, 'opening-count')
  await sleep(Math.max(1, red.s.started + 3800 - red.s.now))
  await shot(red, 'empty-tally')
  await phase(d.crew, 'snowflake', 10000)
  await settle(2310)
  assert.equal(await red.page.locator('.night-head h1').textContent(), 'Dream Upgrades')
  await shot(red, 'snowflake')
  assert.equal(await red.page.getAttribute('[data-node="walk"]', 'aria-pressed'), 'true')
  await blue.page.locator('#planning [data-select="walk"] .i-walk').waitFor()
  await blue.page.click('[data-node="sled"]')
  assert.equal(await blue.page.isDisabled('[data-buy="sled"]'), true)
  await shot(blue, 'sled-suggestion')
  await buy(red, 'barricade')
  await blue.page.click('[data-ready]')
  await until(() => blue.p.ready)
  await blue.page.click('[data-node="barricade"]')
  await shot(blue, 'barricade-chosen')
  await buy(blue, 'barricade', true)
  await agree(
    d.crew,
    (a) => a.s.bank === 1 && !a.s.chosen.barricade && a.s.players[blue.p.id].ready,
  )
  await buy(red, 'barricade')
  await agree(d.crew, (a) => a.s.chosen.barricade === 'Red' && a.s.bank === 0)
  await red.page.click('[data-ready]')
  await phase(d.crew, 'working')
  await settle(1210)
  assert.equal(red.s.day, 2)
  assert(!red.s.patches.wood && !red.s.patches.berry)
  assert(red.s.owned.includes('axe'))
  assert.equal(red.s.orders[0].day, 1)
  const load = []
  await gather(blue, 'stick', 2, load)
  await gather(blue, 'stone', 1, load)
  await make(blue, 'axe')
  await shot(blue, 'axe-in-hand')
  await stow(blue)
  await gather(blue, 'wood', 4, load, true)
  await agree(d.crew, (a) => a.s.stock.wood === 4)
  report.emptyDay = { voted: true, axe: blue.p.pack[0], loads: load, owed: red.s.orders[0] }
  console.log('empty first day to axe, four logs and opening debt')
}

async function inviteOthers(d, n) {
  const { crew } = d
  const link = crew[0].page.url()
  for (let i = crew.length; i < n; i++) await d.open(link, i)
  await agree(crew, (a) => Object.keys(a.s.players).length === n, 7000)
}
const cargo = (s, count = 4) =>
  Array.from({ length: count }, () => ({
    id: ++s.serial,
    kind: 'bundle',
    items: ['wood', 'wood', 'wood', 'wood'],
  }))
function runner(s, x, z, yaw = 0) {
  const v = { x, z, yaw, id: ++s.serial, cargo: cargo(s), vx: 0, vz: 0, riders: [], pusher: '' }
  s.sleds.push(v)
  return v
}

async function clickLock(a) {
  await a.page.bringToFront()
  await a.page.mouse.click(620, 302)
  await a.page.waitForFunction(
    () => document.pointerLockElement === document.querySelector('#yard'),
  )
}
async function releaseLock(a) {
  await key(a, 'Escape')
  await a.page.waitForFunction(() => !document.pointerLockElement)
}
async function hit(a, n = 1) {
  for (let i = 0; i < n; i++) {
    await a.page.mouse.click(620, 302)
    if (i < n - 1) await sleep(256)
  }
}

// Recreate the reference as a playable moment. Green actually casts with a wand
// a console and Blue actually unloads, with both actions replicated.
export async function tableau(d, report, t) {
  await inviteOthers(d, 4)
  const [red, blue, green, gold] = d.crew
  const opening = { x: 2.51, z: 18.68 }
  const first = red.s.day === 1
  let tray
  t.change((s, [r, b, g, a]) => {
    upgrade(s)
    s.weather = 'sun'
    s.parked = []
    for (let i = 0; i < 7; i++)
      s.parked.push({
        id: ++s.serial,
        kind: i % 2 ? 'robot' : 'car',
        wrap: i % 3 ? 'fancy' : 'ribbon',
        forDay: i === 0 ? 0 : 5,
      })
    s.delivered = 26
    s.stock.ore = 2
    s.stock.wood = 0
    s.stock.wisp = 1
    r.hand = { kind: 'wand', id: ++s.serial }
    g.hand = { kind: 'wand', id: ++s.serial }
    a.hand = { kind: 'robot', wrap: 'ribbon', id: ++s.serial }
    tray = runner(s, -5.08, -2.22, 1.906)
  })
  t.pose(0, opening.x, opening.z)
  t.pose(1, -3.09, -2.27, tray)
  t.pose(2, 7.71, -4.64, mill)
  t.pose(3, 11.46, 1.16, tree)
  await settle(355)
  await Promise.all([look(red, 0.017), face(blue, tray), face(green, mill), face(gold, tree)])
  await menu(green, 'queue', 'console')
  await agree(d.crew, (a) => a.s.mill.running?.kind === 'console')
  const job = red.s.mill.running
  await clickLock(green)
  await hit(green, 2)
  await agree(d.crew, (a) => a.s.mill.running.finish < job.finish, 2000, 'magic wand')
  const boost = job.finish - red.s.mill.running.finish
  await shot(green, 'wand')
  await releaseLock(green)
  await look(blue, bearing(blue.p, tray))
  const load = blue.s.sleds[0]
  assert.equal(load.cargo.length, 4)
  await shot(blue, 'runner-ready')
  await shot(red, 'deck')
  // Cross the snow on a diagonal. Keep the same playable follow camera
  // and leave room on the right for the delivery and the star.
  await go(red, 3.92, 18.14, 0.2)
  await look(red, -0.154, -9)
  await keys(red, 'wd')
  await until(() => red.p.z < 17.18)
  await keys(gold, 'w')
  await until(() => red.p.z < 15.53)
  await shot(red, 'approach')
  await shot(red, 'upgraded')
  await keys(red)
  await keys(gold)
  await action(blue, 'sled')
  await Promise.all([shot(red, 'unloading'), shot(blue, 'loading-chest')])
  await agree(
    d.crew,
    (a) => a.s.stock.wood === 16 && !a.s.sleds[0].cargo.length,
    2400,
    'sled unload',
  )
  await arrive(gold, 'tree')
  await deliver(gold)
  await agree(d.crew, (a) => a.s.orders[1].done === 3)
  const age = t.s.mill.running.finish - t.s.now
  if (age > 0) t.advance(age + 76)
  await agree(d.crew, (a) => a.s.mill.output[0]?.kind === 'console')
  await stow(green)
  await take(green)
  await arrive(green, 'wrap')
  await paper(green, 'basic', true)
  await shot(green, 'console-wrapped')
  report.tableau = { clients: d.crew.length, loaded: 16, boostMs: boost, first }
  const parcel = green.p.hand
  await Promise.all([go(green, 11.62, -1.28), walkTo(blue, { x: 12.835, z: -0.527 })])
  await face(blue, green.p)
  await key(blue, 'f')
  await agree(
    d.crew,
    (a) => a.s.dropped.some((c) => c.item.id === parcel.id),
    2200,
    'slap on console',
  )
  await shots([green, blue], 'console-in-flight')
  await until(
    () => blue.s.now > blue.s.dropped.find((c) => c.item.id === parcel.id).at + tune.flight,
  )
  const dropped = blue.s.dropped.find((c) => c.item.id === parcel.id)
  if (dist(dropped, blue.p) > 1.89) await walkTo(blue, dropped, 0.74)
  await face(blue, dropped)
  await action(blue, 'drop')
  assert.deepEqual(blue.p.hand, parcel)
  await arrive(blue, 'tree')
  await deliver(blue)
  await agree(d.crew, (a) => a.s.parked.some((t) => t.id === parcel.id && t.bow))
  report.tableau.recovered = parcel
  console.log('four-player last console, dropped, recovered, delivered')
}

export async function empty(d, report, t) {
  await emptyOpening(d, report, t)
}
export async function scenes(d, report, t) {
  await emptyOpening(d, report, t)
  await ending(d, report, t, 'vacation', 'pair-')
  await tableau(d, report, t)
  await ending(d, report, t, 'freedom')
  await ending(d, report, t, 'defeat')
  await ending(d, report, t, 'vacation')
  await inviteOthers(d, 6)
  await ending(d, report, t, 'vacation', 'six-')
  await ending(d, report, t, 'freedom', 'six-')
}

export async function framing(d, report, t) {
  const [a, b] = d.crew
  await eve(d, t)
  t.change((s, crew) => {
    s.enemies = [s.enemies.find((e) => e.kind === 'santa')]
    const boss = s.enemies[0]
    Object.assign(boss, { x: -1, z: 4.91, yaw: Math.PI, readyAt: s.now + 33800 })
    crew[0].hand = { id: ++s.serial, kind: 'bow' }
    crew[1].hand = { id: ++s.serial, kind: 'shotgun' }
  })
  t.pose(0, -1, 8)
  t.pose(1, 2.2, 5.5)
  await settle(310)
  await Promise.all([look(a, 0), look(b, -1.463)])
  await settle(764)
  await shots(d.crew, 'stance')
  await a.page.keyboard.down('c')
  await until(() => a.p.drawing && a.s.now - a.p.drawing.at >= drawTime)
  await a.page.keyboard.up('c')
  await sleep(29)
  await shot(a, 'arrow')
  await look(a, 3.118)
  await settle(712)
  await shot(a, 'hidden')
  t.pose(0, -1, 3.024)
  await settle(912)
  await shot(a, 'behind')
  await look(a, 0)
  await settle(570)
  await shot(a, 'overlap')
  t.pose(0, -1, 8.37)
  t.pose(1, 3.44, 8.23)
  await settle(466)
  await Promise.all([look(a, 0), look(b, -0.88)])
  t.change((s) => (s.enemies[0].readyAt = s.now))
  await until(() => a.s.enemies[0].attackAt > a.s.now)
  await sleep(684)
  await shots(d.crew, 'strike')
  await sleep(502)
  await shots(d.crew, 'impact')
  report.stencil = await a.page.evaluate(
    () => document.querySelector('#yard').getContext('webgl2').getContextAttributes().stencil,
  )
  assert(report.stencil)
}

// A fixed set of close views from legal positions at the workshop edges.
// They catch a camera wedged *inside* a solid even when the player can move.
export async function corners(d, report, t) {
  await eve(d, t)
  t.change((s) => {
    s.enemies = s.enemies.filter((e) => e.kind === 'santa')
    Object.assign(s.enemies[0], { x: -6.5, z: -9.2, readyAt: s.now + 256000 })
    s.sleds = []
  })
  const locations = [
    ['deck-wall', -4.02 + workshopOffset, -8.92, -1.69],
    ['cabin-side', -8.98 + cabinOffset, -8.66, 1.39],
    ['interior', -2.36 + workshopOffset, -9.65, 1.62],
    ['cabin-corner', -8.98 + cabinOffset, -3.73, 2.39],
    ['gate-post', -3.88 + workshopOffset, -4.32, -0.841],
    ['cabin-window', -15.37 + cabinOffset, -3.63, 3.08],
    ['wall-inside', -1.68 + workshopOffset, -10.2, Math.PI],
    ['wall-outside', -1.1 + workshopOffset, -12.15, 0],
    ['chute-back', 7.28 + workshopOffset, -5.38, Math.PI],
    ['mill-west', 4.92 + workshopOffset, -8.63, -1.59],
    ['chest-back', -1.72 + workshopOffset, -5, Math.PI],
    ['wrap-side', 14.95 + workshopOffset, -6.8, 1.56],
    ['fir-back', tree.x - 1.43, tree.z + 1.56, -0.88],
    ['middle-post', 4.71 + workshopOffset, -2.93, 3.12],
    ['west-arch', -5.78, -5.95, -1.079],
    ['cabin-lane', -7.83, -5.8, 0.95],
  ]
  await checkViews(d, report, t, locations)
}

// The off-trail banks meet distant terrain just beyond the walking bounds.
// Turn the camera through the backdrop and back towards the outpost.
export async function edges(d, report, t) {
  t.change(upgrade)
  t.advance(t.s.deadline - t.s.now - 166000)
  t.change((s) => {
    s.enemies = []
    s.weather = 'fog'
  })
  const shores = [
    ['fen-bank', 60, -44, 0.65],
    ['west-bank', -68, -47, -1.41],
    ['west-turn', -68, -47, 1.57],
    ['fen-turn', 69.1, -55.3, -1.62],
  ]
  const crest = [
    ['ridge', 13, -97, 0],
    ['fir-gap', 67, -50, 1.9],
    ['return', -69.3, -69, 1.435],
    ['path', -69.1, -43, 0.12],
    ['arch-side', 17, -68, 1.26],
    ['arch-centre', 12, -70, -1.57],
    ['arch-turn', 17, -68, 2.195],
    ['arch-return', 12, -71, 0],
  ]
  await checkViews(
    d,
    report,
    t,
    shores.map(([label, ...point]) => ['fog-' + label, ...point]),
  )
  t.s.weather = 'sun'
  await checkViews(d, report, t, [...shores, ...crest])
}

async function checkViews(d, report, t, locations) {
  const { default: sharp } = await import('sharp')
  const { folder } = await import('./driver.mjs')
  const [a, b] = d.crew
  const samples = (report.samples ??= [])
  for (let i = 0; i < locations.length; i += 2) {
    await Promise.all(
      [a, b].map(async (q, k) => {
        const [name, x, z, yaw] = locations[i + k]
        assert(free({ x, z }, 0.335, t.s), 'invalid vantage ' + name)
        t.pose(q.i, x, z, yaw)
        await until(() => dist(q.p, { x, z }) < 0.19)
        await sleep(180)
        await look(q, yaw)
        await sleep(837)
        await shot(q, name)
        const part = await sharp(folder + name + '.png')
          .extract({ left: 260, top: 106, width: 760, height: 500 })
          .greyscale()
          .png()
          .toBuffer()
        const stat = await sharp(part).stats()
        // Texture alone cannot rule out a boom behind a snow-covered roof.
        // In the lower centre, look for the local elf’s red or blue cloth.
        const rgb = await sharp(folder + name + '.png')
          .extract({ left: 562, top: 365, width: 156, height: 221 })
          .removeAlpha()
          .raw()
          .toBuffer()
        let cloth = 0
        for (let i = 0; i < rgb.length; i += 3) {
          const r = rgb[i],
            g = rgb[i + 1],
            b = rgb[i + 2]
          if (
            q.i === 0
              ? r > 1.51 * g && r > 1.26 * b && r > 52 && b >= g * 0.66
              : b > 2.28 * r && b > 1.59 * g && b > 57
          )
            cloth++
        }
        const entry = {
          cloth,
          name,
          x,
          z,
          yaw,
          mean: Math.round(stat.channels[0].mean),
          deviation: Math.round(stat.channels[0].stdev),
          entropy: +stat.entropy.toFixed(1),
        }
        console.log(name, entry.mean, entry.deviation, entry.entropy)
        samples.push(entry)
      }),
    )
  }
  assert(
    samples.every((v) => v.deviation >= 16 && v.entropy >= 5.6 && v.cloth >= 1200),
    'camera inside geometry',
  )
}
