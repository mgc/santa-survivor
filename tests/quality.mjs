// Exercise the built HUD with real inputs. Only the private relay places
// the two elves, supplies their equipment and stages a fresh target.
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, key, look, ready, shot, sleep, until } from './driver.mjs'
import { bowHeight, drawTime, neutralAngle } from '../src/game/bow.ts'
import { elevation } from '../src/game/terrain.ts'
import { coneTargets } from '../src/game/yard.ts'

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
  async function hold(kind) {
    room.change((s, [, elf]) => {
      elf.hand = { id: ++s.serial, kind }
    })
    await both((a) => a.s.players[guest.id].hand?.kind === kind, 'equip ' + kind)
  }

  room.pose(0, 0, 8.5)
  room.pose(1, 0, 10)
  room.change((s, [red]) => {
    red.hp = 31
    red.hitAt = s.now
  })
  await hold('handJam')
  await look(guest, 0)
  await shown('#prompt', 'Heal Red')
  await shot(guest, 'hand-jam')
  await key(guest, 'e')
  await both(
    (a) => a.s.players[host.id].hp === 81 && !a.s.players[guest.id].hand,
    'guest healed host',
  )
  assert.equal(guest.p.hp, 100)
  console.log('Both players saw the targeted Hand Jam heal.')

  const q = coneTargets.find((q) => q.id === 'cone2')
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
  await hold('shotgun')
  await page.waitForSelector('#dot.tracking:not(.archery):not(.cooling)')
  await shot(guest, 'shotgun-cones')
  await key(guest, 'c')
  await both(
    (a) => count(a) === 2 && a.s.patches[q.id] === q.cone.capacity - 2,
    'one more from the blast',
  )
  await sleep(800)
  room.pose(1, q.x - 1.2, q.z)
  await shown('#prompt', 'Pick up pinecone')
  await key(guest, 'e')
  await both(
    (a) => count(a) === 1 && a.s.players[guest.id].hand?.items?.[0] === 'cone',
    'collect fallen cone',
  )
  console.log('A guest hit and collected pinecones with bow and shotgun.')

  assert.deepEqual(d.errors, [])
} catch (error) {
  await d.debug()
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
