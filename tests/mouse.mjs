import { drawTime } from '../src/game/bow.ts'
import { browserGame } from './browser-game.mjs'
// Real clicks and pointer lock in the built app. Only the private room
// fixture sets up positions, gear and an approaching wolf.
import { assert, driver, gpu, ready, save, shot, sleep, target, tune, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { swings } from '../src/game/duel.ts'
import { weaponStats } from '../src/game/damage.ts'
import { mill, patches, wrap } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
const checks = []
function mark(name) {
  checks.push(name)
  console.log('✓', name)
}
try {
  const [red, blue] = await d.pair()
  await red.page.bringToFront()
  await ready([blue, red])
  const t = game.room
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

  await held(true)
  await key('Escape')
  await held(false)
  await key('w')
  await sleep(140)
  await held(false)
  mark('Starting play captures the mouse. Escape keeps it free even after movement.')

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
  await r.mouse.dblclick(636, 344)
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

  for (const close of ['Tab', 'e', 'x', 'button', 'backdrop', 'map']) {
    await open()
    const count = red.presses
    await text('[data-close] kbd', 'X')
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
    assert.equal(red.presses, count)
    assert.equal(red.p.hand?.kind, 'saw')
    assert.equal(red.s.mill.running.finish, finish - tune.clickGain)
  }
  mark(
    'Tab, E, X, button, backdrop and map to help restore mouse look without boosting or dropping',
  )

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
  await text('#context', 'Swing Axe')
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
  await text('#prompt', 'Swing Axe at Wolf')
  assert(!(await r.isVisible('#lesson')))
  await sleep(690)
  let expected = wolf.hp
  for (const [item, slot] of [
    ['axe', null],
    ['pickaxe', '1'],
    ['bow', '2'],
  ]) {
    if (slot) {
      await until(() => red.s.now - red.p.fireAt > 570)
      await key(slot)
    }
    await until(() => red.p.hand?.kind === item)
    await until(() => red.s.now - red.p.fireAt >= weaponStats[item].cooldown + 50)
    aim()
    if (item === 'bow') {
      const at = red.p.fireAt
      await r.mouse.down()
      await until(() => red.p.drawing)
      await r.mouse.down({ button: 'right' })
      await r.mouse.up({ button: 'right' })
      await r.mouse.up()
      await until(() => !red.p.drawing)
      assert.equal(red.p.fireAt, at)
      await r.mouse.down()
      await until(() => red.p.drawing && red.s.now - red.p.drawing.at >= drawTime)
      await r.mouse.up()
    } else await tap()
    await held(true)
    expected -= (swings[item] ?? weaponStats[item]).damage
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
    const label = tool === 'axe' ? 'Chop wood' : 'Mine ore'
    await text('#prompt', label)
    await text('#prompt kbd', 'Click')
    await text('#context', label)
    const before = t.s.patches[site.id]
    await key('e')
    // Let the follow camera catch up to this fixture's move to the trail.
    await sleep(1050)
    assert.equal(t.s.patches[site.id], before)
    await tap()
    await until(() => red.s.dropped.some((d) => d.source === site.id))
    assert.equal(red.p.hand?.kind, tool)
    assert(!red.p.pack.some(Boolean))
    assert.equal(t.s.patches[site.id], before - 1)
    await sleep(165)
    await shot(red, site.item + '-air')
    await text('#prompt', tool === 'axe' ? 'Pick up Log' : 'Pick up Ore')
    await text('#prompt kbd', 'E')
    await text('#context', tool === 'axe' ? 'Fell tree' : label)
    await shot(red, site.item + '-landed')
    await until(() => red.s.now - red.p.chopAt >= tune.chopDelay)
    await tap()
    if (tool === 'axe') {
      await until(() => red.s.timber[site.id]?.fall)
      t.pose(0, site.x + 1.5 * Math.cos(yaw), site.z + 1.5 * Math.sin(yaw), yaw)
      await until(() => red.s.timber[site.id]?.fall?.settled)
      assert.equal(red.s.patches[site.id], before - 1)
      const { rest } = red.s.timber[site.id].fall
      t.pose(0, rest.x - 1.4 * Math.sin(yaw), rest.z + 1.4 * Math.cos(yaw), yaw)
      await text('#context', 'Chop fallen log')
      await tap()
    }
    await until(() => red.s.patches[site.id] === before - 2)
    assert.equal(red.p.hand?.kind, tool)
    await until(() => red.s.now - red.p.chopAt >= tune.flight)
    await key('e')
    await until(() => red.p.hand?.kind === 'bundle' && red.p.pack[0]?.kind === tool)
    await held(true)
    assert.deepEqual(red.p.hand.items, [site.item])
    // The first chip can be a step closer to the stump than the piece
    // cut from the log. Keep mouse lock while walking back for it.
    if (tool === 'axe' && target(red.p, red.s)?.drop?.source !== site.id) {
      await r.keyboard.down('w')
      await until(() => target(red.p, red.s)?.drop?.source === site.id, 1500)
      await r.keyboard.up('w')
    }
    await sleep(165)
    await key('e')
    await until(() => red.p.hand?.items?.length === 2)
    assert.deepEqual(red.p.hand.items, [site.item, site.item])
    assert(!red.s.dropped.some((d) => d.source === site.id))
    await shot(red, site.item)
  }
  mark(
    'Click to notch the tree, fell it and cut the log, or mine ore. E takes one piece at a time.',
  )
  // One shared table, two independent finishes. Choose with empty hands
  // before a trip, change an active choice and switch back to basic.
  const paper = { Red: [], Blue: [] }
  t.pose(0, wrap.x - 1.02, wrap.z + 1.85)
  t.pose(1, wrap.x + 0.1, wrap.z + 1.85)
  t.change((s, [a]) => {
    s.owned.push('ribbon', 'fancy')
    a.hand = null
  })
  const bring = async (seat, finish) => {
    const id = ++t.s.serial
    t.change((s, crew) => {
      const p = crew[seat.i]
      if (p.hand) s.shelf.push(p.hand)
      p.hand = { kind: 'car', id }
    })
    await until(() => seat.p.hand?.id === id)
    await seat.page.waitForSelector('#prompt:visible [data-paper="' + finish + '"]')
    return id
  }
  const collect = async (seat, id, finish) => {
    // A remote elf can see its own fold before the coordinator receives
    // it. Advance the fixture clock only after both peers see this toy.
    await until(
      () =>
        seat.s.fold?.toy.id === id &&
        seat.s.fold.wrap === finish &&
        t.s.fold?.toy.id === id &&
        t.s.fold.wrap === finish,
    )
    t.advance(t.s.fold.duration + 60)
    await until(() => seat.s.fold?.toy.wrap === finish)
    await seat.page.keyboard.press('e')
    await until(() => seat.p.hand?.id === id && seat.p.hand.wrap === finish)
    paper[seat.p.name].push(seat.p.hand.wrap)
  }
  await text('#prompt', 'Bring a loose toy')
  await open()
  await shown('[data-wrap="fancy"][aria-pressed="true"]')
  assert.equal(await r.locator('[data-wrap="ribbon"]').count(), 0)
  await text('#modal', 'Bow station')
  await r.click('[data-wrap="basic"]')
  await closed()
  assert.equal(t.s.fold, null)
  const first = await bring(red, 'basic')
  await open()
  await shown('[data-wrap="basic"][aria-pressed="true"]')
  await shot(red, 'paper-choice')
  const count = red.presses
  await r.keyboard.down('x')
  await r.keyboard.down('x')
  await r.keyboard.up('x')
  await closed()
  assert.equal(red.presses, count)
  assert.equal(red.p.hand.id, first)
  await text('#prompt', 'Basic Paper')
  await shot(red, 'paper-ready')
  await key('e')
  await collect(red, first, 'basic')
  const second = await bring(red, 'basic')
  await open()
  await r.click('[data-wrap="fancy"]')
  await closed()
  await until(() => t.s.fold?.wrap === 'fancy')
  // Escape still releases mouse capture outside a menu.
  await key('Escape')
  await held(false)
  const b = blue.page
  await b.keyboard.press('Tab')
  await b.waitForSelector('[data-wrap="fancy"][aria-pressed="true"]')
  await b.click('[data-wrap="basic"]')
  assert.equal(t.s.fold?.owner, red.p.id)
  await collect(red, second, 'fancy')
  const third = await bring(red, 'fancy')
  const other = await bring(blue, 'basic')
  await key('e')
  await collect(red, third, 'fancy')
  await b.waitForSelector('#prompt:visible [data-paper="basic"]')
  await b.keyboard.press('e')
  await collect(blue, other, 'basic')
  const last = await bring(red, 'fancy')
  await open()
  await r.click('[data-wrap="basic"]')
  await closed(false)
  await collect(red, last, 'basic')
  t.change((s) => s.owned.push('bag'))
  const next = await bring(red, 'bag')
  await bring(blue, 'bag')
  await shot(red, 'new-paper')
  await key('e')
  await collect(red, next, 'bag')
  assert.deepEqual(paper, { Red: ['basic', 'fancy', 'fancy', 'basic', 'bag'], Blue: ['basic'] })
  mark('Both players switch automatically when new wrapping paper unlocks.')
  mark('Each elf remembers a personal finish. X keeps the toy and E repeats the chosen paper.')
  assert.deepEqual(d.errors, [])
  await save('mouse', { mode: 'mouse', view: await gpu(red), checks, paper, errors: d.errors })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
