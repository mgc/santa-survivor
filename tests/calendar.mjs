// Two actual clients, scripted parcels and a controlled clock. Check both
// ends of the calendar without making a browser test wait an hour.
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, fit, phase, shot, until } from './driver.mjs'
import { stage } from '../src/game/orders.ts'
import { orderGoal } from '../src/game/planner.ts'
import { bench } from '../src/game/yard.ts'

const game = await browserGame({ staged: true, seed: 628 })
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
    if (day === 5) await see('#shift-ribbon', 'Robots required tomorrow')
    if (day === 8) await see('#shift-ribbon', 'Consoles required tomorrow')
    if (day >= 6) await see('#order', 'Robots')
    if (day >= 9) await see('#order', 'Consoles')
    if (day === 6 || day === 12)
      await see('#shift-ribbon', day === 6 ? '7 days until Christmas!' : 'CHRISTMAS EVE')
    if (day === 6) await shot(red, 'sixth-dawn')
    if (day === 1 || day === 6 || day === 9) {
      await Promise.all(d.crew.map((a) => a.page.keyboard.press('m')))
      await see('.order-book', 'At least 1 robot daily from day 6.')
      await see('.order-book', 'At least 1 console daily from day 9.')
      if (day > 1)
        await see('.order-book', day === 6 ? 'Unlock Mechanical toys' : 'Unlock Electronic toys')
      await Promise.all(d.crew.map((a) => a.page.keyboard.press('x')))
    }
    if (day === 10) await see('#shift-ribbon', 'Save sticks. Four make one wood at the Workbench.')
    if (day === 12) {
      // The Workbench starts the raid. Red is exposed in the yard
      // while Blue safely browses the crafting menu under the roof.
      await everyone((a) => a.s.benchRaid === 'pending' && !a.s.crows.length)
      t.pose(red.i, bench.x - 1, bench.z + 10, bench)
      t.pose(blue.i, bench.x, bench.z + 1.65, bench)
      await everyone((a) => a.s.benchRaid === 'spent' && a.s.crows.length === 3)
      await blue.page.locator('#prompt').filter({ hasText: 'Workbench' }).waitFor()
      await blue.page.keyboard.press('Tab')
      await blue.page.locator('#modal [data-tune]').waitFor()
      await everyone((a) => a.s.players[red.id].hp === 76 && a.s.players[blue.id].hp === 100)
      await shot(red, 'workbench-crows')
      await everyone((a) => a.s.players[red.id].hp === 52 && a.s.players[blue.id].hp === 100)
      assert.doesNotMatch(await blue.page.innerText('#menu-health'), /crow/i)
      await blue.page.keyboard.press('x')
      t.pose(red.i, -26, 0, bench)
      await everyone((a) => a.s.crows.every((c) => c.mode === 'circle'))
      t.pose(blue.i, bench.x, bench.z + 13, bench)
      await everyone((a) => a.s.players[blue.id].hp === 76)
      t.pose(blue.i, -26, 2, bench)
      await everyone((a) => !a.s.crows.length && a.s.benchRaid === 'spent')
      assert.equal(red.p.hp, 52)
    }
    if (day === 8) {
      t.advance(t.s.deadline - t.s.now - 57_000)
      await see('#order', 'Save wisps for tomorrow')
      await see('#order', /(?:Head to|→) Wisp Fen/)
    }
    if (day === 1 || day === 12) {
      t.advance(t.s.deadline - t.s.now - 36_000)
      await everyone((a) => a.s.deadline - a.s.now < 37_000 && !a.s.dusk)
      t.advance(t.s.deadline - t.s.now - 29_900)
      await see('#clock', 'Dusk')
      await everyone((a) => a.s.dusk && a.s.enemies.length > 0)
      const raid = day === 1
      await everyone((a) => a.s.gateWolves === Number(raid))
      await see('#warning', raid ? 'Wolf at the east gate!' : 'Wisps are out!')
    }
    t.change((s) => {
      for (const o of s.orders) {
        if ((day === 6 && o.kind === 'robot') || (day === 9 && o.kind === 'console')) continue
        while (o.done < o.qty) {
          s.made++
          assert(stage(s, { id: ++s.serial, kind: o.kind, wrap: 'basic' }))
        }
      }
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
    if (day === 5 || day === 8) {
      await see('#planning', 'At least 1 robot daily from day 6.')
      await see('#planning', 'At least 1 console daily from day 9.')
      await see('#plan h2', day === 5 ? 'Pickaxe' : 'Electronic toys')
    }
    if (day === 6 || day === 9) {
      await see('#planning', 'Plus 1 unfinished toy')
      await shot(red, 'late-upgrade-' + day)
      for (const id of day === 6 ? ['pickaxe', 'mechanical'] : ['electronic']) {
        await red.page.click('[data-node="' + id + '"]')
        await red.page.click('[data-buy="' + id + '"]')
        await everyone((a) => a.s.chosen[id])
      }
    }
    const target = (change) => orderGoal(day + 1, 2, day >= 6, day >= 9, 'hard', 12, undefined, change)
    const range = day < 3 ? String(target(0)) : target(-1) + '–' + target(1)
    await see('#tomorrow strong', range)
    const preview = await red.page.innerText('#tomorrow')
    assert(!/NaN|undefined/.test(preview))
    assert.match(preview, day < 3 ? /Up to/ : /Target/)
    assert.equal(await red.page.innerText('#tomorrow strong'), range)
    assert.equal(await blue.page.innerText('#tomorrow strong'), range)
    if (day === 11) {
      // Both advanced designs are owned. The crew can still invest in
      // the mill or prepare to fight, and either player can reconsider.
      const mill = '#planning [data-select="swiftMill"]'
      await see(mill, 'Swift mill')
      await see('#planning [data-select="cane"]', 'candy cane')
      assert.doesNotMatch(await red.page.innerText(mill), /−/)
      const bank = red.s.bank
      await red.page.click(mill)
      await red.page.click('[data-buy="swiftMill"]')
      await everyone((a) => a.s.chosen.swiftMill)
      await see('#planning [data-select="bag"]', 'Gift bag')
      assert.equal(await blue.page.innerText('#tomorrow'), preview)
      await blue.page.click('[data-node="swiftMill"]')
      await blue.page.click('[data-undo="swiftMill"]')
      await everyone((a) => !a.s.chosen.swiftMill && a.s.bank === bank)
      await see(mill, 'Swift mill')
    }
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
