import { browserGame } from './browser-game.mjs'
import { assert, driver } from './driver.mjs'

const game = await browserGame()
const { browser } = await driver(game)
try {
  // No room attachment. A regression here once routed the atlas straight
  // into the workshop's offline error instead of opening the local chart.
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.routeWebSocket('**/*', (socket) => {
    errors.push('Unexpected relay connection ' + socket.url())
    return socket.close()
  })
  const atlas = game.url + '?explore'
  const seedField = page.getByLabel('Map seed')
  const choose = async (seed) => {
    await seedField.fill(String(seed))
    await seedField.press('Enter')
    await page.waitForFunction((seed) => history.state.seed === seed, seed)
    assert.equal(page.url(), atlas)
  }
  await page.goto(atlas)
  await choose(25)
  await page.waitForSelector('[data-pin="meadow"]')
  const original = await page.locator('.chart').innerHTML()
  assert.equal(await page.locator('#share').count(), 0)
  await seedField.fill('4294967296')
  await seedField.press('Enter')
  assert.equal(await seedField.evaluate((el) => el.checkValidity()), false)
  await choose(0)
  assert.notEqual(await page.locator('.chart').innerHTML(), original)
  await page.goBack()
  await page.waitForSelector('[data-pin="meadow"]')
  assert.equal(await page.locator('.chart').innerHTML(), original)
  await page.goForward()
  await page.reload()
  await page.waitForFunction(() => history.state.seed === 0)
  assert.equal(await seedField.inputValue(), '0')
  await page.goBack()
  await page.waitForSelector('[data-pin="meadow"]')
  console.log('✓ Seed zero, validation and tab history work without a seed URL or a room.')

  await page.click('[data-pin="meadow"]')
  await page.waitForURL(atlas + '&visit=meadow')
  await page.context().setOffline(true)
  // Roll a map with the south gate closed. This removes South Meadow.
  await page.evaluate(() => {
    const random = crypto.getRandomValues.bind(crypto)
    crypto.getRandomValues = (a) => {
      if (!(a instanceof Uint32Array) || a.length !== 1) return random(a)
      delete crypto.getRandomValues
      a[0] = 3871873900
      return a
    }
  })
  await page.keyboard.press('r')
  await page.waitForURL(atlas + '&visit=square')
  await page.waitForSelector('#tour-bar:visible')
  await page.keyboard.press('m')
  await page.waitForURL(atlas)
  assert.equal(await seedField.inputValue(), '3871873900')
  assert.equal(await page.locator('[data-pin="meadow"]').count(), 0)
  await page.goBack()
  await page.waitForSelector('#tour-bar:visible')
  assert.equal(page.url(), atlas + '&visit=meadow')
  await page.keyboard.press('m')
  await page.waitForSelector('#atlas:visible')
  assert.equal(await page.locator('.chart').innerHTML(), original)
  await page.getByRole('button', { name: 'Visit the stone bridge' }).click()
  await page.waitForSelector('#tour-bar:visible')
  assert.equal(page.url(), atlas + '&visit=bridge')
  await page.keyboard.press('m')
  await page.waitForURL(atlas)
  assert.deepEqual(errors, [])
  console.log('✓ A 3D reroll can lose a gate, move to the square and return offline.')
} finally {
  await browser.close()
  await game.close()
}
