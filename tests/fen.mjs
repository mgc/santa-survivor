// Two independent workers walk into the pond from the wisp bank.
// Only the starting positions are staged. The crossing uses real keys.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  key,
  keys,
  look,
  ready,
  shots,
  sleep,
  until,
} from './driver.mjs'
import { pond } from '../src/game/terrain.ts'
import { onPond } from '../src/game/ice.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
const { crew, room } = d
async function place(a, dx, dz, yaw, pitch) {
  const x = pond.x + dx,
    z = pond.z + dz
  room.pose(a.i, x, z, yaw)
  await until(() => dist(a.p, { x, z }) < 0.12)
  await sleep(200)
  await look(a, yaw, pitch)
}

try {
  const [red, blue] = await d.pair()
  await ready(crew)
  await Promise.all([place(red, -2.3, 6.65, 0.36, 14), place(blue, 0, 8, 0, 14)])
  for (const a of crew)
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
  await Promise.all(
    crew.map((a) => a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })),
  )
  await shots(crew, 'bank')
  await keys(blue, 'w')
  await until(() => blue.p.iceSteps > 1)
  await keys(blue)
  await agree(crew, (a) => a.s.players[blue.id].slip && !a.s.players[blue.id].vz)
  assert(onPond(blue.p.x, blue.p.z))
  await shots(crew, 'slide')
  await keys(blue, 'w')
  await agree(crew, (a) => !a.s.players[blue.id].slip)
  await until(() => blue.p.z < pond.z - 6.2 && !blue.p.slip)
  await keys(blue)
  await agree(crew, (a) => !onPond(a.s.players[blue.id].x, a.s.players[blue.id].z))
  for (const a of crew) {
    const events = await a.page.evaluate(async () => (await window.readAudio()).events)
    assert.equal(events.filter((e) => e.name === 'ice-creak').length, 1)
  }
  assert.deepEqual(d.errors, [])
  console.log('Both browsers heard one creak and saw the elf slip and cross Wisp Fen.')
} catch (error) {
  await d.debug().catch(() => {})
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
