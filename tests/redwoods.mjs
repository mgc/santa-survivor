// The grove preview only supplies the starting positions and a crafted
// saw. Both real workers must agree on every cut, including the last one.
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
  shot,
  shots,
  sleep,
  target,
  until,
} from './driver.mjs'
import { toolSite } from '../src/game/interaction.ts'
import { sawDelay, sawWindow, sawWork } from '../src/game/saw.ts'
import { timberTarget } from '../src/game/timber.ts'
import { isMapSeed } from '../src/game/map-seed.ts'
import { redwoods, selectValley } from '../src/game/yard.ts'

const seed = process.env.VALLEY_SEED === undefined ? undefined : Number(process.env.VALLEY_SEED)
assert(seed === undefined || isMapSeed(seed))
const game = await browserGame()
if (seed !== undefined) {
  selectValley(seed)
  game.url += '?new&seed=' + seed
}
const d = await driver(game, {
  prepareContext: (ctx) => ctx.addInitScript(() => localStorage.setItem('no-music', 'yes')),
})
const { crew } = d
const together = (fn) => Promise.all(crew.map(fn))
const tree = redwoods[0]
const saw = (a) => Object.values(a.s.saws)[0]
const trunk = (a) => a.s.timber[tree.id]
const both = (fn, why) => agree(crew, fn, 5000, why)

async function carry(input, arrived) {
  const [host] = crew
  try {
    await together((a) => keys(a, input))
    await until(() => arrived(saw(host).motion), 5000, 'carry ' + input)
  } finally {
    await together((a) => keys(a))
  }
  await sleep(720)
}

try {
  const [red, blue] = await d.pair(1440, 810)
  await ready(crew)
  for (const a of crew) assert.equal(a.s.mapSeed, seed)
  await both((a) => saw(a) && dist(a.p, tree) < 6, 'grove preview')
  await together(async (a) => {
    a.dragStep = 32
    await a.page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
    if ((await a.page.isVisible('#guide')) || (await a.page.isVisible('#lesson'))) await key(a, 'j')
  })
  await shot(red, 'handles')
  await together((a) => key(a, 'e'))
  await both((a) => saw(a).liftedAt !== null, 'lift together')
  await sleep(950)
  await carry('w', () => sawWork(red.s, saw(red))?.site === tree.id)
  await both((a) => sawWork(a.s, saw(a))?.site === tree.id, 'line up on redwood')
  await look(blue, 0.24, 32)
  await sleep(800)
  await shots(crew, 'ready')
  await together((a) =>
    a.page.locator('#prompt').filter({ hasText: '0/10' }).waitFor({ timeout: 2000 }),
  )
  const prompts = () => together((a) => a.page.locator('#prompt').innerText())
  const initial = await prompts()
  const label = seed === undefined ? 'Fen redwood' : 'Redwood'
  for (const line of initial)
    assert.equal(line, label + ' · 0/10\nMove left and right together\nX Set down')
  await key(blue, 'a')
  await both((a) => saw(a).waiting?.by === blue.id, 'lone press')
  assert.deepEqual(await prompts(), initial)
  await sleep(sawWindow + 60)
  assert.deepEqual(await prompts(), initial)
  await key(red, 'a')
  await both((a) => saw(a).waiting?.by === red.id, 'late partner')
  await sleep(600)
  assert(crew.every((a) => !trunk(a)))
  await shot(red, 'miss')
  const heading = red.p.yaw
  for (let n = 1; n <= 10; n++) {
    const left = n % 2 === 1
    if (n === 1) {
      await key(red, 'a')
      await sleep(180)
      await key(blue, 'a')
    } else await together((a) => key(a, left ? 'a' : 'd'))
    await both(
      (a) =>
        trunk(a)?.strokes === n && saw(a).stroke?.direction === (left ? 'sawLeft' : 'sawRight'),
      'matched stroke ' + n,
    )
    if (n === 10) break
    await both((a) => !trunk(a).fall && a.s.patches[tree.id] === 64, 'uncut wood')
    await both(
      (a) => Math.abs(saw(a).motion.z - tree.z - tree.radius * (1 - n / 5)) < 0.01,
      'depth ' + n,
    )
    await sleep(sawDelay + 120)
    assert(Math.abs(red.p.yaw - heading) < 0.01, 'side tap kept both elves in view')
    if (n === 1) {
      const afterCut = await prompts()
      await together((a) => key(a, 'a'))
      await sleep(350)
      await Promise.all([key(red, 'a'), key(blue, 'd')])
      await sleep(350)
      assert(crew.every((a) => trunk(a).strokes === 1))
      assert.deepEqual(await prompts(), afterCut)
    }
    if ([1, 2, 5, 6, 9].includes(n)) await shots(crew, 'stroke-' + n)
  }
  await both((a) => trunk(a).fall && a.s.patches[tree.id] === 60, 'trunk breaks')
  await sleep(2000)
  await shots(crew, 'fall')
  await both((a) => trunk(a).fall.settled, 'settled')
  await both((a) => a.s.dropped.filter((p) => p.source === tree.id).length === 4, 'four blocks')
  assert(crew.every((a) => a.p.hp > 0))
  await look(blue, 0, -32)
  await carry('d', (m) => m.x > tree.x + 2.42)
  await carry('s', (m) => m.z > trunk(red).fall.rest.z - 0.35)
  await carry('a', () => sawWork(red.s, saw(red))?.kind === 'log')
  await both((a) => sawWork(a.s, saw(a))?.kind === 'log', 'clear of the stump')
  await look(blue, -1.15, 28)
  await sleep(600)
  await shot(blue, 'log')
  for (const line of await prompts()) assert.match(line, /Move left and right together/)
  await together((a) => key(a, 'a'))
  await both(
    (a) =>
      a.s.patches[tree.id] === 56 && a.s.dropped.filter((p) => p.source === tree.id).length === 8,
    'four more blocks',
  )
  await sleep(850)
  await shot(blue, 'harvest')
  await key(blue, 'x')
  await both((a) => saw(a).liftedAt === null && !Object.keys(saw(a).grips).length, 'set down')
  await sleep(650)
  await shot(blue, 'down')
  // The guest can finish the same log alone. Aim at the wood itself,
  // even while the tool and the loose blocks are competing for E.
  await face(blue, timberTarget(blue.s, tree, blue.p))
  await key(blue, '1')
  await both((a) => a.s.players[blue.id].hand?.kind === 'axe', 'guest drew axe')
  await until(() => toolSite(blue.p, target(blue.p, blue.s)) === tree.id, 2500, 'axe on log')
  await shot(blue, 'axe')
  await key(blue, 'c')
  await both(
    (a) =>
      a.s.patches[tree.id] === 52 && a.s.dropped.filter((p) => p.source === tree.id).length === 12,
    'four blocks with the axe',
  )
  await sleep(680)
  await shot(blue, 'chopped')
  await d.finishVideo()
  assert.deepEqual(d.errors, [])
  console.log('passed · carried, missed, cut ten times, felled, harvested with saw and guest axe')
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
