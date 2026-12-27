import {
  action,
  assert,
  bearing,
  deliver,
  diff,
  dist,
  go,
  key,
  keys,
  phase,
  sleep,
  target,
  until,
} from '../driver.mjs'
import { mill, routes } from '../../src/game/yard.ts'
import { cycle } from '../../src/game/machine.ts'
import { stage } from '../../src/game/orders.ts'
import { cargoSize } from '../../src/game/hauling.ts'
import { both, grown, pan, places, runner, weapon } from './stage.mjs'

// A sunny opening frame with the workshop, the cabin and three runners.
async function morning(d, t) {
  const [red, blue, green] = d.crew
  t.change((s) => {
    s.weather = 'sun'
  })
  await places(d, t, [1.2, 17.42, -0.165, -41], [-3.65, 17.9, -0.24], [5.65, 17.83, 0.284])
  return async (mark) => {
    await sleep(610)
    mark('turn')
    const turn = pan(red, 58, 49, 2220)
    await sleep(1170)
    await keys(blue, 'w')
    await sleep(176)
    await keys(green, 'w')
    await turn
    mark('run')
    await keys(red, 'w')
    await sleep(347)
    await key(green, 'Space')
    await sleep(305)
    await key(red, 'Space')
    mark('jump')
    await sleep(1140)
    await Promise.all([keys(blue), keys(green)])
    await sleep(941)
    await keys(red)
    await sleep(1020)
  }
}
async function timber(d, t) {
  const [red, blue] = d.crew
  t.change((s, [elf]) => {
    grown(s)
    weapon(s, elf, 'axe')
    runner(s, 10.45, -70.85)
  })
  await places(d, t, [11.85, -64.9, 0.12, -19], [10.45, -72.3, Math.PI])
  await key(blue, 'g')
  await until(() => blue.p.pushing)
  return async (mark, log) => {
    await sleep(1210)
    await keys(blue, 'w')
    await sleep(213)
    mark('axe')
    assert.equal(target(red.p, red.s)?.patch?.id, 'wood3')
    await key(red, 'e')
    await until(() => target(red.p, red.s)?.drop?.source === 'wood3')
    await key(red, 'e')
    await until(() => red.p.hand?.items?.length === 1)
    log.logs = red.p.hand.items
    await sleep(204)
    await keys(blue)
    await sleep(580)
    await key(blue, 'g')
    mark('wood')
    await sleep(360)
    await keys(red, 'a')
    await sleep(588)
    await keys(red)
    await sleep(920)
  }
}
async function orchard(d, t) {
  const [red, blue] = d.crew
  t.change(grown)
  await places(d, t, [-49, -24.8, 0.37, -40], [-48, -24.8, -0.1, -6])
  return async (mark, log) => {
    await sleep(1400)
    mark('lift')
    await key(red, 'q')
    await both(d, (a) => a.s.players[blue.p.id].on === red.p.id, 1900, 'standing on Red')
    await sleep(1040)
    if (d.seat === 1) await d.frame('trim')
    await sleep(975)
    const q = target(blue.p, blue.s)
    assert.equal(q?.patch?.id, 'cone2')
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
async function ride(d, t) {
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
  await sleep(770)
  const follow = () => blue.s.sleds[0]
  return async (mark, log) => {
    await sleep(780)
    const turns = pan(red, 129, 0, 2380)
    await sleep(636)
    mark('push')
    const pts = [...routes.timber.slice(1), ...routes.lane.slice(1, -1)]
    log.path = []
    let returnPan
    for (const [j, to] of pts.entries()) {
      const end = Date.now() + 5200
      for (;;) {
        const v = follow(),
          speed = Math.hypot(v.vx, v.vz)
        if (dist(v, to) < (j === pts.length - 1 ? 0.49 : 0.99) + speed * 0.061) break
        assert(Date.now() < end, 'sled at ' + JSON.stringify(v))
        const dir = Math.round((diff(bearing(v, to), blue.p.yaw) * 4) / Math.PI)
        await keys(blue, ['w', 'wd', 'd', 'ds', 's', 'sa', 'a', 'aw'][(dir + 8) % 8])
        await sleep(21)
      }
      await keys(blue)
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
        returnPan = pan(red, -136, 28, 2030)
      }
    }
    await returnPan
    await sleep(1221)
    assert(log.path.every((p) => p.riders === 2 && p.load === 16))
  }
}

// Let one paid job finish normally. Keep the same toy identity from
// its last few seconds in the mill through the delivery at the fir.
async function workshop(d, t) {
  const [red, blue] = d.crew
  const s = t.s
  grown(s)
  s.owned = s.owned.filter((id) => !['walk', 'shoes'].includes(id))
  for (let i = 0; i < 3; i++)
    stage(s, { kind: 'robot', id: ++s.serial, wrap: i ? 'ribbon' : 'fancy' })
  s.made = 3
  weapon(s, t.crew[1], 'screwdriver')
  await places(d, t, [7.3, -4.57, 0, -10], [5.59, -5.15, mill])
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
    for (let i = 0; i < 6; i++) {
      await key(blue, 'c')
      await sleep(319)
    }
    await both(d, (a) => a.s.mill.output[0]?.id === id, 7500, 'robot in chute')
    mark('chute')
    await sleep(730)
    await action(red, 'mill')
    await until(() => red.p.hand?.id === id)
    mark('carry')
    await sleep(719)
    await go(red, 11.44, -5.46, 0.2)
    await sleep(541)
    assert.equal(target(red.p, red.s)?.kind, 'wrap')
    mark('fold')
    await action(red, 'wrap')
    await until(() => red.s.fold?.toy.id === id)
    const pull = pan(red, -59, 26, 2300)
    await both(d, (a) => a.s.players[red.p.id].hand?.wrap === 'basic', 4200, 'finished present')
    mark('wrapped')
    await pull
    await pan(red, 140, -22, 1180)
    await go(red, 15.72, -2.32, 0.3)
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
    log.present = red.s.parked.at(-1)
    await pan(red, 58, -47, 2430)
    await sleep(850)
  }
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
async function windowScene(d, t) {
  const [red] = d.crew
  t.change((s) => {
    grown(s)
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
      'screwdriver',
      'walk',
      'sled',
      'cane',
      'sword',
    ]
    s.score = 68
    s.delivered = 29
    s.bank = 21
    s.made = 4
    for (const wrap of ['fancy', 'ribbon', 'ribbon', 'basic']) {
      stage(s, { kind: 'robot', id: ++s.serial, wrap })
    }
  })
  await places(d, t, [3.5, 15.47, 0], [-0.71, 14.1, 0])
  await d.frame('desk')
  t.advance(t.s.deadline - t.s.now - 5250)
  return async (mark, log) => {
    await phase(d.crew, 'tally', 6800)
    mark('tally')
    log.points = red.s.tally.earned
    await phase(d.crew, 'snowflake', 9000)
    mark('dream')
    await sleep(937)
    await red.page.click('[data-node=shotgun]')
    await sleep(1320)
    await red.page.click('[data-buy=shotgun]')
    await both(d, (a) => a.s.chosen.shotgun === 'Red')
    mark('buy')
    await red.page.mouse.move(80, 860)
    await sleep(2610)
  }
}

export const afternoon = {
  workshop: { setup: workshop },
  hurry: { setup: hurry },
  collision: { seat: 1, setup: collision },
  window: { setup: windowScene },
  morning: { players: 3, setup: morning },
  timber: { setup: timber },
  orchard: { setup: orchard },
  'pine-cone': { seat: 1, setup: orchard },
  sled: { setup: ride },
  riders: { seat: 1, setup: ride },
  crossing: { players: 3, seat: 2, setup: ride },
}
