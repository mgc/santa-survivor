// Real clicks and pointer lock in the built app. Only the private room
// fixture sets up positions, gear and an approaching wolf.
import { assert, driver, gpu, ready, save, shot, sleep, tune, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { weaponStats } from '../src/game/damage.ts'
import { mill, patches } from '../src/game/yard.ts'

process.env.PORT = process.env.TEST_PORT ?? '4228'
const { fixtures, Laboratory } = await import('./fixture.ts')
const { url } = await import('../src/endpoint.ts')
const game = await fixtures()
const d = await driver(url)
const checks = []
function mark(name) {
  checks.push(name)
  console.log('✓', name)
}
try {
  const [red, blue] = await d.pair()
  await ready([red, blue])
  const t = Laboratory.current
  const r = red.page
  await r.bringToFront()
  await r.waitForFunction(() => document.hasFocus())
  const key = (name) => r.keyboard.press(name)
  const held = (expected) =>
    r.waitForFunction(
      (yes) => (document.pointerLockElement === document.querySelector('#yard')) === yes,
      expected,
    )
  const shown = (selector) => r.waitForSelector(selector + ':visible')
  const text = (selector, value) => r.locator(selector).filter({ hasText: value }).waitFor()
  const tap = async () => {
    await r.mouse.down()
    await r.mouse.up()
  }
  const open = async (code = 'Tab') => {
    await key(code)
    await shown('#modal')
    await held(false)
    // Allow the real pointerlockchange event to settle before the next
    // gesture. Browsers limit bursts of rapid reacquisition requests.
    await sleep(215)
  }
  const closed = async (capture = true) => {
    await r.waitForSelector('#modal', { state: 'hidden' })
    await held(capture)
    await sleep(210)
    await held(capture)
  }

  t.pose(0, mill.x, mill.z + 1.8)
  t.change((s) => {
    s.stock.wood = 4
  })
  await text('#prompt', 'Magic Mill')
  await open('e')
  await r.click('[data-close]')
  await closed(false)
  await sleep(130)
  assert.equal(await r.evaluate(() => !!document.pointerLockElement), false)
  await r.mouse.click(636, 344)
  await held(true)
  t.change((s, crew) => {
    crew[0].hand = { kind: 'saw', id: ++s.serial }
  })
  await text('#held', 'Saw')
  await open('e')
  await r.click('[data-quantity="1"]')
  await text('#quantity', '2')
  await held(false)
  await key('c')
  await shot(red, 'mill-free')
  await r.click('[data-queue="car"]')
  await closed()
  await text('#mill', 'Click or C')
  assert.equal(red.p.boostAt, 0)
  const finish = red.s.mill.running.finish
  await tap()
  await until(() => red.p.boostAt > 0)
  assert.equal(red.s.mill.running.finish, finish - tune.clickGain)
  await shot(red, 'mill-locked')
  mark('Mouse selection resumes captured look. A drag-only player stays free.')

  for (const close of ['Tab', 'e', 'Escape', 'button', 'backdrop', 'map']) {
    await open()
    await key('c')
    if (close === 'button') await r.click('[data-close]')
    else if (close === 'backdrop') await r.mouse.click(15, 25)
    else if (close === 'map') {
      await r.click('[data-open="orders"]')
      await shown('[data-pin="wood"]')
      await held(false)
      await key('h')
      await shown('.help')
      await held(false)
      await key('h')
    } else await key(close)
    await closed()
    assert.equal(red.s.mill.running.finish, finish - tune.clickGain)
  }
  mark('Tab, E, Escape, button, backdrop and map to help restore mouse look without boosting')

  // A permission denial can arrive through the promise or an older event.
  // Neither failure should stick, lock an open menu or block normal play.
  for (const mode of ['reject', 'throw', 'event']) {
    await open()
    await r.evaluate((mode) => {
      const canvas = document.querySelector('#yard')
      canvas.requestPointerLock = () => {
        if (mode === 'throw') throw new DOMException('Denied', 'NotAllowedError')
        if (mode === 'reject') return Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        document.dispatchEvent(new Event('pointerlockerror'))
      }
    }, mode)
    await r.click('[data-close]')
    await closed(false)
    await text('#note', 'Drag to look')
    await r.evaluate(() => {
      delete document.querySelector('#yard').requestPointerLock
    })
    if (mode !== 'event') {
      await r.mouse.click(636, 344)
      await held(true)
    }
  }
  mark('Denied locks are recoverable via the promise and legacy event paths')

  t.pose(0, 0, 7)
  t.change((s, crew) => {
    crew[0].hand = { kind: 'axe', id: ++s.serial }
    crew[0].pack[0] = { kind: 'pickaxe', id: ++s.serial }
    crew[0].pack[1] = { kind: 'bow', id: ++s.serial }
  })
  await text('#context', 'Swing axe')
  await r.mouse.move(505, 293)
  await r.mouse.down()
  await r.mouse.move(546, 293, { steps: 3 })
  await r.mouse.up()
  await held(false)
  await r.keyboard.down('Control')
  await r.mouse.click(646, 340)
  await r.keyboard.up('Control')
  await sleep(220)
  await held(false)
  assert.equal(red.p.fireAt, 0)
  mark('Dragging and modified clicks do not attack or capture')
  const wolf = spawnEnemy(t.s, 'wolf', { x: 0, z: 5.65 })
  const aim = () => {
    wolf.x = red.p.x + Math.sin(red.p.yaw) * 1.35
    wolf.z = red.p.z - Math.cos(red.p.yaw) * 1.35
    wolf.stunUntil = t.s.now + 60000
  }
  aim()
  await text('#labels .enemy', 'Wolf')
  await text('#prompt', 'Swing axe at Wolf')
  assert(!(await r.isVisible('#lesson')))
  await sleep(690)
  let expected = wolf.hp
  for (const [item, slot] of [
    ['axe', null],
    ['pickaxe', '1'],
    ['bow', '2'],
  ]) {
    if (slot) await key(slot)
    await until(() => red.p.hand?.kind === item)
    await until(() => red.s.now - red.p.fireAt >= weaponStats[item].cooldown + 50)
    aim()
    await tap()
    await held(true)
    expected -= weaponStats[item].damage
    await until(() => wolf.hp === expected)
    await shown('#dot.cooling')
    await sleep(121)
    await shot(red, item)
    await open('m')
    const before = red.p.fireAt
    const count = red.presses
    await key('c')
    await r.click('[data-pin="chest"]')
    await closed()
    await sleep(120)
    assert.equal(red.presses, count)
    assert.equal(t.crew[0].fireAt, before)
  }
  mark('The first free click swings an axe. Captured clicks hit the wolf with a pickaxe and bow.')
  for (const tool of ['axe', 'pickaxe']) {
    const site = patches.find((k) => k.tool === tool)
    const yaw = red.p.yaw
    t.change((s, crew) => {
      s.enemies = []
      crew[0].hand = { kind: tool, id: ++s.serial }
      crew[0].pack = [null, null, null]
    })
    t.pose(0, site.x - 1.9 * Math.sin(yaw), site.z + 1.9 * Math.cos(yaw), yaw)
    const label = tool === 'axe' ? 'Chop timber' : 'Mine ore'
    await text('#prompt', label)
    await text('#context', label)
    // Let the follow camera catch up to this fixture's move to the trail.
    await sleep(1050)
    const before = t.s.patches[site.id]
    await tap()
    await until(() => red.p.hand?.kind === 'bundle' && red.p.pack[0]?.kind === tool)
    await held(true)
    assert.deepEqual(red.p.hand.items, Array(4).fill(site.item))
    assert.equal(t.s.patches[site.id], before - 4)
    await sleep(165)
    await shot(red, site.item)
  }
  mark('Captured clicks chop a marked tree and mine ore, leaving the matching tool on the belt.')
  assert.deepEqual(d.errors, [])
  await save('mouse', { mode: 'mouse', view: await gpu(red), checks, errors: d.errors })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.gracefullyShutdown(false)
}
