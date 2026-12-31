// Exercise the actual browser worker, local storage and two independent peers.
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, phase, sleep, station, until } from './driver.mjs'
import { bench } from '../src/game/yard.ts'
import { defaults, styles } from '../src/game/profile.ts'

const key = 'santa-survivor:elf'
const game = await browserGame()
const d = await driver(game, {
  async prepareContext(context, i) {
    if (i === 1)
      await context.addInitScript((key) => {
        localStorage.setItem(key, 'malformed')
        const set = Storage.prototype.setItem
        Storage.prototype.setItem = function (k, v) {
          if (k === key) throw Error('Storage unavailable')
          return set.call(this, k, v)
        }
      }, key)
  },
})

try {
  const red = await d.open(game.url, 0)
  const page = red.page
  const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key)
  const click = (label) => page.getByRole('button', { name: label, exact: true }).click()
  const name = page.locator('#elf-name')
  const editor = page.locator('#elf-editor')
  await page.waitForSelector('#edit-elf:visible')
  assert(!(await editor.isVisible()))
  assert.equal(await stored(), null)
  await click('Edit your elf')
  await editor.waitFor()
  assert.equal(
    await editor.evaluate((dialog) => getComputedStyle(dialog, '::backdrop').backdropFilter),
    'none',
    'Keep the live yard free of full-screen backdrop filters while editing',
  )
  assert.equal(await name.inputValue(), 'Red')
  assert.equal(await page.locator('.elf-trait').count(), 8)
  assert.equal(await page.locator('[data-trait=color] > span').innerText(), 'CLOTHES')
  assert.equal(await page.locator('[data-trait=color] output').innerText(), 'Red')
  await click('Previous clothes')
  assert.equal(await name.inputValue(), 'Onyx')
  await name.click()
  assert.equal(await name.inputValue(), '')
  await name.fill('<invalid>')
  await page.click('#elf-save')
  assert(await page.isVisible('#elf-error'))
  assert.equal(await stored(), null)
  await page.keyboard.press('Escape')
  await editor.waitFor({ state: 'hidden' })
  assert.equal(red.p.profile, undefined)
  assert.equal(red.p.name, 'Red')

  const blue = await d.open(page.url(), 1)
  await blue.page.waitForSelector('#edit-elf:visible')
  assert(!(await blue.page.isVisible('#elf-editor')))
  await blue.page.click('#edit-elf')
  await blue.page.waitForSelector('#elf-editor:visible')
  assert.equal(await blue.page.inputValue('#elf-name'), 'Blue')
  await blue.page.click('#elf-save')
  await agree(d.crew, (client) => client.s.players[blue.id]?.profile?.name === 'Blue')
  await blue.page.click('#ready')
  await agree(d.crew, (client) => client.s.players[blue.id]?.ready)
  await page.click('#edit-elf')
  await page.click('#elf-zoom')
  assert.equal(await page.getAttribute('#elf-zoom', 'aria-pressed'), 'true')
  assert.equal(
    await page.locator('#elf-portrait').evaluate((canvas) => getComputedStyle(canvas).maskImage),
    'none',
    'Fade the zoomed portrait in WebGL without masking the animated canvas in CSS',
  )
  await name.click()
  // Typing movement and attack keys in a draft must leave the lineup alone.
  await name.pressSequentially('wasd f')
  assert.equal(await name.inputValue(), 'wasd f')
  await name.fill('Pip O’Snow')
  await click('Next clothes')
  assert.equal(await name.inputValue(), 'Pip O’Snow')
  for (const label of ['hair style', 'hair color', 'glasses', 'details', 'face', 'ears'])
    await click('Next ' + label)
  await click('Previous skin')
  assert.equal(await page.locator('[data-trait=skin] output').innerText(), 'Moss')
  await click('Previous skin')
  const expected = {
    ...defaults[0],
    name: 'Pip O’Snow',
    color: 1,
    hair: 1,
    dye: 1,
    glasses: 1,
    detail: 1,
    face: 1,
    ears: 1,
    skin: styles.skin.indexOf('Mint'),
  }
  await sleep(180)
  assert(!red.p.roaming && !red.p.swingAt && !red.p.y)
  assert.equal(await stored(), null)
  assert.equal(blue.s.players[red.id].name, 'Red')
  assert.equal(blue.s.players[red.id].profile, undefined)
  await page.click('#elf-save')
  assert.deepEqual(await stored(), expected)
  await agree(d.crew, (p) => p.s.players[red.id].name === expected.name)
  assert.deepEqual(blue.s.players[red.id].profile, expected)
  assert(blue.p.ready)
  assert.equal(blue.p.profile.color, red.p.profile.color)
  assert.notEqual(blue.p.i, red.p.i)
  await page.click('#edit-elf')
  await name.click()
  assert.equal(await name.inputValue(), expected.name)
  await page.click('#elf-shuffle')
  await page.click('#elf-close')
  assert.deepEqual(await stored(), expected)
  assert.deepEqual(blue.s.players[red.id].profile, expected)

  // Make a different room, then rejoin its waiting host from a fresh connection.
  const invite = page.url()
  red.followingInvite = true
  await page.goto(game.url + '?new')
  await page.waitForSelector('#lobby:not([aria-busy]) #edit-elf:visible', { timeout: 27000 })
  assert.notEqual(page.url(), invite)
  assert(!(await editor.isVisible()))
  await until(() => red.p?.profile?.name === expected.name)
  assert.deepEqual(red.p.profile, expected)
  await page.goto(invite)
  await page.waitForSelector('#lobby:not([aria-busy]) #edit-elf:visible', { timeout: 27000 })
  red.followingInvite = false
  await agree(
    d.crew,
    (p) => p.s.players[red.id]?.connected && p.s.players[red.id].profile?.name === expected.name,
  )
  assert(!(await editor.isVisible()))
  assert.deepEqual(blue.s.players[red.id].profile, expected)
  if (!blue.p.ready) await blue.page.click('#ready')
  await page.click('#ready')
  await phase(d.crew, 'working')
  assert.deepEqual(blue.s.players[red.id].profile, expected)

  // Keep the current craft selected while editing during a shift.
  await page.bringToFront()
  await station(red, 'bench', bench.x - 0.81, bench.z + 1.68)
  await page.locator('#prompt').filter({ hasText: 'Workbench' }).waitFor()
  await page.keyboard.press('Tab')
  await page.click('[data-quantity="1"]')
  await page.locator('#quantity').filter({ hasText: '2' }).waitFor()
  await page.click('#modal header [data-character]')
  await editor.waitFor()
  assert.equal(await name.inputValue(), expected.name)
  await click('Next hair style')
  await page.click('#elf-save')
  await page.waitForSelector('#modal header [data-tune]:visible')
  assert.equal(await page.innerText('#quantity'), '2')
  const revised = { ...expected, hair: 2 }
  assert.deepEqual(await stored(), revised)
  await agree(d.crew, (a) => a.s.players[red.id].profile?.hair === revised.hair)
  assert.deepEqual(blue.s.players[red.id].profile, revised)

  const fresh = await d.open(invite, 2)
  assert(!(await fresh.page.isVisible('#elf-editor')))
  await until(() => fresh.s.players[red.id]?.profile?.hair === revised.hair)
  assert.deepEqual(fresh.s.players[red.id].profile, revised)
  assert.deepEqual(d.errors, [])
  console.log(
    'Private drafts, saved looks, blocked storage, duplicate colors, new rooms, workbench edits and mid-shift joins passed',
  )
} finally {
  await d.browser.close()
  await game.close()
}
