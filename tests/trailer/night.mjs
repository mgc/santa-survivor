import { existsSync, readFileSync } from 'node:fs'
import {
  assert,
  folder,
  dist,
  go,
  key,
  keys,
  look,
  phase,
  sleep,
  target,
  tune,
  until,
  use,
} from '../driver.mjs'
import { fell } from '../../src/game/timber.ts'
import { fork } from '../../src/game/terrain.ts'
import { flags } from '../../src/game/yard.ts'
import { drawTime } from '../../src/game/bow.ts'
import { danger } from '../../src/faces/attention.ts'
import { spawnEnemy } from '../../src/game/combat.ts'
import { both, grown, pan, patch, places, weapon } from './stage.mjs'

function dusk(t, left = 75) {
  grown(t.s)
  t.advance(t.s.deadline - t.s.now - left * 1000)
  t.change((s) => {
    s.enemies = []
  })
}
const rival = (a, kind) => a.s.enemies.find((e) => e.kind === kind)

async function fen(d, t) {
  const [red] = d.crew
  dusk(t, 32)
  t.s.patches.wisp0 = 1
  await places(d, t, [55, -45.27, patch('wisp0')], [58.54, -38.95, -1.035])
  spawnEnemy(t.s, 'wolf', { x: 46.6, z: -45.55 }, 2250)
  return async (mark, log) => {
    const wolf = () => rival(red, 'wolf')
    await until(() => wolf() && dist(red.p, wolf()) < 6.3, 7200, 'wolf approach')
    mark('wisp')
    assert.equal(target(red.p, red.s)?.patch?.id, 'wisp0')
    await key(red, 'e')
    await until(() => red.p.hand?.items?.[0] === 'wisp')
    log.light = red.p.hand
    await sleep(470)
    mark('flee')
    await keys(red, 's')
    await key(red, 'Space')
    await sleep(1140)
    await keys(red)
    await sleep(900)
  }
}

// Keep both elves moving as the storm sweeps across the yard. Blue
// takes the inside line and leaps while Red slips in front of the wolf.
async function chase(d, t) {
  const [red, blue] = d.crew
  dusk(t, 39)
  t.s.weather = 'storm'
  t.s.owned = t.s.owned.filter((v) => !['walk', 'shoes'].includes(v))
  await places(d, t, [-5.5, 5.76, -Math.PI / 2, -66], [-3.35, 3.3, -Math.PI / 4, -103])
  await look(red, -Math.PI / 4)
  spawnEnemy(t.s, 'wolf', { x: -21.5, z: 5.67 }, 1390)
  // A second wolf on the far bank keeps the threat in Red's field of view.
  spawnEnemy(t.s, 'wolf', { x: 10.82, z: 13.45 }, 8300)
  return async (mark, log) => {
    const wolf = () => rival(red, 'wolf')
    await until(() => wolf() && dist(red.p, wolf()) <= 3.85, 7200, 'wolf in pursuit')
    await Promise.all([keys(red, 'sd'), keys(blue, 'sd')])
    await until(() => red.p.vx > 5 && blue.p.vx > 5)
    mark('sprint')
    await until(() => red.p.x > 2.4)
    assert(danger(red.s, red.p, red.s.now), 'Red notices the wolf on the far bank')
    mark('startle')
    await until(() => red.p.iceSteps > 0)
    mark('ice')
    await key(blue, 'Space')
    await until(() => red.p.slip)
    mark('slip')
    log.chase = {
      weather: red.s.weather,
      metres: red.p.x + 5.5,
      gap: dist(red.p, wolf()),
      speed: red.p.vx,
      partner: blue.p.x + 3.35,
    }
    assert(log.chase.metres > 14 && log.chase.gap < 4 && log.chase.partner > 13)
    await until(() => wolf().attackAt, 3600, 'snap')
    mark('snap')
    await sleep(1130)
    await Promise.all([keys(red), keys(blue)])
    await sleep(430)
  }
}

// Pick up the chase at the edge of the ice, where the wolf can plant
// its feet. Red starts to run just as the jaws close, in profile.
async function bite(d, t) {
  const [red, blue] = d.crew
  dusk(t, 37)
  t.s.weather = 'storm'
  t.s.owned = t.s.owned.filter((k) => !['shoes', 'walk'].includes(k))
  await places(d, t, [17.02, 7.42, -0.17, -64], [17.85, 3.21, -Math.PI / 4, -32])
  const attacker = spawnEnemy(t.s, 'wolf', { x: 14.18, z: 7.44 }, 1760)
  return async (mark, log) => {
    const wolf = () => red.s.enemies.find((q) => q.id === attacker.id)
    await until(() => wolf()?.attackAt, 4200, 'windup')
    mark('snap')
    await keys(blue, 'sd')
    await until(() => wolf().attackAt - red.s.now <= 145, 1700, 'nip')
    await keys(red, 'd')
    await both(d, (a) => a.s.players[red.id].hp < 100, 1400, 'contact')
    mark('bite')
    log.bite = { gap: dist(red.p, wolf()), hp: red.p.hp, weather: red.s.weather }
    await sleep(415)
    mark('away')
    await Promise.all(d.crew.map((a) => keys(a)))
    await sleep(300)
  }
}

async function bear(d, t) {
  const [red, blue] = d.crew
  dusk(t, 106)
  // The approach is framed by Blue’s shoulder. On the reverse, leave
  // the far side open for both elves to stand up after the rescue.
  if (!d.seat) await places(d, t, [3.8, 9, 0.575], [1.2, 10.6, { x: 3.8, z: 8.3 }])
  else await places(d, t, [3.8, 9, 0.964], [1.3, 10.7, { x: 3.8, z: 8.42 }])
  const p = t.crew[0]
  p.hp = 20
  p.hitAt = t.s.now - 1600
  spawnEnemy(t.s, 'bear', { x: 3.8, z: 2.65 }, 1670)
  return async (mark, log) => {
    await until(() => rival(red, 'bear')?.attackAt, 7300, 'bear in reach')
    mark('crown')
    await both(d, (a) => !a.s.players[red.p.id].hp)
    mark('bite')
    log.damage = red.s.blood.at(-1)[6]
    await sleep(815)
    if (!d.seat) await go(blue, 2.59, 9.87, 0.21)
    else await go(blue, 3.98, 10.44, 0.19)
    await use(blue)
    await both(d, (a) => a.s.players[red.p.id].hp === 50)
    mark('rescue')
    await sleep(1370)
  }
}

async function fire(d, t) {
  const [red, blue] = d.crew
  dusk(t, 34)
  t.s.weather = 'storm'
  const keg = t.s.barrels.find((b) => b.x > 0)
  // Continue east from the ice. Dodge the bite so the wolf lights the
  // powder, then sprint to the far side of the warning ring.
  await places(d, t, [21.16, 7.5, -Math.PI / 2], [12.7, 11.9, 1.535, 3])
  weapon(t.s, t.crew[1], 'bow')
  const quarry = spawnEnemy(t.s, 'wolf', { x: 19, z: 7.5 }, 1610)
  return async (mark, log) => {
    const wolf = () => rival(red, 'wolf')
    await until(() => wolf()?.attackAt && wolf().attackAt - red.s.now <= 140)
    mark('evade')
    await blue.page.keyboard.down('c')
    await keys(red, 'a')
    await key(red, 'Shift')
    await both(d, (a) => a.s.barrels.some((b) => b.explodeAt))
    mark('spark')
    const wick = red.s.flashes.find((f) => f.kind === 'fuse')
    await until(() => red.p.z > keg.z + 5.14, 2000, 'escape the blast')
    await keys(red)
    mark('clear')
    await sleep(280)
    await key(red, 'Space')
    await until(() => blue.p.drawing && blue.s.now - blue.p.drawing.at >= drawTime)
    mark('cover')
    await blue.page.keyboard.up('c')
    await until(
      () => (wolf()?.attackAt && wolf().attackAt - red.s.now <= 115) || red.s.now >= wick.at + 1900,
      1800,
      'second bite',
    )
    await keys(red, 'a')
    await key(red, 'Shift')
    await sleep(190)
    await keys(red)
    await keys(blue, 's')
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'blast'))
    mark('blast')
    const impact = red.s.flashes.find((f) => f.kind === 'blast')
    log.ms = impact.at - wick.at
    const shot = Object.values(red.s.arrows).find(
      (a) => a.owner === blue.id && a.impact?.enemy === quarry.id,
    )
    log.escape = {
      weather: red.s.weather,
      hp: red.p.hp,
      cover: shot?.power,
      blast: red.s.corpses.some((body) => body.id === quarry.id && body.at === impact.at),
    }
    await keys(red, 'w')
    await sleep(790)
    await Promise.all([keys(red), keys(blue)])
    await sleep(420)
    assert(log.ms >= tune.barrelFuse)
    assert(red.p.hp && log.escape.blast && shot, JSON.stringify(log.escape))
  }
}

async function finalNight(d, t) {
  const [red, blue] = d.crew
  grown(t.s)
  t.s.day = 5
  t.s.orders = [{ day: 5, kind: 'robot', done: 3, qty: 4 }]
  t.s.delivered = 30
  t.s.score = 51
  t.s.made = 3
  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'tally')
  t.advance(tune.lastTally + 54)
  await phase(d.crew, 'siege')
  t.change((s) => {
    s.enemies = s.enemies.filter((e) => e.kind === 'santa')
  })
  return { red, blue, boss: () => rival(red, 'santa') }
}
async function approach(d, t) {
  const { red, blue, boss } = await finalNight(d, t)
  await places(d, t, [-6.55, 4.25, 0], [-1.11, 11.58, { x: -6.5, z: 1.05 }])
  return async (mark, log) => {
    const expect = async (kind, ms = 5100) => {
      await until(() => boss()?.attack === kind && boss().attackAt > red.s.now, ms, kind)
      mark(kind)
    }
    await until(() => boss().z > -16.2)
    mark('lane')
    await until(() => boss().z > -7.45)
    mark('walk')
    await expect('swing', 9500)
    await until(() => red.p.hp === tune.maxHealth - tune.easySantaDamage)
    mark('hit')
    await expect('stomp')
    await until(() => boss().attackAt - red.s.now < 394)
    await key(red, 'Space')
    mark('jump')
    await until(() => red.s.flashes.some((f) => f.kind === 'stomp'))
    mark('wave')
    assert.equal(red.p.hp, tune.maxHealth - tune.easySantaDamage)
    await expect('coal')
    log.target = boss().attackPos
    const at = boss().attackAt
    await until(() => at - red.s.now < 803)
    mark('throw')
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'coal'))
    mark('coal-hit')
    log.health = [red.p.hp, blue.p.hp]
    await sleep(1550)
  }
}
// Carry the actual placements from the builders' final camera through the
// wide shot and both shoulders. Standalone retakes can start from the marks.
function restoreGate(t) {
  const built = ['rampart', 'gate'].map((name) => folder + name + '.json').find(existsSync)
  const layout = built
    ? JSON.parse(readFileSync(built, 'utf8')).log.gate.built
    : ['turret', 'barricade'].flatMap((kind) =>
        [-7.95, -5.04].map((x) => ({ kind, x, z: kind === 'turret' ? -15.4 : -12.73, yaw: 0 })),
      )
  assert.deepEqual(
    layout.map((v) => v.kind),
    ['turret', 'turret', 'barricade', 'barricade'],
  )
  t.change((s) => {
    // The elves have harvested the tree beside the fork by Christmas Eve.
    // Carry the stump through the wide shot and both archer views.
    const pine = patch('wood0')
    const notch = { notch: 1, at: 0 }
    const fall = fell(pine, notch, ++s.serial, 0)
    fall.settled = true
    s.timber[pine.id] = { ...notch, fall }
    s.patches[pine.id] = 0
    for (const { x, z, kind, yaw } of layout)
      s.defenses.push({
        x,
        z,
        kind,
        yaw,
        id: ++s.serial,
        hp: tune.defenseHP[kind],
        fireAt: 0,
        hitAt: 0,
      })
  })
}
const placement = (s) => s.defenses.map(({ kind, x, z, yaw }) => ({ kind, x, z, yaw }))

// Two full draws with overlapping releases. Let the arrows fly from
// the bow grips and verify that both players actually hit the boss.
async function volley(d, t, defended = false) {
  const { red, blue, boss } = await finalNight(d, t)
  const front = { x: -6.5, z: 6.25 }
  if (defended) {
    restoreGate(t)
    t.change((s) => {
      s.weather = 'storm'
      // Follow the bend down Timber Run. Leave the lantern on his right
      // and enough road for both volleys before he reaches the fork.
      const santa = s.enemies.find((e) => e.kind === 'santa')
      Object.assign(santa, { x: -2.4, z: -45.6 })
    })
    await places(d, t, [-8.68, -9.24, 0.18, -110], [-6.56, -9.84, 0.094, -110])
  } else {
    await places(d, t, [front.x, front.z, -0.024, -98], [-3.55, 7.3, -0.194, -71])
  }
  for (const p of t.crew.slice(0, 2)) weapon(t.s, p, 'bow')
  await both(d, (a) => a.s.players[blue.id].hand?.kind === 'bow')
  return async (mark, log) => {
    const noteGate = (tag) => {
      if (!defended) return
      const { x, z, attack } = boss()
      log.approach.push({
        tag,
        x,
        z,
        attack,
        defenses: red.s.defenses.map(({ kind, hp }) => ({ kind, hp })),
      })
    }
    if (defended) {
      log.gate = placement(red.s)
      log.approach = []
      noteGate('start')
      // Match the charge to the same point on the siege clock in both views.
      await until(() => red.s.now - red.s.started >= 3140, 4500, 'Santa on Timber Run')
    } else await until(() => dist(boss(), front) < 22.85, 9000, 'Santa in bow range')
    const arrows = () => Object.values(red.s.arrows).filter((a) => a.impact?.enemy === boss().id)
    async function loose(a, delay, tag) {
      await sleep(delay)
      mark('draw' + tag)
      await a.page.keyboard.down('c')
      await until(() => a.p.drawing && a.s.now - a.p.drawing.at >= drawTime, 2200, 'draw bow')
      const nocked = a.p.drawing.at
      mark('loose' + tag)
      await a.page.keyboard.up('c')
      await until(
        () => arrows().some((q) => q.owner === a.id && q.at >= nocked),
        1600,
        tag + ' missed Santa',
      )
      mark('hit' + tag)
      noteGate(tag)
    }
    await Promise.all([loose(red, 0, 'Red'), loose(blue, defended ? 460 : 540, 'Blue')])
    // Lift Red’s aim between draws as Santa closes in on the square.
    await Promise.all([sleep(420), defended ? null : look(red, -0.024, -52)])
    // Track Santa as he closes the distance for the second volley.
    const second = async () => {
      if (!defended) await look(blue, -0.355, -18)
      await loose(blue, defended ? 155 : 250, 'Last')
    }
    await Promise.all([loose(red, 0, 'Again'), second()])
    if (defended) {
      // Locate the fork by its actual lantern, with room for a full stride.
      const [x, z] = flags.find(([x, z]) => dist({ x, z }, fork) < 4)
      await until(() => boss().z >= z - 1.75, 1300, 'Santa nearing the lantern')
      mark('lantern')
      noteGate('lantern')
      log.post = { x, z }
      // The turrets come into range on the second pair of hits.
      log.guns = red.s.defenses.filter((v) => v.kind === 'turret' && v.fireAt).length
      assert.equal(log.guns, 2)
    }
    log.arrows = arrows().map((q) => ({
      archer: red.s.players[q.owner].name,
      power: q.power,
      height: q.impact.y,
      flightMs: Math.round(q.impact.at - q.at),
    }))
    assert.equal(log.arrows.length, 4)
    log.damage = boss().maxHp - boss().hp
    // Leave the impact and the next stride on camera for the music change.
    await sleep(1765)
  }
}

async function portrait(d, t) {
  const { red, blue, boss } = await finalNight(d, t)
  const santa = t.s.enemies.find((e) => e.kind === 'santa')
  Object.assign(santa, { x: -1, z: 0.48, yaw: Math.PI, readyAt: t.s.now + 2200 })
  await places(d, t, [-1, 8, 0], [7.05, 13.69, { x: -1, z: 4.88 }])
  return async (mark, log) => {
    await until(() => boss().attack === 'swing')
    mark('swing')
    await until(() => red.p.hp < 100)
    mark('hit')
    await until(() => boss().attack === 'stomp')
    mark('stomp')
    await until(() => boss().attackAt - red.s.now < 395)
    await key(red, 'Space')
    mark('jump')
    await until(() => red.s.flashes.some((f) => f.kind === 'stomp'))
    mark('wave')
    assert.equal(red.p.hp, tune.maxHealth - tune.easySantaDamage)
    await until(() => boss().attack === 'coal')
    mark('coal')
    const at = boss().attackAt
    await until(() => at - red.s.now < 1430)
    const run = go(blue, blue.p.x + 5.23, blue.p.z, 0.39)
    await until(() => at - red.s.now < 805)
    mark('throw')
    await run
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'coal'))
    mark('dodge')
    log.health = [red.p.hp, blue.p.hp]
    assert.equal(blue.p.hp, 100)
    await sleep(1570)
  }
}

async function aurora(d, t, defended = false) {
  dusk(t, 25)
  t.s.weather = 'snow'
  if (defended) restoreGate(t)
  const [red, blue] = d.crew
  t.s.owned = t.s.owned.filter((id) => !['walk', 'shoes'].includes(id))
  await places(d, t, [-7.05, 25.98, 0.04, -27], [-3.45, 26.26, -0.01])
  return async (mark, log) => {
    if (defended) log.gate = placement(red.s)
    await sleep(350)
    mark('sky')
    const rise = pan(red, -18, -106, 9200)
    await Promise.all([keys(red, 'w'), keys(blue, 'w')])
    await sleep(1030)
    await key(blue, 'Space')
    await sleep(445)
    await key(red, 'Space')
    await sleep(2860)
    await Promise.all([keys(red), keys(blue)])
    log.run = d.crew.map((a) => a.p.z)
    mark('roof')
    await keys(blue, 'd')
    await sleep(1920)
    await keys(blue)
    await rise
    await sleep(1090)
  }
}

export const night = {
  fen: { seat: 1, setup: fen },
  wolf: { setup: chase },
  skid: { seat: 1, setup: chase },
  bite: { setup: bite },
  bear: { setup: bear },
  rescue: { seat: 1, setup: bear },
  powder: { seat: 1, setup: fire },
  arrival: { setup: approach },
  arrows: { setup: volley },
  volleywall: { setup: (d, t) => volley(d, t, true) },
  wallreverse: { seat: 1, setup: (d, t) => volley(d, t, true) },
  wallsky: { setup: (d, t) => aurora(d, t, true) },
  archers: { seat: 1, setup: volley },
  fireball: { seat: 1, setup: approach },
  horns: { setup: portrait },
  jump: { seat: 1, setup: portrait },
  aurora: { setup: aurora },
}
