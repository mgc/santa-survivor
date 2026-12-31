// Stage only the starting positions, sled and wolf. Both clients use
// normal controls and run their own peer on the real clock.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  gpu,
  key,
  keys,
  look,
  ready,
  save,
  shot,
  shots,
  sleep,
  until,
} from './driver.mjs'
import { spawnEnemy } from '../src/game/combat.ts'
import { icePatches, onIce } from '../src/game/ice.ts'

// Both pools must span a full crossing, including the second fall in
// the west and more than nine metres of free coasting in the east.
const game = await browserGame({ staged: true, mapSeed: 6958 })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const { crew, room } = d
const [west, east] = icePatches
const report = {}

async function place(a, x, z, yaw, pitch = 0) {
  room.pose(a.i, x, z, yaw)
  await until(() => dist(a.p, { x, z }) < 0.14, 2500, 'place ' + a.i)
  await sleep(210)
  await look(a, yaw, pitch)
}

try {
  const [red, blue] = await d.pair()
  await ready(crew)
  report.graphics = await gpu(red)
  await Promise.all([
    place(red, west.x + 8, west.z, -Math.PI / 2, 24),
    place(blue, west.x + 4.35, west.z + 2.68, -0.24, -15),
  ])
  for (const a of crew)
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
  await Promise.all(
    crew.map((a) => a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })),
  )
  await shots(crew, 'before')

  // Coast the last two strides and stay seated until movement resumes.
  await keys(red, 'w')
  await until(() => red.p.iceSteps > 1, 3000, 'reach west ice')
  await keys(red)
  const released = red.p.x
  await until(() => red.p.slip, 2500, 'first fall')
  const at = red.p.slip.at,
    fall = red.p.x
  await sleep(133)
  await shot(blue, 'landing')
  await agree(crew, (a) => a.s.players[red.id].slip?.at === at && !a.s.players[red.id].vx)
  const rest = red.p.x
  assert(released - fall > 1 && fall - rest > 2 && onIce(rest, red.p.z))
  const prompt = red.page.locator('#prompt').filter({ hasText: 'Get up' })
  await prompt.waitFor()
  assert.equal(red.p.hp, 100)
  await shots(crew, 'seated')
  await keys(red, 'w')
  await agree(crew, (a) => !a.s.players[red.id].slip)
  await prompt.waitFor({ state: 'hidden' })
  assert(onIce(red.p.x, red.p.z))
  await shot(blue, 'back-up')
  await agree(crew, (a) => a.s.players[red.id].slip?.at > at)
  const again = red.p.x
  assert(rest - again > 2)
  await until(() => red.p.x < west.x - 6 && !red.p.slip, 4000, 'reach snow')
  await keys(red)
  await agree(crew, (a) => !a.s.players[red.id].slip && !a.s.players[red.id].iceSteps)
  report.west = { released, fall, rest, again, exit: red.p.x }
  for (const a of crew) {
    const thumps = await a.page.evaluate(async () =>
      (await window.readAudio()).events.filter((e) => e.name === 'wallop'),
    )
    assert.equal(thumps.length, 2, 'one landing per fall for ' + a.p.name)
  }

  // Let the second peer drive a loaded sled, release as the runners
  // enter the ice and let the snow on the far bank stop it.
  await Promise.all([place(blue, 2.35, east.z, Math.PI / 2, 37), place(red, 12.8, 9.25, 0.04, 12)])
  room.change((s) => {
    s.sleds.push({
      id: ++s.serial,
      x: 3.85,
      z: east.z,
      vx: 0,
      vz: 0,
      yaw: Math.PI / 2,
      cargo: Array.from({ length: 4 }, () => ({
        id: ++s.serial,
        kind: 'bundle',
        items: ['wood', 'wood', 'wood', 'wood'],
      })),
      riders: [],
      pusher: '',
    })
  })
  await agree(crew, (a) => a.s.sleds.length)
  await key(blue, 'v')
  await agree(crew, (a) => a.s.sleds[0].riders[0] === blue.id)
  await keys(blue, 'w')
  await until(
    () => {
      const { x, z } = blue.s.sleds[0]
      return onIce(x, z)
    },
    5000,
    'sled reached the ice',
  )
  await keys(blue)
  const start = blue.s.sleds[0].x
  const entrySpeed = blue.s.sleds[0].vx
  assert(entrySpeed > 2.25 && entrySpeed <= 2.51)
  await agree(crew, (a) => a.s.sleds[0].x > 11.25)
  await shots(crew, 'coasting')
  await agree(crew, (a) => a.s.sleds[0].x > 16 && a.s.sleds[0].vx > 0.7 * entrySpeed)
  await agree(crew, (a) => !a.s.sleds[0].vx)
  for (const a of crew) {
    const v = a.s.sleds[0]
    assert(!onIce(v.x, v.z) && v.x - start > 9)
    assert.equal(v.cargo.flatMap((item) => item.items).length, 16)
    assert(a.s.players[blue.id].sled && !a.s.players[blue.id].slip)
  }
  report.east = { start, entrySpeed, stop: blue.s.sleds[0].x }
  await key(blue, 'v')
  await agree(crew, (a) => !a.s.players[blue.id].sled)

  // Repeat the crossing with snowshoes. Stop in the middle of the
  // same sheet, then run all the way across without sliding or falling.
  room.change((s) => {
    s.owned.push('shoes')
    s.players[red.id].footwear = { kind: 'shoes', id: ++s.serial }
  })
  await agree(crew, (a) => a.s.players[red.id].footwear?.kind === 'shoes')
  await place(red, west.x + 6.1, west.z, -Math.PI / 2)
  await keys(red, 'w')
  await until(() => red.p.x < west.x + 0.35, 3500, 'run onto ice in snowshoes')
  await keys(red)
  const stop = red.p.x
  await agree(
    crew,
    (a) => {
      const p = a.s.players[red.id]
      return onIce(p.x, p.z) && !p.iceSteps && !p.slip && Math.abs(p.vx) < 0.05
    },
    1700,
    'both peers see a standing stop on ice',
  )
  assert(stop - red.p.x < 1.1)
  await shot(red, 'snowshoes')
  await keys(red, 'w')
  await until(() => red.p.x < west.x - 5.5, 2400, 'finish crossing')
  await keys(red)
  await agree(crew, (a) => !a.s.players[red.id].slip)
  report.snowshoes = { start: west.x + 6.1, end: red.p.x }

  // A wolf commits to a bite on the west patch and overshoots its mark.
  await Promise.all([
    place(red, west.x + 0.45, west.z, -Math.PI / 2, -42),
    place(blue, west.x + 3.35, west.z + 3.23, -0.4, -32),
  ])
  room.change((s) => spawnEnemy(s, 'wolf', { x: west.x - 7.25, z: west.z }, 480))
  await agree(crew, (a) => a.s.enemies[0]?.attackAt && a.s.enemies[0].slide?.vx > 4)
  const bite = red.s.enemies[0].x
  await shot(blue, 'wolf')
  await agree(crew, (a) => !a.s.enemies[0].attackAt && a.s.enemies[0].x > bite + 2)
  const wolf = red.s.enemies[0]
  assert(!wolf.stunUntil && wolf.hp === wolf.maxHp)
  report.wolf = { bite, recovery: wolf.x }
  await shot(blue, 'skid')
  assert.deepEqual(d.errors, [])
  report.network = d.network()
  await save('ice', report)
  console.log(report)
  await d.finishVideo()
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
