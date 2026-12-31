import { browserGame } from './browser-game.mjs'
import { assert, driver, shot, until, phase } from './driver.mjs'
import { wood, mill, chest, oreVeins } from '../src/game/yard.ts'
import { drawTime } from '../src/game/bow.ts'
import { guardTime } from '../src/game/duel.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { strike } from '../src/game/damage.ts'
import { forward } from '../src/game/geometry.ts'
import { crownFor } from '../src/game/world.ts'

// Only replace the device boundary. Exercise the built client, its animation
// loop and the actual commands and snapshots on the other side of the worker.
async function prepareContext(ctx) {
  await ctx.addInitScript(() => {
    const pad = {
      id: 'Test pad',
      index: 2,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    window.reads = 0
    window.device = 'absent'
    const getGamepads = () => {
      window.reads++
      if (window.device === 'blocked') throw new DOMException('Blocked', 'SecurityError')
      pad.mapping = window.device === 'other' ? '' : 'standard'
      return [null, null, window.device === 'absent' ? null : pad, null]
    }
    Object.defineProperty(navigator, 'getGamepads', {
      get: () => (window.device === 'missing' ? undefined : getGamepads),
    })
    // Keep the same Gamepad and GamepadButton objects across samples.
    window.sample = async ({ buttons = [], axes = [0, 0, 0, 0], device }) => {
      if (device) window.device = device
      pad.axes = axes
      pad.buttons.forEach((b, index) => {
        b.pressed = buttons.includes(index)
        b.value = Number(b.pressed)
      })
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }
  })
}

function helpers(page) {
  const sample = (state = {}) => page.evaluate((s) => window.sample(s), state)
  const tap = async (...buttons) => {
    await sample({ buttons })
    await sample()
  }
  const text = (selector, hasText) => page.locator(selector).filter({ hasText }).waitFor()
  const hidden = (selector) => page.locator(selector).waitFor({ state: 'hidden' })
  const layout = page.getByRole('combobox', { name: 'Input' })
  return { sample, tap, text, hidden, layout }
}

async function campaign() {
  const game = await browserGame({ staged: true })
  const d = await driver(game, { prepareContext })
  try {
    const red = await d.open(game.url, 0)
    const t = game.room,
      page = red.page
    const { sample, tap, text, hidden, layout } = helpers(page)
    await page.click('#controls')
    assert.deepEqual(await layout.locator('option').allTextContents(), [
      'WASD',
      'Numpad',
      'Controller',
    ])
    assert.equal(await layout.inputValue(), 'WASD')
    await text('.help', 'WASD')
    await shot(red, 'wasd')
    await layout.selectOption('Controller')
    await text('.pad-status', 'Press a button')
    await sample({ device: 'missing' })
    await text('.pad-status', 'unavailable')
    await sample({ device: 'blocked' })
    await text('.pad-status', 'blocked')
    await sample({ device: 'other' })
    await text('.pad-status', 'no standard')
    await sample({ device: 'connected', buttons: [0] })
    await text('.pad-status', 'Controller connected')
    await sample()
    await text('[data-close] kbd', 'B')
    await shot(red, 'controls')
    for (const [width, height] of [
      [1280, 720],
      [1366, 768],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height })
      await sample()
      const clipped = await page
        .locator('#modal .panel, .help, .binding b, #modal header')
        .evaluateAll((nodes) =>
          nodes
            .filter((n) => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)
            .map((n) => [
              n.className,
              n.textContent.slice(0, 16),
              n.scrollHeight - n.clientHeight,
              n.scrollWidth - n.clientWidth,
            ]),
        )
      assert.deepEqual(clipped, [], 'Controls clipped at ' + width + ' ' + JSON.stringify(clipped))
    }
    await page.setViewportSize({ width: 1280, height: 720 })
    await tap(1)
    await hidden('#modal')
    await page.waitForSelector('#ready[data-pad-focus]')
    await tap(0)
    await page.waitForSelector('#solo-continue[data-pad-focus]')
    await tap(1)
    await hidden('#solo')
    await page.waitForSelector('#ready[data-pad-focus]')
    await tap(12)
    await page.waitForSelector('[data-difficulty][data-pad-focus]')
    await tap(12)
    await page.waitForSelector('[data-days="5"][data-pad-focus]')
    await tap(15)
    await page.waitForSelector('[data-days="12"][data-pad-focus]')
    await tap(0)
    await until(() => red.s.days === 12)
    await tap(14)
    await tap(0)
    await until(() => red.s.days === 5)
    await tap(13)
    await page.waitForSelector('[data-difficulty][data-pad-focus]')
    await tap(13)
    await page.waitForSelector('#ready[data-pad-focus]')
    const start = { ...red.p }
    await sample({ axes: [0, 0, 0.8, -0.6] })
    assert(!red.p.roaming)
    await sample({ axes: [0, -0.8, 0.6, 0.5] })
    await until(() => red.p.z < start.z - 0.35)
    assert.equal(red.input.yaw, start.yaw)
    assert.equal(red.p.yaw, start.yaw)
    await sample()
    await tap(5)
    await until(() => red.p.swingAt)
    await tap(0)
    await until(() => red.p.y > 0)
    assert.equal(red.s.phase, 'waiting')
    await until(() => !red.p.y && !red.p.vz && !red.p.vx)
    t.change((s, [p]) => {
      p.hp = 0
      p.hitAt = s.now
    })
    await text('#decision', 'Hold X for snow angels')
    await sample({ buttons: [2] })
    await until(() => red.p.activity?.kind === 'angel')
    const first = red.p.activity.at
    await until(() => red.p.activity.at > first)
    await sample()
    await until(() => !red.input.useHeld)
    console.log('✓ Holding X repeats the snow angel in the lobby.')
    await tap(3)
    await page.waitForSelector('#solo-continue[data-pad-focus]')
    await tap(0)
    await phase(d.crew, 'working')
    await text('#context', 'Left stick')
    assert.equal(await page.evaluate(() => !!document.pointerLockElement), false)
    await text('#context', 'Right stick')
    await text('#context', 'X Use')
    assert.deepEqual(await page.locator('#slots b').allTextContents(), ['←', '↑', '→'])
    await shot(red, 'opening')
    console.log('✓ Controller detection, controls layout, lobby navigation and solo start')
    const still = () => red.input && !red.input.x && !red.input.z
    const speed = () => Math.hypot(red.input.x, red.input.z)
    const yaw = red.input.yaw
    await sample({ axes: [0.05, 0.1, 0.08, -0.08] })
    assert(still())
    assert.equal(red.input.yaw, yaw)
    await sample({ axes: [0, -0.55, 0, 0] })
    await until(() => speed() > 0.4 && speed() < 0.6)
    assert(red.input.z < 0)
    await sample({ axes: [1, -1, 1, 0] })
    await until(() => speed() > 0.99 && red.input.yaw !== yaw)
    assert(speed() < 1.001)
    await sample({ buttons: [9], axes: [1, -1, 1, 0] })
    await text('.help', 'Right stick')
    await until(still)
    const stopped = red.input.yaw
    await sample({ axes: [1, -1, 1, 0] })
    await sample({ buttons: [1], axes: [1, -1, 1, 0] })
    await hidden('#modal')
    await sample({ axes: [1, -1, 1, 0] })
    assert(still())
    assert.equal(red.input.yaw, stopped)
    await sample()
    await tap(8)
    await text('#modal h2', 'Santa’s orders')
    await tap(1)
    await hidden('#modal')
    await tap(13, 0)
    await text('#note', 'Guide hidden')
    const count = red.presses
    await sample({ buttons: [0] })
    await until(() => red.p.y > 0)
    await until(() => red.p.y === 0)
    await sample()
    assert.equal(red.presses, count + 1)
    console.log('✓ Analog movement and look, dead zone, map, guide, jump edges and menu suspension')

    t.pose(0, wood.x, wood.z + 1.8)
    await text('#prompt kbd', 'X')
    await sample({ buttons: [2] })
    await until(() => red.p.hand?.items?.length === 1 && red.input.useHeld)
    await sample()
    await until(() => !red.input.useHeld)
    await tap(1)
    await until(() => !red.p.hand)
    // A second real peer joins mid-shift. Check that holding X works for
    // rescue and that losing focus releases both the stick and the hold.
    const blue = await t.join()
    await until(() => red.s.players[blue.id]?.connected)
    t.pose(0, 0, 7)
    t.pose(1, 0, 5.7)
    await text('#context', 'Lift Blue')
    await tap(10)
    await until(() => blue.p.on === red.p.id)
    await tap(10)
    await until(() => !blue.p.on && !blue.p.y)
    t.pose(1, 0, 5.7)
    t.change((s, [, p]) => {
      p.hand = { id: ++s.serial, kind: 'car' }
    })
    await text('#context', 'Snatch from Blue')
    await tap(11)
    await until(() => red.p.hand?.kind === 'car')
    await tap(1)
    await until(() => !red.p.hand)
    t.change((s, [, p]) => {
      p.hp = 0
    })
    await text('#prompt', 'Hold X')
    await sample({ buttons: [2], axes: [0, -0.45, 0, 0] })
    await until(() => red.input.useHeld && red.p.revive)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await until(() => !red.input.useHeld && still() && !red.p.revive)
    await sample()
    await sample({ buttons: [2] })
    await until(() => red.s.players[blue.id].hp > 0)
    await sample()
    await until(() => !red.input.useHeld)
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
    await text('#prompt', '↓ + X')
    await tap(13, 3)
    await text('#prompt', 'Dismount')
    await tap(13, 3)
    await text('#prompt', 'Push')
    await tap(13, 2)
    await text('#prompt', 'Release')
    await text('#context', 'Hold LT for free look')
    const heading = red.p.yaw
    await sample({ buttons: [6], axes: [0, 0, 1, 0] })
    await text('#context', 'Release to return')
    await sample({ buttons: [6], axes: [0, 0, 1, 0] })
    await sample()
    await text('#context', 'Hold LT for free look')
    assert(Math.abs(red.p.yaw - heading) < 0.01)
    await tap(13, 2)
    await until(() => !red.p.sled)
    console.log('✓ Lift, snatch, blur during rescue, revive, ride and push with a second peer')
    t.pose(0, 0, 12)
    t.change((s, [p]) => {
      p.footwear = { kind: 'shoes', id: ++s.serial }
    })
    await text('[data-unstrap]:enabled', '↓ + RB')
    const swing = red.p.swingAt
    await tap(13, 5)
    await until(() => red.p.slip?.riseAt && !red.p.footwear)
    await until(() => !red.p.slip)
    assert.equal(red.p.swingAt, swing)
    console.log('✓ D-pad down + RB removes snowshoes without slapping.')
    const ore = oreVeins[0]
    const angleToOre = red.p.yaw
    t.pose(0, ore.x - 1.9 * Math.sin(angleToOre), ore.z + 1.9 * Math.cos(angleToOre), angleToOre)
    t.change((s, [p]) => {
      p.hand = { id: ++s.serial, kind: 'pickaxe' }
    })
    await text('#prompt', 'Hold to repeat')
    await sample({ buttons: [7] })
    await until(() => red.s.patches[ore.id] === ore.capacity - 2)
    await sample()
    await until(() => red.s.now - red.p.chopAt > 900)
    assert.equal(red.s.patches[ore.id], ore.capacity - 2)
    t.change((s, [p]) => {
      p.hand = null
    })
    console.log('✓ Holding RT repeats mining and releasing stops it')
    t.pose(0, mill.x, mill.z + 1.8)
    t.change((s) => {
      s.stock.wood = 4
    })
    await text('#prompt', 'Magic Mill')
    await tap(3)
    await page.waitForSelector('[data-queue="car"][data-pad-focus]')
    await tap(13)
    await page.waitForSelector('[data-queue="train"][data-pad-focus]')
    await tap(12)
    await page.waitForSelector('[data-queue="car"][data-pad-focus]')
    await shot(red, 'station')
    await tap(0)
    await hidden('#modal')
    await until(() => red.s.mill.running?.kind === 'car')
    t.pose(0, 0, 7)
    t.change((s, [p]) => {
      p.pack = ['axe', 'saw', 'bow'].map((kind) => ({ kind, id: ++s.serial }))
    })
    for (const [button, kind] of [
      [14, 'axe'],
      [12, 'saw'],
      [15, 'bow'],
    ]) {
      await tap(button)
      await until(() => red.p.hand?.kind === kind)
    }
    await text('#context', 'RT')
    await until(() => red.input.angle !== undefined)
    const angle = red.input.angle
    await sample({ buttons: [7], axes: [0, 0, 0, -1] })
    await until(() => red.p.drawing && red.input.angle > angle)
    await sample({ buttons: [7, 6] })
    await until(() => !red.p.drawing)
    await sample()
    assert.equal(red.press.key, 'lower')
    await sample({ buttons: [7] })
    await until(() => red.p.drawing && red.s.now - red.p.drawing.at >= drawTime)
    await sample()
    await until(() => red.press.key === 'loose' && !!red.p.fireAt)
    console.log(
      '✓ Hold and release, pick up and drop, mill queue, belt slots and aimed bow actions',
    )

    await sample({ buttons: [7], axes: [1, 0, 0, 0] })
    await until(() => red.p.drawing && speed() > 0.9)
    await sample({ device: 'absent' })
    await until(() => !red.p.drawing && still())
    assert.equal(red.press.key, 'lower')
    await text('#note', 'disconnected')
    await sample({ device: 'connected', buttons: [1] })
    await sample()
    assert.equal(red.p.hand?.kind, 'bow')
    // Reload can take long enough for the other peer to notice the
    // disconnect. The belt survives that handoff, held items drop.
    await tap(14)
    await until(() => !red.p.hand && red.p.pack[0]?.kind === 'bow')
    await page.reload()
    await page.waitForSelector('#play:visible', { timeout: 25000 })
    await text('#context', 'Menu Help')
    await sample({ device: 'connected' })
    await tap(14)
    await until(() => red.p.hand?.kind === 'bow')
    await tap(9)
    await text('.pad-status', 'Controller connected')
    assert.equal(await layout.inputValue(), 'Controller')
    await layout.selectOption('WASD')
    await text('.help', 'WASD')
    await page.keyboard.press('x')
    await hidden('#modal')
    const reads = await page.evaluate(() => window.reads)
    await sample({ buttons: [1], axes: [0, -1, 0, 0] })
    await sample()
    assert.equal(await page.evaluate(() => window.reads), reads)
    assert(still())
    assert.equal(red.p.hand?.kind, 'bow')
    await page.keyboard.down('w')
    await until(() => speed() > 0.9)
    await page.keyboard.up('w')
    await until(still)
    console.log(
      '✓ Disconnect cancels a draw, reconnect ignores held buttons and WASD stops polling',
    )
    await page.keyboard.press('h')
    await layout.selectOption('Controller')
    await text('.pad-status', 'Controller connected')
    await tap(1)
    await hidden('#modal')
    const aim = forward(red.p.yaw)
    t.pose(0, 4, 8, red.p.yaw)
    t.change((s, [p]) => {
      p.hand = { id: ++s.serial, kind: 'axe' }
      const wolf = spawnEnemy(s, 'wolf', { x: p.x + 1.7 * aim.x, z: p.z + 1.7 * aim.z })
      strike(s, wolf, wolf.hp, p)
    })
    await text('#prompt', 'Chop wolf carcass')
    await text('#prompt kbd', 'RT')
    await tap(7)
    const head = () => red.s.dropped.find((d) => d.item.kind === 'wolfHead')
    await until(head, 3500, 'RT harvests wolf')
    t.pose(0, head().x - aim.x, head().z - aim.z, red.p.yaw)
    await text('#prompt', 'Pick up Wolf head')
    await text('#prompt kbd', 'X')
    await tap(2)
    await until(() => red.p.hand?.kind === 'wolfHead')
    assert(!crownFor(red.s, red.p))
    // A finished hat is a distinct pickup. It can be worn with full hands.
    t.change((s, [p]) => {
      const spot = { x: p.x, z: p.z }
      s.dropped.push({ ...spot, from: spot, at: s.now, item: { kind: 'wolfHat', id: ++s.serial } })
    })
    await text('#prompt', 'Wear Wolfskin hat')
    await text('#prompt kbd', 'X')
    await tap(2)
    await until(() => crownFor(red.s, red.p)?.kind === 'wolfHat')
    assert.equal(red.p.hand.kind, 'wolfHead')
    console.log('✓ RT chops the wolf. X picks up its head and equips a finished hat.')
    t.advance(t.s.deadline - t.s.now)
    await phase(d.crew, 'tally')
    t.advance(t.s.deadline - t.s.now)
    await phase(d.crew, 'snowflake')
    await page.waitForSelector('[data-node][data-pad-focus]')
    const vote = page.locator('[data-ready][data-pad-focus]')
    const total = await page.locator('#snowflake button:enabled').count()
    for (let i = 0; i < total && !(await vote.isVisible()); i++) await tap(5)
    await vote.waitFor()
    await shot(red, 'night')
    await tap(0)
    await until(() => red.p.ready)
    assert.deepEqual(d.errors, [])
    console.log('✓ Controller navigation through Dream Upgrades and the ready vote')
  } catch (error) {
    await d.debug().catch(() => {})
    throw error
  } finally {
    await d.browser.close()
    await game.close()
  }
}

async function practice() {
  const game = await browserGame({ practice: true })
  const d = await driver(game, {
    prepareContext: async (ctx) => {
      await prepareContext(ctx)
      await ctx.addInitScript(() =>
        localStorage.setItem('santa-survivor:left-handed-numpad', 'true'),
      )
    },
  })
  try {
    const red = await d.open(game.url, 0)
    const { page } = red
    const { sample, tap, text, layout } = helpers(page)
    await page.keyboard.press('h')
    assert.equal(await layout.inputValue(), 'Numpad')
    await page.keyboard.press('Tab')
    assert(await layout.evaluate((select) => select === document.activeElement))
    await page.keyboard.press('ArrowDown')
    assert.equal(await layout.inputValue(), 'Controller')
    await sample({ device: 'connected' })
    await text('.pad-status', 'Controller connected')
    await tap(1)
    await page.waitForSelector('.duel-menu .gold[data-pad-focus]')
    await tap(4)
    await page.waitForSelector('[data-kit=boneKnife][data-pad-focus]')
    await tap(4)
    await page.waitForSelector('[data-kit=pickaxe][data-pad-focus]')
    await tap(0)
    await until(() => red.p.hand?.kind === 'pickaxe')
    await tap(5)
    await page.waitForSelector('[data-kit=boneKnife][data-pad-focus]')
    await tap(0)
    await until(() => red.p.hand?.kind === 'boneKnife')
    await tap(5)
    await page.waitForSelector('.duel-menu .gold[data-pad-focus]')
    await shot(red, 'practice')
    await tap(0)
    await until(() => red.s.drill === 'live')
    await text('.duel-actions', 'LT Guard')
    await sample()
    await tap(6)
    await until(() => red.p.guardAt > 0)
    await text('#guard', 'Blocking')
    await until(() => red.s.now - red.p.guardAt > guardTime)
    await sample({ buttons: [4], axes: [1, 0, 0, 0] })
    await until(() => red.p.dodgeAt > 0)
    await sample()
    await tap(8)
    await until(() => red.s.drill === 'ready')
    await page.waitForSelector('.duel-menu .gold[data-pad-focus]')
    assert.deepEqual(d.errors, [])
    console.log(
      '✓ Legacy preference, keyboard dropdown, practice kit, guard, directional dodge and reset in a real worker',
    )
  } finally {
    await d.browser.close()
    await game.close()
  }
}

await campaign()
await practice()
