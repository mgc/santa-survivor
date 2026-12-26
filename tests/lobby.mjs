// Hold real requests at two points during boot, then listen to the actual
// Web Audio outputs under both Chromium autoplay policies.
import { agree, assert, driver, fit, key, phase, shot, until } from './driver.mjs'

process.env.PORT = process.env.TEST_PORT || '4307'
const { url } = await import('../src/endpoint.ts')
const { fixtures } = await import('./fixture.ts')
const server = await fixtures()
const models = Promise.withResolvers()
const match = Promise.withResolvers()
async function hold(context, i) {
  if (i) return
  await context.route('**/models/{landmarks,outpost,grove,cast}.glb', async (r) => {
    await models.promise
    await r.continue()
  })
  await context.route('**/matchmake/create/workshop**', async (r) => {
    await match.promise
    await r.continue()
  })
}
async function listen(a) {
  await a.page.waitForFunction(() =>
    ['forest', 'gust', 'dreams'].every((clip) => {
      const sound = window.playing(clip)
      return sound?.loop && sound.level > 0.01 && sound.rms > 0.00002
    }),
  )
  await a.page.waitForFunction(() => window.mixRms() > 0.0003)
  assert.equal(await a.page.isVisible('#enable-sound'), false)
}
const bell = (a, count) =>
  a.page.waitForFunction(
    (n) => window.readCues().filter((e) => e.name === 'chime').length === n,
    count,
  )
async function checkLobby() {
  const d = await driver(url, {
    audio: true,
    autoplayPolicy: 'document-user-activation-required',
  })
  try {
    const red = await d.open(url, 0)
    const { page } = red
    await page.waitForSelector('#enable-sound')
    await shot(red, 'waiting')
    assert.equal(await page.evaluate(() => window.readCues().length), 0)
    await page.click('#enable-sound')
    await listen(red)
    await key(red, 'k')
    await page.waitForFunction(() => window.mixer('dreams')[1] < 0.001)
    assert(await page.evaluate(() => window.mixer('forest').at(-1) > 0.8))
    await key(red, 'k')
    await key(red, 'n')
    await page.waitForFunction(() => window.mixRms() < 0.00001)
    await key(red, 'n')
    await listen(red)
    console.log('✓ Sound unlocks in the waiting room. K mutes music and N mutes the whole mix.')
    const blue = await d.open(await d.invite(red), 1, 1024, 576)
    await bell(red, 1)
    await key(blue, 'i')
    await listen(blue)
    await page.click('#ready')
    await agree(d.crew, (a) => a.s.phase === 'waiting' && a.s.players[red.p.id].ready)
    await Promise.all([bell(red, 2), bell(blue, 1)])
    await shot(blue, 'ready')
    await blue.page.click('#ready')
    await phase(d.crew, 'working')
    for (const a of d.crew) {
      await a.page.waitForFunction(
        () => window.playing('daybreak')?.level > 0.15 && window.playing('dreams').level < 0.001,
      )
      for (const name of ['forest', 'gust', 'dreams', 'daybreak']) {
        const count = await a.page.evaluate(
          (n) => window.readCues().filter((c) => c.name === n).length,
          name,
        )
        assert.equal(count, 1, name)
      }
    }
    assert.deepEqual(d.errors, [])
    console.log(
      '✓ Both elves hear the ready mark and transition to morning without restarting the forest.',
    )
  } finally {
    await d.browser.close()
  }
}
try {
  await checkLobby()
  const d = await driver(url, {
    audio: true,
    autoplayPolicy: 'no-user-gesture-required',
    prepareContext: hold,
  })
  try {
    const opening = d.open(url, 0)
    await until(() => d.crew.length === 1)
    const [red] = d.crew
    const page = red.page
    const meter = page.getByRole('progressbar', { name: /Opening the workshop/ })
    await page.waitForFunction(() => document.querySelector('progress')?.value >= 40)
    const half = await meter.evaluate((bar) => bar.position)
    assert(half >= 0.4 && half < 0.6)
    await fit(red, ['#loading', '#load-progress'])
    await shot(red, 'loading-models')
    models.resolve()
    await page.waitForFunction(() => document.querySelector('progress').value > 90)
    const connecting = await meter.evaluate((bar) => bar.position)
    assert(connecting > half && connecting < 1)
    await shot(red, 'connecting')
    match.resolve()
    await opening
    assert.equal(await page.locator('progress').evaluate((bar) => bar.position), 1)
    assert(await meter.isHidden())
    console.log('✓ The progress bar advances through asset loading, room connection and arrival.')
    await listen(red)
    // The guest arrives without the host's programmatic progress queries.
    const guest = await d.open(await d.invite(red), 1)
    await listen(guest)
    assert.deepEqual(d.errors, [])
    console.log('✓ When autoplay is allowed, a new guest hears the lobby before any input.')
  } finally {
    models.resolve()
    match.resolve()
    await d.browser.close()
  }
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await server.gracefullyShutdown(false)
}
