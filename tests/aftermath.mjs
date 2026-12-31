import { browserGame } from './browser-game.mjs'
// Put the crew at representative places in the valley, then let the
// room handle the last hit, the ending and the vote on each client.
import { agree, assert, driver, gpu, phase, ready, save, shot, sleep } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { hurt } from '../src/game/damage.ts'
import { settle } from '../src/game/orders.ts'
import { bridge, fen, timber } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair(1440, 810)
  const room = game.room
  await ready(d.crew)
  const view = await gpu(red)
  const scenes = []
  const replay = []
  // Replays generate new valleys. Read each landmark after the reset and
  // place both elves at the same centimetre precision as guest motion.
  const cm = (v) => Math.round(v * 100) / 100
  const at = ({ x, z }, yaw, dx = 0) => [cm(x + dx), cm(z), yaw]
  const cases = [
    () => ['trail', 3, [10.32, -76.5, 1.05], [12.46, -75.8, -0.69], ['wolf', 11.18, -78]],
    () => ['table', 1, [12.48, -5.78, -0.33], [10.24, -5.34, 0.67]],
    () => ['bridge', 2, at(bridge, 0.37, 0.9), at(bridge, 1.07, -0.9)],
    () => ['apart', 4, at(timber, -0.713), at(fen, 0.288)],
    () => ['siege', 5, [-5.44, 4.54, 0.25], [-3.33, 4.84, -0.868], ['santa', -4.23, 1.04]],
  ]
  for (const scene of cases) {
    const [name, day, a, b, enemy] = scene()
    const siege = name === 'siege'
    room.pose(0, ...a)
    room.pose(1, ...b)
    room.change((s, crew) => {
      s.weather = name === 'apart' ? 'snow' : 'sun'
      s.day = day
      s.score = (day - 1) * 15
      s.made = 2
      if (name === 'bridge') {
        s.owned.push('shoes')
        for (const p of crew) p.footwear = { kind: 'shoes', id: ++s.serial }
      }
      if (siege) {
        s.phase = 'siege'
        s.deadline = 0
        s.dusk = true
        s.orders = [{ day: 5, kind: 'train', qty: 4, done: 2 }]
        settle(s)
      }
      const foe = enemy ? spawnEnemy(s, enemy[0], { x: enemy[1], z: enemy[2] }) : null
      for (const [i, p] of crew.entries()) {
        if (i === 1) p.hand = { id: ++s.serial, kind: 'axe' }
        if (!siege) p.hp = 24
        hurt(s, p, p.hp, foe ?? p)
      }
    })
    await phase(d.crew, 'defeat')
    const { started, defeated, deadline, tally, score } = red.s
    assert.equal(!!tally, siege)
    assert.equal(deadline === 0, siege)
    assert.equal(defeated.length, 2)
    assert(defeated.every((p) => !p.hp && !p.y))
    const fallen = defeated.toSorted((a, b) => a.i - b.i).map(({ x, z }) => [x, z])
    assert.deepEqual(fallen, [a.slice(0, 2), b.slice(0, 2)])
    await agree(d.crew, (p) => p.s.defeated?.length === 2)
    await sleep(940)
    assert.equal(await red.page.isVisible('#outcome'), false)
    assert.equal(await red.page.innerText('#ending-caption strong'), 'Defeat')
    await shot(red, name + '-close')
    if (name === 'apart') await shot(blue, 'apart-fen')
    // Defeat still cuts to stats after two seconds, even though wins hold for five.
    room.advance(1350)
    await sleep(340)
    assert.equal(await red.page.isVisible('#outcome'), true)
    room.advance(1460)
    await sleep(150)
    await shot(red, name + '-wide')
    room.advance(2580)
    await Promise.all(d.crew.map((p) => p.page.waitForSelector('#again:visible')))
    const scorecard = await red.page.innerText('#closing-score')
    assert(scorecard.includes('Defeat'))
    for (const { page } of d.crew) {
      assert.equal(await page.locator('[data-stat="nearDeaths"] .leader').count(), 2)
      assert.equal(await page.locator('#record strong').count(), 0)
      assert.equal(
        await page.evaluate(() => localStorage.getItem('santa-survivor:high-score')),
        null,
      )
    }
    if (!siege) {
      assert(!scorecard.includes('Day five'))
      assert(scorecard.toLowerCase().includes('day ' + day))
    }
    assert.equal(
      await red.page.locator('#closing-score .scoreline b').last().innerText(),
      String(score),
    )
    await sleep(590)
    await shot(red, name + '-score')
    scenes.push({ name, day, started, deadline, score, fallen, scorecard })
    console.log(name, fallen, score)
    if (siege) {
      const green = await d.open(red.page.url(), 2, 1152, 720)
      await green.page.waitForSelector('#again:visible')
      assert.equal(green.s.defeated.length, 2)
      assert.equal(green.p.hp, 100)
      // A late arrival sees the vote immediately. Allow the two pictures
      // to finish on separate frames even with no remaining caption time.
      await green.page.waitForFunction(() => {
        const pictures = [...document.querySelectorAll('#crew-scores canvas')]
        return pictures.length === 2 && pictures.every((c) => c.width === c.height)
      })
      // Replicas can enumerate the player map in different orders.
      const seats = (crew) => crew.map((p) => [p.i, p.id]).sort(([a], [b]) => a - b)
      assert.deepEqual(seats(green.s.defeated), seats(defeated))
      await sleep(920)
      await shot(green, 'late')
    }
    await Promise.all(d.crew.map((p) => p.page.click('#again')))
    await phase(d.crew, 'waiting')
    await ready(d.crew)
    await agree(d.crew, (p) => p.s.day === 1 && p.s.score === 0 && !p.s.defeated && p.p.hp === 100)
    await Promise.all(d.crew.map((p) => p.page.waitForSelector('#play:visible')))
    replay.push(name)
    await sleep(225)
  }
  await shot(red, 'replay')
  assert.deepEqual(d.errors, [])
  await save('aftermath', {
    mode: 'aftermath',
    clock: 'isolated fixture',
    view,
    scenes,
    replay,
    errors: d.errors,
    network: d.network(),
  })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
