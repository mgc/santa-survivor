// Exercise the built HUD with real inputs. Only the private relay places
// the two elves, supplies their equipment and stages a fresh target.
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, key, look, ready, shot, sleep, until } from './driver.mjs'
import { bowHeight, drawTime, neutralAngle } from '../src/game/bow.ts'
import { clear, free } from '../src/game/movement.ts'
import { elevation } from '../src/game/terrain.ts'
import { bench, hangingTargets, oreVeins, patches } from '../src/game/yard.ts'
import { tune } from '../src/game/rules.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { newSaw } from '../src/game/cannon-body.ts'
import { guardDelay } from '../src/game/duel.ts'
import { placement } from '../src/game/inventory.ts'
import { diff, dist } from '../src/game/geometry.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
const room = game.room
const both = (test, why) => agree(d.crew, test, 5000, why)

try {
  const [host, guest] = await d.pair()
  await ready(d.crew)
  const { page } = guest
  await page.bringToFront()
  await page.evaluate(() => document.exitPointerLock())
  await page.waitForFunction(() => !document.pointerLockElement)
  const shown = (selector, hasText) => page.locator(selector).filter({ hasText }).waitFor()
  await shown('#elf-count', '2 elves')
  async function hold(kind) {
    room.change((s, [, elf]) => {
      elf.hand = { id: ++s.serial, kind }
    })
    await both((a) => a.s.players[guest.id].hand?.kind === kind, 'equip ' + kind)
  }

  room.pose(0, -2, 0)
  room.pose(1, 0, 10)
  await look(guest, 0)
  const own = '#labels .own-health .elf-health'
  const redBar = '#labels .elf-health[aria-label="Red"]'
  async function fullHealth() {
    await shown('#labels > div:not(.bearing)', 'Red')
    await page.locator(redBar).waitFor({ state: 'hidden' })
    await host.page.locator(own).waitFor({ state: 'hidden' })
    assert(!(await page.locator(own).isVisible()))
  }
  await fullHealth()
  await shown('#labels > div:not(.bearing)', /Red · \d+ m/)
  const flashes = await page.evaluateHandle(() => {
    const hits = []
    document.querySelector('#labels').addEventListener('animationstart', (event) => {
      if (event.animationName === 'health-hit') hits.push(event.target.getAttribute('aria-label'))
    })
    return hits
  })
  room.change((s, [red]) => {
    red.hp = 31
    red.hitAt = s.now
  })
  await Promise.all(
    [host, guest].map(async (a) => {
      const meter = a.page.locator(redBar + '.critical.hit[aria-valuenow="31"]')
      await meter.waitFor({ timeout: 2000 })
      const flash = await meter.evaluate((el) => {
        const style = getComputedStyle(el)
        return [style.animationName, style.animationIterationCount]
      })
      assert.deepEqual(flash, ['health-hit', '1'])
    }),
  )
  // Closing the distance replaces the name label during the flash.
  await page.waitForFunction((hits) => hits.length > 0, flashes)
  room.pose(0, 0, 8.5)
  await shown('#labels > div:not(.bearing)', /^Red$/)
  await host.page.locator(own + ':not(.hit)').waitFor()
  assert.deepEqual(await flashes.jsonValue(), ['Red'])
  assert.equal(await host.page.locator('#labels .own-health .i-heart').count(), 0)
  const besideName = await page.locator(redBar).evaluate((meter) => {
    const range = document.createRange()
    range.selectNodeContents(meter.closest('#labels > div'))
    range.setEndBefore(meter)
    const name = range.getBoundingClientRect()
    const bar = meter.getBoundingClientRect()
    return bar.left > name.right && Math.abs(bar.y + bar.height / 2 - name.y - name.height / 2) < 2
  })
  assert(besideName, 'The health bar should sit to the right of the teammate name')
  await hold('handJam')
  await shown('#prompt', 'Heal Red')
  await shot(guest, 'hand-jam')
  await key(guest, 'e')
  await both(
    (a) => a.s.players[host.id].hp === 81 && !a.s.players[guest.id].hand,
    'guest healed host',
  )
  assert.equal(guest.p.hp, 100)
  await page.locator(redBar + '[aria-valuenow="81"]:not(.hit)').waitFor()
  await hold('handJam')
  await until(() => guest.s.now - guest.p.useAt > tune.pickDelay)
  await key(guest, 'e')
  await both((a) => a.s.players[host.id].hp === 100, 'heal to full')
  await fullHealth()
  console.log('Both views flashed once on injury. Healing to full hid the bars and kept the name.')

  // A wounded wolfskin wearer can have more HP left than an uninjured elf.
  // Check the accessible limits and artwork on the wearer and their teammate.
  room.change((s, [red]) => {
    const id = ++s.serial
    s.crowns[id] = { kind: 'wolfHat', by: red.id, x: red.x, z: red.z, yaw: 0, at: s.now }
    red.hp = 150
    red.hitAt = s.now
  })
  await both((a) => a.s.players[host.id].hp === 150, 'injury reaches both peers')
  await Promise.all([host, guest].map(async (peer) => {
    const meter = peer.page.locator(redBar + '[aria-valuenow="150"][aria-valuemax="200"]')
    await meter.waitFor()
    assert.equal(await meter.locator('i').evaluate((el) => el.style.width), '75%')
  }))
  await hold('handJam')
  await until(() => guest.s.now - guest.p.useAt > tune.pickDelay)
  await key(guest, 'e')
  await both((a) => a.s.players[host.id].hp === 200, 'heal wolfskin to full')
  await fullHealth()
  room.change((s, [red]) => {
    for (const id in s.crowns) if (s.crowns[id].by === red.id) delete s.crowns[id]
    red.hp = 100
  })
  console.log('Both views scaled wolfskin health to 200 and hid the bars at full health.')

  room.pose(0, bench.x + 1, bench.z + 1.6)
  room.pose(1, bench.x, bench.z + 1.6)
  room.change((s, [red]) => {
    red.hand = { id: ++s.serial, kind: 'bundle', items: ['stick', 'berry'] }
    s.stock.stick = 3
  })
  await shown('#prompt', 'Workbench')
  await key(guest, 'Tab')
  const wood = page.locator('[data-craft="wood"]')
  await shown('.entry:has([data-craft="wood"])', '4 sticks each')
  await page.click('[data-quantity="1"]')
  await shown('.entry:has([data-craft="wood"])', 'Need 4 sticks')
  assert(await wood.isDisabled())
  await page.click('[data-quantity="-1"]')
  await shown('[data-craft="wood"]', '×1')
  await shot(guest, 'make-wood')
  await wood.click()
  await both(
    (a) =>
      a.s.players[guest.id].hand?.items?.join() === 'wood' &&
      a.s.players[host.id].hand?.items?.join() === 'berry' &&
      !a.s.stock.stick,
    'craft wood from chest and nearby sticks',
  )
  console.log('The starting Workbench trades four sticks for wood on both clients.')

  // One fruit per tree. Take two separate clear shots from the west.
  const [q, other] = hangingTargets.filter((b) => {
    const p = { x: b.x - 5, z: b.z }
    return b.patch.item === 'cone' && b.patch.high === 1 && free(p, tune.radius) &&
      clear(p, b, undefined, undefined, undefined, 0.25)
  })
  room.pose(1, q.x - 5, q.z)
  await hold('bow')
  const pitch = Math.atan2(elevation(q.x, q.z) + q.height - elevation(q.x - 5, q.z) - bowHeight, 5)
  await look(guest, Math.PI / 2, Math.round((neutralAngle - pitch) / 0.003))
  await page.keyboard.down('c')
  await until(
    () => guest.p.drawing && guest.s.now - guest.p.drawing.at >= drawTime,
    3500,
    'full draw',
  )
  await page.waitForSelector('#dot.archery.tracking.full')
  await shot(guest, 'bow-cones')
  await page.keyboard.up('c')
  const count = (a) => a.s.dropped.filter((item) => item.source === q.id).length
  await both((a) => count(a) === 1, 'one arrow drop')
  room.pose(1, other.x - 5, other.z, Math.PI / 2)
  await hold('shotgun')
  await page.waitForSelector('#dot.tracking:not(.archery):not(.cooling)')
  await shot(guest, 'shotgun-cones')
  await key(guest, 'c')
  await both(
    (a) => count(a) === 1 && a.s.dropped.some((d) => d.source === other.id) &&
      !a.s.patches[q.id] && !a.s.patches[other.id],
    'one more from the blast',
  )
  await sleep(800)
  room.pose(1, q.x - 1.2, q.z)
  await shown('#prompt', 'Pick up Pinecone')
  await key(guest, 'e')
  await both(
    (a) => count(a) === 0 && a.s.players[guest.id].hand?.items?.[0] === 'cone',
    'collect fallen cone',
  )
  console.log('A guest hit and collected pinecones with bow and shotgun.')

  const faceSite = async (site) => {
    const yaw = guest.p.yaw
    room.pose(1, site.x - 1.9 * Math.sin(yaw), site.z + 1.9 * Math.cos(yaw), yaw)
    await hold(site.tool)
    await shown('#prompt', 'Hold to repeat')
  }
  const ore = oreVeins[0]
  await faceSite(ore)
  const mined = (n) => (a) => a.s.patches[ore.id] === ore.capacity - n
  await page.keyboard.down('c')
  await both(mined(3), 'three strikes from one press')
  await page.keyboard.up('c')
  await sleep(tune.chopDelay + 300)
  assert(d.crew.every(mined(3)), 'releasing C stops mining')
  await shown('#prompt', 'Hold C to keep mining')
  await shot(guest, 'keep-mining')
  await page.mouse.move(600, 360)
  await page.mouse.down()
  await both(mined(5), 'two strikes with the mouse free')
  await page.mouse.up()
  await page.waitForFunction(() => document.pointerLockElement)
  await sleep(tune.chopDelay + 300)
  assert(d.crew.every(mined(5)), 'mouse release stops mining')
  await page.mouse.down()
  await both(mined(6), 'another strike with mouse captured')
  await until(() => guest.s.now - guest.p.useAt >= tune.pickDelay)
  await key(guest, 'e')
  await both((a) => a.s.players[guest.id].hand?.kind === 'bundle', 'stow pickaxe')
  await sleep(tune.chopDelay + 300)
  await page.mouse.up()
  assert(d.crew.every(mined(6)), 'changing equipment cancels the hold')

  const oak = patches.find((q) => q.tool === 'axe')
  await faceSite(oak)
  await page.mouse.down()
  await both((a) => a.s.timber[oak.id]?.fall, 'one hold notches and fells the tree')
  await page.mouse.up()
  assert.equal(guest.s.patches[oak.id], oak.capacity - 1)
  console.log('Held key, free mouse and captured mouse repeat only until release or stow.')

  await page.evaluate(() => document.exitPointerLock())
  await page.waitForFunction(() => !document.pointerLockElement)
  room.pose(1, 0, 14)
  room.change((s, [, elf]) => {
    elf.hand = null
    s.dropped = []
    const saw = newSaw(++s.serial, { x: -28, z: 7, yaw: 0 })
    s.saws[saw.id] = saw
    for (const [kind, x, z] of [
      ['axe', -2, 4],
      ['bow', 17, 13],
      ['sword', 0, 19],
      ['pickaxe', 161, 2],
      ['trap', 0, 5],
      ['handJam', 3, 4],
    ]) {
      s.dropped.push({ item: { id: ++s.serial, kind }, x, z, from: { x, z }, at: s.now - 900 })
    }
  })
  await until(() => !guest.p.hand)
  await look(guest, 0, Math.round((pitch - neutralAngle) / 0.003))
  await shown('#labels .gear:not(.bearing)', 'Axe · 11 m')
  await shown('#labels .gear.bearing', 'Bow')
  await shown('#labels .gear.bearing.left', 'Two-Handled Saw · 29 m')
  assert.equal(await page.locator('#labels .gear:visible').count(), 3)
  await shot(guest, 'dropped-gear')
  await look(guest, Math.PI)
  await shown('#labels .gear', 'Sword')
  assert.equal(await page.locator('#labels .gear:visible').count(), 1)
  room.pose(1, 0, 17.8, Math.PI)
  await shown('#prompt', 'Pick up Sword')
  await page.waitForSelector('#labels .gear:visible', { state: 'hidden' })
  await key(guest, 'e')
  await both((a) => a.s.players[guest.id].hand?.kind === 'sword', 'find and collect weapon')
  console.log('Only landed gear ahead in the same area gets labels, arrows and range.')

  room.pose(0, -1.5, 11, Math.PI / 2)
  room.pose(1, 0, 13.4)
  room.change((s, [red, blue]) => {
    s.dropped = []
    s.saws = {}
    red.hand = { id: ++s.serial, kind: 'cane' }
    red.face = Math.PI / 2
    blue.hand = null
  })
  await look(guest, 0)
  await both((a) => a.s.players[host.id].hand?.kind === 'cane', 'candy cane in hand')
  await sleep(700)
  await shot(guest, 'candy-cane')

  room.pose(0, -7, 8)
  await hold('cane')
  room.change((s, [, elf]) => {
    s.enemies = []
    spawnEnemy(s, 'bear', { x: elf.x, z: elf.z - 1.8 }, 600)
  })
  await shown('#context', 'Guard')
  assert(await page.isHidden('#guard'), 'no lesson for proximity alone')
  await shown('#guard.tip', 'Right-click to block')
  // Keep screenshot encoding out of the timed input and impact windows.
  await page.mouse.click(620, 340, { button: 'right' })
  await shown('#guard.active', 'Blocking')
  await shown('#guard.block', 'Blocked')
  await both(
    (a) => a.s.flashes.some((f) => f.kind === 'block' && f.victimId === guest.id),
    'both players saw the block',
  )
  await shot(guest, 'blocked')
  await until(() => guest.s.now - guest.p.guardAt > guardDelay)
  await until(() => guest.s.enemies[0].attackAt > guest.s.now + 500)
  await until(() => guest.s.enemies[0].attackAt - guest.s.now < 800)
  assert(await page.isHidden('#guard'), 'the next attack does not repeat the tip')
  assert.equal(await page.evaluate(() => localStorage.getItem('santa-survivor:block-tip')), 'seen')
  room.change((s) => {
    s.enemies = []
  })
  console.log('One block tip, active shield and confirmed block on both clients.')

  room.pose(1, 0, 9)
  await hold('trap')
  await shown('#prompt', 'Place trap')
  await shown('#context', 'for free look')
  const trap = placement(guest.p, guest.s)
  await sleep(620)
  await shot(guest, 'aim-trap')
  await page.mouse.move(540, 350)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(936, 330, { steps: 8 })
  await shown('#context', 'Release to return')
  await shown('#prompt', 'Aim fixed')
  assert(await page.isHidden('#dot'))
  await sleep(560)
  await shot(guest, 'look-trap')
  await key(guest, 'e')
  await both((a) => a.s.defenses.some((b) => dist(b, trap) < 0.01), 'trap preview stays put')
  await page.mouse.up({ button: 'right' })

  room.pose(1, 5, 9)
  await hold('sled')
  await shown('#prompt', 'Place sled')
  const sled = placement(guest.p, guest.s)
  await page.mouse.click(640, 360)
  await page.waitForFunction(() => document.pointerLockElement)
  await page.keyboard.down('z')
  await shown('#context', 'Release to return')
  await page.mouse.move(277, 340, { steps: 6 })
  await sleep(520)
  await shot(guest, 'look-sled')
  await key(guest, 'e')
  await both((a) => a.s.sleds.some((v) => dist(v, sled) < 0.02), 'sled preview stays put')
  await page.keyboard.up('z')
  await key(guest, 'g')
  await both((a) => a.s.players[guest.id].pushing, 'take the handles')
  await page.keyboard.down('w')
  await page.mouse.down({ button: 'right' })
  await shown('#context', 'Release to return')
  await shown('#prompt', 'Release free look to steer')
  await page.mouse.move(733, 350, { steps: 8 })
  await until(() => guest.p.z < 8)
  await page.keyboard.up('w')
  await shot(guest, 'look-pushing')
  await page.mouse.up({ button: 'right' })
  await shown('#context', 'for free look')
  assert(Math.abs(diff(guest.p.yaw, sled.yaw)) < 0.01)
  assert(Math.abs(guest.p.x - 5) < 0.03)
  console.log('The camera turns independently of trap placement, sled placement and steering.')

  await guest.ctx.close()
  await until(() => !host.s.players[guest.id]?.connected)
  await host.page.locator('#elf-count').filter({ hasText: '1 elf' }).waitFor()
  console.log('The elf count drops immediately for a reserved, disconnected seat.')

  assert.deepEqual(d.errors, [])
} catch (error) {
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
