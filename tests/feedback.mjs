import { readdir } from 'node:fs/promises'
import { browserGame } from './browser-game.mjs'
// Built game, two real seats and their audio destinations. A test-only clock
// skips quiet minutes and provides encounters. Attacks, misses, detonation,
// the reveal, a rescue and same-room replays use the usual controls.
import {
  driver,
  ready,
  shot,
  shots,
  save,
  sleep,
  until,
  agree,
  phase,
  gpu,
  look,
  bearing,
  dist,
  go,
  key,
  revive,
  replay,
  assert,
  tune,
} from './driver.mjs'
import { combo } from './krampus.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { stage } from '../src/game/orders.ts'
import { quarryBarrels } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const sounds = new Set()
const d = await driver(game, {
  audio: true,
  prepareContext(context, seat) {
    if (seat !== 0) return
    context.on('request', (request) => {
      const path = new URL(request.url()).pathname
      if (path.startsWith('/sound/')) sounds.add(path.slice('/sound/'.length))
    })
  },
})
const crew = d.crew
const events = (a) => a.page.evaluate(() => window.readCues())
const track = (a, n) => a.page.evaluate((name) => window.mixer(name), n)
async function hear(name, times = 1) {
  await Promise.all(
    crew.map((a) =>
      a.page.waitForFunction(
        ([n, count]) => window.readCues().filter((e) => e.name === n).length >= count,
        [name, times],
        { timeout: 3800 },
      ),
    ),
  )
}
async function position(t, positions) {
  await Promise.all(
    crew.map(async (a) => {
      const [x, z, target] = positions[a.i]
      t.pose(a.i, x, z, target)
      await until(
        () => dist(a.p, { x, z }) < 0.21,
        2100,
        () => a.p.name + ' pose ' + [a.p.x, a.p.z] + ' -> ' + [x, z],
      )
      await sleep(160)
      await look(a, typeof target === 'number' ? target : bearing(a.p, target))
    }),
  )
  await sleep(540)
}
const both = (fn, why, delay = 3600) => agree(crew, fn, delay, why)

try {
  const [red, blue] = await d.pair()
  const t = game.room
  const report = {
    mode: 'feedback',
    clock: 'isolated fixture',
    errors: d.errors,
    views: await Promise.all(crew.map(gpu)),
    bars: [],
    events: [],
  }
  await ready(crew)
  // The quarry moves with the seed, including after a replay.
  const atQuarry = (barrel) => quarryBarrels.some((pos) => dist(barrel, pos) < 0.01)
  const freshBarrels = () => {
    for (const a of crew) {
      assert.equal(a.s.barrels.length, 4)
      assert.equal(a.s.barrels.filter(atQuarry).length, 2)
      assert.equal(a.s.barrels.filter((b) => b.z > 0).length, 2)
      assert(a.s.barrels.every((b) => !b.explodeAt && !b.carrier))
    }
  }
  freshBarrels()
  await Promise.all(crew.map((a) => key(a, 'j')))
  await hear('daybreak')
  await hear('forest')
  await hear('gust')
  await sleep(700)
  const count = async (a) => (await events(a)).map((e) => e.name)
  // The voice ducking gain sits between the music bus and the master.
  const levels = async () => Promise.all(crew.map((a) => track(a, 'daybreak')))
  const before = await levels()
  await key(blue, 'k')
  await sleep(400)
  const solo = await levels()
  assert(solo[1][1] < 0.001 && solo[1].at(-1) > 0.8)
  assert(solo[0][1] === 1 && before[1][1] === 1)
  await key(blue, 'k')
  await key(blue, 'n')
  await sleep(350)
  const muted = await levels()
  assert(muted[1][1] > 0.99 && muted[1].at(-1) < 0.001)
  await key(blue, 'n')
  await sleep(230)
  const restored = await levels()
  assert(restored.every((l) => l.at(-1) > 0.84 && l[1] > 0.99))
  report.gains = { before, solo, muted, restored }
  await shot(red, 'morning')
  await go(red, -1.4, 7.15)
  await sleep(1900)
  console.log('Independent music and master controls passed')

  // A late part of the morning has forest and weather, no score.
  t.advance(54000)
  await sleep(1200)
  assert((await track(red, 'daybreak'))[0] < 0.001)
  assert((await track(red, 'forest'))[0] > 0.02)
  await position(t, [
    [11, -69, 0],
    [9.6, -68, 0],
  ])
  await shot(red, 'forest')
  await sleep(4100)
  await position(t, [
    [2.2, 8, Math.PI / 2],
    [1.1, 11.66, { x: 4.55, z: 8 }],
  ])
  t.advance(t.s.deadline - t.s.now - tune.duskStart)
  t.change((s, [a]) => {
    s.enemies = []
    a.hand = { kind: 'shotgun', id: ++s.serial }
  })
  await hear('blue-hour')
  await hear('howl')
  await shot(blue, 'dusk')
  await sleep(2420)
  const health = red.p.hp
  const wolf = spawnEnemy(t.s, 'wolf', { x: 11, z: 8 }, 260)
  await both((a) => a.s.enemies.find((e) => e.id === wolf.id)?.x < 9.3, 'wolf in range')
  const wounded = wolf.hp - 54
  await key(red, 'c')
  await both(
    (a) => a.s.enemies.find((e) => e.id === wolf.id)?.hp === wounded,
    'wolf survives one shell',
  )
  await both((a) => a.s.enemies.find((e) => e.id === wolf.id)?.attackAt, 'wolf approach')
  await shots(crew, 'lunge')
  await both((a) => a.s.players[red.p.id].hp < health, 'first bite')
  assert.equal(red.p.hp, 64)
  assert.deepEqual(red.s.blood, blue.s.blood)
  assert.equal(red.s.blood.length, 1)
  await sleep(246)
  await shots(crew, 'bite')
  await hear('wolf-bite')
  await key(red, 'c')
  await both((a) => a.s.flashes.some((f) => f.kind === 'wolfDeath'), 'shotgun kill')
  await sleep(172)
  await shots(crew, 'yelping')
  await hear('wolf-fall')
  await hear('wolf-whine')
  await sleep(1420)
  await shots(crew, 'stains')
  for (const a of crew) assert(!(await count(a)).includes('slap'))
  report.wolf = { wounded, hp: red.p.hp, damage: red.s.blood[0][6] }
  console.log('Bite, spray, fatal shot and wolf cry')

  // Knock down Red in front of Blue and revive on the spot.
  await position(t, [
    [3.8, 9, 0.575],
    [1.2, 10.6, { x: 3.8, z: 8.3 }],
  ])
  t.change((s, [a]) => {
    a.hp = 20
    a.hitAt = s.now - 2000
    a.hand = null
    spawnEnemy(s, 'bear', { x: 3.8, z: 2.65 }, 550)
  })
  await both((a) => a.s.enemies.some((e) => e.kind === 'bear' && e.attackAt), 'crowned bear', 5800)
  await sleep(351)
  await shots(crew, 'crown')
  await both((a) => !a.s.players[red.p.id].hp, 'knockdown')
  // Keep this a one-bite audio check even when the two captures and
  // rescue take longer than the interval between attacks.
  t.change((s) => {
    s.enemies.find((e) => e.kind === 'bear').readyAt = s.deadline
  })
  await sleep(185)
  await shots(crew, 'bear-bite')
  await hear('bear-bite')
  await hear('elf-wilhelm')
  await sleep(561)
  await go(blue, 2.59, 9.87, 0.21)
  await revive(blue)
  await both((a) => a.s.players[red.p.id].hp === 50, 'revive')
  await shots(crew, 'rescue')
  await hear('wisp')
  for (const a of crew) {
    const cues = await count(a)
    assert(cues.includes('shotgun') && cues.includes('rack'))
    assert(!cues.includes('clack'), 'shots and revives have their own sounds')
    assert(!cues.includes('wings'), 'no pickup rustle on a revive')
  }
  await sleep(1200)
  t.change((s) => {
    s.enemies = []
  })
  report.bear = { hp: red.p.hp, damage: blue.s.blood.at(-1)[6] }
  console.log('Bear bite, down voice and rescue')

  // An animal hits the barrel and lights the first fuse. Red escapes, the
  // wolf is caught by its own trap. Blue watches from outside the ring.
  const ridge = red.s.barrels.filter(atQuarry)
  const barrel = red.s.barrels.find((b) => b.x < 0 && b.z > 0)
  await position(t, [
    [-17.84, 4, -Math.PI / 2],
    [-15.91, 10.18, barrel],
  ])
  t.change((s) => {
    spawnEnemy(s, 'wolf', { x: -20, z: 4 }, 540)
  })
  await both((a) => a.s.barrels.some((b) => b.id === barrel.id && b.explodeAt), 'enemy ignition')
  const lit = red.s.flashes.find((f) => f.kind === 'fuse')
  assert(lit.from.x < barrel.x + 0.5)
  await shots(crew, 'ambush')
  // The wolf is faster than an elf. Draw its second lunge toward the
  // barrel and dodge as it commits, keeping the pursuer inside the blast.
  const life = red.p.hp
  await both(
    (a) =>
      a.s.now > lit.at + 450 && a.s.enemies.some((e) => e.kind === 'wolf' && e.attackAt > a.s.now),
    'second bite',
  )
  await go(red, -12.57, 4, 0.265)
  await shot(blue, 'dodge')
  await both(
    (a) => a.s.flashes.some((f) => f.barrelId === barrel.id && f.kind === 'blast'),
    'first detonation',
  )
  const explosion = blue.s.flashes.find((f) => f.kind === 'blast')
  const duration = explosion.at - lit.at
  assert(duration >= tune.barrelFuse && duration < tune.barrelFuse + 150)
  assert.equal(red.p.hp, life)
  assert(red.s.flashes.some((f) => f.kind === 'wolfDeath'))
  report.bars.push({ ignition: 'wolf', duration, health: life })
  await sleep(151)
  await shots(crew, 'fireball')
  await hear('wick')
  await hear('powder')
  await sleep(615)
  await shot(blue, 'smoke')
  await sleep(2100)
  console.log('Enemy strike and escape', report.bars.at(-1))

  // The escape crosses the west ice. Get back up before the next slap.
  if (red.p.slip) {
    await red.page.keyboard.press('w', { delay: 120 })
    await both((a) => !a.s.players[red.p.id].slip, 'back on feet after the escape')
  }

  // Light the second one by hand while facing away from the other elf.
  const east = red.s.barrels.find((b) => b.x > 0 && b.z > 0)
  await position(t, [
    [18.49, 7.5, east],
    [12.68, 5.63, east],
  ])
  await key(red, 'f')
  await both((a) => a.s.barrels.some((b) => b.id === east.id && b.explodeAt), 'mitten ignition')
  const contact = red.s.flashes.find((f) => f.kind === 'fuse')
  await sleep(480)
  await shots(crew, 'mitten')
  await go(red, 13.79, 8.2, 0.25)
  await both((a) => !a.s.barrels.some((b) => b.id === east.id), 'second detonation')
  for (const a of crew) assert.deepEqual(a.s.barrels, ridge)
  const next = red.s.flashes.find((f) => f.kind === 'blast')
  assert(next && next.at - contact.at >= tune.barrelFuse)
  assert.equal(red.p.hp, life)
  report.bars.push({ ignition: 'mitten', duration: next.at - contact.at, health: life })
  await sleep(155)
  await shots(crew, 'impact')
  await hear('wick', 2)
  await hear('powder', 2)
  await sleep(2410)

  // Hear both dusk entrances, the parcel sequence and the cabin.
  await position(t, [
    [1.2, 12, 0],
    [4, 11, 0],
  ])
  t.change((s) => {
    s.made = 5
    for (let i = 0; i < 4; i++) stage(s, { kind: 'car', id: ++s.serial, wrap: 'basic' })
  })
  // The two fuse escapes can run into the last 31 s of the new dusk.
  // Only skip ahead if the returning pulse hasn't begun yet.
  const skip = t.s.deadline - t.s.now - 30900
  if (skip > 0) t.advance(skip)
  await hear('blue-hour', 2)
  await sleep(1400)
  await shot(red, 'gathering-dark')
  await sleep(3080)
  t.advance(t.s.deadline - t.s.now - 7860)
  await sleep(4200)
  await shot(red, 'deadline')
  await phase(crew, 'tally', 5600)
  await hear('bell')
  await sleep(1110)
  await shot(red, 'gifts')
  await hear('glitter')
  await sleep(1250)
  await shot(red, 'letter')
  await phase(crew, 'snowflake', tune.tally)
  await Promise.all(
    crew.map((a) => a.page.waitForFunction(() => window.playing('dreams')?.level > 0.1)),
  )
  await sleep(2850)
  await shot(red, 'lullaby')
  await red.page.click('[data-buy=walk]')
  await red.page.click('#planning [data-select=sled]')
  await red.page.click('[data-buy=sled]')
  await both((a) => !!a.s.chosen.sled, 'sled')
  await sleep(3570)
  await Promise.all(crew.map((a) => a.page.click('[data-ready]')))
  await phase(crew, 'working')
  assert(crew.every((a) => !a.s.blood.length))
  await hear('daybreak', 2)
  console.log('Both twilight passages, tally sounds, Slumber and clean snow')

  async function finalNight() {
    t.change((s) => {
      s.day = 5
      s.weather = 'sun'
      s.orders = [{ day: 5, kind: 'car', done: 0, qty: 1 }]
    })
    t.advance(t.s.deadline - t.s.now)
    await phase(crew, 'tally')
    await phase(crew, 'siege', tune.lastTally + 500)
  }
  await finalNight()
  await hear('last-stand')
  await position(t, [
    [-6.55, 4.25, 0],
    [-1.11, 11.58, { x: -6.5, z: 1.05 }],
  ])
  t.change((s, [a]) => {
    a.hand = { kind: 'shotgun', id: ++s.serial }
    // Run out of the fixed coal circle with the two movement upgrades.
    s.owned.push('shoes')
    a.footwear = { kind: 'shoes', id: ++s.serial }
    s.enemies = s.enemies.filter((e) => e.kind === 'santa')
  })
  const boss = () => red.s.enemies.find((e) => e.kind === 'santa')
  await sleep(4350)
  await shot(red, 'arrival')
  const calm = (await track(red, 'last-stand'))[0]
  async function windup() {
    await both(
      (a) => a.s.enemies.some((e) => e.kind === 'santa' && e.attackAt),
      'boss wind-up',
      17500,
    )
    await sleep(380)
    return (await track(red, 'last-stand'))[0]
  }
  const [attacks, surge] = await Promise.all([combo(crew, true), windup()])
  assert(surge > calm + 0.032)
  report.siege = { calm, surge, combo: attacks }
  t.change((s) => {
    s.enemies.find((e) => e.kind === 'santa').hp = s.retreat + 50
  })
  await look(red, bearing(red.p, boss()))
  await key(red, 'c')
  await phase(crew, 'freedom')
  await hear('victory')
  await sleep(2500)
  await shot(red, 'triumph')
  await sleep(5700)
  await replay(d, report)
  freshBarrels()
  await finalNight()
  await hear('last-stand', 2)
  // Both are one Easy hit from falling. Red stays in reach. Blue is outside
  // the first swing, but doesn't jump the stomp that follows it.
  t.pose(0, -1, 7)
  t.pose(1, 2.6, 9.35, { x: -1, z: 4.05 })
  t.change((s, elves) => {
    for (const p of elves) {
      p.hp = 30
      p.hitAt = s.now
    }
    s.enemies = s.enemies.filter((e) => e.kind === 'santa')
    const boss = s.enemies[0]
    Object.assign(boss, { x: -1, z: 4.05, readyAt: s.now + 1200 })
  })
  report.siege.downs = []
  async function knockout(victim, move, impact) {
    await both((a) => a.s.enemies.some((e) => e.attack === move), move + ' wind-up')
    const at = boss().attackAt
    assert(crew.every((a) => a.s.players[victim.p.id].hp === 30))
    await shots(crew, 'final-' + move)
    await both(
      (a) => a.s.flashes.some((f) => f.kind === 'down' && f.victimId === victim.p.id),
      move + ' knockdown',
    )
    for (const a of crew) {
      const down = a.s.flashes.find((f) => f.kind === 'down' && f.victimId === victim.p.id)
      assert(down.at >= at && down.at - at <= 128)
      assert(a.s.flashes.some((f) => f.kind === impact && f.at === down.at))
      assert.equal(a.s.players[victim.p.id].hp, 0)
      assert.equal(a.s.blood.at(-1)[6], 30)
    }
    report.siege.downs.push({
      victim: victim.p.name,
      move,
      damage: red.s.blood.at(-1)[6],
      hp: victim.p.hp,
    })
  }
  await knockout(red, 'swing', 'sweep')
  assert.equal(blue.p.hp, 30)
  await sleep(112)
  await shots(crew, 'wallop')
  await knockout(blue, 'stomp', 'stomp')
  await phase(crew, 'defeat')
  await hear('loss')
  await hear('elf-whoop')
  await sleep(1510)
  await shot(blue, 'defeat')
  await sleep(2540)
  for (const a of crew) {
    const cues = await events(a)
    const clips = (name) => cues.filter((e) => e.name === name)
    for (const name of [
      'wolf-bite',
      'bear-bite',
      'wolf-fall',
      'snarl',
      'wick',
      'powder',
      'glitter',
      'daybreak',
      'blue-hour',
      'dreams',
      'last-stand',
      'victory',
      'loss',
    ])
      assert(clips(name).length > 0, name)
    assert.deepEqual(
      cues.filter((e) => e.name.startsWith('elf-') && e.name !== 'elf-cry').map((e) => e.name),
      ['elf-wilhelm', 'elf-wail', 'elf-whoop'],
      'one distinct scream per knockdown, including the lethal sweep',
    )
    // Slips on the workshop ice use the same impact sound before the siege.
    const siege = clips('last-stand')[0].at
    assert.equal(
      clips('wallop').filter((e) => e.at >= siege).length,
      1,
      'only the final sweep connects',
    )
    assert.equal(clips('stomp').length, 2, 'one jump and one knockdown')
    const firstMorning = clips('daybreak')[0].at
    // The same track plays during Slumber and the lobby after Play again.
    const dreams = clips('dreams').filter((e) => e.at > firstMorning)
    assert.equal(dreams.length, 2)
    assert(dreams[0].at < siege)
    assert(dreams[1].at > clips('victory')[0].at && dreams[1].at < clips('last-stand')[1].at)
    for (const name of ['bear-bite', 'victory', 'loss']) assert.equal(clips(name).length, 1, name)
    for (const name of ['forest', 'gust', 'dreams', 'last-stand'])
      assert(clips(name).every((e) => e.loop && e.channels === 2))
    assert(clips('forest')[0].seconds > 80)
    assert(clips('gust')[0].seconds > 60)
    assert(clips('howl')[0].seconds > 10)
    assert(['snowfall', 'snowdrift', 'birds', 'raven', 'flake'].some((n) => clips(n).length))
    assert(clips('blue-hour').some((e) => e.offset >= 35.8 && e.offset < 40))
    assert(cues.every((e) => e.state === 'running' && e.name))
    const compact = cues
      .filter((e) => e.name !== 'step')
      .map((e) => ({ ...e, at: e.at - cues[0].at }))
    report.events.push(compact)
  }
  await replay(d, report)
  freshBarrels()
  // Cover the two remaining conditional downloads, then compare the
  // actual requests against the files shipped with the game.
  t.change((s) => {
    s.weather = 'snow'
    s.day = s.days
    s.orders = [{ day: s.days, kind: 'train', qty: 7, done: 7 }]
  })
  await until(() => sounds.has('flake.wav'))
  t.advance(t.s.deadline - t.s.now + 10)
  await phase(crew, 'tally')
  await until(() => sounds.has('surf.wav'))
  assert.deepEqual([...sounds].sort(), (await readdir('public/sound')).sort())
  assert.deepEqual(d.errors, [])
  report.network = d.network()
  await save('feedback', report)
  await d.finishVideo()
  console.log('Passed', report.network, report.siege)
} catch (error) {
  console.error(error)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
