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
  assert.equal(await remembered(page), new URL(original).hash.slice(1))
  await page.getByRole('button', { name: 'New Room' }).click()
  await page.waitForURL((url) => !!url.hash && url.href !== original)
  await page.locator('#ready').waitFor({ timeout: 25000 })
  const second = await d.invite(elf)
  assert(!second.includes('?new'))
  assert.equal(await remembered(page), new URL(second).hash.slice(1))
  await page.reload()
  await page.locator('#ready').waitFor({ timeout: 25000 })
  assert.equal(page.url(), second)
  await page.close()

  const tab = await ctx.newPage()
  tab.setDefaultTimeout(30000)
  tab.on('pageerror', (err) => d.errors.push(err.message))
  await tab.goto(game.url)
  await tab.getByText(/Checking for returning elves/).waitFor()
  assert.equal(await tab.locator('#loading a, #loading button').count(), 0)
  assert(await tab.locator('#yard').isHidden())
  assert.equal(
    await tab.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    'rgb(0, 0, 0)',
  )
  await tab.locator('#ready').waitFor()
  assert(await tab.locator('#yard').isVisible())
  assert.equal(tab.url(), second)
  console.log('New Room makes a distinct shareable link. Reload and a new tab return to it.')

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
  host.send('solo')
  await until(() => host.s.phase === 'working')
  const deadline = host.s.deadline
  // The worker must reach the relay even when the first model is stalled.
  // The page should still be dark and the guest should have no seat.
  const assets = Promise.withResolvers()
  await tab.route('**/models/*.glb', async (route) => {
    await assets.promise
    await route.continue()
  })
  const socket = tab.waitForEvent('websocket')
  await tab.goto(original)
  await socket
  assert(await tab.locator('#yard').isHidden())
  assert((await tab.locator('progress').evaluate((bar) => bar.value)) < 61)
  assert.equal(Object.keys(host.s.players).length, 1)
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
  await next.locator('#ready').waitFor()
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
  await next.locator('#ready').waitFor()
  assert(!next.url().includes('?new'))
  await next.goto(game.url)
  await next.locator('#ready').waitFor()
  assert(new URL(next.url()).hash)
  assert.deepEqual(d.errors, [])
  console.log('Error recovery and fresh launches work when storage is blocked.')
} finally {
  await d.browser.close()
  await game.close()
}
