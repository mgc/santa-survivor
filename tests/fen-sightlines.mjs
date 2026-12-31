// Match cameras on both sides of the pond and at two points in the square.
// Reuse these shots across builds to check both near and distant tree models.
import { browserGame } from './browser-game.mjs'
import { assert, bearing, dist, driver, key, look, ready, shot, sleep, until } from './driver.mjs'
import { fen, pond, valley } from '../src/game/terrain.ts'

// Seed 36 has an open east gate and a grove beyond the pond.
const game = await browserGame({ staged: true, mapSeed: 36 })
const d = await driver(game, {
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const { crew, room } = d
const { grove } = valley.nodes
try {
  const [red, blue] = await d.pair(1440, 810)
  await ready(crew)
  room.change((s) => {
    s.weather = 'sun'
    s.enemies = []
    s.crows = []
  })
  await Promise.all(
    crew.map(async (a) => {
      a.dragStep = 32
      await a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
      if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson')))
        await key(a, 'j')
    }),
  )
  async function view(a, name, x, z, pitch) {
    const yaw = bearing({ x, z }, grove)
    room.pose(a.i, x, z, yaw)
    await until(() => dist(a.p, { x, z }) < 0.16, 3000, name)
    await sleep(250)
    await look(a, yaw, pitch)
    await sleep(950)
    await shot(a, name)
  }
  await sleep(2100)
  await Promise.all([view(red, 'square', 1, 10, -83), view(blue, 'fen', fen.x, fen.z, -165)])
  await Promise.all([
    view(red, 'east-gate', 22, 1, -8),
    view(blue, 'north-bank', pond.x + 7, pond.z - pond.r - 2, -69),
  ])
  await key(blue, 'm')
  await sleep(600)
  await shot(blue, 'map')
  assert.deepEqual(d.errors, [])
} catch (error) {
  console.error(error)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
