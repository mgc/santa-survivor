// Two real browser workers share a private relay and keep their seats through
// map changes. A deliberately stale invite exercises the saved-room path.
import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, key, ready, until } from './driver.mjs'
import { cannonOrigin, selectValley } from '../src/game/yard.ts'

const game = await browserGame()
const d = await driver(game)
const crew = d.crew

async function lobby(seed) {
  await agree(crew, (a) => a.s?.phase === 'waiting' && a.s.mapSeed === seed)
  await Promise.all(
    crew.map(async ({ page }) => {
      await page.waitForFunction(
        (seed) =>
          document.querySelector('#lobby:not([aria-busy]):not([inert]) #random-map:enabled')
            ?.ariaPressed === String(seed !== null) &&
          document.getElementById('reroll-map').hidden === (seed === null) &&
          document.getElementById('classic-map').hidden === (seed !== null) &&
          !document.getElementById('yard').hidden,
        seed ?? null,
        { timeout: 30000 },
      )
      assert.equal(
        new URL(page.url()).searchParams.get('seed'),
        seed === undefined ? null : String(seed),
      )
    }),
  )
}

try {
  const red = await d.open(game.url + '?new&seed=0', 0)
  await lobby(0)
  const reroll = red.page.locator('#campaign > #campaign-duration + #map-choice #reroll-map')
  assert.equal((await reroll.textContent()).trim(), 'Reroll')
  const duration = await red.page.locator('#campaign-duration').boundingBox()
  const maps = await red.page.locator('#campaign #map-choice').boundingBox()
  assert(maps.y >= duration.y + duration.height)
  const invite = await d.invite(red)
  const blue = await d.open(invite.replace('seed=0', 'seed=123'), 1)
  await lobby(0)
  const seats = crew.map((a) => [a.id, a.p.i])
  const room = new URL(invite).hash
  await red.page.click('[data-difficulty="hard"]')
  await red.page.click('[data-days="12"]')
  await red.page.click('#ready')
  await agree(crew, (a) => a.s.players[red.id].ready && a.s.days === 12)
  await blue.page.click('#reroll-map')
  await until(() => red.s.mapSeed !== 0, 10000)
  const seed = red.s.mapSeed
  assert.notEqual(seed, undefined)
  await lobby(seed)
  for (const a of crew) {
    assert.equal(a.s.days, 12)
    assert.equal(a.s.difficulty, 'hard')
    assert(!a.p.ready)
  }
  await ready(crew)
  selectValley(seed)
  // Chromium and Node may differ by one floating-point bit in atan2.
  assert(dist(red.s.cannon.parked, cannonOrigin) < 1e-9)
  assert(Math.abs(red.s.cannon.parked.yaw - cannonOrigin.yaw) < 1e-9)
  for (const a of crew) {
    assert.equal(a.s.mapSeed, seed)
    assert.deepEqual(a.s.cannon.parked, red.s.cannon.parked)
  }
  console.log('✓ A guest reroll changes both yards, clears votes and starts with matching gear.')
  const before = blue.frames
  await blue.page.reload()
  await blue.page.waitForSelector('#play:visible', { timeout: 30000 })
  assert(blue.frames > before)
  assert.equal(blue.s.mapSeed, seed)
  assert.deepEqual(
    crew.map((a) => [a.id, a.p.i]),
    seats,
  )
  await key(blue, 'h')
  await blue.page.click('[data-restart]')
  await blue.page.click('#restart-yes')
  await until(() => red.s.mapSeed !== seed, 10000)
  assert.notEqual(red.s.mapSeed, undefined)
  await lobby(red.s.mapSeed)
  await red.page.click('#random-map')
  await lobby(undefined)
  await ready(crew)
  selectValley()
  for (const a of crew) {
    assert.deepEqual(a.s.cannon.parked, cannonOrigin)
    assert.equal(new URL(a.page.url()).hash, room)
  }
  assert.deepEqual(
    crew.map((a) => [a.id, a.p.i]),
    seats,
  )
  await red.page.goto(game.url + '?random')
  await red.page.waitForSelector('#lobby:not([aria-busy]) #reroll-map:visible', { timeout: 30000 })
  const random = new URL(red.page.url())
  assert.notEqual(random.hash, room)
  assert.notEqual(red.s.mapSeed, undefined)
  assert.equal(random.searchParams.get('seed'), String(red.s.mapSeed))
  assert(!random.searchParams.has('random'))
  assert.deepEqual(d.errors, [])
  console.log(
    '✓ Rejoin restores the layout. Restart rerolls it. Classic restores the original yard.',
  )
} finally {
  await d.browser.close()
  await game.close()
}
