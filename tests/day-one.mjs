import { browserGame } from './browser-game.mjs'
// The fixture supplies the first two cars, spare toys and positions. The
// last required parcel and the later extra reach the tree through E.
import { stage } from '../src/game/orders.ts'
import { bench, tree } from '../src/game/yard.ts'

process.env.EVIDENCE_DIR ||= '.work/evidence/day-one'
const { agree, assert, deliver, driver, fit, key, phase, ready, save, shot, sleep, tune } =
  await import('./driver.mjs')

const headline = 'Great work, elves!'
const subtitle = 'Make extra gifts. Stock up for tomorrow.'
const report = { mode: 'day-one', clock: 'isolated fixture', checks: [] }
function note(message) {
  console.log('✓', message)
  report.checks.push(message)
}

// Record every showing, including any accidental replay too brief to
// notice between screenshots. The same element carries the dawn greeting.
async function prepareContext(context) {
  await context.addInitScript((title) => {
    addEventListener('DOMContentLoaded', () => {
      const banner = document.querySelector('#shift-ribbon')
      const play = document.querySelector('#play')
      const intervals = (window.quotaRibbons = [])
      let showing = false
      function observe() {
        const visible =
          !play.hidden && !banner.hidden && banner.querySelector('strong').textContent === title
        if (showing === visible) return
        showing = visible
        if (showing) intervals.push({ start: performance.now() })
        else intervals.at(-1).elapsed = Math.round(performance.now() - intervals.at(-1).start)
      }
      const changes = new MutationObserver(observe)
      const hidden = { attributes: true, attributeFilter: ['hidden'] }
      changes.observe(play, hidden)
      changes.observe(banner, { ...hidden, childList: true, characterData: true, subtree: true })
      observe()
    })
  }, headline)
}
const ribbons = (a) => a.page.evaluate(() => window.quotaRibbons.map((q) => q.elapsed))
const text = (a, selector, hasText) =>
  a.page.locator(selector).filter({ hasText }).waitFor({ state: 'visible', timeout: 15000 })
const hidden = (a, selector) =>
  a.page.locator(selector).waitFor({ state: 'hidden', timeout: 22_000 })
async function guide(a, enabled = true) {
  await text(a, '#context', enabled ? /J\s*Hide guide/ : /J\s*Guide/)
  if (enabled) await text(a, '#lesson', /\S/)
  else {
    await hidden(a, '#lesson')
    await hidden(a, '#guide')
  }
}
// The scroll ends and folds are inside the viewport too. Measure the
// actual text against the flat center of the ribbon, with a little padding.
async function ribbonFits(a) {
  const outside = await a.page.locator('#shift-ribbon').evaluate((ribbon) => {
    const box = ribbon.getBoundingClientRect()
    const inset = 0.15 * box.width
    return [...ribbon.children]
      .filter((el) => {
        const range = document.createRange()
        range.selectNodeContents(el)
        const [line, extra] = range.getClientRects()
        return (
          !line ||
          extra ||
          line.top < 0 ||
          line.bottom > innerHeight ||
          line.left < box.left + inset ||
          line.right > box.right - inset
        )
      })
      .map((el) => el.textContent)
  })
  assert.deepEqual(outside, [], 'Text must fit between the folds')
}
async function celebrate(a) {
  await text(a, '#shift-ribbon strong', headline)
  await text(a, '#shift-ribbon span', subtitle)
  await sleep(1190)
  await fit(a, ['#clock', '#order'])
  await ribbonFits(a)
  assert(await a.page.locator('#lesson').isHidden())
  await shot(a, 'great-work-' + a.p.name.toLowerCase())
  await hidden(a, '#shift-ribbon')
  await guide(a)
}

const game = await browserGame({ staged: true })
const d = await driver(game, { prepareContext })
try {
  const [red, blue] = await d.pair(1440, 900)
  const room = game.room
  const link = red.page.url()
  const crew = d.crew
  const shared = (test, why) => agree(crew, test, 16000, why)
  const all = (fn) => Promise.all(crew.map((a) => fn(a)))
  // A wider serif exposes lines that just fit the usual Linux fallback.
  await blue.page.addStyleTag({ content: '#shift-ribbon { font-family: "DejaVu Serif", serif }' })
  await ready(crew)
  await all((a) => text(a, '#shift-ribbon', '5 days until Christmas!'))
  await sleep(1000)
  await all(ribbonFits)
  assert.equal(room.s.difficulty, 'easy')
  assert.deepEqual(room.s.orders, [
    { kind: 'car', day: 1, qty: 11, done: 0 },
    { kind: 'train', day: 1, qty: 11, done: 0 },
    { kind: 'bird', day: 1, qty: 2, done: 0 },
  ])
  await all((a) => hidden(a, '#shift-ribbon'))
  function gift(s, kind) {
    s.made++
    return { kind, id: ++s.serial, wrap: 'basic' }
  }
  room.change((s) => {
    for (let i = 0; i < 2; i++) assert(stage(s, gift(s, 'car')))
  })
  await shared((a) => a.s.delivered === 2 && a.s.orders[0].done === 2, 'two cars')
  await all(guide)
  const green = await d.open(link, 2)
  await shared((a) => a.s.dayCrew === 2 && a.s.orders[0].qty === 11, 'same quota after arrival')
  await all(async (a) => {
    await guide(a)
    await text(a, '#count', '2 / 11')
    await hidden(a, '#note')
  })
  await shot(green, 'reminders')
  note('Two deliveries leave the guide on for both original elves and a third joining at 2 of 24.')

  // The twelfth train is extra and cannot replace the last car.
  room.change((s) => {
    for (const o of s.orders)
      while (o.done < o.qty - Number(o.kind === 'car')) assert(stage(s, gift(s, o.kind)))
    assert(stage(s, gift(s, 'train')))
  })
  await shared(
    (a) => a.s.delivered === 24 && a.s.orders[0].done === 10 && a.s.parked.at(-1).forDay === 0,
    'train credited as extra',
  )
  await all(async (a) => {
    await text(a, '#order', /Extra\s*1/)
    await guide(a)
    assert.deepEqual(await ribbons(a), [])
  })
  note('An extra train does not complete the car order or trigger congratulations.')

  room.pose(0, tree.x - 1.42, tree.z + 2.47, red.p.yaw)
  async function treeDelivery(preview, forDay) {
    room.change((s, [p]) => (p.hand = gift(s, 'car')))
    const id = room.crew[0].hand.id
    await text(red, '#prompt', preview)
    if (forDay) {
      await hidden(red, '#note')
      await sleep(450)
      await shot(red, 'last-car')
    }
    await deliver(red)
    assert.equal(red.press.key, 'e')
    await shared(
      (a) => a.s.parked.at(-1)?.id === id && a.s.parked.at(-1).forDay === forDay,
      'same parcel and credit in each room snapshot',
    )
    return id
  }
  await key(blue, 'm')
  await text(blue, '#modal', 'Today')
  report.lastCar = await treeDelivery('Today · 11 / 11', 1)
  await shared(
    (a) => a.s.orders.every((o) => o.done === o.qty) && a.s.delivered === 25,
    'fulfilled order',
  )
  await Promise.all([celebrate(red), celebrate(green)])
  assert(await blue.page.isVisible('#modal'))
  assert.deepEqual(await ribbons(blue), [])
  await shot(red, 'after-ribbon')
  await key(blue, 'x')
  await celebrate(blue)
  note(
    'The final E delivery celebrates on all three screens. Blue gets the full ribbon after closing the map.',
  )

  const gold = await d.open(link, 3)
  await shared((a) => a.s.orders[0].done === 11 && a.s.dayCrew === 2, 'late invite after quota')
  await all(guide)
  assert.deepEqual(await ribbons(gold), [])
  await hidden(gold, '#note')
  await shot(gold, 'after-quota')
  note(
    'After quota, the guide remains on. A fourth arrival gets guidance without replaying the ribbon.',
  )

  report.extraCar = await treeDelivery('Extra +1', 0)
  await shared((a) => a.s.delivered === 26 && a.s.orders[0].done === 11, 'extra car')
  await all(guide)
  await key(red, 'j')
  await guide(red, false)
  await guide(green)
  await key(red, 'j')
  await guide(red)
  await hidden(red, '#note')
  await shot(red, 'guide-restored')
  report.ribbonMs = Object.fromEntries(await all(async (a) => [a.p.name, await ribbons(a)]))
  for (const a of crew) {
    const times = report.ribbonMs[a.p.name]
    assert.equal(times.length, a === gold ? 0 : 1)
    if (times.length) assert(times[0] >= 5000, a.p.name + ' saw a shortened celebration')
  }
  note('A later extra never repeats the banner. J hides and restores only the local guide.')

  // While there is time for a whole cycle the mill is a useful stop.
  // As the bell approaches, keep the guides and change the destination.
  room.change((s) => (s.stock.wood = 2))
  room.advance(room.s.deadline - room.s.now - tune.duskStart + 1000)
  await shared((a) => a.s.dusk && a.s.stock.wood === 2, 'wood for another car at dusk')
  await all((a) => text(a, '#lesson', 'Queue an extra car'))
  room.advance(room.s.deadline - room.s.now - 13000)
  await all(async (a) => {
    await guide(a)
    await text(a, '#lesson', 'for tomorrow')
  })
  await shot(green, 'dusk-guide')
  note(
    'At dusk all four guides suggest an extra car. With seconds left they suggest storing supplies.',
  )
  room.advance(room.s.deadline - room.s.now + 50)
  await phase(crew, 'tally', 15000)
  assert.equal(red.s.tally.today, 24)
  assert.equal(red.s.tally.extra, 2)
  room.advance(tune.tally + 50)
  await phase(crew, 'snowflake', 15000)
  await all((a) => a.page.click('[data-ready]', { timeout: 16000 }))
  await phase(crew, 'working', 15000)
  await all(async (a) => {
    assert.equal(a.s.day, 2)
    await text(a, '#clock', 'Dec 21')
    await text(a, '#guide', 'Workbench')
    await text(a, '#lesson', '2 sticks and 1 stone')
    await text(a, '#shift-ribbon', '4 days until Christmas!')
    await ribbonFits(a)
  })
  await shot(red, 'day-two')
  // Arriving at the bench retires only this player's marker. Walking
  // back out of range must not restart it.
  room.pose(0, bench.x, bench.z + 2, bench)
  await text(red, '#prompt', 'Workbench')
  await guide(red, false)
  room.pose(0, 0, 6)
  await hidden(red, '#prompt')
  await guide(red, false)
  await text(blue, '#guide', 'Workbench')
  await key(blue, 'j')
  await guide(blue, false)
  await key(red, 'j')
  await guide(red)
  await text(green, '#guide', 'Workbench')
  note('Day two marks the Workbench once per elf. Arriving or pressing J clears it locally.')
  assert.deepEqual(d.errors, [])
  await save('day-one', { ...report, network: d.network(), errors: d.errors })
  console.log('passed day-one')
} catch (error) {
  console.error(error)
  await d.debug().catch(() => {})
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
