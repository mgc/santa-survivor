import { assert, dist, go, key, keys, phase, sleep, target, tune, until, use } from '../driver.mjs'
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
  dusk(t, 105)
  t.s.patches.wisp0 = 1
  await places(d, t, [54.1, -39.8, patch('wisp0')], [58.54, -38.95, -1.035])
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
    await sleep(1140)
    await keys(red)
    await sleep(900)
  }
}

async function wolf(d, t) {
  const [red] = d.crew
  dusk(t, 87)
  await places(d, t, [2.2, 8, Math.PI / 2], [1.1, 11.66, { x: 4.55, z: 8 }])
  weapon(t.s, t.crew[0], 'shotgun')
  spawnEnemy(t.s, 'wolf', { x: 11, z: 8 }, 2040)
  return async (mark, log) => {
    await until(() => dist(red.p, rival(red, 'wolf')) < 7.05, 7300, 'closing')
    mark('first')
    await key(red, 'c')
    await both(d, (a) => rival(a, 'wolf')?.hp === 38)
    await until(() => rival(red, 'wolf')?.attackAt, 7300, 'wolf lunges')
    mark('snarl')
    await both(d, (a) => a.s.players[red.p.id].hp < 100)
    mark('bite')
    await sleep(621)
    await key(red, 'c')
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'wolfDeath'))
    mark('shot')
    log.hp = red.p.hp
    await sleep(2800)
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
  const [red] = d.crew
  dusk(t, 48)
  const keg = t.s.barrels.find((b) => b.x < 0)
  await places(d, t, [-17.84, 4, -Math.PI / 2], [-15.91, 10.18, keg])
  spawnEnemy(t.s, 'wolf', { x: -20, z: 4 }, 1320)
  return async (mark, log) => {
    await both(d, (a) => a.s.barrels.some((b) => b.explodeAt))
    mark('spark')
    const wick = red.s.flashes.find((f) => f.kind === 'fuse')
    await sleep(234)
    await go(red, -12.57, 4, 0.265)
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'blast'))
    mark('blast')
    const impact = red.s.flashes.find((f) => f.kind === 'blast')
    log.ms = impact.at - wick.at
    assert(log.ms >= tune.barrelFuse)
    await sleep(3220)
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
  weapon(t.s, t.crew[0], 'shotgun')
  weapon(t.s, t.crew[1], 'bow')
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
    await until(() => red.p.hp === 56)
    mark('hit')
    await expect('stomp')
    await until(() => boss().attackAt - red.s.now < 394)
    await key(red, 'Space')
    mark('jump')
    await until(() => red.s.flashes.some((f) => f.kind === 'stomp'))
    mark('wave')
    assert.equal(red.p.hp, 56)
    await expect('coal')
    log.target = boss().attackPos
    const at = boss().attackAt
    await until(() => at - red.s.now < 803)
    mark('throw')
    await both(d, (a) => a.s.flashes.some((f) => f.kind === 'coal'))
    mark('coal-hit')
    log.health = [red.p.hp, blue.p.hp]
    await sleep(590)
    await key(red, 'c')
    await until(() => boss().hp < boss().maxHp, 1400, 'shot')
    mark('answer')
    await sleep(800)
  }
}
async function portrait(d, t) {
  const { red, blue, boss } = await finalNight(d, t)
  const santa = t.s.enemies[0]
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
    assert.equal(red.p.hp, 56)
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

async function aurora(d, t) {
  dusk(t, 25)
  t.s.weather = 'snow'
  await places(d, t, [2.2, 14.85, 0.128, -22], [-0.9, 14.47, 0.04])
  return async (mark) => {
    await sleep(350)
    mark('sky')
    await pan(d.viewer, -52, -88, 7900)
    await sleep(1250)
  }
}

export const night = {
  fen: { seat: 1, setup: fen },
  wolf: { seat: 1, setup: wolf },
  bear: { setup: bear },
  rescue: { seat: 1, setup: bear },
  powder: { seat: 1, setup: fire },
  arrival: { setup: approach },
  fireball: { seat: 1, setup: approach },
  horns: { setup: portrait },
  jump: { seat: 1, setup: portrait },
  aurora: { setup: aurora },
}
