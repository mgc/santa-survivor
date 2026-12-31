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
  const atlas = game.url + '?explore&seed='
  const seedField = page.getByLabel('Map seed')
  await page.goto(atlas + '25')
  await page.waitForSelector('[data-pin="meadow"]')
  const original = await page.locator('.chart').innerHTML()
  assert.equal(await page.locator('.play-map').getAttribute('href'), '?new&seed=25')
  await seedField.fill('4294967296')
  await seedField.press('Enter')
  assert.equal(await seedField.evaluate((el) => el.checkValidity()), false)
  await seedField.fill('0')
  await seedField.press('Enter')
  await page.waitForURL(atlas + '0')
  assert.notEqual(await page.locator('.chart').innerHTML(), original)
  await page.goBack()
  await page.waitForSelector('[data-pin="meadow"]')
  assert.equal(await page.locator('.chart').innerHTML(), original)
  console.log('✓ Seed zero, validation, sharing and history work without joining a room.')

  await page.click('[data-pin="meadow"]')
  await page.waitForURL(atlas + '25&visit=meadow')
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
  await page.waitForURL(atlas + '3871873900&visit=square')
  await page.waitForSelector('#tour-bar:visible')
  await page.keyboard.press('m')
  await page.waitForURL(atlas + '3871873900')
  assert.equal(await page.locator('[data-pin="meadow"]').count(), 0)
  await page.goBack()
  await page.waitForSelector('#tour-bar:visible')
  assert.equal(page.url(), atlas + '25&visit=meadow')
  await page.keyboard.press('m')
  await page.waitForSelector('#atlas:visible')
  assert.equal(await page.locator('.chart').innerHTML(), original)
  await page.getByRole('button', { name: 'Visit the stone bridge' }).click()
  await page.waitForSelector('#tour-bar:visible')
  assert.equal(page.url(), atlas + '25&visit=bridge')
  await page.keyboard.press('m')
  await page.waitForURL(atlas + '25')
  assert.deepEqual(errors, [])
  console.log('✓ A 3D reroll can lose a gate, move to the square and return offline.')
} finally {
  await browser.close()
  await game.close()
}
