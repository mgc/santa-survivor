// Two live clients. The guest handles the hitch and the reins while
// the host rides in the loaded sled and later releases the ropes.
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
  shot,
  sleep,
  until,
} from './driver.mjs'
import { atRest, newHorse } from '../src/game/horse.ts'
import { bearing } from '../src/game/geometry.ts'
import { offset } from '../src/game/cannon-body.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
const g = game.room
const both = (test, label) => agree(d.crew, test, 5000, label)
const sled = (a) => a.s.sleds[0]
const horse = (a) => a.s.horse.motion
const prompt = (a, hasText) =>
  a.page.locator('#prompt').filter({ hasText }).waitFor({ timeout: 4600 })

async function place(a, pos, facing) {
  const yaw = typeof facing === 'number' ? facing : bearing(pos, facing)
  g.pose(a.i, pos.x, pos.z, yaw)
  await until(() => dist(a.p, pos) < 0.25, 4000, 'place ' + a.i)
  await sleep(250)
  await look(a, yaw)
}

try {
  const [red, blue] = await d.pair()
  await ready(d.crew)
  for (const a of d.crew) {
    await a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
  }
  const start = { x: 0, z: 16, yaw: 0 }
  g.change((s) => {
    s.day = 3
    s.weather = 'sun'
    s.enemies = []
    const h = (s.horse = newHorse(s.now))
    h.tamedAt = s.now - 5000
    h.name = 'Max <3'
    h.parked = start
    h.motion = atRest(start, s.now)
    h.motion.until = s.now + 20000
    s.sleds.push({
      x: 0,
      z: 21.4,
      yaw: 0,
      id: ++s.serial,
      cargo: [{ id: ++s.serial, kind: 'bundle', items: ['wood', 'wood', 'wood', 'wood'] }],
      riders: [],
      pusher: '',
      vx: 0,
      vz: 0,
    })
  })
  await both((a) => a.s.horse && sled(a), 'ready to hitch')
  await Promise.all([
    place(red, { x: -3.7, z: 20.4 }, { x: 0, z: 17.8 }),
    place(blue, { x: 0, z: 22.85 }, 0),
  ])
  await key(blue, 'g')
  await both((a) => sled(a).pusher === blue.id, 'guest at the handles')
  await prompt(blue, 'Line up behind Max <3')
  await keys(blue, 'w')
  await until(() => dist(sled(blue), horse(blue)) < 4.14, 3000, 'push up to the horse')
  await keys(blue)
  await prompt(blue, 'Hitch sled to Max <3')
  await shot(blue, 'hitch')
  await key(blue, 'e')
  await both((a) => sled(a).hitched && !a.s.players[blue.id].pushing, 'guest hitched')
  await sleep(440)
  await shot(red, 'ropes')
  await shot(blue, 'loaded')
  await place(blue, { x: 1.48, z: 16 }, start)
  await prompt(blue, 'Ride Max <3')
  await key(blue, 'e')
  await both((a) => a.s.players[blue.id].horse === 'front', 'guest mounted')
  await place(red, offset(sled(red), -1.56, 0), sled(red))
  await prompt(red, 'Hitched sled')
  assert.doesNotMatch(await red.page.locator('#prompt').innerText(), /Push/)
  await key(red, 'v')
  await both((a) => sled(a).riders[0] === red.id, 'host in the sled')
  await look(blue, 0)
  await look(red, 0)
  await sleep(450)
  await shot(blue, 'driver')
  await shot(red, 'rider')
  const parked = { ...sled(red) }
  await keys(red, 'd')
  await sleep(320)
  await keys(red)
  assert(dist(sled(red), parked) < 0.04)
  await keys(blue, 'w')
  await until(() => horse(blue).z < 13.7, 4000, 'start pulling')
  await look(blue, 0.91)
  await until(() => horse(blue).x > 1.3, 4000, 'round a turn')
  await keys(blue)
  await Promise.all([shot(blue, 'turn'), shot(red, 'follow')])
  await both((a) => Math.hypot(sled(a).vx, sled(a).vz) < 0.04 && sled(a).z < 15, 'halt')
  await sleep(360)
  for (const a of d.crew) {
    assert(sled(a).hitched && sled(a).cargo[0].items.length === 4)
    assert(dist(sled(a), horse(a)) < 4.51)
    assert(dist(a.s.players[red.id], sled(a)) < 0.75)
  }
  assert(dist(sled(red), sled(blue)) < 0.1)
  await look(blue, horse(blue).yaw + 1.07, -64)
  await sleep(380)
  await shot(blue, 'team')
  console.log('✓ A guest hitched at the handles and towed the host and cargo through a turn.')
  await key(red, 'v')
  await both((a) => !sled(a).riders.length, 'passenger off')
  const m = horse(red)
  const connection = { x: (m.x + sled(red).x) / 2, z: (m.z + sled(red).z) / 2, yaw: m.yaw }
  await place(red, offset(connection, -1.55, 0), connection)
  await prompt(red, 'Unhitch sled')
  await sleep(480)
  await shot(red, 'unhitch')
  await key(red, 'e')
  await both((a) => !sled(a).hitched, 'ropes released')
  await sleep(320)
  await shot(red, 'free')
  await place(red, offset(sled(red), 0, -1.5), sled(red))
  await key(red, 'g')
  await both((a) => sled(a).pusher === red.id, 'handles freed')
  assert.deepEqual(d.errors, [])
  console.log('✓ The passenger could unhitch at the ropes and take the handles again.')
  await d.finishVideo()
} catch (error) {
  console.error(error, g.s.horse, g.s.sleds)
  await d.debug().catch(() => {})
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
