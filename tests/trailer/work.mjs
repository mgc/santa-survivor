import {
  action,
  assert,
  deliver,
  dist,
  face,
  go,
  key,
  keys,
  look,
  phase,
  route,
  sleep,
  target,
  until,
  use,
} from '../driver.mjs'
import { pineSpot } from '../journey.mjs'
import { guide } from '../field.mjs'
import { designs } from '../../src/game/designs.ts'
import { bowMat, mill, paperMat, routes, tree, wrap } from '../../src/game/yard.ts'
import { timberTarget } from '../../src/game/timber.ts'
import { toolSite } from '../../src/game/interaction.ts'
import { cycle } from '../../src/game/machine.ts'
import { stage } from '../../src/game/orders.ts'
import { cargoSize } from '../../src/game/hauling.ts'
import { both, grown, pan, patch, places, runner, weapon } from './stage.mjs'

// A sunny opening frame with the workshop, the cabin and three runners.
async function morning(d, t) {
  const [red, blue, green] = d.crew
  t.change((s) => {
    s.weather = 'sun'
  })
  await places(d, t, [1.2, 19.9, -0.165, -41], [-3.06, 19.43, -0.026], [4.63, 19.78, 0.087])
  return async (mark) => {
    await sleep(610)
    mark('turn')
    const turn = pan(red, 46, 59, 3060)
    await keys(blue, 'w')
    await sleep(169)
    await keys(green, 'w')
    await sleep(245)
    mark('run')
    await keys(red, 'w')
    await sleep(780)
    await key(blue, 'Space')
    await sleep(392)
    await key(green, 'Space')
    await sleep(384)
    await key(red, 'Space')
    mark('jump')
    await turn
    await sleep(1250)
    await Promise.all([keys(red), keys(blue), keys(green)])
    await sleep(680)
  }
}
// Red's notch decides the direction of the fall. Blue breaks the hinge
// while Red steps out of the way. Cut on the second blow to a wide angle.
async function timber(d, t) {
  const [red, blue] = d.crew
  const tree = patch('wood6')
  t.change((s, crew) => {
    grown(s)
    for (const p of crew.slice(0, 2)) weapon(s, p, 'axe')
  })
  await places(d, t, [8.4, -83.42, tree, -34], [14.08, -79.08, -0.6, -28])
  const bole = (a) => a.s.timber[tree.id]
  return async (mark, log) => {
    await sleep(468)
    // Follow Blue into the first swing. Red holds the notch line.
    const join = go(blue, 11.67, -82.48, 0.22)
    await sleep(573)
    assert.equal(toolSite(red.p, target(red.p, red.s)), tree.id)
    mark('axe')
    await key(red, 'c')
    await both(d, (a) => bole(a)?.notch, 2000, 'notch')
    await Promise.all([join, sleep(650)])
    assert.equal(toolSite(blue.p, target(blue.p, blue.s)), tree.id)
    mark('split')
    await key(blue, 'c')
    await both(d, (a) => bole(a)?.fall, 2000, 'fall')
    await sleep(175)
    // Arc around opposite ends as the tree comes down.
    const clear = Promise.all([
      route(red, [9.4, -80.9], [7.05, -78.24], [4.5, -79.06], [5.39, -79.67]),
      route(blue, [13.45, -81.29], [13.09, -78.42], [11.17, -79.09], [10.39, -79.84]),
    ])
    await until(() => red.s.now >= bole(red).fall.impact)
    mark('crash')
    await both(d, (a) => bole(a).fall.settled)
    const { hits, at, impact } = bole(red).fall
    await clear
    assert.deepEqual(hits, [])
    log.tree = {
      site: tree.id,
      cutters: [red.p.name, blue.p.name],
      fallMs: Math.round(impact - at),
    }
    // Buck the log from both ends. The notch left one piece; collect
    // that one and seven more to fill both elves' arms.
    const aim = (a) => timberTarget(a.s, tree, a.p)
    const steps = async (a, x, z) => {
      await go(a, x, z, 0.285)
      await face(a, aim(a))
    }
    await Promise.all([steps(red, 5.38, -80.22), steps(blue, 9.14, -81.82)])
    mark('buck')
    const chops = async (a, n) => {
      for (let i = 0; i < n; i++) {
        await key(a, 'c')
        await sleep(756)
      }
    }
    await Promise.all([chops(red, 4), sleep(342).then(() => chops(blue, 3))])
    const pieces = () => red.s.dropped.filter((q) => q.source === tree.id)
    await until(() => pieces().length === 8, 2450, 'eight pieces')
    mark('gather')
    for (let j = 0; j < 4; j++) {
      await Promise.all(
        d.crew.map(async (a) => {
          if (!target(a.p, a.s)?.drop) {
            const q = pieces().sort((l, r) => dist(a.p, l) - dist(a.p, r))[0]
            if (dist(a.p, q) > 2.1) await go(a, q.x, q.z, 1.3)
            await face(a, q)
          }
          await use(a)
          await until(
            () => a.p.hand?.items?.length === j + 1,
            1250,
            'log ' + j + ' for ' + a.p.name,
          )
        }),
      )
    }
    mark('bundles')
    log.tree.loads = d.crew.map((a) => a.p.hand.items.length)
    await Promise.all([go(red, 10.18, -78.84), go(blue, 13.55, -78.71)])
    await sleep(485)
  }
}

// Start with half a load. Both elves carry four logs and use the same
// sled before taking their seats in the order seen on the downhill run.
async function load(d, t) {
  const [red, blue] = d.crew
  t.change((s, [r, b]) => {
    grown(s)
    const v = runner(s, 12, -77.42)
    r.hand = v.cargo.pop()
    b.hand = v.cargo.pop()
  })
  await places(d, t, [13.65, -84.31, Math.PI, 22], [10.38, -83.1, Math.PI])
  return async (mark, log) => {
    await sleep(790)
    const size = (a) => cargoSize(a.s.sleds[0])
    log.loads = [size(red)]
    mark('haul')
    const walk = async (a, pause, count) => {
      await sleep(pause)
      await keys(a, 'w')
      await until(() => a.p.z > -78.96, 2000, 'approach sled')
      await keys(a)
      await sleep(246)
      mark('load' + count)
      await action(a, 'sled')
      await both(d, (q) => size(q) === count, 1500, 'load ' + count)
      log.loads.push(size(a))
    }
    await Promise.all([walk(blue, 0, 12), walk(red, 192, 16)])
    await sleep(245)
    mark('board')
    for (const a of [blue, red]) {
      await key(a, 'v')
      await both(d, (q) => q.s.players[a.id].sled)
      await sleep(321)
    }
    assert.deepEqual(red.s.sleds[0].riders, [blue.id, red.id])
    await sleep(1100)
  }
}
async function orchard(d, t) {
  const [red, blue] = d.crew
  t.change(grown)
  const cone = pineSpot(1)
  await places(d, t, [cone.x, cone.z + 1.7, 0, -40], [cone.x, cone.z + 0.65, 0, -6])
  return async (mark, log) => {
    await sleep(1400)
    mark('lift')
    await key(red, 'q')
    await both(d, (a) => a.s.players[blue.p.id].on === red.p.id, 1900, 'standing on Red')
    await sleep(1040)
    if (d.seat === 1) await d.frame('trim')
    await sleep(975)
    const q = target(blue.p, blue.s)
    assert.equal(q?.patch?.id, cone.id)
    assert(!q.blocked)
    mark('pick')
    await key(blue, 'e')
    await both(d, (a) => a.s.players[blue.p.id].hand?.items?.[0] === 'cone', 1500, 'pine cone')
    log.cone = { id: q.patch.id, height: blue.p.y, held: blue.p.hand }
    await sleep(840)
    await d.frame()
    await sleep(510)
    await keys(red, 's')
    await sleep(738)
    await keys(red)
    await sleep(650)
    await key(red, 'q')
    await sleep(1390)
  }
}
// The same route as the long sled test. The passenger's view can turn
// without affecting the driver. No input here changes the speed limit.
async function ride(d, t, reverse = false) {
  const [red, blue] = d.crew
  t.change((s) => {
    grown(s)
    s.patches.fallen0 = 0
    runner(s, 12, -77.42)
  })
  await places(
    d,
    t,
    [13.61, -78.5, Math.PI, 18],
    [10.55, -78.5, Math.PI],
    ...(d.crew.length === 3 ? [[-8.66, -22.9, 0.315, -38]] : []),
  )
  await key(blue, 'v')
  await until(() => blue.p.sled)
  await key(red, 'v')
  await both(d, (q) => q.s.sleds[0].riders.length === 2)
  if (reverse) await look(red, -0.85, -140)
  await sleep(770)
  const follow = () => blue.s.sleds[0]
  return async (mark, log) => {
    await sleep(780)
    const turns = reverse ? undefined : pan(red, 129, 0, 2380)
    await sleep(636)
    mark('push')
    const pts = [...routes.timber.slice(1), ...routes.lane.slice(1, -1)]
    log.path = []
    let returnPan
    log.peak = 0
    for (const [j, to] of pts.entries()) {
      // W starts a glide. Follow the bends with the mouse as in the full haul test.
      const bend = j === 5 || j === 6
      await guide(blue, to, j === pts.length - 1 ? 0.49 : bend ? 1.23 : 0.99, log)
      mark('gate' + j)
      const v = follow()
      log.path.push({
        x: v.x,
        z: v.z,
        speed: Math.hypot(v.vx, v.vz),
        riders: v.riders.length,
        load: cargoSize(v),
      })
      if (j === 4) {
        await turns
        returnPan = reverse ? pan(red, 344, 0, 2420) : pan(red, -136, 28, 2030)
        // A loaded sled now reaches over 20 m/s on this grade. Tap the
        // brake before the S-bend and start both turns a little earlier.
        await keys(blue, 's')
        await until(() => Math.hypot(follow().vx, follow().vz) < 8, 1000, 'brake before bend')
        await keys(blue)
      }
    }
    await returnPan
    await sleep(1221)
    assert(log.path.every((p) => p.riders === 2 && p.load === 16))
  }
}

// Let one paid job finish normally. Keep the same toy identity from
// its last few seconds in the mill through the delivery at the fir.
async function workshop(d, t, single = false) {
  const [red, blue] = d.crew
  const s = t.s
  grown(s)
  // Start on Fancy paper. A fresh seat otherwise picks the quick bag.
  s.owned = s.owned.filter((id) => !['walk', 'shoes', 'bag'].includes(id))
  // The short cut stays with Red. With one paper station the finished
  // gift returns to the wrapper's hands automatically.
  if (single) {
    s.owned = s.owned.filter((id) => id !== 'ribbon')
    t.crew[0].pack[0] = { kind: 'scissors', id: ++s.serial }
  }
  // Blue collects the loose robot by the bench while Red takes the new one.
  for (let i = 0; i < 13; i++)
    stage(s, {
      kind: i < (single ? 3 : 2) ? 'robot' : 'car',
      id: ++s.serial,
      wrap: i % 3 ? 'basic' : 'fancy',
      ...(i % 3 === 2 && { bow: true }),
    })
  s.made = 14
  const ready = { id: ++s.serial, kind: 'robot' }
  s.dropped.push({ x: 2.57, z: -4.47, from: { x: 2.57, z: -4.47 }, item: ready, at: s.now - 1200 })
  weapon(s, t.crew[1], 'wand')
  await places(d, t, [7.3, 2.63, 0, -10], [5.59, -5.15, mill])
  const id = ++s.serial
  s.mill.running = {
    id,
    kind: 'robot',
    finish: s.now + 6000,
    duration: cycle(s, 'robot'),
    lastBoost: 0,
  }
  await both(d, (a) => a.s.mill.running?.id === id)
  return async (mark, log) => {
    await sleep(630)
    mark('work')
    const approach = (async () => {
      await sleep(1050)
      mark('rush')
      await go(red, 7.3, -4.57, 0.23)
    })()
    for (let i = 0; i < 6; i++) {
      await key(blue, 'c')
      if (i < 5) await sleep(556)
    }
    await both(d, (a) => a.s.mill.output[0]?.id === id, 7500, 'robot in chute')
    await approach
    mark('chute')
    if (single) return followRed(d, mark, log, id, ready.id)
    const partner = (async () => {
      await go(blue, 2.66, -4.67, 0.23)
      await action(blue, 'drop')
      await until(() => blue.p.hand?.id === ready.id)
      mark('parcel')
      await go(blue, 9.1, -4.73, 0.25)
      await go(blue, wrap.x - 0.97, wrap.z + 1.93, 0.15)
      await face(blue, paperMat)
    })()
    await sleep(474)
    await action(red, 'mill')
    await until(() => red.p.hand?.id === id)
    mark('carry')
    await sleep(361)
    await go(red, wrap.x + 0.66, wrap.z + 1.86, 0.14)
    await sleep(306)
    await partner
    await face(red, paperMat)
    await action(red, 'wrap')
    await until(() => red.s.fold?.toy.wrap === 'fancy', 5200, 'paper folded')
    await action(red, 'wrap')
    await until(() => red.p.hand?.id === id)
    await face(red, bowMat)
    // One continuous shot of two live stations, then follow both toys.
    mark('fold')
    await Promise.all([key(red, 'e'), key(blue, 'e')])
    await both(
      d,
      (a) => a.s.tying?.toy.id === id && a.s.fold?.toy.id === ready.id,
      2200,
      'both mats',
    )
    log.stations = { paper: ready.id, bow: id }
    mark('both')
    await both(d, (a) => a.s.tying?.toy.bow && a.s.fold?.toy.wrap === 'fancy', 5200, 'both wrapped')
    mark('ribbon')
    await sleep(290)
    await Promise.all([key(red, 'e'), key(blue, 'e')])
    await both(
      d,
      (a) => a.s.players[red.id].hand?.bow && a.s.players[blue.id].hand?.wrap,
      2300,
      'two parcels',
    )
    mark('wrapped')
    await Promise.all(d.crew.map((a) => keys(a, 's')))
    await sleep(365)
    await Promise.all(d.crew.map((a) => keys(a)))
    const relay = (async () => {
      await go(blue, tree.x - 1.45, tree.z + 2.74, 0.18)
      await face(blue, tree)
      await deliver(blue)
      mark('blueGift')
      await go(blue, 19.76, 1.45, 0.25)
    })()
    await pan(red, 128, -47, 885)
    await go(red, tree.x - 2.82, tree.z + 1.4, 0.28)
    await face(red, tree)
    mark('fir')
    await sleep(671)
    assert.equal(red.p.hand.id, id)
    await deliver(red)
    mark('gift')
    await both(
      d,
      (a) => a.s.parked.some((g) => g.id === id && g.forDay === 4),
      2000,
      'parcel at the fir',
    )
    log.present = red.s.parked.find((g) => g.id === id)
    await relay
    // Jump together as the last package lights up the tree.
    const star = pan(red, 58, -47, 2040)
    await sleep(230)
    await Promise.all([key(red, 'Space'), key(blue, 'Space')])
    mark('cheer')
    await sleep(525)
    await Promise.all([keys(red, 's'), keys(blue, 'd')])
    await star
    await Promise.all([keys(red), keys(blue)])
    log.partner = red.s.parked.find((g) => g.id === ready.id)
    assert.equal(log.partner.forDay, 4)
    assert(red.s.orders[0].done === 4)
    await sleep(850)
  }
}

// Follow one robot to the tree. Blue crosses the background with the next toy.
async function followRed(d, mark, log, id, nextId) {
  const [red, blue] = d.crew
  const bringNextToy = async () => {
    await go(blue, 2.66, -4.67, 0.23)
    await action(blue, 'drop')
    await until(() => blue.p.hand?.id === nextId, 2000, 'second toy')
    await until(() => red.s.fold?.toy.id === id, 5400, 'Red at the paper')
    await sleep(235)
    mark('background')
    await go(blue, 9.4, -4.79, 0.25)
    await go(blue, wrap.x - 1.08, wrap.z + 1.94, 0.22)
    await face(blue, paperMat)
    assert.equal(blue.p.hand?.id, nextId)
    assert(!blue.p.hand.wrap)
    log.next = { id: nextId, kind: blue.p.hand.kind, approach: dist(blue.p, paperMat) }
    mark('next')
  }
  const wrapRobot = async () => {
    await sleep(350)
    await action(red, 'mill')
    await until(() => red.p.hand?.id === id)
    log.robot = id
    mark('carry')
    await sleep(160)
    await go(red, wrap.x + 0.69, wrap.z + 1.9, 0.16)
    await face(red, paperMat)
    mark('fold')
    await action(red, 'wrap')
    await until(
      () => red.s.fold?.toy.id === id && red.p.hand?.kind === 'scissors',
      2400,
      'start snipping',
    )
    for (let i = 0; i < 3; i++) {
      await sleep(i === 0 ? 300 : 555)
      await key(red, 'c')
    }
    await both(d, (a) => a.s.players[red.id].hand?.wrap === 'fancy', 4100, 'wrapped robot')
    assert.equal(red.p.hand.id, id)
    mark('wrapped')
    await sleep(204)
    await keys(red, 's')
    await sleep(335)
    await keys(red)
    await pan(red, 276, -47, 660)
    await go(red, tree.x - 2.82, tree.z + 1.4, 0.28)
    await face(red, tree)
    mark('fir')
    await sleep(395)
    assert.equal(red.p.hand.id, id)
    await deliver(red)
    mark('gift')
    await both(
      d,
      (a) => a.s.parked.some((g) => g.id === id && g.forDay === 4),
      2000,
      'one gift at the tree',
    )
    log.present = red.s.parked.find((q) => q.id === id)
    assert.equal(red.s.orders[0].done, 4)
    const star = pan(red, 52, -45, 1720)
    await sleep(210)
    await key(red, 'Space')
    mark('cheer')
    await star
    await sleep(465)
  }
  await Promise.all([bringNextToy(), wrapRobot()])
}

// Blue watches a full load of ore cross the yard. The unlit barrel
// detonates on collision from ordinary movement input.
async function collision(d, t) {
  const [red] = d.crew
  const s = t.s
  grown(s)
  const barrel = s.barrels.find((b) => b.x < 0)
  const sled = runner(s, -10.85, barrel.z)
  sled.yaw = -Math.PI / 2
  for (const bundle of sled.cargo) bundle.items.fill('ore')
  await places(d, t, [-9.4, barrel.z, sled.yaw], [-14.85, 10.55, 0.05, -25])
  await key(red, 'g')
  await both(d, (a) => a.s.sleds[0].pusher === red.p.id)
  return async (mark, log) => {
    await sleep(1210)
    mark('run')
    // End left of Blue’s cap so the barrel stays visible until contact.
    const panToGate = pan(d.viewer, -54, 5, 1080)
    await keys(red, 'w')
    await both(
      d,
      (a) => a.s.flashes.some((f) => f.kind === 'blast' && f.barrelId === barrel.id),
      1750,
      'impact',
    )
    mark('impact')
    await keys(red)
    assert.equal(red.p.hp, 0)
    assert(!red.s.flashes.some((f) => f.kind === 'fuse'))
    log.hp = red.p.hp
    log.cargo = cargoSize(red.s.sleds[0])
    await panToGate
    await sleep(2100)
  }
}
async function hurry(d, t) {
  const [red, blue] = d.crew
  const s = t.s
  grown(s)
  s.made = 3
  for (const wrap of ['fancy', 'ribbon']) stage(s, { kind: 'robot', id: ++s.serial, wrap })
  const id = ++s.serial
  t.crew[0].hand = { kind: 'robot', wrap: 'ribbon', id }
  await places(d, t, [10.54, 4.55, 0.18], [12.02, 4.07, { x: 10.54, z: 4.55 }])
  return async (mark, log) => {
    await sleep(840)
    mark('slap')
    await key(blue, 'f')
    await until(() => red.s.dropped.some((drop) => drop.item.id === id), 2000, 'slapped parcel')
    mark('lost')
    await sleep(901)
    const gift = red.s.dropped.find((drop) => drop.item.id === id)
    await go(blue, gift.x, gift.z, 0.85)
    await action(blue, 'drop')
    await until(() => blue.p.hand?.id === id)
    mark('found')
    await sleep(440)
    const tracking = pan(red, 124, -12, 1890)
    await go(blue, 15.91, -0.82)
    await deliver(blue)
    mark('gift')
    log.present = blue.s.parked.at(-1)
    await tracking
    await sleep(1830)
  }
}
// Buy the bow on the final shared upgrade screen. Both clients must
// receive the choice and the new balance before the cut to the storm.
async function windowScene(d, t, day = 4) {
  const [red, blue] = d.crew
  t.change((s) => {
    grown(s)
    if (day === 9) s.days = 12
    s.orders[0].day = s.day = day
    s.owned = [
      'basic',
      'wooden',
      'fancy',
      'ribbon',
      'bag',
      'mechanical',
      'electronic',
      'swiftMill',
      'axe',
      'pickaxe',
      'wand',
      'walk',
      'sled',
      'cane',
      'sword',
    ]
    // Four robots earn four production points, four delivery points and two paper bonuses.
    s.bank = 0
    s.score = s.owned.reduce((n, id) => n + designs[id].price, s.bank)
    s.delivered = 39
    s.made = 4
    for (const wrap of ['fancy', 'fancy', 'basic', 'basic']) {
      stage(s, { kind: 'robot', id: ++s.serial, wrap })
    }
  })
  await places(d, t, [3.5, 15.47, 0], [-0.71, 14.1, 0])
  await d.frame('desk')
  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'tally')
  t.advance(t.s.deadline - t.s.now - 2350)
  return async (mark, log) => {
    log.points = red.s.tally.earned
    await phase(d.crew, 'snowflake', 9000)
    mark('dream')
    const node = red.page.locator('[data-node=bow]')
    await red.page.locator('#snowflake .night-head').waitFor()
    // Give the cabin a frame to paint after the simulation enters night.
    await red.page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    )
    mark('upgrade')
    const bank = red.s.bank
    assert.equal(red.s.day, day)
    assert.equal(bank, designs.bow.price)
    await sleep(608)
    await node.hover()
    await sleep(764)
    await node.click()
    await red.page.locator('[data-node=bow][aria-pressed=true]').waitFor()
    mark('select')
    await red.page.mouse.move(80, 860)
    await sleep(545)
    const unlock = red.page.locator('[data-buy=bow]')
    await unlock.hover()
    await sleep(354)
    await unlock.click()
    await both(d, (a) => a.s.chosen.bow === 'Red' && a.s.bank === bank - designs.bow.price)
    await red.page.locator('[data-node=bow].tonight').waitFor()
    mark('buy')
    log.upgrade = {
      day: red.s.day,
      design: 'bow',
      chosenBy: blue.s.chosen.bow,
      price: bank - blue.s.bank,
      remaining: blue.s.bank,
    }
    // Hold the gold crystal's confirmation across Blue's ready vote.
    await node.hover()
    await sleep(561)
    await blue.page.click('button[data-ready]')
    await both(d, (a) => a.s.players[blue.id].ready)
    mark('ready')
    await sleep(788)
    await red.page.mouse.move(80, 860)
    await sleep(802)
    await red.page.click('button[data-ready]')
    await both(d, (a) => a.s.owned.includes('bow') && a.s.day === day + 1)
    mark('dawn')
    log.upgrade.owned = red.s.owned.includes('bow')
    await sleep(1420)
  }
}

export const afternoon = {
  workshop: { setup: workshop },
  parcel: { setup: (d, t) => workshop(d, t, true) },
  hurry: { setup: hurry },
  collision: { seat: 1, setup: collision },
  window: { setup: windowScene },
  latebow: { setup: (d, t) => windowScene(d, t, 9) },
  morning: { players: 3, setup: morning },
  timber: { seat: 1, setup: timber },
  falling: { setup: timber },
  loading: { setup: load },
  orchard: { setup: orchard },
  'pine-cone': { seat: 1, setup: orchard },
  sled: { setup: ride },
  downhill: { setup: (d, t) => ride(d, t, true) },
  riders: { seat: 1, setup: ride },
  crossing: { players: 3, seat: 2, setup: ride },
}
