// Additional takes for the two gameplay trailers. All cuts are tied to simulation events.
import {
  assert,
  bearing,
  dist,
  face,
  go,
  key,
  keys,
  look,
  sleep,
  target,
  until,
} from '../driver.mjs'
import { both, grown, pan, places, runner, weapon } from './stage.mjs'
import { approachVein, blizzard } from './winter.mjs'
import { iceSeeds } from '../ice-seeds.ts'
import { freezing } from '../../src/game/ice.ts'
import { pond } from '../../src/game/terrain.ts'
import { wispAt, wispSites } from '../../src/game/wisps.ts'
import { oreVeins, redwoods } from '../../src/game/yard.ts'
import { toolSite } from '../../src/game/interaction.ts'
import { cargoSize } from '../../src/game/hauling.ts'
import { atRest, newHorse, fullGallop } from '../../src/game/horse.ts'
import {
  cannonSite,
  newCannon,
  newSaw,
  offset,
  sawSlots,
  station,
} from '../../src/game/cannon-body.ts'
import { forward } from '../../src/game/geometry.ts'
import { sawDelay, sawWork } from '../../src/game/saw.ts'
import { spawnPresent, presentSpots } from '../../src/game/big-present.ts'
import { stage } from '../../src/game/orders.ts'

// Give Blue two cautious steps to hear the ice. On the short route Blue
// carries the wisp back to shore. In the longer take the fourth step gives way.
async function marshfire(d, t, returning = false) {
  const [red, blue] = d.crew
  t.change((s) => {
    grown(s)
    s.owned = s.owned.filter((id) => !['walk', 'shoes'].includes(id))
  })
  t.advance(t.s.deadline - t.s.now - 26300)
  t.change((s) => {
    s.enemies = []
    for (const [i, site] of wispSites.entries())
      s.patches[site.id] = Number([0, 2, 4, 6, 8, 9].includes(i))
  })
  const { x, z } = pond
  const seed = returning ? iceSeeds.safe : 36
  await places(d, t, [x - 4.2, z + 6.56, 0.59, -18, iceSeeds.safe], [x, z + 7.47, 0, -46, seed])
  const light = () => wispAt(blue.s, wispSites[0])
  return async (mark, log) => {
    assert(blue.s.dusk)
    await sleep(630)
    mark('shore')
    await keys(blue, 'w')
    await until(() => blue.p.iceSteps > 0, 1900, 'creak')
    mark('creak')
    await keys(blue)
    await sleep(598)
    const drift = pan(blue, Math.round((bearing(blue.p, light()) - blue.p.yaw) / 0.004), 47, 1560)
    mark('caution')
    await keys(blue, 'w')
    await sleep(344)
    await keys(blue)
    await sleep(469)
    mark('near')
    await keys(blue, 'w')
    await sleep(404)
    await keys(blue)
    await drift
    await sleep(262)
    log.ice = { dusk: blue.s.dusk, early: blue.p.iceSteps }
    assert(!blue.p.slip && blue.p.hp > 0)
    if (target(blue.p, blue.s)?.patch?.item !== 'wisp') {
      await face(blue, light())
      await keys(blue, 'w')
      await until(() => target(blue.p, blue.s)?.patch?.item === 'wisp', 2000, 'within reach')
      await keys(blue)
    }
    mark('catch')
    await key(blue, 'e')
    await both(d, (a) => a.s.players[blue.id].hand?.items?.[0] === 'wisp', 1400, 'take the wisp')
    log.ice.held = blue.p.hand.items[0]
    if (returning) {
      await sleep(345)
      const at = { x: blue.p.x, z: blue.p.z }
      mark('return')
      await keys(blue, 's')
      await until(() => Math.cos(blue.p.face) < -0.77, 1600, 'show the wisp')
      mark('show')
      await until(() => dist(blue.p, at) > 3.18, 2300, 'back to the bank')
      await keys(blue)
      log.ice.turn = { facing: blue.p.face, distance: dist(blue.p, at), hp: blue.p.hp }
      assert.equal(blue.p.hand?.items?.[0], 'wisp')
      mark('bank')
      await sleep(1250)
      return
    }
    await sleep(425)
    await keys(blue, 'w')
    await until(() => blue.p.slip || !blue.p.hp, 2500, 'give way')
    mark('break')
    await keys(blue)
    await both(d, (a) => freezing(a.s, blue.id) && !a.s.players[blue.id].hp, 3000, 'in the water')
    mark('plunge')
    const hole = blue.s.iceHoles.fen
    log.ice.frozen = blue.p.hp
    await face(red, hole, 83)
    await keys(red, 'w')
    await until(() => dist(red.p, hole) < 5.42, 2500, 'hop from bank')
    await key(red, 'Space')
    await until(() => dist(red.p, hole) < 1.88, 2600, 'beside the hole')
    await keys(red)
    mark('frost')
    await sleep(322)
    await keys(red, 'e')
    await until(() => red.p.revive?.id === blue.id, 1400, 'start rescue')
    mark('pull')
    await both(
      d,
      (a) => a.s.players[blue.id].hp === 50 && !a.s.iceHoles.fen.victim,
      3600,
      'out of the water',
    )
    await keys(red)
    mark('saved')
    log.ice.saved = blue.p.hp
    await sleep(490)
    await keys(blue, 's')
    await sleep(710)
    await keys(blue)
    await sleep(850)
  }
}

async function quarry(d, t, storm = false) {
  const [red, blue] = d.crew
  const deposit = oreVeins[storm ? 4 : 5]
  const { x, z } = deposit
  t.change((s, [r, b]) => {
    if (storm) {
      blizzard(s)
      r.footwear = b.footwear = null
    } else grown(s)
    weapon(s, r, 'pickaxe')
    weapon(s, b, 'pickaxe')
  })
  // Blue looks across Red's path so the cut shows the height of the bank.
  if (storm)
    await places(d, t, [-54.8, -66.1, 1.27, 10], [-50.47, -61.55, 0.646 - Math.PI / 4, -24])
  else await places(d, t, [x - 0.99, z + 1.36, deposit, -22], [x + 1.46, z + 0.84, deposit, -61])
  return async (mark, log) => {
    await sleep(754)
    if (storm) await approachVein(d, deposit, mark, log)
    const count = (a) => a.s.dropped.filter((o) => o.source === deposit.id).length
    const hits = []
    for (const a of [red, blue, red, blue]) {
      const n = count(a)
      assert.equal(toolSite(a.p, target(a.p, a.s)), deposit.id)
      mark('pick' + n)
      await key(a, 'c')
      await both(d, (q) => count(q) > n, 1500, 'loose ore')
      hits.push(a.p.name)
      await sleep(379)
    }
    log.mine = { hits, count: count(red), weather: red.s.weather }
    await sleep(730)
  }
}

// Keep only the two camera operators in Chromium. Other elves join the
// same private relay as regular game peers and board with the Ride action.
async function caravan(d, t, wood = false) {
  const [red, blue] = d.crew
  const riders = [await t.join()]
  if (!wood) riders.push(await t.join())
  const start = { x: -47.6, z: -10.5, yaw: Math.PI / 2 }
  const rear = offset(start, 0, -3.78)
  await both(d, (a) => riders.every((k) => a.s.players[k.id]?.connected))
  t.change((s) => {
    grown(s)
    const h = (s.horse = newHorse(s.now))
    h.tamedAt = s.now - 30000
    h.parked = start
    h.motion = { ...atRest(start, s.now), mode: 'stand', until: s.now + 50000 }
    h.revision++
    const sled = runner(s, rear.x, rear.z)
    if (!wood) for (const b of sled.cargo) b.items.fill('ore')
    sled.yaw = start.yaw
    sled.hitched = true
  })
  for (const [i, p] of riders.entries())
    t.pose(p.p.i, rear.x, rear.z + (i ? -1.18 : 1.18), start.yaw)
  await places(
    d,
    t,
    [start.x - 0.28, start.z + 1.18, start.yaw, -61],
    [start.x - 0.28, start.z - 1.18, start.yaw],
  )
  for (const a of [red, blue]) {
    await key(a, 'e')
    await both(d, (q) => q.s.players[a.id].horse, 3000, 'ride Blaze')
  }
  for (const a of riders) {
    a.send('ride')
    await both(d, (q) => q.s.players[a.id].sled, 3000, 'sit on the hitched sled')
  }
  const horse = () => red.s.horse.motion
  await look(blue, wood ? -0.6 : 0.704, wood ? -106 : 12)
  await sleep(820)
  return async (mark, log) => {
    await sleep(647)
    mark('reins')
    await keys(red, 'w')
    const path = []
    const waypoint = async (name, test) => {
      await until(() => test(horse()), 4000, 'approach ' + name)
      mark(name)
      const h = horse(),
        v = red.s.sleds[0]
      const speed = Math.hypot(h.vx, h.vz)
      path.push({
        key: name,
        yaw: h.yaw,
        x: h.x,
        z: h.z,
        speed,
        mounted: red.s.horse.riders.length,
        riders: v.riders.length,
        load: cargoSize(v),
      })
      assert.deepEqual(
        v.riders,
        riders.map((a) => a.id),
      )
      assert(v.hitched && v.cargo.every((b) => b.items.every((k) => k === (wood ? 'wood' : 'ore'))))
      assert.deepEqual(red.s.horse.riders, [red.id, blue.id])
    }
    await waypoint('runup', (m) => m.x >= -43.5)
    await key(red, 'Space')
    await waypoint('cross', (m) => m.x >= -41)
    await waypoint('crest', (m) => m.x >= -37)
    await key(red, 'Space')
    await waypoint('hollow', (m) => m.x >= -33.9)
    // Start steering as the horse leaves the bridge so the sled clears
    // the railing on the way through the west gate.
    await keys(red, 'd')
    const follow = pan(blue, wood ? 140 : 184, wood ? 16 : -31, 1160)
    await waypoint('landing', (m) => m.x >= -31.98)
    await waypoint('right', (m) => m.z >= -5.7)
    await keys(red, 'wd')
    await waypoint('lane', (m) => m.z >= -1.64)
    await keys(red, 'w')
    await waypoint('town', (m) => m.x >= -22.73)
    await follow
    assert(path.some((q) => q.speed >= fullGallop))
    assert(horse().z > -2.4 && horse().z < 2.7, 'inside the gate')
    await keys(red)
    log.trip = { kind: wood ? 'wood' : 'ore', path }
    await sleep(400)
  }
}

function steer(peer, yaw, pace = 1) {
  const f = forward(yaw)
  peer.peer.command({
    type: 'input',
    data: { x: f.x * pace, z: f.z * pace, yaw, seq: ++peer.seq, round: peer.s.round },
  })
}
async function hoist(d, t) {
  const [red, blue] = d.crew
  const green = await t.join(),
    gold = await t.join()
  await both(d, (a) => a.s.players[gold.id]?.connected)
  const m = cannonSite
  t.change((s) => {
    grown(s)
    s.cannon = newCannon()
  })
  const c = () => red.s.cannon
  const pos = (slot) => {
    const p = station(m, slot)
    return [p.x, p.z, m.yaw + 0.67, 120]
  }
  const hold = station(m, 0),
    dest = station(m, 3)
  // Yellow runs in boots. Start closer so the fourth grip and the crew's
  // first steps still fit the cut at the current travel speed.
  const enter = offset({ ...dest, yaw: m.yaw }, 9.85, 0.68)
  const yaw = bearing(enter, dest)
  t.pose(green.p.i, hold.x, hold.z, m.yaw)
  t.pose(gold.p.i, enter.x, enter.z, yaw)
  await places(d, t, pos(1), pos(4))
  return async (mark, log) => {
    await sleep(652)
    const started = dist(gold.p, dest)
    mark('approach')
    const run = setInterval(() => steer(gold, yaw), 50)
    try {
      await sleep(210)
      mark('grip')
      await key(red, 'e')
      await until(() => c().grips[red.id], 1200, 'grip')
      await sleep(205)
      await key(blue, 'e')
      await until(() => c().liftedAt !== null, 1700, 'lift')
      green.send('e')
      await both(d, (a) => Object.keys(a.s.cannon.grips).length === 3, 1800, 'three on ropes')
      mark('hoist')
      await look(red, m.yaw + 0.59)
      log.lift = {
        count: Object.keys(c().grips).length,
        other: gold.p.name,
        approach: dist(gold.p, dest),
      }
      await until(() => dist(gold.p, dest) < 1.13, 3400, 'sprint to crew')
      mark('join')
      log.lift.ran = started - dist(gold.p, dest)
      log.lift.travel = dist(c().motion, m)
      assert(!c().shot)
    } finally {
      clearInterval(run)
      steer(gold, yaw, 0)
    }
    await sleep(240)
    gold.send('e')
    await both(d, (a) => Object.keys(a.s.cannon.grips).length === 4, 1800, 'fourth rope')
    mark('fourth')
    log.lift.crew = Object.keys(c().grips).map((id) => red.s.players[id].name)
    // All four steer down the snowy bank. Match the camera to the ropes so
    // Yellow stays in view as the carriage starts moving.
    const route = bearing(m, { x: 50, z: -41.6 })
    const others = [green, gold]
    await sleep(165)
    const pull = setInterval(() => others.forEach((p) => steer(p, route)), 40)
    mark('roll')
    const path = []
    try {
      await Promise.all([keys(red, 'wa'), keys(blue, 'wa')])
      for (const step of [1, 2.5, 4.2, 5.9]) {
        await until(() => dist(c().motion, m) >= step, 3700, 'four walking ' + step)
        const { x, z } = c().motion
        path.push({ x, z, elves: Object.keys(c().grips).length })
        assert.equal(path.at(-1).elves, 4)
        assert(!c().shot)
        mark('step' + path.length)
      }
    } finally {
      clearInterval(pull)
      for (const p of others) steer(p, route, 0)
      await Promise.all([keys(red), keys(blue)])
    }
    log.lift.path = path
    await sleep(660)
  }
}

const together = (crew, act) => Promise.all(crew.map(act))

// Film the same tree from the two handles and from the landing spot.
// The eye-level cut skips six pulls. Each run still cuts all ten.
async function twoManSaw(d, t) {
  const [red, blue, green] = d.crew,
    pair = [red, blue],
    tree = redwoods[0]
  const start = { x: tree.x, z: tree.z + 4.7, yaw: 0 }
  let id
  t.change((s) => {
    grown(s)
    s.enemies = []
    id = ++s.serial
    s.saws[id] = newSaw(id, start)
  })
  const at = (slot) => {
    const p = station(start, slot)
    return [p.x, p.z, 0]
  }
  const blade = () => red.s.saws[id],
    trunk = () => red.s.timber[tree.id]
  await places(d, t, ...sawSlots.map(at), [tree.x + 3.1, tree.z + 6.4, -1.56, -94])
  await together(pair, (a) => key(a, 'e'))
  await both(d, (a) => a.s.saws[id].liftedAt !== null, 2200, 'lift')
  await sleep(670)
  await together(pair, (a) => keys(a, 'w'))
  await until(() => sawWork(red.s, blade())?.site === tree.id, 3300, 'line up')
  await together(pair, (a) => keys(a))
  await sleep(490)
  await Promise.all([look(red, 0, -116), look(blue, 1.42, -143), look(green, -0.64, -28)])
  return async (mark, log) => {
    await sleep(815)
    const saw = (log.saw = { tree: tree.id, cutters: pair.map((a) => a.p.name), strokes: 0 })
    for (let q = 1; q <= 10; q++) {
      if (q === 7) await look(red, 3.022, 0)
      mark('stroke' + q)
      await together(pair, (a) => key(a, q % 2 ? 'a' : 'd'))
      await until(() => (q === 10 ? trunk()?.fall : trunk()?.strokes === q), 2200, 'pull ' + q)
      saw.strokes = q
      if (q !== 10) await sleep(sawDelay + 125)
    }
    mark('hinge')
    const impact = trunk().fall.impact
    await until(() => red.s.now > impact - 1490, 3800, 'tip')
    mark('crossing')
    await go(green, tree.x + 0.62, tree.z + 6.35, 0.31)
    await until(() => red.s.now > impact - 30, 3600, 'impact')
    mark('impact')
    await both(d, (a) => a.s.players[green.id].hp === 0, 1800, 'down')
    mark('down')
    saw.victim = green.p.name
    saw.hits = trunk().fall.hits.length
    saw.hp = green.p.hp
    await key(blue, 'x')
    await until(() => !blade().liftedAt, 1350, 'unseat')
    mark('dash')
    await look(green, -0.64, 65)
    // Split the half turn to stay within the off-camera guest viewport.
    await look(blue, 0)
    await go(blue, tree.x + 3.2, tree.z + 2.3, 0.45)
    await go(blue, green.p.x + 1.29, green.p.z - 0.45, 0.35)
    await face(blue, green.p)
    assert(!green.p.activity)
    await keys(blue, 'e')
    await until(() => blue.p.revive?.id === green.id, 1550, 'healing')
    mark('help')
    await both(d, (a) => a.s.players[green.id].hp >= 50, 3700, 'rescue')
    mark('stood')
    await keys(blue)
    saw.revived = green.p.hp
    await sleep(1330)
  }
}

// The longer cut follows the cannon with all six carriers.
async function six(d, t) {
  const [red, blue] = d.crew,
    helpers = []
  for (let i = 0; i < 4; i++) helpers.push(await t.join())
  await both(d, (a) => Object.keys(a.s.players).length === 6, 4500, 'joined')
  t.change((s) => {
    grown(s)
    s.cannon = newCannon()
    s.enemies = []
  })
  const m = cannonSite
  for (const [i, p] of helpers.entries()) {
    const pos = station(m, [0, 3, 2, 5][i])
    t.pose(p.p.i, pos.x, pos.z, m.yaw)
  }
  const at = (slot) => {
    const p = station(m, slot)
    return [p.x, p.z, bearing(p, m)]
  }
  await places(d, t, at(1), at(4))
  await together(d.crew, (a) => key(a, 'e'))
  await both(d, (a) => a.s.cannon.liftedAt, 2500, 'lift')
  for (const p of helpers) {
    await sleep(200)
    p.send('e')
  }
  const c = () => red.s.cannon
  await both(d, (a) => Object.keys(a.s.cannon.grips).length === 6, 3500, 'grips')
  const yaw = bearing(m, { x: 50, z: -41.6 })
  await Promise.all([look(red, yaw - Math.PI, -106), look(blue, yaw, -98)])
  await sleep(500)
  return async (mark, log) => {
    const crew = Object.keys(c().grips).map((id) => red.s.players[id].name)
    await sleep(590)
    mark('heave')
    const pull = setInterval(() => helpers.forEach((p) => steer(p, yaw)), 45)
    const path = []
    try {
      await Promise.all([keys(red, 's'), keys(blue, 'w')])
      for (const step of [1, 2.45, 4, 5.8, 7]) {
        await until(() => dist(c().motion, m) > step, 3500, 'travel ' + step)
        mark('carry' + Math.round(step))
        path.push({ x: c().motion.x, z: c().motion.z, elves: Object.keys(c().grips).length })
        assert.equal(Object.keys(c().grips).length, 6)
        assert(!c().shot)
      }
    } finally {
      clearInterval(pull)
      helpers.forEach((p) => steer(p, yaw, 0))
      await together(d.crew, (a) => keys(a))
    }
    log.team = { crew, path }
    await sleep(650)
  }
}

// Match the bow purchase to an arrow igniting the Split Crown keg.
async function copper(d, t) {
  const [red, blue] = d.crew
  const site = oreVeins.at(-1)
  t.change((s, [r]) => {
    grown(s)
    s.enemies = []
    weapon(s, r, 'bow')
  })
  const keg = red.s.barrels.find((q) => q.z < -79)
  await places(d, t, [-47.5, -72.54, -0.32, -105], [-41.4, -78.91, { x: -47.9, z: -80.1 }, -38])
  return async (mark, log) => {
    const ore = () => red.s.dropped.filter((v) => v.source === site.id)
    await sleep(585)
    mark('nock')
    await red.page.keyboard.down('c')
    await sleep(1735)
    mark('shoot')
    await red.page.keyboard.up('c')
    await until(() => red.s.barrels.some((v) => v.id === keg.id && v.explodeAt), 2100, 'ore fuse')
    mark('fuse')
    await both(
      d,
      (a) => a.s.dropped.filter((v) => v.source === site.id).length === 18,
      3600,
      'copper released',
    )
    mark('ore')
    log.ore = { vein: site.id, count: ore().length }
    await sleep(650)
    const bit = ore().sort((a, b) => dist(blue.p, a) - dist(blue.p, b))[0]
    await face(blue, bit, 63)
    await go(blue, bit.x, bit.z, 1.1)
    await face(blue, bit)
    mark('mine')
    await key(blue, 'e')
    await both(d, (a) => a.s.players[blue.id].hand?.items?.[0] === 'ore', 1800, 'gather')
    log.ore.held = blue.p.hand.items[0]
    mark('pickup')
    await keys(blue, 's')
    await sleep(760)
    await keys(blue)
    await sleep(385)
  }
}
async function bigGift(d, t) {
  const [red, blue] = d.crew
  const box = () => Object.values(red.s.presents)[0]
  t.change((s) => {
    grown(s)
    s.owned = s.owned.filter((v) => v !== 'walk')
    for (let i = 0; i < 13; i++)
      stage(s, {
        kind: 'car',
        id: ++s.serial,
        wrap: i % 2 ? 'fancy' : 'basic',
        bow: !Boolean(i % 4),
      })
    s.made = 17
    spawnPresent(s, presentSpots(s, 1)[0])
  })
  await until(() => !!box())
  const m = box().motion
  const pos = (i, dy) => {
    const p = station(m, i)
    return [p.x, p.z, m, dy]
  }
  await places(d, t, pos(4, 90), pos(1, -36))
  // Four loose robots. Start the camera on the last one.
  for (let i = 0; i < 4; i++) {
    const a = d.crew[i % 2]
    t.change((s, all) => weapon(s, all[a.i], 'robot'))
    await until(() => a.p.hand?.kind === 'robot', 1800, 'job')
    if (i < 3) {
      await key(a, 'e')
      await until(() => box().toys.length === i + 1, 2200, 'pack ' + i)
    }
  }
  return async (mark, log) => {
    await sleep(720)
    mark('last')
    await key(blue, 'e')
    await both(d, (a) => Object.values(a.s.presents)[0]?.toys.length === 4, 2200, 'four robots')
    log.box = { toys: box().toys.length }
    mark('lid')
    await sleep(900)
    await together(d.crew, (a) => key(a, 'e'))
    await until(() => box()?.liftedAt != null, 3200, 'lift')
    mark('unison')
    log.box.hands = Object.keys(box().grips).length
    await sleep(640)
    await Promise.all([look(blue, m.yaw, -15), look(red, m.yaw, -169)])
    await together(d.crew, (a) => keys(a, 'w'))
    await until(() => box()?.motion.x > 7, 14000, 'move')
    mark('giant')
    await until(() => box()?.motion.x > 11, 9500, 'towards fir')
    mark('load')
    // Two elves in boots take about eleven seconds to carry the last six metres.
    await until(() => !box(), 14000, 'at tree')
    mark('under')
    await together(d.crew, (a) => keys(a))
    log.box.parked = red.s.parked.length
    await sleep(1530)
  }
}

// A second angle always repeats the same staging and actions from another seat.
const woodRun = (d, t) => caravan(d, t, true)
export const valley = {
  homeward: { seat: 1, setup: (d, t) => marshfire(d, t, true) },
  glow: { seat: 1, setup: marshfire },
  icebank: { setup: marshfire },
  quarry: { setup: quarry },
  stormpick: { seat: 1, setup: (d, t) => quarry(d, t, true) },
  bridge: { seat: 1, setup: caravan },
  tow: { seat: 1, setup: woodRun },
  chasecam: { setup: woodRun },
  hoist: { setup: hoist },
  crosscut: { players: 3, setup: twoManSaw },
  teeth: { players: 3, seat: 1, setup: twoManSaw },
  revive: { players: 3, seat: 2, setup: twoManSaw },
  six: { setup: six },
  ropes: { seat: 1, setup: six },
  copper: { setup: copper },
  pickup: { seat: 1, setup: copper },
  box: { setup: bigGift },
  giant: { seat: 1, setup: bigGift },
}
