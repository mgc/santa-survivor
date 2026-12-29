// Craft on the guest, then use both clients' real keys from the
// Workbench all the way through the north gate to an oak.
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  go,
  key,
  keys,
  look,
  ready,
  shot,
  shots,
  sleep,
  until,
} from './driver.mjs'
import { sawSlots, station } from '../src/game/cannon-body.ts'
import { sawWindow, sawWork } from '../src/game/saw.ts'
import { bench } from '../src/game/yard.ts'

const game = await browserGame()
const d = await driver(game, {
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const crew = d.crew
const together = (fn) => Promise.all(crew.map(fn))
const saw = (a) => Object.values(a.s.saws)[0]
const both = (fn, why) => agree(crew, (a) => fn(saw(a), a), 5000, why)

async function approach(a, at, yaw) {
  await go(a, at.x, at.z)
  await look(a, yaw)
}

async function walk(input, done, timeout = 5000) {
  try {
    await together((a) => keys(a, input))
    await until(() => done(saw(crew[0]).motion), timeout, 'carry ' + input)
  } finally {
    await together((a) => keys(a))
  }
  await sleep(855)
}

try {
  const [red, blue] = await d.pair(1280, 720)
  await ready(crew)
  await agree(crew, (a) => a.s.owned.includes('saw') && dist(a.p, bench) < 2, 4000, 'preview')
  await together(async (a) => {
    await a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
    a.dragStep = 32
  })
  await key(blue, 'Tab')
  const craft = blue.page.locator('[data-craft="saw"]')
  await craft.waitFor({ timeout: 3500 })
  await shot(blue, 'recipe')
  if (process.env.CAPTURE_MOTION) await sleep(1200)
  await craft.click()
  await both((c, a) => c && !a.p.hand && !a.s.stock.wood && !a.s.stock.stone, 'shared saw')
  if (await craft.isVisible()) await key(blue, 'Tab')
  await sleep(460)
  await shot(blue, 'crafted')
  await together((a) => approach(a, station(saw(a).motion, sawSlots[a.i]), a.i ? Math.PI : 0))
  await sleep(650)
  await shots(crew, 'handles')
  await key(red, 'e')
  await both((c) => Object.keys(c.grips).length === 1, 'waiting for partner')
  await both((c) => c.landing?.cause === 'light', 'missed lift')
  await together((a) => key(a, 'e'))
  await both((c) => c.liftedAt !== null && Object.keys(c.grips).length === 2, 'joint lift')
  await sleep(1050)
  await shots(crew, 'lift')
  const prompts = () => together((a) => a.page.locator('#prompt').innerText())
  for (const line of await prompts()) assert.doesNotMatch(line, /Move left and right together/)
  await walk('w', (m) => m.x < -5.68)
  await walk('d', (m) => m.z < -22.8, 10000)
  await shots(crew, 'gate')
  await walk('sd', (m) => m.x > -3.53)
  await walk('d', () => sawWork(red.s, saw(red))?.site === 'wood0')
  await both((c, a) => sawWork(a.s, c)?.site === 'wood0', 'blade lined up on oak')
  // Both cameras can look around independently without steering the tool.
  await look(blue, 0.62, 55)
  await sleep(600)
  await shots(crew, 'tree')
  await together((a) => a.page.locator('#prompt').filter({ hasText: 'Notch tree' }).waitFor())
  // Neither the old attack controls nor one partner's timing can prime a cut.
  await Promise.all([red.page.mouse.click(640, 360), key(blue, 'c')])
  await sleep(400)
  assert(crew.every((a) => !saw(a).waiting && !saw(a).stroke))
  const readyToCut = await prompts()
  for (const line of readyToCut)
    assert.equal(line, 'Notch tree · 0/2\nMove left and right together\nX Set down')
  await key(blue, 'a')
  await both((c) => c.waiting?.by === blue.p.id, 'guest stroke')
  await both((c, a) => a.s.players[blue.id].activity?.kind === 'saw', 'both see the guest tug')
  assert.deepEqual(await prompts(), readyToCut)
  await sleep(sawWindow + 60)
  assert.deepEqual(await prompts(), readyToCut)
  await shot(red, 'miss')
  assert(!red.s.timber.wood0)
  await together((a) => key(a, 'd'))
  await both(
    (c, a) =>
      c.stroke?.direction === 'sawRight' && c.stroke.count === 1 && a.s.patches.wood0 === 15,
    'notch',
  )
  await shots(crew, 'notch')
  await sleep(760)
  await together((a) => a.page.locator('#prompt').filter({ hasText: 'Fell tree' }).waitFor())
  await together((a) => key(a, 'a'))
  await both(
    (c, a) => c.stroke?.direction === 'sawLeft' && c.stroke.count === 2 && a.s.timber.wood0?.fall,
    'fell',
  )
  await sleep(1220)
  await shots(crew, 'fall')
  await both((c, a) => a.s.timber.wood0?.fall?.settled, 'settled log')
  await key(blue, 'x')
  await both((c) => c.liftedAt === null && !Object.keys(c.grips).length, 'set down')
  await shots(crew, 'down')
  if (process.env.CAPTURE_MOTION) await sleep(1200)
  await d.finishVideo()
  assert.deepEqual(d.errors, [])
  console.log('passed saw · guest craft, missed lift, carry, missed tap, notch, fell, lower')
} catch (error) {
  console.error(
    error,
    crew.map((a) => a.s && saw(a)),
  )
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
