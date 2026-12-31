// The compiled browser worker connects only to the local relay. Keep cookies
// and localStorage between visits, without carrying a tab's sessionStorage.
import { browserGame } from './browser-game.mjs'
import { assert, driver, shot, until } from './driver.mjs'

const game = await browserGame()
const d = await driver(game)
try {
  const elf = await d.open(game.url, 0)
  const { page, ctx } = elf
  page.setDefaultTimeout(30000)
  await shot(elf, 'new-room')
  const original = await d.invite(elf)
  const key = 'santa-survivor:last-room:/'
  const remembered = (tab) => tab.evaluate((key) => localStorage.getItem(key), key)
  const admitted = (tab) => tab.locator('#lobby:not([aria-busy]) #ready').waitFor()
  assert.equal(await remembered(page), new URL(original).hash.slice(1))
  await page.getByRole('button', { name: 'New Room' }).click()
  await page.waitForURL((url) => !!url.hash && url.href !== original)
  await admitted(page)
  const second = await d.invite(elf)
  assert(!second.includes('?new'))
  assert.equal(await remembered(page), new URL(second).hash.slice(1))
  await page.reload()
  await admitted(page)
  assert.equal(page.url(), second)
  await page.close()

  const tab = await ctx.newPage()
  tab.setDefaultTimeout(30000)
  tab.on('pageerror', (err) => d.errors.push(err.message))
  const saved = await game.room.repo.find(new URL(second).hash.slice(1))
  const round = saved.doc().world.round
  await tab.goto(game.url)
  await tab.locator('#lobby[aria-busy=true]').waitFor()
  assert.equal(tab.url(), game.url)
  await tab.evaluate(() => navigator.clipboard.writeText(''))
  await tab.click('#invite')
  await tab.waitForFunction(async (link) => (await navigator.clipboard.readText()) === link, second)
  await tab.click('[data-difficulty=hard]')
  assert(await tab.locator('#ready').isDisabled())
  assert.equal(await tab.locator('#ready').textContent(), 'Connecting…')
  assert.equal(saved.doc().world.difficulty, 'easy')
  assert.equal(saved.doc().world.days, 5)
  assert.equal(saved.doc().world.round, round)
  await admitted(tab)
  await tab.click('#ready')
  await tab.click('#solo-continue')
  await tab.locator('#play').waitFor()
  await until(() => saved.doc().world.phase === 'working')
  assert.equal(saved.doc().world.difficulty, 'hard')
  assert.equal(saved.doc().world.days, 12)
  assert.equal(saved.doc().world.deadline - saved.doc().world.started, 240_000)
  assert.equal(saved.doc().world.dayCrew, 1)
  assert.equal(saved.doc().world.round, round + 2)
  assert.equal(tab.url(), second)
  console.log('A new tab shares the saved invite and waits for the election before allowing Start.')

  await tab.goto(game.url + '?practice')
  await tab.locator('#invite').waitFor()
  assert.notEqual(new URL(tab.url()).hash, new URL(second).hash)
  assert.equal(await remembered(tab), new URL(second).hash.slice(1))
  await tab.goto(game.url + '#bad/room')
  await tab.locator('#error').waitFor()
  assert.equal(await remembered(tab), new URL(second).hash.slice(1))
  assert.equal(await tab.locator('#error a').textContent(), 'New Room')
  console.log('Practice and broken invites leave the last campaign alone.')

  // The first room is still available via the original link.
  const host = await game.room.join('host', new URL(original).hash.slice(1))
  // A delayed lookup may discover a crew after a local difficulty choice.
  const worker = Promise.withResolvers()
  const early = await ctx.newPage()
  early.on('pageerror', (err) => d.errors.push(err.message))
  await early.route('**/assets/worker-*.js', async (route) => {
    await worker.promise
    await route.continue()
  })
  await early.goto(original)
  await early.locator('#lobby[aria-busy=true]').waitFor()
  await early.click('[data-difficulty=hard]')
  assert(await early.locator('#ready').isDisabled())
  assert.equal(await early.locator('#ready').textContent(), 'Connecting…')
  await early.keyboard.press('Enter')
  assert(await early.locator('#solo').isHidden())
  assert.equal(await remembered(early), new URL(second).hash.slice(1))
  worker.resolve()
  await admitted(early)
  await early.getByRole('button', { name: 'Ready up' }).waitFor()
  assert.equal(host.s.difficulty, 'easy')
  assert.equal(host.s.days,5)
  assert.equal(host.s.phase, 'waiting')
  assert.equal(Object.values(host.s.players).filter((p) => p.ready).length, 0)
  await early.close()
  await until(() => Object.values(host.s.players).filter((p) => p.connected).length === 1)
  console.log('A live lobby supersedes tentative difficulty choices.')
  host.send('solo')
  await until(() => host.s.phase === 'working')
  const deadline = host.s.deadline
  const beforeDownload = Object.keys(host.s.players)
  // The worker must reach the relay even when the first model is stalled.
  // The lobby is usable during downloads and the guest still has no seat.
  const assets = Promise.withResolvers()
  await tab.route('**/models/*.glb*', async (route) => {
    await assets.promise
    await route.continue()
  })
  const socket = tab.waitForEvent('websocket')
  await tab.goto(original)
  await socket
  await tab.locator('#lobby[aria-busy=true]').waitFor()
  assert(await tab.locator('#yard').isHidden())
  assert((await tab.locator('progress').evaluate((bar) => bar.value)) < 61)
  assert.deepEqual(Object.keys(host.s.players), beforeDownload)
  assert.deepEqual(
    Object.values(host.s.players)
      .filter((p) => p.connected)
      .map((p) => p.id),
    ['host'],
  )
  assets.resolve()
  await tab.locator('#play').waitFor()
  assert(await tab.locator('#yard').isVisible())
  assert.equal(host.s.deadline, deadline)
  assert.equal(await remembered(tab), host.peer.roomId)
  await tab.close()
  const next = await ctx.newPage()
  next.on('pageerror', (err) => d.errors.push(err.message))
  await next.goto(game.url)
  await next.locator('#play').waitFor()
  assert.equal(next.url(), original)
  assert.equal(host.s.deadline, deadline)
  await next.keyboard.press('h')
  const separate = next.getByRole('button', { name: 'New Room' })
  next.once('dialog', (dialog) => dialog.dismiss())
  await separate.click()
  assert.equal(next.url(), original)
  next.once('dialog', (dialog) => dialog.accept())
  await separate.click()
  await admitted(next)
  assert.notEqual(next.url(), original)
  assert.equal(host.s.deadline, deadline)
  assert.equal(host.s.phase, 'working')
  console.log(
    'Invites override saved rooms. Cancelling or leaving keeps the original game running.',
  )

  // Block room storage without disabling origin storage for unrelated settings.
  await next.addInitScript((key) => {
    for (const method of ['getItem', 'setItem']) {
      const original = Storage.prototype[method]
      Storage.prototype[method] = function (name, ...rest) {
        if (name === key) throw new DOMException('Blocked', 'SecurityError')
        return original.call(this, name, ...rest)
      }
    }
  }, key)
  await next.goto(game.url + '#invalid')
  await next.locator('#error a').click()
  await admitted(next)
  assert(!next.url().includes('?new'))
  await next.goto(game.url)
  await admitted(next)
  assert(new URL(next.url()).hash)
  assert.deepEqual(d.errors, [])
  console.log('Error recovery and fresh launches work when storage is blocked.')
  await next.close()

  // Break the actual host socket, keeping the original tab and worker alive.
  const red = await d.open(game.url, 1)
  const link = red.page.url()
  const handle = await game.room.repo.find(new URL(link).hash.slice(1))
  await red.page.click('#ready')
  await red.page.click('#solo-continue')
  await red.page.waitForSelector('#play:visible')
  await red.page.waitForLoadState('networkidle')
  const started = red.s.started
  const end = red.s.deadline
  red.offline = true
  await red.ctx.setOffline(true)
  game.room.sockets.at(-1).terminate()
  await red.page.waitForSelector('#error:visible')
  const opening = d.open(link, 2)
  await until(() => d.crew.length === 3)
  const visitor = d.crew[2]
  await visitor.page.getByText('Game in progress').waitFor({ timeout: 20000 })
  assert(await visitor.page.isVisible('#roster'))
  assert(await visitor.page.isVisible('#difficulty-detail'))
  assert(await visitor.page.isDisabled('#ready'))
  assert(await visitor.page.isDisabled('[data-difficulty=hard]'))
  assert(await visitor.page.isDisabled('[data-days="12"]'))
  assert.equal(handle.doc().coordinator, red.id)
  await visitor.page.locator('#yard').waitFor({ timeout: 20000 })
  assert(await visitor.page.isHidden('#loading'))
  // Let the initial fade finish before capturing the pending lobby.
  await visitor.page.waitForTimeout(650)
  await shot(visitor, 'taking-over')
  const blue = await opening
  await until(() => handle.doc().coordinator === blue.id)
  assert.equal(blue.s.players[red.id].connected, false)
  assert.equal(blue.s.deadline, end)
  await red.ctx.setOffline(false)
  await red.page.waitForSelector('#error', { state: 'hidden', timeout: 16000 })
  red.offline = false
  await until(() => red.s.players[blue.id]?.connected && blue.s.players[red.id]?.connected)
  for (const player of [red, blue]) {
    assert.equal(player.page.url(), link)
    assert.equal(player.s.started, started)
    assert.equal(player.s.deadline, end)
    assert.equal(player.s.dayCrew, 1)
  }
  assert.equal(handle.doc().coordinator, blue.id)
  assert.deepEqual(d.errors, [])
  console.log(
    'A browser guest takes over. The disconnected host automatically rejoins as a player.',
  )
} finally {
  await d.browser.close()
  await game.close()
}
