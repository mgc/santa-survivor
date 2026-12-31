// Gameplay beats for the extended edit. Use game controls after the slate,
// and check the results on each peer before accepting a take.
import {
  action,
  assert,
  bearing,
  diff,
  dist,
  face,
  go,
  key,
  keys,
  look,
  route,
  sleep,
  target,
  until,
} from '../driver.mjs'
import { both, grown, pan, patch, places, weapon } from './stage.mjs'
import { wornHat } from '../../src/game/world.ts'
import { bench, snackbar } from '../../src/game/yard.ts'
import { atRest, newHorse } from '../../src/game/horse.ts'
import { pond } from '../../src/game/terrain.ts'
import { freezing } from '../../src/game/ice.ts'
import { timberTarget } from '../../src/game/timber.ts'
import { crowRoosts, perched } from '../../src/game/crows.ts'

// Match the game’s yaw sensitivity when dragging the camera.
const arc = (a, yaw, dy, ms) => pan(a, Math.round(diff(yaw, a.p.yaw) / 0.004), dy, ms)

async function accident(d, t) {
  const [red, blue, green] = d.crew
  const tree = patch('wood6')
  t.change((s, people) => {
    grown(s)
    for (const p of people.slice(0, 2)) weapon(s, p, 'axe')
  })
  await places(d, t, [8.4, -83.42, tree, -36], [11.67, -82.48, -0.8, -32], [5.3, -77.54, 0, -31])
  const trunk = (a) => a.s.timber[tree.id]
  return async (mark, log) => {
    await sleep(850)
    mark('axe')
    await key(red, 'c')
    await both(d, (a) => trunk(a)?.notch, 1900, 'notch')
    await sleep(690)
    mark('split')
    await key(blue, 'c')
    await both(d, (a) => trunk(a)?.fall, 1900, 'hinge')
    const { impact } = trunk(red).fall
    const follow = Promise.all([arc(blue, -0.26, 2, 1450), go(blue, 8.66, -78.2, 0.33)])
    const clear = (async () => {
      await route(red, [9.65, -80.96], [11.67, -81.2])
      await face(red, timberTarget(red.s, tree, red.p) || tree)
    })()
    await until(() => red.s.now >= impact - 1640)
    const walk = go(green, 5.3, -81.35, 0.19)
    await Promise.all([clear, walk, follow])
    await until(() => red.s.now >= impact)
    mark('crash')
    await both(d, (a) => trunk(a).fall.settled, 2000, 'settle')
    const hits = trunk(red).fall.hits.map((id) => red.s.players[id].name)
    log.rescue = { site: tree.id, hits, hp: green.p.hp, landed: [green.p.x, green.p.z] }
    assert.deepEqual(hits, ['Green'])
    assert.equal(green.p.hp, 0)
    mark('down')
    const buck = (async () => {
      await go(red, 9.17, -81.84, 0.26)
      await face(red, timberTarget(red.s, tree, red.p))
      for (let i = 0; i < 4; i++) {
        await key(red, 'c')
        await sleep(749)
      }
    })()
    await arc(blue, -0.16, 52, 490)
    mark('dash')
    await go(blue, green.p.x + 1.68, green.p.z + 0.03, 0.29)
    await until(() => target(blue.p, blue.s)?.kind === 'revive', 1500, 'help')
    await sleep(245)
    mark('help')
    await keys(blue, 'e')
    await both(d, (a) => a.s.players[blue.id].revive?.id === green.id, 1000, 'hold')
    await both(
      d,
      (a) => a.s.players[green.id].hp >= 50 && !a.s.players[green.id].knock,
      2400,
      'revived',
    )
    mark('revived')
    await keys(blue)
    log.rescue.restored = green.p.hp
    await sleep(285)
    await keys(green, 'ds')
    await sleep(88)
    await keys(green)
    await sleep(154)
    await key(green, 'Space')
    await sleep(625)
    await Promise.all([buck, keys(green, 's'), keys(blue, 's')])
    await sleep(580)
    await Promise.all([keys(green), keys(blue)])
    await sleep(700)
  }
}

async function thinIce(d, t) {
  const [red, blue] = d.crew
  t.change(grown)
  t.advance(t.s.deadline - t.s.now - 57500)
  t.change((s) => {
    s.owned = s.owned.filter((id) => !['walk', 'shoes'].includes(id))
    s.enemies = []
    for (let i = 0; i < 10; i++) s.patches['wisp' + i] = 1
  })
  await places(d, t, [pond.x - 2.9, pond.z + 6.42, 0.48, 57], [pond.x, pond.z + 9.2, 0, 37])
  return async (mark, log) => {
    await sleep(740)
    mark('bank')
    await keys(blue, 'w')
    await until(() => blue.p.iceSteps > 1, 2500, 'walk on ice')
    mark('crack')
    await keys(blue)
    await both(d, (a) => freezing(a.s, blue.id) && !a.s.players[blue.id].hp, 5000, 'frozen')
    mark('plunge')
    const hole = blue.s.iceHoles.fen
    log.fen = { x: hole.x, z: hole.z, hp: blue.p.hp, name: blue.p.name }
    await sleep(490)
    await arc(red, bearing(red.p, hole), 35, 860)
    await keys(red, 'w')
    await until(() => dist(red.p, hole) < 1.96, 2450, 'edge')
    await keys(red)
    mark('frost')
    await sleep(1170)
    await keys(red, 'e')
    await until(() => red.p.revive?.id === blue.id, 1450, 'rescue')
    mark('pull')
    await both(d, (a) => a.s.players[blue.id].hp === 50 && !a.s.iceHoles.fen.victim, 3400, 'out')
    await keys(red)
    log.fen.saved = blue.p.hp
    mark('saved')
    await sleep(510)
    await keys(blue, 's')
    await sleep(730)
    await keys(blue)
    await sleep(830)
  }
}

async function blaze(d, t) {
  const [red, blue] = d.crew
  const parked = { x: -20.35, z: 12.55, yaw: Math.PI / 2 }
  t.change((s) => {
    grown(s)
    const h = newHorse(s.now)
    s.horse = h
    h.tamedAt = s.now - 30000
    h.parked = parked
    h.motion = { ...atRest(parked, s.now), mode: 'stand', until: s.now + 20000 }
    h.revision++
  })
  await places(
    d,
    t,
    [parked.x, parked.z + 1.47, parked.yaw],
    [parked.x, parked.z - 1.52, parked.yaw, -43],
  )
  for (const a of d.crew) {
    await key(a, 'e')
    await both(d, (q) => q.s.players[a.id].horse, 2300, 'mount')
  }
  await look(blue, 0.68, -15)
  await sleep(790)
  return async (mark, log) => {
    await sleep(440)
    mark('ride')
    const horse = () => red.s.horse.motion
    const sweep = arc(blue, -0.95, -3, 4060)
    await keys(red, 'w')
    await until(() => horse().vx > 8, 2500, 'canter')
    mark('canter')
    await until(() => horse().x > -5, 3500, 'lane')
    mark('gallop')
    log.blaze = {
      riders: red.s.horse.riders.map((id) => red.s.players[id].name),
      speed: horse().vx,
    }
    await until(() => horse().x > 10.4, 3000, 'yard')
    mark('brake')
    await keys(red)
    await sweep
    await sleep(640)
    await both(d, (a) => a.s.horse.riders.length === 2 && a.p.hp === 100, 1200, 'safe arrival')
    log.blaze.hp = d.crew.map((a) => a.p.hp)
  }
}

// The third elf reaches the high bough at the top of Timber Run.
async function canopy(d, t) {
  const [red, blue, green] = d.crew
  const bough = patch('crown3')
  const x = bough.x + 1.53
  const z = bough.z - 0.81
  t.change(grown)
  await places(
    d,
    t,
    [x, z, -1.28, -90],
    [x - 1.04, z + 0.23, -1.33, -49],
    [x - 2, z + 0.01, bearing({ x, z }, bough), 15],
  )
  return async (mark, log) => {
    await sleep(810)
    mark('lift')
    await key(blue, 'q')
    await both(d, (a) => a.s.players[green.id].on === blue.id, 1400, 'first lift')
    await sleep(754)
    mark('stack')
    await key(red, 'q')
    await both(d, (a) => a.s.players[blue.id].on === red.id, 1600, 'second lift')
    const sweep = arc(blue, -1.02, 1, 2800)
    await sleep(704)
    const q = target(green.p, green.s)
    assert.equal(q?.patch?.id, bough.id)
    assert(!q.blocked)
    mark('pick')
    log.cones = {
      height: green.p.y,
      id: q.patch.id,
      levels: [red, blue, green].map((a) => a.p.name),
    }
    for (let j = 1; j <= 4; j++) {
      await key(green, 'e')
      await both(d, (a) => a.s.players[green.id].hand?.items?.length === j, 1100, 'pinecone ' + j)
      await sleep(316)
    }
    mark('basket')
    log.cones.held = green.p.hand.items
    await sweep
    await Promise.all([arc(green, 1.68, 0, 700), arc(red, -1.0, 0, 640)])
    await sleep(240)
    await keys(red, 's')
    await sleep(865)
    await keys(red)
    mark('carried')
    await sleep(600)
    await key(green, 'q')
    await sleep(650)
    await key(red, 'q')
    await sleep(960)
  }
}

async function kitchen(d, t) {
  const [red, blue] = d.crew
  let meat
  t.change((s) => {
    grown(s)
    meat = ++s.serial
    s.shelf.push({ kind: 'meat', id: meat })
    s.stock.berry = 6
    s.stock.ice = 3
    s.stock.cone = 4
    s.stock.wisp = 1
  })
  const { x, z } = snackbar
  // Approach between the wrapping mat and the last porch post.
  await places(d, t, [x + 0.28, z + 4.6], [x - 0.69, z + 3.8])
  // Show the built-in recipe picker without the surrounding HUD.
  await red.page.addStyleTag({ content: 'body[data-frame="clear"] #modal {visibility:visible}' })
  return async (mark, log) => {
    await sleep(740)
    mark('stove')
    const chef = async (a, x, z, food, delay) => {
      await go(a, x, z, 0.24)
      await sleep(delay)
      await key(a, 'e')
      const recipe = a.page.locator('[data-craft=' + food + ']:enabled')
      await recipe.waitFor({ timeout: 2600 })
      if (a === red) mark('recipes')
      await sleep(420)
      await recipe.hover()
      await sleep(a === red ? 1210 : 570)
      await recipe.click()
      await both(d, (q) => q.s.players[a.id].hand?.kind === food, 2400, 'cook ' + food)
      mark(food)
    }
    await Promise.all([
      chef(red, x + 0.28, z + 1.54, 'hotdog', 370),
      sleep(345).then(() => chef(blue, x - 0.69, z + 1.54, 'popsicle', 175)),
    ])
    // Wait for both menu clicks before holding a movement key, since the
    // second click can take focus from the other player's window.
    const snack = (async () => {
      await keys(blue, 's')
      await until(() => blue.p.z > z + 3, 1800, 'clear the counter')
      await keys(blue)
      await sleep(830)
      await go(blue, x - 2.7, z + 3.4, 0.3)
      await sleep(480)
      await key(blue, 'e')
    })()
    assert(!blue.s.shelf.some((q) => q.id === meat))
    await sleep(500)
    mark('serve')
    await keys(red, 's')
    await until(() => red.p.z > z + 3, 1800, 'step back from counter')
    await keys(red)
    await sleep(650)
    log.meal = { kind: red.p.hand.kind, face: red.p.face, served: red.p.z }
    await snack
    await sleep(430)
    mark('eat')
    await key(red, 'e')
    await both(d, (a) => a.s.players[red.id].jumpUntil > a.s.now, 1600, 'jump boost')
    await sleep(1080)
  }
}

// Two elves fortify the Timber Run entrance during the final shift.
// Each kit is carried and placed, then the elves retreat behind the wall.
async function gate(d, t) {
  const [red, blue] = d.crew
  const xs = [-7.958, -5.042]
  t.change((s) => {
    grown(s)
    s.day = 5
    s.orders = [{ day: 5, kind: 'robot', done: 3, qty: 4 }]
    s.made = 3
    s.delivered = 30
    s.score = 51
  })
  t.advance(t.s.deadline - t.s.now - 30300)
  t.change((s, crew) => {
    s.weather = 'storm'
    s.enemies = []
    for (const [i, x] of xs.entries()) {
      weapon(s, crew[i], 'turret')
      const z = -6.74
      s.dropped.push({
        x,
        z,
        from: { x, z },
        item: { kind: 'barricade', id: ++s.serial },
        at: s.now - 1000,
      })
    }
  })
  await places(d, t, [xs[0], -7.45, 0, 59], [xs[1], -6.72, 0, 57])
  return async (mark, log) => {
    log.gate = { day: red.s.day, weather: red.s.weather, phase: red.s.phase, built: [] }
    async function install(a, kind, z, delay) {
      await sleep(delay)
      await go(a, xs[a.i], z, 0.23)
      const item = a.p.hand
      const q = target(a.p, a.s)
      assert.equal(q?.kind, 'place', q?.label)
      assert(!q.blocked, JSON.stringify(q))
      assert.equal(item.kind, kind)
      await sleep(376)
      await key(a, 'e')
      const find = (b) => b.s.defenses.find((v) => v.id === item.id)
      await both(d, (b) => find(b) && !b.s.players[a.id].hand, 1900, kind)
      mark(kind + a.p.name)
      const { x, yaw, z: at } = find(a)
      log.gate.built.push({ kind, x, z: at, yaw, by: a.p.name })
    }
    await sleep(540)
    mark('build')
    const builder = async (a, delay) => {
      await install(a, 'turret', -12.6, delay)
      await sleep(475)
      await go(a, xs[a.i], -6.97, 0.22)
      await sleep(184)
      await action(a, 'drop')
      await until(() => a.p.hand?.kind === 'barricade', 1500, 'wall kit')
      mark('kit' + a.p.name)
      await install(a, 'barricade', -10.02, 350)
      await sleep(346)
      await keys(a, 's')
      await sleep(940)
      await keys(a)
    }
    await Promise.all([builder(red, 0), builder(blue, 430)])
    mark('fortified')
    await both(
      d,
      (a) =>
        a.s.defenses.length === 4 &&
        a.s.day === 5 &&
        a.s.weather === 'storm' &&
        a.s.phase === 'working' &&
        !a.s.enemies.some((e) => e.kind === 'santa'),
      1400,
      'gate ready',
    )
    await pan(d.viewer, d.seat === 0 ? 48 : -48, -59, 1400)
    await sleep(426)
  }
}

// Enter the crow roost together. Red takes the first dive, swings the
// shotgun after that same bird and fires when it has cleared Blue.
async function flock(d, t, reverse = false) {
  const [red, blue] = d.crew
  t.change((s, [r, b]) => {
    grown(s)
    s.crows = crowRoosts.map((_, id) => perched(id))
    weapon(s, r, 'shotgun')
    // The roost is quiet on the last day. Give Blue free hands for the pickup.
    s.days = 12
    s.orders[0].day = s.day = 11
    b.hand = null
  })
  await places(
    d,
    t,
    [10.86, -74.58, 0.18, -118],
    reverse ? [13.08, -72.98, 2.988, -47] : [13.58, -71.74, -0.1, -77],
  )
  const flight = () => red.s.crows.find((c) => c.mode === 'dive')
  return async (mark, log) => {
    await sleep(745)
    assert(red.s.crows.every((c) => c.mode === 'perch'))
    mark('roost')
    const approach = go(red, 12.16, -80.92, 0.3)
    const run = (async () => {
      if (reverse) {
        await sleep(444)
        return go(blue, 15.36, -83.62, 0.31)
      }
      await sleep(170)
      await go(blue, 13.33, -74.86, 0.36)
      await sleep(1480)
      await go(blue, 14.43, -78.72, 0.32)
    })()
    await until(() => red.s.crows.some((c) => c.mode === 'rise'), 2400, 'wake')
    mark('caw')
    await approach
    if (reverse) await run
    await until(flight, 4600, 'dive')
    const { hitAt, id } = flight()
    mark('dive')
    const track = reverse ? arc(red, 1.55, 49, 1570) : arc(red, 1.62, 57, 1740)
    const cover = reverse ? arc(blue, 3.1, 15, 1730) : arc(blue, -0.041, 9, 1730)
    await until(() => red.s.now >= hitAt - 530)
    mark('incoming')
    await until(() => red.s.flashes.some((f) => f.kind === 'crowHit'), 2000, 'struck')
    mark('peck')
    const blow = red.s.flashes.find((f) => f.kind === 'crowHit')
    assert.equal(blow.victimId, red.id)
    assert.equal(blow.crowId, id)
    assert.equal(red.p.hp, 85)
    await Promise.all([track, cover, run])
    await until(() => red.s.now > hitAt + (reverse ? 703 : 589))
    mark('shotgun')
    await key(red, 'c')
    const fall = (a) => a.s.corpses.find((q) => q.kind === 'crow' && q.id === id)
    await both(d, (a) => fall(a)?.by === red.id, 1400, 'bird down')
    const bird = fall(red)
    mark('downed')
    assert.equal(red.s.crows.length, 2)
    assert.equal(blue.p.hp, 100)
    log.crows = {
      crow: id,
      shot: bird.id,
      victim: red.p.name,
      damage: 100 - red.p.hp,
      weapon: red.p.hand.kind,
      by: red.s.players[bird.by].name,
      remaining: red.s.crows.length,
      flight: Math.round(bird.duration),
    }
    const tilt = arc(red, 1.69, 69, 850)
    const join = (async () => {
      await sleep(reverse ? 550 : 306)
      if (reverse) await go(blue, 13.42, -83.12, 0.28)
      else await go(blue, 17.42, -78.98, 0.43)
    })()
    await until(() => red.s.now >= bird.at + bird.duration, 1650, 'land')
    mark('snow')
    await Promise.all([tilt, join])
    if (reverse || !d.seat) return sleep(945)
    await face(blue, bird, 62)
    await go(blue, bird.x, bird.z, 1.13)
    await face(blue, bird)
    mark('collect')
    await key(blue, 'e')
    await both(d, (a) => a.s.players[blue.id].hand?.kind === 'crowBody', 2200, 'carried')
    mark('taken')
    log.crows.held = blue.p.hand.kind
    await keys(blue, 's')
    await sleep(445)
    await keys(blue)
    await sleep(305)
  }
}

// Match Blue's pickup to the bench. Keep the game recipe and the equip
// animation visible. A new location, after the turn, pays off the hat.
async function millinery(d, t) {
  const [red, blue] = d.crew
  t.change((s, [, b]) => {
    grown(s)
    s.days = 12
    s.orders[0].day = s.day = 11
    b.hand = { kind: 'crowBody', id: ++s.serial }
  })
  await places(d, t, [5.3, 3.35, -0.8, -55], [bench.x, bench.z + 1.65, 0, -15])
  await blue.page.addStyleTag({ content: 'body[data-frame="clear"] #modal {visibility:visible}' })
  return async (mark, log) => {
    await sleep(733)
    mark('bench')
    await key(blue, 'e')
    await blue.page.click('[data-family=Millinery]', { timeout: 2600 })
    const recipe = blue.page.locator('[data-craft=crowHat]:enabled')
    await recipe.hover({ timeout: 2700 })
    mark('recipe')
    await sleep(1690)
    await recipe.click()
    await both(d, (a) => a.s.dropped.some((q) => q.item.kind === 'crowHat'), 2500, 'new hat')
    mark('crafted')
    await sleep(690)
    await key(blue, 'e')
    await both(d, (a) => wornHat(a.s, a.s.players[blue.id]) === 'crowHat', 2300, 'wear')
    mark('wear')
    log.hat = { wearer: blue.p.name, kind: wornHat(blue.s, blue.p) }
    await sleep(470)
    await look(blue, 0, -63)
    await keys(blue, 's')
    await sleep(462)
    await keys(blue)
    mark('turn')
    await sleep(1420)
    // A cut separates the workbench from the low pine branch.
    mark('reset')
    const branch = patch('uphill')
    await places(d, t, [branch.x + 3, branch.z + 1.4, -1.9, 10], [branch.x, branch.z + 1.65, 0, 20])
    await sleep(430)
    mark('hop')
    await key(blue, 'Space')
    await until(() => blue.p.y >= 1.76, 1600, 'jump')
    await key(blue, 'e')
    await both(d, (a) => a.s.players[blue.id].hand?.items?.[0] === 'cone', 2200, 'low branch')
    mark('cone')
    log.hat.caught = blue.p.hand.items[0]
    await sleep(1270)
  }
}

export const expedition = {
  spring: { players: 3, seat: 1, setup: accident },
  lookout: { players: 3, seat: 2, setup: accident },
  needles: { players: 3, seat: 2, setup: canopy },
  branch: { players: 3, seat: 1, setup: canopy },
  flurry: { seat: 1, setup: (d, t) => flock(d, t, true) },
  swooping: { setup: flock },
  returnfire: { seat: 1, setup: flock },
  millinery: { seat: 1, setup: millinery },
  gallop: { seat: 1, setup: blaze },
  freezing: { seat: 1, setup: thinIce },
  plunge: { setup: thinIce },
  cook: { setup: kitchen },
  gate: { setup: gate },
  rampart: { seat: 1, setup: gate },
}
