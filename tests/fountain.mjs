import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  fit,
  key,
  look,
  phase,
  ready,
  shot,
  sleep,
  until,
} from './driver.mjs'
import { buy } from './journey.mjs'
import { bench } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
const room = game.room
const recipe = '8 sticks + 4 pinecones + 4 icicles'
const both = (check, why) => agree(d.crew, check, 7000, why)
const prompt = (a, text) => a.page.locator('#prompt').filter({ hasText: text }).waitFor()
const splashes = (a) =>
  a.page.evaluate(() => window.readCues().filter((c) => c.name === 'ice-break').length)
async function position(a, x, z, yaw = 0) {
  room.pose(a.i, x, z, yaw)
  await until(() => dist(a.p, { x, z }) < 0.1)
  await sleep(230)
  await look(a, yaw)
}

try {
  const [red, blue] = await d.pair()
  // Switch the builder after the lobby loads. Starting on Low already
  // warms the kit, but a later switch uses a different render target.
  await red.page.click('#controls')
  await red.page.click('#modal [data-graphics=low]')
  await red.page.click('#modal [data-close]')
  await red.page.locator('#low-graphics').waitFor()
  await ready(d.crew)
  room.change((s) => {
    s.made = 6
  })
  room.advance(room.s.deadline - room.s.now)
  await phase(d.crew, 'tally')
  room.advance(tune.tally)
  await phase(d.crew, 'snowflake')
  const page = red.page
  await page.locator('[data-node=fountain].locked').waitFor()
  await buy(red, 'barricade')
  await page.locator('[data-node=fountain].locked').waitFor()
  await buy(red, 'recorder')
  await page.locator('[data-node=fountain].available').waitFor()
  await page.click('[data-node=fountain]')
  await page.locator('#plan').filter({ hasText: recipe }).waitFor()
  await fit(red, ['#plan', '[data-buy=fountain]', '[data-node=fountain]'])
  await page.mouse.move(4, 4)
  await shot(red, 'unlock')
  await page.click('[data-buy=fountain]')
  await both((a) => a.s.chosen.fountain === 'Red' && !a.s.bank, 'shared purchase')
  await Promise.all(d.crew.map((a) => a.page.click('[data-ready]')))
  await phase(d.crew, 'working')
  await both((a) => a.s.owned.includes('fountain'), 'fountain unlock')
  room.advance(11000)
  room.change((s) => {
    s.weather = 'sun'
  })
  console.log('Both elves learned the chocolate fountain.')

  await position(red, bench.x, bench.z + 1.8)
  await key(red, 'Tab')
  const craft = page.locator('[data-craft=fountain]')
  const entry = page.locator('article').filter({ has: craft, hasText: recipe })
  room.change((s) => {
    s.stock.ice = s.stock.cone = 4
    s.stock.stick = 7
  })
  await entry
    .locator('.negative')
    .filter({ hasText: /^Need 1 stick$/ })
    .waitFor()
  assert(await craft.isDisabled())
  room.change((s) => {
    s.stock.stick = 8
  })
  await page.locator('[data-craft=fountain]:enabled').waitFor()
  await shot(red, 'recipe')
  // First-use compilation can stall both the builder and spectators. Count
  // links on the yard context directly, without forcing a GPU readback.
  for (const { page } of d.crew)
    await page.evaluate(() => {
      const gl = document.querySelector('#yard').getContext('webgl2')
      const link = gl.linkProgram
      window.fountainLinks = 0
      gl.linkProgram = function (program) {
        window.fountainLinks++
        return link.call(this, program)
      }
    })
  const checkLinks = async (action) => {
    // Wait for the input and a painted frame at both seats.
    for (const { page } of d.crew) {
      const links = await page.evaluate(async () => {
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        return window.fountainLinks
      })
      assert.equal(links, 0, 'cold shader on ' + action)
    }
  }
  await craft.click()
  await both(
    (a) =>
      a.s.players[red.id].hand?.kind === 'fountain' &&
      a.s.stock.stick === 0 &&
      a.s.stock.ice === 0 &&
      a.s.stock.cone === 0,
    'paid kit',
  )
  await page.locator('#modal').waitFor({ state: 'hidden' })
  await checkLinks('craft')
  const id = red.p.hand.id
  await position(red, 0, 9)
  await prompt(red, 'Place Chocolate Fountain')
  await page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 15000 })
  if (await blue.page.locator('#lesson').isVisible()) await key(blue, 'j')
  await shot(red, 'preview')
  // The move from the bench can reveal unrelated scenery on Low.
  for (const { page } of d.crew) await page.evaluate(() => (window.fountainLinks = 0))
  await key(red, 'e')
  await both((a) => a.s.defenses[0]?.id === id && !a.s.players[red.id].hand, 'placement')
  await prompt(red, 'Health full')
  await key(red, 'e')
  await page.locator('#note').waitFor({ state: 'hidden' })
  assert.equal(red.s.defenses[0].fireAt, 0)
  await shot(red, 'placed')
  await checkLinks('placement')
  console.log('No new shader links on either client. The full-health builder left the drink ready.')

  const f = red.s.defenses[0]
  await position(red, f.x - 2, f.z - 1, 2.24)
  await position(blue, f.x + 0.4, f.z + 2)
  room.change((s, [a, b]) => {
    a.hp = 38
    b.hp = 9
    a.hitAt = b.hitAt = s.now
  })
  await prompt(blue, 'Drink chocolate')
  await sleep(620)
  await shot(blue, 'ready')
  const before = await Promise.all(d.crew.map(splashes))
  await key(blue, 'e')
  await both((a) => a.s.players[blue.id].hp === 100 && a.s.defenses[0].fireAt > 0, 'guest healed')
  const at = red.s.defenses[0].fireAt
  await prompt(blue, 'CHOCOLATE RAIN')
  await sleep(Math.max(0, at + 360 - red.s.now))
  await Promise.all([shot(red, 'chocolate-rain'), shot(blue, 'healed')])
  await prompt(red, 'Refills in')
  await key(red, 'e')
  await sleep(1050)
  assert.equal(red.p.hp, 38)
  assert.equal(red.s.defenses[0].fireAt, at)
  assert.deepEqual(
    await Promise.all(d.crew.map(splashes)),
    before.map((n) => n + 1),
  )
  await shot(red, 'refilling')
  room.advance(at + tune.fountainReset - room.s.now)
  await prompt(red, 'Drink chocolate')
  await key(red, 'e')
  await both(
    (a) => a.s.players[red.id].hp === 100 && a.s.defenses[0].fireAt >= at + 60000,
    'second drink after refill',
  )
  await prompt(red, 'CHOCOLATE RAIN')
  assert.deepEqual(d.errors, [])
  console.log('Blue healed, Red waited for the shared refill, then both saw full health.')
  await d.finishVideo()
} catch (error) {
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
