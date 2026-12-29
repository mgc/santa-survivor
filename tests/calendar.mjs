// Two actual clients, scripted parcels and a controlled clock. Check both
// ends of the calendar without making a browser test wait an hour.
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, fit, phase, shot, until } from './driver.mjs'
import { stage } from '../src/game/orders.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
const t = game.room
const everyone = (test) => agree(d.crew, test, 12000, String(test))
const see = (selector, text) =>
  Promise.all(
    d.crew.map(({ page }) =>
      page
        .locator(selector)
        .filter({ hasText: text })
        .waitFor({ state: 'visible', timeout: 15000 }),
    ),
  )
const selected = async (days, difficulty) => {
  await everyone((a) => a.s.days === days && a.s.difficulty === difficulty)
  await see('[data-days="' + days + '"][aria-pressed=true]', 'min')
  await see('.wordmark small', days === 5 ? '20 – 24' : '13 – 24')
  await see('#santa-letter', days === 5 ? 'five shifts' : 'twelve shifts')
}
try {
  const [red, blue] = await d.pair()
  await selected(5, 'easy')
  await red.page.click('[data-days="12"]')
  await selected(12, 'easy')
  await blue.page.click('[data-difficulty=medium]')
  await selected(12, 'medium')
  await blue.page.click('[data-days="5"]')
  await selected(5, 'medium')
  await red.page.click('#ready')
  await everyone((a) => a.s.players[red.id].ready)
  await blue.page.click('[data-difficulty=hard]')
  await selected(12, 'hard')
  await blue.page.click('[data-days="5"]')
  await selected(5, 'hard')
  await everyone((a) => a.s.players[red.id].ready)
  await blue.page.click('[data-days="12"]')
  await selected(12, 'hard')
  await shot(red, 'calendar-lobby')
  await blue.page.click('#ready')
  await phase(d.crew, 'working')
  await see('#shift-ribbon', '12 days until Christmas!')
  await red.page.keyboard.press('h')
  await red.page
    .locator('#modal')
    .filter({ hasText: 'Shifts last 4 minutes. With 00:30 left' })
    .waitFor()
  await red.page.keyboard.press('h')
  for (let day = 1; day <= 12; day++) {
    await everyone(
      (a) =>
        a.s.phase === 'working' &&
        a.s.day === day &&
        a.s.days === 12 &&
        a.s.deadline - a.s.started === 240000,
    )
    await see('#clock', 'Dec ' + (12 + day))
    if (day === 6 || day === 12)
      await see('#shift-ribbon', day === 6 ? '7 days until Christmas!' : 'CHRISTMAS EVE')
    if (day === 6) await shot(red, 'sixth-dawn')
    if (day === 10) await see('#shift-ribbon', 'Save sticks. Four make one wood at the Workbench.')
    if (day === 1 || day === 12) {
      t.advance(t.s.deadline - t.s.now - 36_000)
      await everyone((a) => a.s.deadline - a.s.now < 37_000 && !a.s.dusk)
      t.advance(t.s.deadline - t.s.now - 29_900)
      await see('#clock', 'Dusk')
      await everyone((a) => a.s.dusk && a.s.enemies.length > 0)
    }
    t.change((s) => {
      for (const o of s.orders)
        while (o.done < o.qty) assert(stage(s, { id: ++s.serial, kind: o.kind, wrap: 'basic' }))
    })
    t.advance(t.s.deadline - t.s.now)
    t.advance(3500)
    await see('#tally-heading', 'Day ' + day + ' complete')
    await see('#next-night', day === 12 ? 'Vacation' : 'Dream Upgrades')
    if (day === 11) await see('#tally', '1 day until Christmas Eve')
    if (day === 12) {
      await see('#tally', 'Every order filled!')
      await shot(red, 'eve')
    }
    t.advance(t.s.deadline - t.s.now)
    if (day === 12) break
    await see('#planning', day === 11 ? 'Christmas Eve' : 'Tomorrow’s order')
    const preview = await red.page.innerText('#tomorrow')
    assert(!/NaN|undefined/.test(preview))
    await Promise.all(d.crew.map((a) => a.page.click('[data-ready]')))
  }
  await phase(d.crew, 'vacation')
  t.advance(5000)
  await see('#closing-score', 'Day twelve')
  await Promise.all(d.crew.map((a) => a.page.click('#again')))
  await phase(d.crew, 'waiting')
  await selected(5, 'easy')
  console.log(
    'Twelve shifts, eleven upgrade votes, dusk, Vacation and replay agreed on both clients.',
  )
  for (let i = 0; i < 8; i++) await t.join()
  await until(() => t.crew.length === 10)
  await see('#status', '0 of 10')
  await fit(red, ['#lobby .panel', '#roster', '#campaign', '#difficulty', '#ready'])
  assert(
    await red.page.locator('#lobby .panel').evaluate((el) => el.scrollHeight <= el.clientHeight),
    'Full lobby should fit at 720p',
  )
  await shot(red, 'ten-seats')
  assert.deepEqual(d.errors, [])
} finally {
  await d.browser.close()
  await game.close()
}
