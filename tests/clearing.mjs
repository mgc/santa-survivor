import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, fit, key, look, phase, ready, shot, tune, until } from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { shotTargets } from '../src/game/damage.ts'
import { mill, tree } from '../src/game/yard.ts'
import { bedStep } from '../src/game/interior.ts'

// The private room supplies the enemies and moves the clock. Both clients
// still use the built HUD and send normal inputs to their own peers.
const game = await browserGame({ staged: true })
const d = await driver(game)
try {
  const [red, blue] = await d.pair()
  const t = game.room
  const text = (a, selector, value) => a.page.locator(selector).filter({ hasText: value }).waitFor()
  await ready(d.crew)
  t.pose(0, mill.x, mill.z + 2)
  t.pose(1, tree.x, tree.z + 2.5)
  t.change((s, [, guest]) => {
    s.day = 3
    s.owned.push('mechanical', 'electronic', 'ribbon')
    s.orders = [{ day: 3, kind: 'robot', qty: 1, done: 0 }]
    s.made = 1
    guest.hand = { kind: 'robot', id: ++s.serial, wrap: 'ribbon' }
  })
  await text(blue, '#prompt', 'Robot +1 · Fancy +1')
  await key(blue, 'e')
  await agree(d.crew, (a) => a.s.delivered === 1)
  await text(blue, '#note', '+2 at the bell')
  await key(red, 'Tab')
  await text(red, '#modal', '+1 on delivery')
  await text(red, '#modal', '+2 on delivery')
  const spot = bedStep(1)
  t.pose(1, spot.x, spot.z)
  t.change((s) => {
    s.dusk = true
    const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 4 })
    wolf.hp = 20
    wolf.stunUntil = s.deadline + 30000
    spawnEnemy(s, 'bear', { x: -40, z: -54 })
  })
  await text(blue, '#prompt', 'Clear the square first')
  // Wait for the door transition to finish before interacting or aiming.
  await blue.page.waitForTimeout(tune.bedtimeMs + 650)
  await key(blue, 'e')
  assert.equal(t.s.phase, 'working')
  await shot(blue, 'bed-blocked')
  t.advance(t.s.deadline - t.s.now + 30)
  await phase(d.crew, 'clearing')
  await red.page.waitForSelector('#modal', { state: 'hidden' })
  await text(blue, '#boss', 'Return to the yard')
  await text(red, '#boss', '1 enemy left')
  assert.equal(red.s.tally, null)
  assert.equal(blue.s.score, 0)
  t.pose(1, 0, 10.8)
  t.change((s, [, guest]) => {
    guest.hand = { id: ++s.serial, kind: 'shotgun' }
  })
  await text(blue, '#held', 'Shotgun')
  await text(blue, '#guide', 'Wolf')
  await blue.page.waitForTimeout(tune.bedtimeMs + 650)
  await fit(blue, ['#boss', '#guide', '#room'])
  await shot(blue, 'fight')
  await key(blue, 'm')
  await text(blue, '#modal .order-book', 'Clear the square')
  await key(blue, 'x')
  // Closing the map can restore pointer lock asynchronously. Wait for
  // the yard before the driver starts the free-mouse aiming gesture.
  await blue.page.waitForSelector('#modal', { state: 'hidden' })
  await look(blue, 0)
  assert(shotTargets(blue.s, blue.p, 'shotgun').some((e) => e.kind === 'wolf'))
  await key(blue, 'c')
  await phase(d.crew, 'tally')
  assert.deepEqual(red.s.tally, blue.s.tally)
  assert.equal(red.s.tally.earned, 3)
  assert.equal(red.s.tally.today, 1)
  await text(red, '#tally-heading', 'Day 3 complete')
  console.log('✓ A guest clears the last courtyard enemy. Both clients settle the same shipment.')

  t.advance(tune.tally + 55)
  await phase(d.crew, 'snowflake')
  await Promise.all(d.crew.map((a) => a.page.click('[data-ready]')))
  await phase(d.crew, 'working')
  await until(() => blue.s.day === 4)
  t.pose(0, -0.65, 8)
  t.pose(1, 0.65, 8)
  t.change((s, crew) => {
    for (const elf of crew) elf.hp = 1
    s.made = 4
    s.dusk = true
    spawnEnemy(s, 'bear', { x: 0, z: 6.35 }, 0)
  })
  t.advance(t.s.deadline - t.s.now + 10)
  await phase(d.crew, 'clearing')
  await phase(d.crew, 'defeat')
  for (const a of d.crew) {
    assert.equal(a.s.score, 3)
    assert.equal(a.s.tally, null)
    await text(a, '#closing-score', 'fell defending the square')
  }
  await shot(red, 'defeat')
  assert.deepEqual(d.errors, [])
  console.log('✓ A team wipe before the square is safe ends the game with only earlier points.')
} catch (error) {
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
