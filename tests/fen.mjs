// Two independent workers walk into the pond from the wisp bank.
// Only the starting positions are staged. The crossing uses real keys.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  face,
  key,
  keys,
  look,
  ready,
  save,
  shots,
  sleep,
  until,
} from './driver.mjs'
import { pond } from '../src/game/terrain.ts'
import { freezing, onPond } from '../src/game/ice.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, {
  audio: true,
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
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
  const pair = await d.pair()
  const [helper, victim] = process.env.FEN_HOST ? [...pair].reverse() : pair
  await ready(crew)
  await Promise.all([place(helper, -2.9, 6.42, 0.48, 57), place(victim, 0, 8, 0, 64)])
  for (const a of crew)
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
  await Promise.all(
    crew.map((a) => a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })),
  )
  await shots(crew, 'bank')
  await sleep(640)
  await keys(victim, 'w')
  await until(() => victim.p.iceSteps > 1)
  await keys(victim)
  await agree(
    crew,
    (a) => freezing(a.s, victim.id) && !a.s.players[victim.id].hp,
    5000,
    'first slip opens a hole',
  )
  const hole = victim.s.iceHoles.fen
  assert(onPond(hole.x, hole.z))
  await sleep(330)
  await shots(crew, 'break')
  await keys(victim, 'w')
  await key(victim, 'Space')
  await sleep(900)
  await keys(victim)
  await shots(crew, 'freezing')
  assert.match(await victim.page.locator('#warning').innerText(), /Freezing/)
  const audio = []
  for (const a of crew) {
    const p = a.s.players[victim.id]
    assert(dist(p, hole) < 0.01 && !p.hp && !p.slip && !p.vz)
    const events = await a.page.evaluate(async () => (await window.readAudio()).events)
    for (const name of ['ice-creak', 'ice-break'])
      assert.equal(events.filter((e) => e.name === name).length, 1, a.p.name + ' ' + name)
    const creak = events.find((e) => e.name === 'ice-creak').at
    const splash = events.find((e) => e.name === 'ice-break').at
    assert(creak < splash, 'the creak warns of weak ice before it gives way')
    audio.push({ name: a.p.name, creak, splash })
    assert.equal(events.filter((e) => e.name === 'wallop').length, 0)
  }
  await face(helper, victim.p, 52)
  await keys(helper, 'w')
  await until(() => dist(helper.p, hole) < 1.96, 3000, 'within reach')
  await keys(helper, 'e')
  await until(() => helper.p.revive?.id === victim.id, 1500, 'start rescue')
  await sleep(160)
  await keys(helper)
  await sleep(800)
  assert(!victim.p.hp && !helper.p.revive && helper.p.hp)
  const prompt = helper.page.locator('#prompt')
  assert.match(await prompt.innerText(), new RegExp('Pull ' + victim.p.name + ' out'))
  await shots(crew, 'rim')
  await keys(helper, 'e')
  await victim.page
    .locator('#warning')
    .filter({ hasText: helper.p.name + ' is pulling you out' })
    .waitFor({ timeout: 1500 })
  await sleep(215)
  await shots(crew, 'pull')
  await agree(
    crew,
    (a) => a.s.players[victim.id].hp === 50 && !a.s.iceHoles.fen.victim,
    3800,
    'pulled out',
  )
  await keys(helper)
  await face(victim, hole, 70)
  await sleep(1600)
  await shots(crew, 'rescued')
  for (const a of crew) {
    assert(dist(a.s.players[victim.id], victim.p.iceExit) < 0.1)
    assert.equal(a.s.iceHoles.fen.openedAt, hole.at)
  }
  // The rescuer can step straight into the same hole, with the first
  // victim now in a position to pull them out.
  await face(helper, hole)
  await keys(helper, 'w')
  await agree(crew, (a) => freezing(a.s, helper.id), 3000, 'rescuer fell in')
  await keys(helper)
  await sleep(295)
  await shots(crew, 'splash')
  for (const a of crew) {
    const repeat = a.s.iceHoles.fen
    assert(repeat.at > hole.at && repeat.openedAt === hole.at && !dist(repeat, hole))
    assert(!a.s.players[helper.id].hp && a.s.players[victim.id].hp === 50)
  }
  await sleep(980)
  await keys(victim, 'e')
  await until(() => victim.p.revive?.id === helper.id, 1500, 'second rescue')
  await sleep(260)
  await shots(crew, 'return')
  await agree(
    crew,
    (a) => a.s.players[helper.id].hp === 50 && !a.s.iceHoles.fen.victim,
    3200,
    'rescuer freed',
  )
  await keys(victim)
  await sleep(1250)
  await shots(crew, 'open')
  await look(victim, 0, -70)
  await keys(victim, 'w')
  await agree(crew, (a) => a.s.players[victim.id].slip, 5600, 'later falls stay on ice')
  await sleep(320)
  await shots(crew, 'slide')
  await until(() => victim.p.z < pond.z - 6.1 && !victim.p.slip)
  await keys(victim)
  await agree(crew, (a) => !onPond(a.s.players[victim.id].x, a.s.players[victim.id].z))
  for (const a of crew) {
    const events = await a.page.evaluate(async () => (await window.readAudio()).events)
    const splashes = events.filter((e) => e.name === 'ice-break')
    assert.equal(splashes.length, 2)
    assert(splashes[0].offset === 0 && splashes[1].offset > 0)
    assert(events.some((e) => e.name === 'wallop'))
  }
  assert.deepEqual(d.errors, [])
  await save('fen', { helper: helper.p.name, victim: victim.p.name, audio, errors: d.errors })
  await d.finishVideo()
  console.log(
    helper.p.name +
      ' rescued ' +
      victim.p.name +
      ' and fell in the same hole. Both browsers saw the second rescue and crossing.',
  )
} catch (error) {
  await d.debug().catch(() => {})
  throw error
} finally {
  await d.browser.close()
  await game.close()
}
