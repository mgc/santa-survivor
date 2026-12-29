import { browserGame } from './browser-game.mjs'
// Use two independent browser profiles. Watch the actual commands sent to
// the room, including navigation key values reported with Num Lock off.
import { assert, driver, ready, shot, sleep, until } from './driver.mjs'
import { chest, wood } from '../src/game/yard.ts'
import { spawnEnemy } from '../src/game/combat.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair()
  const page = red.page
  const t = game.room
  const press = (key) => page.keyboard.press(key)
  const text = (selector, hasText) => page.locator(selector).filter({ hasText }).waitFor()
  const selector = page.getByRole('combobox', { name: 'Input' })
  const hidden = (selector) => page.locator(selector).waitFor({ state: 'hidden' })
  await page.bringToFront()
  await page.click('#controls')
  await text('.help', 'WASD')
  assert.equal(await selector.inputValue(), 'WASD')
  await selector.selectOption('Numpad')
  await text('.help', '5 forward')
  await text('[data-fullscreen] kbd', 'L')
  await text('[data-close] kbd', 'Num .')
  assert.equal(await selector.inputValue(), 'Numpad')
  await shot(red, 'controls')
  for (const [width, height] of [
    [1280, 720],
    [1366, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await sleep(100)
    const clipped = await page
      .locator('#modal .panel, #modal .help, .binding b, #modal header')
      .evaluateAll((els) =>
        els
          .filter(
            (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
          )
          .map((el) => [
            el.className,
            el.scrollWidth - el.clientWidth,
            el.scrollHeight - el.clientHeight,
          ]),
      )
    assert.deepEqual(clipped, [], 'Clipped controls at ' + width + ' ' + JSON.stringify(clipped))
  }
  await page.setViewportSize({ width: 1280, height: 720 })
  await press('NumpadDecimal')
  await hidden('#modal')
  await page.click('#info')
  await text('#about kbd', 'Num .')
  await press('NumpadDecimal')
  await hidden('#about')
  await blue.page.click('#controls')
  await blue.page.locator('.help').filter({ hasText: 'WASD' }).waitFor()
  await blue.page.keyboard.press('x')
  await text('#decision', 'Num 5/1/2/3')
  await press('NumpadAdd')
  await until(() => red.p.roaming && red.p.swingAt)
  assert.equal(red.p.ready, false)
  await ready([red, blue])
  await page.bringToFront()
  await text('#context', 'Num 6')
  await text('#context', 'Num 0')
  await text('#context', '↑ Map')
  await red.ctx.clearPermissions()
  await red.ctx.grantPermissions([])
  await press('i')
  await text('dialog[open] kbd', 'Num .')
  await press('NumpadDecimal')
  await hidden('#invite-dialog')
  assert(!red.p.hand)
  await blue.page.locator('#context').filter({ hasText: 'WASD' }).waitFor()
  assert.deepEqual(await page.locator('#slots b').allTextContents(), ['7', '8', '9'])
  await shot(red, 'opening')
  console.log('✓ Red uses the pad while Blue keeps WASD, with matching hints and belt keys.')

  const cdp = await red.ctx.newCDPSession(page)
  const keyEvent = (code, key, down) =>
    cdp.send('Input.dispatchKeyEvent', {
      type: down ? 'rawKeyDown' : 'keyUp',
      code,
      key,
      isKeypad: true,
    })
  const still = () => red.input?.x === 0 && red.input?.z === 0
  const moved = (right, back) => {
    if (!red.input) return false
    const { x, z, yaw } = red.input
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    return (
      Math.abs(x - (right * c - back * s)) < 0.001 && Math.abs(z - (right * s + back * c)) < 0.001
    )
  }
  for (const [digit, nav, x, z] of [
    [5, 'Clear', 0, -1],
    [1, 'End', -1, 0],
    [2, 'ArrowDown', 0, 1],
    [3, 'PageDown', 1, 0],
  ]) {
    const code = 'Numpad' + digit
    for (const key of [String(digit), nav]) {
      await keyEvent(code, key, true)
      await until(() => moved(x, z), 1800, code + ' ' + key)
      await keyEvent(code, key, false)
      await until(still, 1800, 'release ' + code)
    }
  }
  await page.keyboard.down('w')
  await sleep(170)
  assert(still())
  await page.keyboard.up('w')
  await page.keyboard.down('Numpad5')
  await page.keyboard.down('Numpad3')
  await until(() => moved(1, -1), 1800, 'diagonal')
  await press('h')
  await until(still)
  await page.keyboard.up('Numpad5')
  await page.keyboard.up('Numpad3')
  await press('NumpadEnter')
  await hidden('#modal')
  await sleep(120)
  assert(still())
  console.log(
    '✓ Movement and releases work with digit and navigation events. Opening help stops a diagonal run.',
  )

  await press('ArrowUp')
  await text('#modal h2', 'Santa’s orders')
  await press('ArrowUp')
  await hidden('#modal')
  await press('ArrowDown')
  await text('#note', 'Guide hidden')
  await press('ArrowDown')
  await text('#note', 'guide on')
  const before = red.presses
  await press('ArrowLeft')
  await until(() => red.presses > before)
  assert.equal(red.press.key, 'click')

  t.pose(0, wood.x, wood.z + 1.8)
  await text('#prompt kbd', 'Num 6')
  await press('e')
  await sleep(200)
  assert(!red.p.hand)
  await press('Numpad6')
  await until(() => red.p.hand?.items?.length === 1)
  await text('#held kbd', 'Num .')
  await press('NumpadDecimal')
  await until(() => !red.p.hand)
  t.pose(0, chest.x, chest.z + 1.8)
  await text('#prompt', 'Shared chest')
  await press('NumpadEnter')
  await text('#modal h2', 'Shared chest')
  await press('Numpad6')
  await hidden('#modal')
  t.change((s, [a]) => {
    a.pack = ['axe', 'saw', 'pickaxe'].map((kind) => ({ kind, id: ++s.serial }))
  })
  for (const [digit, kind] of [
    [7, 'axe'],
    [8, 'saw'],
    [9, 'pickaxe'],
  ]) {
    await press('Numpad' + digit)
    await until(() => red.p.hand?.kind === kind)
  }
  // The two swaps moved gear into slots 8 and 9. Slot 7 is still empty.
  await press('Numpad7')
  await until(() => !red.p.hand)
  await press('Numpad0')
  await until(() => red.p.y > 0)
  await until(() => red.p.y === 0)
  console.log(
    '✓ Gather, drop, station menus, all three equipment slots and jump work on the keypad.',
  )

  t.pose(0, chest.x, -0.27)
  t.change((s) =>
    s.sleds.push({
      id: ++s.serial,
      x: chest.x,
      z: -2,
      yaw: 0,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: [],
    }),
  )
  await text('#prompt', 'Num /')
  await press('NumpadMultiply')
  await text('#prompt', 'Dismount')
  await text('#prompt', 'Num 5/1/2/3')
  await press('NumpadMultiply')
  await text('#prompt', 'Push')
  await press('NumpadDivide')
  await text('#prompt', 'Release')
  await press('NumpadDivide')
  await until(() => !red.p.sled)
  t.pose(0, 0, 7)
  t.pose(1, 0, 5.7)
  await text('#context', 'Lift Blue')
  await press('NumpadSubtract')
  await until(() => blue.p.on === red.p.id)
  await press('NumpadSubtract')
  await until(() => !blue.p.on && blue.p.y === 0)
  t.pose(1, 0, 5.7)
  t.change((s, [, p]) => {
    p.hand = { id: ++s.serial, kind: 'car' }
  })
  await text('#context', 'Snatch from Blue')
  await press('ArrowRight')
  await until(() => red.p.hand?.kind === 'car')
  await press('NumpadDecimal')
  await until(() => !red.p.hand)
  console.log('✓ Sled, lift, snatch, attack, map and guide shortcuts work.')
  t.pose(0, 0, 7)
  t.pose(1, 6, 11)
  t.change((s) => spawnEnemy(s, 'wolf', { x: 0, z: 5.35 }))
  await text('#context', 'Num 4')
  await press('Numpad4')
  await until(() => red.p.dodgeAt > 0)
  t.change((s) => {
    s.enemies = []
  })
  await sleep(550)
  t.pose(0, 0, 7)
  t.pose(1, 0, 5.7)
  await press('NumpadAdd')
  await until(() => red.p.swingAt > 0)
  await sleep(450)
  await page.reload()
  await page.waitForSelector('#play:visible', { timeout: 25000 })
  await press('h')
  await text('.help', '5 forward')
  assert.equal(await selector.inputValue(), 'Numpad')
  await selector.selectOption('WASD')
  await text('.help', 'WASD')
  await text('[data-close] kbd', 'X')
  await press('x')
  await hidden('#modal')
  await page.keyboard.down('w')
  await until(() => moved(0, -1))
  await page.keyboard.up('w')
  await until(still)
  assert.deepEqual(d.errors, [])
  console.log('✓ Combat, reload, and restoring the standard keys work.')
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
