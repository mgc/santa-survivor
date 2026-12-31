// Two real browser workers, a private relay and deliberately stale links.
import { browserGame } from './browser-game.mjs'
import { agree, assert, dist, driver, key, ready, shot, until } from './driver.mjs'
import { cannonOrigin, selectValley } from '../src/game/yard.ts'
import { isMapSeed } from '../src/game/map-seed.ts'
import { createDoc } from '../src/coop/state.ts'
import { Shift } from '../src/game/shift.ts'

const game = await browserGame()
const lookup = Promise.withResolvers()
const d = await driver(game, {
  async prepareContext(ctx, i) {
    if (!i) return
    await ctx.route('**/assets/worker-*.js', async (route) => {
      await lookup.promise
      await route.continue()
    })
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('testedJoin')) return
      const send = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (message, ...args) {
        if (message.type !== 'prepared') return send.call(this, message, ...args)
        window.admit = () => send.call(this, message, ...args)
        sessionStorage.setItem('testedJoin', 'yes')
      }
      // The yard may be revealed once and must never be replaced on join.
      window.visibility = []
      addEventListener('DOMContentLoaded', () => {
        const canvas = document.getElementById('yard')
        new MutationObserver((records) => {
          for (const { oldValue } of records) window.visibility.push(oldValue === null)
        }).observe(canvas, { attributeFilter: ['hidden'], attributeOldValue: true })
      })
    })
  },
})
const crew = d.crew

async function lobby(seed) {
  assert(isMapSeed(seed))
  await agree(crew, (a) => a.s?.phase === 'waiting' && a.s.mapSeed === seed)
  for (const { page } of crew) {
    await page.waitForSelector('#lobby:not([aria-busy]):not([inert]) #ready:enabled', {
      timeout: 30000,
    })
    await page.locator('#whiteout').waitFor({ state: 'hidden' })
    assert(await page.locator('#yard').isVisible())
    assert.equal(await page.locator('#map-choice,#random-map,#classic-map,#reroll-map').count(), 0)
    assert.equal(new URL(page.url()).search, '')
  }
}

try {
  const red = await d.open(game.url + '?new&seed=invalid&random', 0)
  const seed = red.s.mapSeed
  await lobby(seed)
  const invite = await d.invite(red)
  const room = new URL(invite).hash
  assert(room && invite === game.url + room)
  const join = d.open(game.url + '?seed=' + ((seed + 1) >>> 0) + room, 1)
  await until(() => crew.length === 2)
  const guest = crew[1]
  const { page } = guest
  await page.waitForSelector('#lobby[aria-busy] #ready')
  const panel = page.locator('#lobby .panel')
  const initial = await panel.boundingBox()
  assert.equal(page.url(), invite)
  assert(await page.locator('#whiteout').isVisible())
  assert(await page.locator('#yard').isHidden())
  assert(await page.locator('#load-progress').isVisible())
  const flakes = () =>
    page.locator('#whiteout').evaluate((el) => el.getAnimations({ subtree: true }).length)
  assert.equal(await flakes(), 2)
  await shot(guest, 'lookup')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await flakes(), 2)
  lookup.resolve()
  await page.waitForFunction(() => !!window.admit, undefined, { timeout: 25000 })
  await page.waitForSelector('#yard:visible')
  assert(await page.locator('#load-progress').isHidden())
  assert(await page.locator('#whiteout').isVisible())
  assert.equal(Object.keys(red.s.players).length, 1)
  await page.waitForFunction(() => !document.getElementById('yard').getAnimations().length)
  assert.deepEqual(await panel.boundingBox(), initial)
  assert.equal(await page.locator('#ready').textContent(), 'Connecting…')
  await shot(guest, 'waiting')
  // The worker already has the join request. A save here still has to
  // reach the other player, even without another page visit.
  await page.click('#edit-elf')
  await page.fill('#elf-name', 'Frost')
  await page.click('#elf-save')
  await page.locator('#roster strong').filter({ hasText: 'Frost' }).waitFor()
  assert.deepEqual(await panel.boundingBox(), initial)
  // Hold the gust halfway through a real admission for a frame check.
  await page.evaluate(() => {
    const veil = document.getElementById('whiteout')
    const watch = new MutationObserver(() => {
      if (!veil.hidden) return
      watch.disconnect()
      for (const effect of veil.getAnimations()) {
        if (!(effect instanceof CSSTransition)) continue
        effect.pause()
        effect.currentTime = effect.effect.getTiming().duration / 2
      }
    })
    watch.observe(veil, { attributeFilter: ['hidden'] })
    window.admit()
  })
  const blue = await join
  await page.waitForSelector('#whiteout[hidden]', { state: 'attached' })
  const gust = await page.locator('#whiteout').evaluate((el) => ({
    left: el.getBoundingClientRect().left,
    opacity: Number(getComputedStyle(el).opacity),
  }))
  assert(gust.left < 0 && gust.opacity > 0 && gust.opacity < 1)
  await shot(blue, 'gust')
  await page.locator('#whiteout').evaluate((el) => el.getAnimations().forEach((a) => a.play()))
  await lobby(seed)
  await agree(crew, (a) => a.s.players[blue.id]?.profile?.name === 'Frost')
  assert.deepEqual(await page.evaluate(() => window.visibility), [false])
  assert.equal(await flakes(), 0)
  await shot(blue, 'connected')
  console.log('✓ One continuous yard on join. Fog clears only after preparation and connection.')

  const seats = crew.map((a) => [a.id, a.p.i])
  await red.page.click('[data-difficulty="hard"]')
  await red.page.click('[data-days="12"]')
  await agree(crew, (a) => a.s.days === 12 && a.s.difficulty === 'hard')
  await ready(crew)
  selectValley(seed)
  // Chromium and Node can differ by one floating-point bit in atan2.
  assert(dist(red.s.cannon.parked, cannonOrigin) < 1e-9)
  assert(Math.abs(red.s.cannon.parked.yaw - cannonOrigin.yaw) < 1e-9)
  assert.deepEqual(blue.s.cannon.parked, red.s.cannon.parked)
  const before = blue.frames
  await page.reload()
  await page.waitForSelector('#play:visible', { timeout: 30000 })
  await page.locator('#whiteout').waitFor({ state: 'hidden' })
  assert(blue.frames > before)
  assert.equal(blue.s.mapSeed, seed)
  assert.deepEqual(
    crew.map((a) => [a.id, a.p.i]),
    seats,
  )
  await key(blue, 'h')
  await page.click('[data-restart]')
  await page.click('#restart-yes')
  await until(() => red.s.mapSeed !== seed, 10000)
  await lobby(red.s.mapSeed)
  assert.deepEqual(
    crew.map((a) => [a.id, a.p.i]),
    seats,
  )
  for (const a of crew) assert.equal(a.page.url(), invite)
  console.log('✓ Same map and seats on reload. Restart changes the valley under the same invite.')

  await red.page.goto(game.url + '?explore')
  const field = red.page.getByLabel('Map seed')
  await field.fill('0')
  await field.press('Enter')
  await red.page.click('.play-map')
  await red.page.waitForSelector('#lobby:not([aria-busy]) #ready:visible', { timeout: 30000 })
  assert.equal(red.s.mapSeed, 0)
  assert.notEqual(new URL(red.page.url()).hash, room)
  assert.equal(new URL(red.page.url()).search, '')
  console.log('✓ The atlas can still host a chosen valley without putting its seed in the link.')

  // A recently expired campaign can spend five seconds electing a host.
  // Even a fast renderer must never show the outgoing or an unconfirmed map.
  const old = new Shift(42, 123)
  old.join('old', Date.now())
  old.press('old', { key: 'solo', seq: 1, yaw: 0, round: 0 }, old.s.now)
  const saved = createDoc(old, 'old')
  saved.activeAt = Date.now() - 60_000
  const expired = await game.room.repo.create(saved)
  const reopening = d.open(game.url + '#' + expired.documentId, 2)
  await until(() => crew.length === 3)
  const visitor = crew[2].page
  await visitor.waitForFunction(() => !!window.admit, undefined, { timeout: 25000 })
  await visitor.waitForSelector('#loading', { state: 'hidden' })
  assert(await visitor.locator('#yard').isHidden())
  assert(await visitor.locator('#whiteout').isVisible())
  assert.equal(await visitor.locator('#ready').textContent(), 'Connecting…')
  await visitor.evaluate(() => window.admit())
  const fresh = await reopening
  await visitor.waitForSelector('#whiteout', { state: 'hidden' })
  assert.equal(fresh.s.phase, 'waiting')
  assert.notEqual(fresh.s.mapSeed, 123)
  assert.deepEqual(await visitor.evaluate(() => window.visibility), [false])
  assert.deepEqual(d.errors, [])
  console.log('✓ An expired invite shows only the confirmed replacement valley.')
} finally {
  lookup.resolve()
  await d.browser.close()
  await game.close()
}
