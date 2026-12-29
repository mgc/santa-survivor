// Run the same last-log decision twice. Isolate the fifth-day starting ledger,
// equipment and time remaining. From the first move through replay the only
// inputs are the four browsers' normal keys, mouse drags and station menus.
import {
  action,
  agree,
  assert,
  deliver,
  dist,
  face,
  key,
  look,
  menu,
  paper,
  phase,
  replay,
  save,
  shot,
  shots,
  sleep,
  take,
  tune,
  until,
} from './driver.mjs'
import { creature } from '../src/game/combat.ts'
import { arrive, collect, make, stow, store, walkTo } from './journey.mjs'
import { east, fen, mill, patches } from '../src/game/yard.ts'
import { placement } from '../src/game/inventory.ts'
import { stage, starLit } from '../src/game/orders.ts'
import { assist, cycle } from '../src/game/machine.ts'
import { shotTargets, weaponStats } from '../src/game/damage.ts'
import { designs } from '../src/game/designs.ts'

// Leave a lane between the chute and the paper table for the courier.
export const ironSpot = { x: mill.x + 1.18, z: mill.z + 1.39 }
// Keep both waiting elves on the strip of snow above the workshop ice.
export const guardSpot = { x: 17.5, z: 3.2 }
const reserveSpot = { x: 11, z: 2.7 }
const left = (a) => a.s.deadline - a.s.now
function initial(t) {
  t.change((s, crew) => {
    const [, , green, gold] = crew
    s.day = 5
    s.dayCrew = crew.length
    s.weather = 'snow'
    Object.assign(s.stock, { wood: 0, ore: 3, stick: 1 })
    s.owned = [
      'basic',
      'wooden',
      'ribbon',
      'axe',
      'pickaxe',
      'mechanical',
      'electronic',
      'iron',
      'barricade',
      'shotgun',
    ]
    s.bank = 3
    s.score = s.bank + s.owned.reduce((total, id) => total + designs[id].price, 0)
    for (const p of patches)
      if (p.item === 'wood' || p.starter) s.patches[p.id] = Number(p.id === 'fallen0')
    s.orders = [
      { day: 4, kind: 'robot', qty: 3, done: 2 },
      { day: 5, kind: 'train', qty: 8, done: 0 },
      { day: 5, kind: 'console', qty: 1, done: 0 },
    ]
    s.delivered = 29
    s.made = 8
    for (let i = 0; i < 8; i++)
      stage(s, { kind: 'train', id: ++s.serial, wrap: i % 3 ? 'ribbon' : 'basic' })
    green.hand = { kind: 'iron', id: ++s.serial }
    gold.hand = { kind: 'shotgun', id: ++s.serial }
  })
  t.pose(0, -8, -18)
  t.pose(1, -2, -4)
  t.pose(2, ironSpot.x, ironSpot.z, mill)
  t.pose(3, guardSpot.x, guardSpot.z, east)
  t.advance(t.s.deadline - t.s.now - 86000)
}

// Either wolf can take the lead between the Fen and the east gate.
function nearestHunter(a, record) {
  return a.s.enemies
    .filter((e) => e.hp && record.pack.includes(e.id))
    .sort((p, q) => dist(a.p, p) - dist(a.p, q))[0]
}

async function wisp(a, record, prefix, count) {
  await walkTo(a, { x: 9.8, z: 1.4 })
  await walkTo(a, east)
  await walkTo(a, fen)
  await until(() => a.s.dusk, 35000, 'first glow')
  for (let i = 0; i < count; i++) {
    const q = patches
      .filter((q) => q.item === 'wisp' && a.s.patches[q.id])
      .sort((p, q) => dist(a.p, p) - dist(a.p, q))[0]
    await collect(a, q)
  }
  record.fen = left(a)
  assert.deepEqual(a.p.hand.items, Array(count).fill('wisp'))
  const wolf = a.s.enemies
    .filter((e) => e.kind === 'wolf')
    .sort((p, q) => dist(a.p, p) - dist(a.p, q))[0]
  record.wolf = wolf.id
  // The delayed hunter can follow Blue through the very same gate.
  record.pack = a.s.enemies.filter((e) => e.kind === 'wolf' && dist(e, wolf) < 7).map((e) => e.id)
  console.log(prefix, 'Fen', record.fen, 'wolf', dist(a.p, wolf))
  const chase = (record.chase = [])
  for (const [name, next] of [
    ['stones', { x: 39, z: -24 }],
    ['trail', east],
    ['gate', { x: 10, z: 1.2 }],
  ]) {
    const pup = () => nearestHunter(a, record)
    const gap = () => dist(a.p, pup())
    await face(a, pup())
    // The second wolf can be closest at the stones but still asleep.
    // Wait for pursuit to start, then watch whichever one is biting.
    await until(
      () => a.s.now >= pup().readyAt && gap() < 5.9,
      8100,
      'wolf did not pursue · ' + name,
    )
    await face(a, pup())
    const { id, x, z } = pup()
    chase.push({ where: name, remaining: left(a), gap: gap(), id, x, z })
    console.log(prefix, name, 'gap', gap(), 'left', left(a))
    // Keep running backwards while Chromium saves the frame. Waiting
    // for the screenshot leaves the courier standing in the next bite.
    if (name === 'gate') record.atGate = left(a)
    await Promise.all([
      shot(a, prefix + '-chase-' + name),
      walkTo(a, next, name === 'gate' ? 0.57 : 0.62, false),
    ])
  }
  await store(a)
  record.atChest = left(a)
  console.log(prefix, 'wisp at chest with', record.atChest, 'left')
  await walkTo(a, { x: 12.835, z: -0.527 })
}

async function spend(a, record, prefix, count) {
  await collect(
    a,
    patches.find((p) => p.id === 'fallen0'),
  )
  assert.deepEqual(a.p.hand.items, ['wood'])
  await shot(a, prefix + '-last-log')
  await store(a)
  assert.equal(a.s.stock.wood, 1)
  await arrive(a, 'mill')
  await menu(a, 'queue', 'console', count)
  assert(a.s.mill.queue[0]?.kind === 'console' && !a.s.mill.running)
  if (prefix === 'robot') {
    await menu(a, 'queue', 'robot')
    await until(() => a.s.mill.running?.kind === 'robot')
    record.spent = left(a)
    assert.equal(a.s.stock.wood, 0)
    await shot(a, 'robot-in-production')
    await take(a)
    assert.equal(a.p.hand.kind, 'robot')
    const id = a.p.hand.id
    await arrive(a, 'wrap')
    await paper(a, 'basic')
    await arrive(a, 'tree')
    const seconds = await deliver(a)
    const paid = a.s.parked.find((g) => g.id === id)
    assert.equal(paid.forDay, 4)
    record.repaid = { ...paid, seconds }
    record.madeUp = left(a)
    await shot(a, 'robot-paid')
    await walkTo(a, reserveSpot)
    await face(a, mill)
  } else {
    await make(a, 'barricade')
    record.spent = left(a)
    await shot(a, 'barricade-crafted')
    assert.equal(a.s.stock.wood, 0)
    // Keep the kit behind Gold until Blue is through. Standing in the
    // narrow gate would block both shells and draw the wolf onto Red.
    await walkTo(a, reserveSpot)
    await face(a, east)
    await until(() => !!record.atGate, 55000, 'east gate approach')
    await until(() => !!record.shot, 17000, 'guard at the east gate')
    // Fallen wolves can leave meat in the intended footprint. Check
    // the kit preview and step along the gate to find a clear site.
    for (const [x, z] of [
      [19.3, 1.56],
      [20.1, 1.52],
      [18.5, 2.5],
      [19.5, 2.5],
    ]) {
      await walkTo(a, { x, z }, 0.18)
      await look(a, Math.PI / 2)
      if (!placement(a.p, a.s)?.blocked) break
    }
    await shot(a, 'barricade-preview')
    const pos = placement(a.p, a.s)
    assert(pos && !pos.blocked, JSON.stringify(pos ?? a.p.hand))
    const id = a.p.hand.id
    await action(a, 'place')
    await until(() => a.s.defenses.some((b) => b.id === id))
    record.defense = { ...a.s.defenses.find((b) => b.id === id) }
    await shot(a, 'barricade-ready')
  }
  console.log('Red chose', prefix, record.spent)
}

async function solder(a, record, prefix, count) {
  await face(a, mill)
  for (let i = 0; i < count; i++) {
    const work = {}
    await until(() => a.s.mill.running?.kind === 'console', 66000, 'missed the returning wisp')
    const job = a.s.mill.running
    assert.equal(a.s.stock.wisp, count - 1 - i)
    assert.equal(job.duration, cycle(a.s, 'console'))
    work.start = job.finish - job.duration
    let n = 0
    work.attempts = 0
    while (a.s.mill.running?.id === job.id) {
      if (a.s.now >= job.finish + 500) throw Error('mill stalled')
      // Other elves can bump Green off the work spot while delivering the
      // robot. Get back in reach if the Solder prompt has disappeared.
      if (!assist(a.p, a.s)) {
        assert.equal(a.p.hand?.kind, 'iron')
        await walkTo(a, ironSpot, 0.24, false)
        await face(a, mill)
        continue
      }
      const last = a.p.boostAt
      work.attempts++
      await key(a, 'c')
      await sleep(251)
      if (a.p.boostAt === last) continue
      if (++n === 4 && i === count - 1) await shot(a, prefix + '-iron')
    }
    assert(n > 0, 'no accepted solder strokes')
    assert(a.s.mill.output.some((o) => o.id === job.id))
    work.strokes = n
    work.workMs = a.s.now - work.start
    assert(work.workMs < 0.82 * job.duration)
    work.out = left(a)
    console.log(prefix, 'console finished', work.workMs, 'ms', n, 'strokes', left(a), 'left')
    if (i === count - 1) {
      await shot(a, prefix + '-chute')
      Object.assign(record, work)
    } else record.penultimate = work
  }
}

async function guard(a, record, prefix) {
  await face(a, east)
  await until(() => !!record.atGate, 62000, 'Blue on path')
  const wolf = () => {
    const nearest = nearestHunter(a, record)
    return nearest && dist(a.p, nearest) < 15 ? nearest : undefined
  }
  const untilClear = Date.now() + 12000
  record.shells = 0
  while (wolf() && Date.now() < untilClear) {
    const target = wolf()
    if (a.s.now - a.p.fireAt < weaponStats.shotgun.cooldown || dist(a.p, target) > 8) {
      await sleep(35)
      continue
    }
    await face(a, target)
    // Give Blue a chance to cross Gold's sights before the first shot.
    const cone = shotTargets(a.s, a.p, 'shotgun')
    if (cone.some((q) => 'pack' in q) || !cone.some((e) => e.id === target.id)) {
      await sleep(25)
      continue
    }
    await key(a, 'c')
    if (++record.shells === 1) await shot(a, prefix + '-guard')
    else await sleep(120)
  }
  assert(record.shells && !wolf(), 'Gold did not clear the gate')
  record.shot = left(a)
  await stow(a)
  await arrive(a, 'mill')
  await until(() => !!record.out, 41000, 'wait for Green to see the chute')
  if (record.penultimate) {
    // One of the variable Christmas Eve lists asks for a second new console.
    const id = await take(a)
    await arrive(a, 'wrap')
    await paper(a, 'ribbon')
    await arrive(a, 'tree')
    const seconds = await deliver(a)
    record.prior = { ...a.s.parked.find((g) => g.id === id), seconds }
    await arrive(a, 'mill')
  }
  await take(a)
  assert.equal(a.p.hand.kind, 'console')
  await arrive(a, 'wrap')
  await paper(a, 'ribbon')
  record.parcel = a.p.hand
  await shot(a, prefix + '-parcel')
  await walkTo(a, { x: 11.62, z: -1.28 })
  await face(a, { x: 12.835, z: -0.527 })
}

async function lastParcel(crew, record, prefix) {
  const [, blue, , gold] = crew
  const tag = record.parcel
  const drop = (a) => a.s.dropped.find((d) => d.item.id === tag.id)
  await face(blue, gold.p)
  await key(blue, 'f')
  await agree(crew, (a) => !!drop(a), 2700, 'contest the last console')
  await shots([blue, gold], prefix + '-flight')
  await until(() => blue.s.now > drop(blue).at + tune.flight)
  if (dist(drop(blue), blue.p) > 1.85) await walkTo(blue, drop(blue), 0.76)
  await face(blue, drop(blue))
  await action(blue, 'drop')
  await agree(crew, (a) => a.s.players[blue.p.id].hand?.id === tag.id && !drop(a))
  assert.deepEqual(blue.p.hand, tag)
  record.recovered = left(blue)
  await shot(blue, prefix + '-saved')
  // A real last-second run. There is no fixture input or time jump.
  await until(() => left(blue) < 4400, 88000, 'last dash')
  await arrive(blue, 'tree')
  await shot(blue, prefix + '-last')
  await until(() => left(blue) < 1340, 5800)
  const seconds = await deliver(blue)
  record.last = { ...blue.s.parked.find((g) => g.id === tag.id), seconds }
  record.deliveredWith = blue.s.deadline - blue.p.useAt
  assert(record.deliveredWith > 0 && record.deliveredWith < 1550)
  await agree(crew, (a) =>
    a.s.parked.some((t) => t.id === tag.id && t.wrap === 'ribbon' && t.forDay === 5),
  )
  assert.equal(starLit(blue.s), prefix === 'robot')
  await shot(blue, prefix + '-delivered')
  console.log(prefix, 'bell margin', record.deliveredWith)
}

// Also drive this sequence inside the normal five-day quartet run. All
// inventory, orders, positions and time then come from the regular room.
export async function decision(crew, record, prefix, count = 1) {
  assert([1, 2].includes(count))
  const [red, blue, green, gold] = crew
  await Promise.all([
    spend(red, record, prefix, count),
    wisp(blue, record, prefix, count),
    solder(green, record, prefix, count),
    guard(gold, record, prefix),
  ])
  await lastParcel(crew, record, prefix)
}

async function consequence(d, report, record, prefix) {
  const crew = d.crew,
    [red, blue, , gold] = crew
  await phase(crew, 'tally')
  record.tally = red.s.tally
  assert(crew.every((q) => !q.s.enemies.length))
  for (const a of crew) assert.deepEqual(a.s.tally, record.tally)
  assert.equal(record.tally.missing.length, prefix === 'robot' ? 0 : 1)
  assert.equal(record.tally.makeup, prefix === 'robot' ? 1 : 0)
  assert.equal(record.tally.today, record.tally.target)
  assert.equal(record.tally.giftBonus, prefix === 'robot' ? 3 : 2)
  assert.equal(record.tally.earned, prefix === 'robot' ? 19 : 17)
  await sleep(4000)
  await shot(blue, prefix + '-tally')
  if (prefix === 'robot') {
    await phase(crew, 'vacation')
    await sleep(680)
    await shot(blue, 'robot-beach')
  } else {
    assert.equal(record.tally.missing[0].kind, 'robot')
    await phase(crew, 'siege')
    const wall = () => red.s.defenses.find((o) => o.id === record.defense.id)
    const pos = record.defense
    // The minion can hit twice before Gold reaches the gate. Observe
    // damage from Red's page while Gold moves into a clear view.
    await Promise.all([
      (async () => {
        await walkTo(gold, { x: 15.4, z: 2.7 })
        await face(gold, pos)
      })(),
      (async () => {
        await until(
          () => wall().hp < record.defense.hp,
          9500,
          'east guard failed to strike the wall',
        )
        record.siege = {
          firstDamage: record.defense.hp - wall().hp,
          firstHitSeconds: (wall().hitAt - red.s.started) / 1000,
        }
        assert.equal(record.siege.firstDamage, creature.minion.damage)
      })(),
    ])
    await shot(gold, 'barricade-contact')
    await face(
      red,
      red.s.enemies.find((e) => e.kind === 'santa'),
    )
    await shot(red, 'barricade-santa')
    console.log('first hit on the east barricade', record.siege)
    const boss = () => red.s.enemies.find((e) => e.kind === 'santa')
    await until(
      () => red.s.phase !== 'siege' || dist(red.p, boss()) < 11,
      62000,
      'Santa did not reach the courtyard',
    )
    assert.equal(red.s.phase, 'siege')
    await face(red, boss())
    await shot(red, 'barricade-charge')
    await until(() => boss().attackAt > red.s.now, 30000, 'no windup')
    await shot(red, 'barricade-attack')
    // Broken walls remain in the world. Read the simulation timestamp of the
    // last blow even if the barricade falls while watching Santa approach.
    await until(() => wall().hp === 0 || red.s.phase !== 'siege', 133000)
    record.siege.wallRemaining = wall().hp
    if (!wall().hp) {
      record.siege.brokenSeconds = (wall().hitAt - red.s.started) / 1000
      record.siege.firstHitToBreak = +(
        record.siege.brokenSeconds - record.siege.firstHitSeconds
      ).toFixed(3)
      await shot(gold, 'barricade-broken')
    }
    await phase(crew, 'defeat', 133000)
    await shot(gold, 'barricade-last-hit')
    console.log('east gate at the end of the assault', record.siege)
  }
  assert(crew.every((q) => q.s.score === record.tally.score))
  await red.page.waitForSelector('#outcome:visible', { timeout: 9200 })
  await sleep(760)
  await shot(red, prefix + '-outcome')
  // Keep the final accounting readable in the unaccelerated recording.
  if (process.env.CAPTURE_CREW === '1') await sleep(3650)
  await replay(d, report)
}

export async function christmas(d, report, t) {
  const link = d.crew[0].page.url()
  for (let i = 2; i < 4; i++) await d.open(link, i)
  await agree(d.crew, (a) => Object.keys(a.s.players).length === 4)
  report.setup =
    'Identical late-day supplies and orders, 86 seconds left. Four browsers, real-time controls from gathering the last log through each replay.'
  // For the optional reel, wake the game audio for the late arrivals before
  // the first scene. Their first job can start much later than Red’s.
  if (process.env.CAPTURE_CREW === '1') {
    await Promise.all(d.crew.map((a) => key(a, 'Shift')))
    await Promise.all(d.crew.map((a) => a.page.waitForFunction(() => !!window.takeMix)))
  }
  for (const prefix of ['robot', 'barricade']) {
    const record = (report[prefix] = {})
    initial(t)
    await agree(d.crew, (a) => a.s.day === 5 && a.s.phase === 'working' && left(a) <= 86000)
    await sleep(350)
    await decision(d.crew, record, prefix)
    await consequence(d, report, record, prefix)
    await save('christmas', report)
  }
}
