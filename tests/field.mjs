// A shared set of isolated physical scenarios. Change the location between
// scenarios, then drive the built client through the real inventory, attack,
// placement, riding, crafting and party controls.
import { drawTime } from '../src/game/bow.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { angelDuration } from '../src/game/snow-angel.ts'
import {
  action,
  agree,
  assert,
  bearing,
  diff,
  dist,
  face,
  go,
  key,
  keys,
  look,
  menu,
  phase,
  shot,
  shots,
  sleep,
  target,
  tune,
  until,
  use,
} from './driver.mjs'
import { crossesIce } from './crossing.ts'
import { arrive, collect, equip, make, pineSpot, stow, walkTo } from './journey.mjs'
import { chest, bench, patches, routes } from '../src/game/yard.ts'
import { cargoSize } from '../src/game/hauling.ts'
import { placement, flightTime } from '../src/game/inventory.ts'
import { designIds } from '../src/game/designs.ts'
import { crafts } from '../src/game/recipes.ts'
import { inBlast, shotTargets, weaponStats } from '../src/game/damage.ts'

const rest = () => sleep(470)
const same = (d, test, why) => agree(d.crew, test, 4000, why)
async function mark(t, a, x, z, heading) {
  t.pose(a.i, x, z, heading)
  await until(() => dist(a.p, { x, z }) < 0.26)
  await sleep(174)
  await look(a, typeof heading === 'number' ? heading : bearing(a.p, heading))
}
async function positioning(d, t, A, B) {
  await Promise.all(d.crew.slice(0, 2).map((a, i) => mark(t, a, ...(i ? B : A))))
  await rest()
}
export async function pressToPlace(d, a, name) {
  const id = a.p.hand.id
  const pos = placement(a.p, a.s)
  assert(!pos.blocked, JSON.stringify(pos))
  await rest()
  await shot(a, name + '-plan')
  await action(a, 'place')
  const find = (q) => (name === 'sled' ? q.s.sleds : q.s.defenses).find((x) => x.id === id)
  await same(d, (q) => !!find(q) && !q.s.players[a.p.id].hand, 'unable to place ' + name)
  assert.equal(find(a).yaw, pos.yaw)
  await sleep(190)
  await shot(a, name + '-built')
  return id
}
async function defenses(d, report, t) {
  const [a, b] = d.crew
  const before = { ...a.s.stock }
  await make(a, 'trap')
  const tag = a.p.hand
  await rest()
  await shot(a, 'kit-at-bench')
  const failSpot = { x: 5.1, z: -2.633 }
  await walkTo(a, failSpot)
  await look(a, 0)
  await rest()
  assert.equal(target(a.p, a.s)?.kind, 'place')
  assert(placement(a.p, a.s).blocked)
  await shot(a, 'blocked')
  await use(a)
  assert.deepEqual(a.p.hand, tag)
  assert(!a.s.defenses.length)
  await go(a, 4.15, 3.92)
  await go(b, a.p.x + 1.15, a.p.z, 0.23)
  await face(b, a.p)
  await key(b, 'r')
  await same(
    d,
    (q) => q.s.players[b.p.id].hand?.id === tag.id && !q.s.players[a.p.id].hand,
    'snatch',
  )
  await shots(d.crew, 'snatched')
  await face(a, b.p)
  await key(a, 'f')
  await same(d, (q) => q.s.dropped[0]?.item.id === tag.id && !q.s.defenses.length, 'dislodge trap')
  await sleep(tune.flight + 133)
  const drop = a.s.dropped[0]
  if (dist(drop, a.p) > 1.91) await go(a, drop.x, drop.z, 0.85)
  await face(a, drop)
  await action(a, 'drop')
  assert.equal(a.p.hand?.id, tag.id)
  await go(a, 2.15, 6.34)
  await look(a, 0)
  await key(a, 'x')
  await same(
    d,
    (q) => q.s.dropped[0]?.item.id === tag.id && !q.s.defenses.length,
    'X does not place',
  )
  await sleep(tune.flight + 108)
  await action(a, 'drop')
  // Leave both the return trip to the bench and the later six-elf
  // lineup clear of the jaws. Either can now spring our own trap.
  await look(a, Math.PI / 3)
  await pressToPlace(d, a, 'trap')
  await make(a, 'barricade')
  await go(a, -3.66, 6.211)
  await look(a, 0)
  await pressToPlace(d, a, 'barricade')
  await go(a, 0.5, 6.42)
  await make(a, 'turret')
  await go(a, -0.22, 10.14)
  await look(a, 0.689)
  const id = await pressToPlace(d, a, 'turret')
  const turret = a.s.defenses.find((v) => v.id === id)
  // One stationary guard in the arc. Both clients must agree on every hit.
  let guard
  t.change((s) => {
    const spot = { x: turret.x + Math.sin(turret.yaw) * 8, z: turret.z - Math.cos(turret.yaw) * 8 }
    guard = spawnEnemy(s, 'minion', spot, 10_000).id
  })
  for (const hp of [28, 8]) {
    await same(d, (q) => q.s.enemies.some((e) => e.id === guard && e.hp === hp), 'guard HP ' + hp)
  }
  await same(d, (q) => !q.s.enemies.some((e) => e.id === guard), 'turret clears the guard')
  // Each listener hears three reports at the gun, then a separate
  // impact for each ball after its eight-metre flight.
  for (const elf of [a, b]) {
    await elf.page.waitForFunction(
      () => window.readCues().filter((c) => c.name === 'powder').length >= 3,
    )
    const volley = await elf.page.evaluate(() =>
      window.readCues().filter((c) => ['shot', 'shotgun', 'boom', 'powder'].includes(c.name)),
    )
    assert.deepEqual(
      volley.map((c) => c.name),
      Array(3).fill(['shotgun', 'boom', 'powder']).flat(),
    )
    for (const c of volley) {
      assert.equal(c.state, 'running')
      if (c.name === 'powder') assert(c.delay > 0.12 && c.delay < 0.18)
    }
  }
  const bill = { ...before }
  for (const k of ['trap', 'barricade', 'turret'])
    for (const [item, n] of Object.entries(crafts[k])) bill[item] -= n
  assert.deepEqual(a.s.stock, bill)
  assert.equal(a.s.made, 0)
  report.placement = {
    craftAndPay: true,
    snatch: true,
    slap: true,
    reject: true,
    loose: true,
    units: a.s.defenses,
  }
  console.log('placed three individually paid defenses')
}
// Compare independent public snapshots and the countdown each player sees.
// Keep both clients running at the room's normal rate throughout the fuse.
async function lightPowder(d, report) {
  const [a, b] = d.crew
  const powder = a.s.barrels.find((v) => v.x === 20)
  assert.equal(a.s.barrels.length, 4)
  assert(powder && !powder.explodeAt)
  assert.equal(shotTargets(a.s, a.p, 'bow')[0]?.id, powder.id)
  assert(!inBlast(a.s, powder, a.p) && inBlast(a.s, powder, b.p))
  const barrel = (q) => q.s.barrels.find((v) => v.id === powder.id)
  const cue = (q, kind) => q.s.flashes.find((v) => v.kind === kind && v.barrelId === powder.id)
  const health = (q) => [q.s.players[a.p.id].hp, q.s.players[b.p.id].hp]
  const before = health(a)
  const countdown = (q) => q.page.locator('#labels .fuse')
  const danger = (q) => q.page.locator('#warning').filter({ hasText: /Barrel/i })
  async function readTimer(q) {
    const label = countdown(q)
    await label.waitFor({ state: 'visible', timeout: 1300 })
    const text = await label.textContent()
    const timer = text.match(/Fuse.*?(\d+(?:\.\d+)?)\s*s/i)
    assert(timer, 'expected seconds on the fuse label, saw ' + text)
    return Number(timer[1])
  }
  await a.page.keyboard.down('c')
  await until(() => a.p.drawing && a.s.now - a.p.drawing.at >= drawTime)
  await a.page.keyboard.up('c')
  await same(d, (q) => barrel(q)?.explodeAt && cue(q, 'fuse'), 'shared ignition')
  const lit = cue(a, 'fuse')
  const deadline = lit.at + tune.barrelFuse
  function checkFuse() {
    for (const q of d.crew) {
      assert.equal(barrel(q)?.explodeAt, deadline)
      assert.deepEqual(health(q), before)
      assert(!cue(q, 'blast'))
    }
  }
  assert.deepEqual(cue(b, 'fuse'), lit)
  checkFuse()
  const first = await Promise.all(d.crew.map(readTimer))
  await danger(b).waitFor({ state: 'visible', timeout: 900 })
  assert(!(await danger(a).isVisible()), 'shooter is outside the blast')
  if (report.mode === 'field') {
    await same(d, (q) => q.s.now >= lit.at + 430, 'fuse burning')
    await shots(d.crew, 'fuse')
  }
  await same(d, (q) => q.s.now >= deadline - 600, 'fuse running down')
  checkFuse()
  const last = await Promise.all(d.crew.map(readTimer))
  assert(
    first.every((n, i) => n <= tune.barrelFuse / 1000 && n > last[i] && last[i] > 0),
    'both timers count down',
  )
  await same(d, (q) => !barrel(q) && cue(q, 'blast'), 'shared detonation')
  const blast = cue(a, 'blast')
  assert.deepEqual(cue(b, 'blast'), blast)
  assert(blast.at >= deadline)
  for (const q of d.crew) {
    assert.deepEqual(health(q), [before[0], 0])
    assert.equal(q.s.players[b.p.id].knock.id, powder.id)
  }
  if (report.mode === 'field') {
    await same(d, (q) => q.s.now >= blast.at + 205, 'fireball')
    await shots(d.crew, 'explosion')
  }
  for (const q of d.crew) await countdown(q).waitFor({ state: 'hidden' })
  await danger(b).waitFor({ state: 'hidden' })
  report.powder = {
    barrel: powder.id,
    ignition: lit.at,
    deadline,
    detonation: blast.at,
    elapsedMs: blast.at - lit.at,
    timers: { first, last },
    before,
    after: health(a),
  }
  await go(a, b.p.x, b.p.z, 1.45)
  await action(a, 'revive')
  await same(d, (q) => q.s.players[b.p.id].hp === 50, 'barrel rescue')
}
async function combat(d, report, t) {
  const [a, b] = d.crew
  await make(a, 'shotgun')
  await mark(t, b, 2.6, 0.795, 0)
  await look(a, Math.PI)
  await rest()
  const before = a.p.fireAt
  await key(a, 'Tab')
  await a.page.waitForSelector('#modal:visible')
  await key(a, 'c')
  const toggle = a.page.locator('#modal [data-quantity="1"]')
  await toggle.click()
  await sleep(273)
  assert.equal(a.p.fireAt, before)
  assert.equal(b.p.hp, 100)
  await key(a, 'x')
  await a.page.waitForSelector('#modal', { state: 'hidden' })
  await face(a, b.p)
  // Walk clear of the post and confront Blue on open ground.
  await go(a, 2.55, -1.683)
  await face(a, b.p)
  const injuries = []
  for (let i = 0; i < 4; i++) {
    const hp = b.p.hp
    const prior = a.p.fireAt
    await until(() => a.s.now - prior > weaponStats.shotgun.cooldown + 51)
    await key(a, 'c')
    // Blue can receive damage one network frame before Red sees the new cooldown.
    await same(
      d,
      (q) => q.s.players[a.p.id].fireAt > prior && q.s.players[b.p.id].hp === hp - 25,
      'shotgun fire',
    )
    if (!i) await shots(d.crew, 'fire')
    injuries.push(b.p.hp)
  }
  assert.equal(b.p.hp, 0)
  await face(b, a.p)
  const origin = b.p
  await b.page.locator('#warning').filter({ hasText: 'Hold E for snow angels' }).waitFor()
  await b.page.keyboard.down('e')
  await same(d, (q) => q.s.players[b.id].activity?.kind === 'angel', 'snow angel')
  const angel = b.p.activity
  await until(() => b.s.now >= angel.at + angelDuration / 2)
  await shots(d.crew, 'snow-angel')
  await same(d, (q) => q.s.players[b.id].activity?.at > angel.at, 'another sweep without tapping')
  const repeated = b.p.activity.at
  await b.page.keyboard.up('e')
  await until(() => b.s.now >= repeated + angelDuration)
  assert.equal(b.p.activity.at, repeated)
  assert(dist(b.p, origin) < 0.05)
  await keys(b, 'w')
  await sleep(873)
  await keys(b)
  await rest()
  assert(dist(b.p, origin) > 0.49 && dist(b.p, origin) < 1.02)
  await face(a, b.p)
  if (dist(a.p, b.p) > 1.87) await go(a, b.p.x, b.p.z, 1.446)
  await shots(d.crew, 'rescue')
  const place = { x: b.p.x, z: b.p.z }
  await action(a, 'revive')
  await same(d, (q) => q.s.players[b.p.id].hp === 50, 'revive')
  assert(dist(b.p, place) < 0.16)
  await shots(d.crew, 'revived')
  await stow(a)
  await make(a, 'bow')
  await positioning(d, t, [10, 5.14, Math.PI / 2], [16.64, 6.71, Math.PI / 2])
  const barrel = a.s.barrels.find((v) => v.x === 20)
  await face(a, barrel)
  // Do not shoot through the friendly target.
  assert.equal(shotTargets(a.s, a.p, 'bow')[0]?.id, b.p.id)
  await go(b, 18.69, 9.81)
  await Promise.all([face(a, barrel), look(b, bearing(b.p, barrel) - 0.95)])
  await lightPowder(d, report)
  report.fire = {
    menuSafe: true,
    injuries,
    crawl: dist(place, origin),
    revive: 50,
    explosiveDamage: report.powder.before[1],
  }
  console.log('menu, keyboard attack, crawl and explosive', report.fire)
  await stow(a)
}
// Use the same mouse drag as a player following a bend. A released W
// now coasts through the next waypoint, so keep looking ahead on the run.
export async function guide(a, waypoint, tolerance, measures) {
  const end = Date.now() + 6500
  const { mouse } = a.page
  const { width, height } = a.page.viewportSize()
  const start = a.input?.yaw ?? a.p.yaw
  let drag = false,
    offset = 0
  try {
    for (;;) {
      const v = a.s.sleds[0]
      const speed = Math.hypot(v.vx, v.vz)
      measures.peak = Math.max(speed, measures.peak)
      if (dist(v, waypoint) < tolerance + speed * 0.061) return
      if (Date.now() > end)
        throw Error(
          'Sled stopped at ' + v.x + ',' + v.z + ' en route to ' + JSON.stringify(waypoint),
        )
      const dx = Math.round(diff(bearing(v, waypoint), start) / 0.004)
      if (Math.abs(dx - offset) >= 5) {
        if (!drag) {
          await mouse.move(width / 2, height / 2)
          await mouse.down()
          drag = true
        }
        offset += Math.max(-50, Math.min(50, dx - offset))
        await mouse.move(width / 2 + offset, height / 2)
      }
      await keys(a, v.gliding && speed > 4 ? '' : 'w')
      await sleep(22)
    }
  } finally {
    if (drag) await mouse.up()
    await keys(a)
  }
}
async function sled(d, report, t) {
  const [a, b] = d.crew
  await make(a, 'sled')
  await make(b, 'axe')
  // Start uphill of the first southbound stretch of the seeded Timber Run.
  const { x, z } = routes.timber[5]
  await positioning(d, t, [x, z - 7.28, Math.PI], [x - 2.97, z - 7.4, 0])
  await haul(d, a, b, report)
}

// A continuous ride in one camera. Only the supplies, orders, designs
// and starting positions are fixtures. The pair pay for both items.
export async function descent(d, report, t) {
  report.setup =
    'Two clients, a third-day order, exact stock for an axe and a sled. Move to Timber Run before placement. Normal controls and time throughout the descent.'
  t.change((s) => {
    s.day = 3
    s.owned.push('sled')
    s.orders = [{ day: 3, kind: 'car', qty: 8, done: 0 }]
    s.patches.wood = s.patches.berry = 0
    Object.assign(s.stock, { wood: 3, stone: 1, stick: 3 })
  })
  await same(d, (a) => a.s.owned.includes('sled'), 'ready to build')
  d.crew[0].dragStep = 9
  await sled(d, report, t)
  await same(
    d,
    (a) => a.s.stock.wood === 16 && a.s.sleds[0].cargo.length === 0,
    'ready for eight cars',
  )
  await sleep(1280)
}

// Shared with the six-player campaign. The callers supply two elves at
// Timber Run, one carrying a paid sled kit and one with a working axe.
export async function haul(d, a, b, report) {
  const started = a.s.stock.wood
  const record = (report.haul = { peak: 0 })
  await pressToPlace(d, a, 'sled')
  const origin = a.s.sleds[0]
  const source = patches
    .filter((q) => q.item === 'wood' && q.capacity === 16 && a.s.patches[q.id] >= 16)
    .sort((u, v) => dist(u, origin) - dist(v, origin))[0]
  const start = b.s.now
  assert(b.s.patches[source.id] >= 16)
  const runner = () => a.s.sleds[0]
  if (report.mode === 'descent') {
    await go(a, origin.x + 2.58, origin.z - 1.33, 0.18)
    // Watch the space between the axe and the sled so even the near
    // end of Blue's walk is clear of Red's hat.
    await look(a, -1.594, 22)
    await shot(a, 'woodcutters')
  } else await go(a, origin.x + 2.56, origin.z + 0.13)
  for (let i = 0; i < 4; i++) {
    await equip(b, 'axe')
    await collect(b, source)
    if (!i) await shot(b, 'chopped')
    await walkTo(b, { x: runner().x - 0.95, z: runner().z - 0.89 })
    await face(b, runner())
    await action(b, 'sled')
    await same(d, (q) => cargoSize(q.s.sleds[0]) === 4 * (i + 1), 'load sled')
  }
  record.loading = (a.s.now - start) / 1000
  assert.equal(a.s.patches[source.id], 0)
  await walkTo(a, { x: runner().x, z: runner().z - 1.51 })
  await face(a, runner())
  // A woodcutter can still be dodging a crow. Wait for the jump to end
  // before boarding, as required by the regular sled controls.
  await until(() => !a.p.y)
  await key(a, 'g')
  await same(d, (q) => q.s.sleds[0].pusher === a.p.id, 'push')
  await until(() => !b.p.y)
  await key(b, 'v')
  await same(d, (q) => q.s.sleds[0].riders.length === 1, 'board')
  await look(b, Math.PI)
  // Passenger input must not arm a coast for the upcoming handoff.
  await keys(b, 'w')
  await until(() => b.input?.z > 0.9, 1500, 'passenger W')
  await keys(b)
  await until(() => b.input?.z === 0, 1500, 'passenger released W')
  assert(!b.input.coast)
  await keys(a, 'w')
  await until(() => runner().z > origin.z + 2.52, 2200, 'motion while pushing')
  await keys(a)
  await same(d, (q) => q.s.sleds[0].gliding, 'downhill glide on both clients')
  const pushing = shots([a, b], 'pushing')
  await keys(a, 's')
  await until(() => runner().vz < 1, 1500, 'braking for the seat change')
  await keys(a)
  await pushing
  assert.doesNotMatch(await b.page.textContent('#prompt'), /WASD Steer/)
  await key(a, 'g')
  await same(d, (q) => !q.s.sleds[0].pusher, 'release')
  await key(a, 'v')
  await same(d, (q) => q.s.sleds[0].riders.length === 2, 'two riders')
  assert.equal(runner().riders[0], b.p.id)
  await rest()
  await shots([a, b], 'riding')
  assert.match(await b.page.textContent('#prompt'), /WASD Steer/)
  await look(a, 1.725, 29)
  await rest()
  await shot(a, 'side')
  await look(a, Math.PI, 0)
  const departure = a.s.now
  // Some generated bends have points a few centimetres apart. Look
  // several metres ahead so the rider never steers back up the hill.
  const points = []
  for (const v of [...routes.timber, ...routes.lane.slice(1, -2)])
    if (v.z > runner().z && dist(points.at(-1) ?? runner(), v) >= 4.5) points.push(v)
  points.push(routes.lane.at(-2))
  const photos = []
  for (const [i, q] of points.entries()) {
    await guide(b, q, i === points.length - 1 ? 0.69 : 2.1, record)
    if (report.mode === 'descent') {
      const v = runner()
      const route = (record.route ??= [])
      route.push({
        seconds: (b.s.now - departure) / 1000,
        x: v.x,
        z: v.z,
        speed: Math.hypot(v.vx, v.vz),
        riders: v.riders.length,
        load: cargoSize(v),
      })
    }
    if ([0, 4, 7, 9].includes(i)) photos.push(shot(b, 'ride-' + i))
  }
  await keys(b)
  await Promise.all(photos)
  await sleep(630)
  if (dist(runner(), chest) > 5.22) {
    await guide(b, { x: -5.33, z: -5.93 }, 0.468, record)
    await sleep(560)
  }
  record.ride = (a.s.now - departure) / 1000
  record.load = cargoSize(runner())
  assert.equal(record.load, 16)
  assert(record.peak > 6)
  await shot(b, 'chest-side')
  assert.match(target(b.p, b.s).label, /Unload/)
  await action(b, 'sled')
  await same(
    d,
    (q) => q.s.stock.wood === started + 16 && !q.s.sleds[0].cargo.length,
    'unload all 16',
  )
  await b.page.waitForFunction(() => /Dismount/.test(document.querySelector('#prompt').textContent))
  assert.doesNotMatch(await b.page.textContent('#prompt'), /Push|Ride/)
  await key(a, 'v')
  await key(b, 'v')
  await same(d, (q) => !q.s.sleds[0].riders.length, 'dismount')
  await walkTo(a, { x: -5.761, z: 1.027 })
  if (report.mode === 'descent') await face(a, runner(), 41)
  else await look(a, 0, 118)
  await rest()
  await shot(a, 'tracks')
  console.log('16 logs hauled by two riders', record)
}
async function stacking(d, report, t) {
  const { crew } = d
  for (let i = crew.length; i < 6; i++) await d.open(crew[0].page.url(), i)
  await same(d, (q) => Object.keys(q.s.players).length === 6, 'six elves')
  const x = 4.31,
    z = 13.46
  await Promise.all(crew.map((a) => mark(t, a, x, z - a.i * 1.21, 0)))
  // Begin with the top pair, then lift the standing base of each stack.
  for (let i = 4; i >= 0; i--) {
    await key(crew[i], 'q')
    await same(d, (a) => a.s.players[crew[i + 1].p.id].on === crew[i].p.id, 'lift ' + i)
  }
  await rest()
  await keys(crew[0], 'w')
  await sleep(560)
  await shots([crew[0], crew[3], crew[5]], 'six-high')
  await keys(crew[0])
  assert(crew[5].p.y > 8.7)
  report.lift = { count: crew.length, height: crew[5].p.y }
  const base = crew[0],
    top = crew[5]
  const high = pineSpot(2)
  const low = patches
    .filter((q) => q.item === 'stick')
    .sort((a, b) => dist(a, high) - dist(b, high))[0]
  await mark(t, base, low.x, low.z - 1.65, low)
  await face(top, low)
  await rest()
  assert.match(target(top.p, top.s).blocked, /Climb down/)
  // Inventory scales to the crew at dawn, before the four late arrivals.
  const sticks = top.s.patches[low.id]
  assert(sticks > 0)
  await key(top, 'e')
  await rest()
  assert(!top.p.hand)
  assert.equal(top.s.patches[low.id], sticks)
  // Lower the top three elves so the remaining stack can pick the upper bough.
  const picker = crew[2]
  await key(picker, 'q')
  await same(d, (a) => !a.s.players[crew[3].id].on, 'lower to three elves')
  await walkTo(base, { x: high.x, z: high.z + 1.65 }, 0.21, true, crossesIce)
  await Promise.all([
    look(base, bearing(base.p, high) - 0.4, -102),
    look(crew[1], bearing(crew[1].p, high) + 0.38),
    look(picker, bearing(picker.p, high) - 0.44, 40),
  ])
  await rest()
  assert.equal(target(picker.p, picker.s).patch?.id, high.id)
  await shots([base, crew[1], picker], 'bough')
  await use(picker)
  await same(
    d,
    (a) =>
      a.s.players[picker.p.id].hand?.items[0] === 'cone' &&
      a.s.patches[high.id] === high.capacity - 1,
    'pinecone from the highest bough',
  )
  report.lift.harvest = {
    height: picker.p.y,
    patch: high.id,
    by: picker.p.name,
    item: picker.p.hand,
  }
  await shot(picker, 'high-cone')
  const { item } = report.lift.harvest
  const fallen = (a) => a.s.dropped.find((g) => g.item.id === item.id)
  await key(picker, 'x')
  await same(d, (a) => fallen(a)?.height === picker.p.y, 'drop from shoulder height')
  const falling = fallen(base)
  report.lift.airtime = flightTime(falling)
  assert(report.lift.airtime > tune.flight)
  await sleep(382)
  await shot(crew[1], 'falling')
  await key(base, 'q')
  await same(d, (a) => Object.values(a.s.players).every((p) => !p.y && !p.on), 'safe lowering')
  await until(() => base.s.now >= falling.at + report.lift.airtime)
  await rest()
  // The riders can jostle the base past the landing spot as they step down.
  await face(base, falling)
  await action(base, 'drop')
  await same(
    d,
    (a) => !fallen(a) && a.s.players[base.p.id].hand?.id === item.id,
    'recover high cone',
  )
  report.lift.recovered = base.p.hand
  await shot(base, 'lowered')
  console.log('lift and lower, all six')
}
async function morning(d, report, t) {
  const [a] = d.crew
  const before = a.s
  t.advance(t.s.deadline - t.s.now + 40)
  await phase(d.crew, 'tally')
  t.advance(tune.tally + 50)
  await phase(d.crew, 'snowflake')
  await Promise.all(d.crew.map((q) => q.page.click('[data-ready]')))
  await phase(d.crew, 'working')
  await sleep(1500)
  await same(d, (q) => q.s.day === 4, 'dawn')
  assert.deepEqual(a.s.defenses, before.defenses)
  assert.deepEqual(a.s.stock, before.stock)
  assert.equal(a.s.sleds.length, before.sleds.length)
  assert.equal(a.s.sleds[0].x, before.sleds[0].x)
  await mark(t, a, -5.761, 1.027, 0)
  if (report.mode === 'descent') await face(a, runner(), 41)
  else await look(a, 0, 118)
  await rest()
  await shot(a, 'fresh-snow')
  report.morning = { defenses: a.s.defenses.length, sleds: a.s.sleds.length, day: a.s.day }
}
export async function field(d, report, t) {
  t.change((s) => {
    s.day = 3
    s.bank = 2
    s.score = 40
    s.delivered = 9
    s.orders = [
      { day: 1, kind: 'car', qty: 3, done: 3 },
      { day: 2, kind: 'train', qty: 4, done: 4 },
      { day: 3, kind: 'bird', qty: 4, done: 2 },
      { day: 3, kind: 'robot', qty: 3, done: 0 },
    ]
    s.owned = [...designIds]
    for (const k of Object.keys(s.stock)) s.stock[k] = 25
    s.patches.wood = s.patches.berry = 0
  })
  await same(d, (q) => q.s.day === 3, 'field setup')
  await defenses(d, report, t)
  await combat(d, report, t)
  await sled(d, report, t)
  await stacking(d, report, t)
  await morning(d, report, t)
}

// In a separate room supply only designs and ingredients. Inspect both sides
// before and after live shots, including indirect harm and a clear throw.
export async function aim(d, report, t) {
  const [a, b] = d.crew
  t.change((s) => {
    s.day = 3
    s.orders = [{ day: 3, kind: 'robot', qty: 2, done: 0 }]
    s.owned = [...designIds]
    for (const k of Object.keys(s.stock)) s.stock[k] = 12
  })
  await same(d, (q) => q.s.day === 3, 'practice yard')
  const check = async (name, expected) => {
    await rest()
    const label = await a.page.locator('#context .exposed').allTextContents()
    assert.deepEqual(label, expected ? [expected] : [])
    assert.equal(await a.page.locator('#dot.risk').count(), Number(!!expected))
    assert.equal(await b.page.locator('#dot.risk').count(), 0)
    assert.equal(
      await a.page.locator('#labels .exposed').count(),
      Number(!!expected?.includes('Blue')),
    )
    await shots(d.crew, name)
    report.warnings.push({ name, label })
  }
  report.warnings = []
  await make(a, 'shotgun')
  await positioning(d, t, [3.2, 12, 0], [5.25, 6.61, Math.PI])
  await check('spread', 'Friendly fire · Blue')
  await key(a, 'c')
  await same(d, (q) => q.s.players[b.p.id].hp === 75, 'spread can hit Blue')
  await stow(a)
  await make(a, 'bow')
  await positioning(d, t, [10, 7.5, Math.PI / 2], [18.64, 10, -0.45])
  await check('powder', 'Friendly fire · Blue')
  await lightPowder(d, report)
  await stow(a)
  await make(a, 'grenade')
  await positioning(d, t, [4.1, 14, 0], [7.49, 5.4, Math.PI])
  await check('in-circle', 'Friendly fire · Blue')
  await positioning(d, t, [8.17, 14, 0], [1.5, 6, Math.PI])
  await check('clear')
  const life = b.p.hp
  await key(a, 'c')
  await same(
    d,
    (q) => !q.s.players[a.p.id].hand && q.s.flashes.some((e) => e.kind === 'blast'),
    'grenade thrown',
  )
  await shot(a, 'thrown')
  assert(b.p.hp >= life)
  await make(a, 'grenade')
  await positioning(d, t, [-13.5, 0.32, 0], [2.13, 4.5, Math.PI])
  await check('wall', 'Blast zone · You')
  await key(a, 'c')
  await same(d, (q) => q.s.players[a.p.id].hp === 38, 'rebound harms thrower')
  report.damage = { spread: 25, chain: report.powder.before[1], self: 62 }
}
