import { browserGame } from './browser-game.mjs'
import { driver, shot, ready, save, fit, gpu, sleep, assert, agree } from './driver.mjs'
const mode = process.argv[2] || 'full'
const fullCalendar = ['campaign', 'catchup', 'hard'].includes(mode)
const isolated = [
  'corners',
  'edges',
  'landmarks',
  'christmas',
  'framing',
  'skirmish',
  'field',
  'descent',
  'aim',
  'scenes',
  'siege',
  'regions',
  'trails',
  'advanced',
  'rescue',
  'preview',
  'cinema',
  'tableau',
  'empty',
].includes(mode)
// A pair at the Fen in both Christmas Eve runs, on opposite sides of the water.
const seed = mode === 'christmas' ? 20 : undefined
const game = await browserGame({ staged: isolated, seed })
// Red keeps the same page open throughout all three pair campaigns.
const survey = fullCalendar || mode === 'recovery' || mode === 'skirmish'
const d = await driver(game, { audio: mode === 'full' || mode === 'field', survey })
try {
  const report = { mode, seed, clock: isolated ? 'isolated fixture' : 'live', errors: d.errors }
  if (mode === 'panel') {
    await (await import('./perf.mjs')).panel(d, report)
  } else if (mode === 'look') {
    const a = await d.open(game.url, 0)
    await sleep(320)
    await shot(a, 'spawn')
  } else if (mode === 'relay') {
    await (await import('./relay.mjs')).relay(d, report)
  } else if (mode === 'party') {
    await (await import('./party.mjs')).party(d, report)
  } else if (mode === 'quartet' || mode === 'holiday') {
    await (await import('./quartet.mjs')).quartet(d, report)
  } else if (mode === 'crew' || mode === 'controls' || mode === 'context') {
    await (await import('./connections.mjs'))[mode](d, report)
  } else {
    const large = ['perf', 'siege', 'regions'].includes(mode)
    // Keep the second client at 1280 × 720 in both live comparisons.
    const size = process.env.GRAPHICS_HEIGHT === '2160' ? [3840, 2160] : [1440, 900]
    const [red, blue] = large ? await d.pair(...size) : await d.pair()
    report.view = await gpu(red)
    if (large) assert.deepEqual([report.view.width, report.view.height], size)
    console.log(report.view)
    if (mode === 'full' || mode === 'first') {
      report.lobby = await fit(red, ['#lobby > section', '#ready', '#room', '#invite'])
      await shot(red, 'lobby')
    }
    const room = isolated ? game.room : undefined
    const level = mode === 'hard' ? 'hard' : mode === 'wipeout' ? 'medium' : 'easy'
    if (level !== 'easy') {
      await blue.page.click('[data-difficulty="' + level + '"]')
      await agree(d.crew, (a) => a.s.difficulty === level)
      // These scenarios use the original five-day orders and timings.
      await blue.page.click('[data-days="5"]')
      await agree(d.crew, (a) => a.s.days === 5)
      await shot(red, level + '-lobby')
    }
    await ready(d.crew)
    report.difficulty = red.s.difficulty
    assert.equal(report.difficulty, level)
    if (mode === 'wipeout') {
      await (await import('./wipeout.mjs')).wipeout(d, report)
    } else if (mode === 'recovery') {
      await (await import('./campaign.mjs')).campaign(d, report)
    } else if (mode === 'full' || mode === 'first' || fullCalendar) {
      report.daily = await fit(red, ['#order', '#clock', '#room', '#belt', '#context'])
      if (fullCalendar) report.initial = { stock: red.s.stock, orders: red.s.orders }
      await (await import('./parcel.mjs')).start(d, report)
      if (fullCalendar) await (await import('./campaign.mjs')).campaign(d, report)
    } else if (mode === 'regions') {
      await (await import('./perf.mjs')).regions(d, report, room)
    } else if (large) {
      await (await import('./perf.mjs')).measure(d, report, room)
    } else if (mode === 'aim' || mode === 'descent') {
      await (await import('./field.mjs'))[mode](d, report, room)
    } else if (mode === 'skirmish' || mode === 'field' || mode === 'christmas') {
      await (await import('./' + mode + '.mjs'))[mode](d, report, room)
    } else if (isolated) {
      await (await import('./scenes.mjs'))[mode](d, report, room)
    } else throw Error('Unknown browser scenario ' + mode)
  }
  assert.deepEqual(d.errors, [])
  if (survey) {
    report.sound = await d.crew[0].page.evaluate(() => window.readScore())
    console.log('Web Audio starts', report.sound.counts)
  }
  report.network = d.network()
  await save(mode, report)
  await d.finishVideo()
  console.log('passed', mode)
} catch (error) {
  console.error(error)
  await d.debug()
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
