import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  fit,
  key,
  phase,
  ready,
  shot,
  station,
  until,
} from './driver.mjs'
import { bench } from '../src/game/yard.ts'
import { treeCost } from '../src/game/designs.ts'
import { rulesFor, draftFor } from '../src/game/tuning.ts'

const game = await browserGame({ staged: true })
const d = await driver(game)
const t = game.room
const both = (f, why) => agree(d.crew, f, 12000, why)
const active = (p, selector) => p.locator('#tuner ' + selector)
const fill = async (page, key, value) => {
  const input = active(page, '#t-' + key)
  await input.fill(String(value))
  await input.press('Enter')
}
const count = (p, n) =>
  active(p, '[data-review]')
    .filter({ hasText: n ? n + ' unsaved' : 'All changes saved' })
    .waitFor()
const check = async (a, name) => {
  // On narrow displays the results take over the editing area.
  const narrow = a.page.viewportSize().width <= 740
  const sheet = await active(a.page, '.t-sheet').isVisible()
  const targets = ['#tuner', '#tuner [data-publish]']
  if (narrow && sheet) targets.push('#tuner [data-charts]')
  else targets.push('#tuner .t-controls')
  if (!narrow) targets.push('#tuner .t-board')
  await fit(a, targets)
  const layout = await a.page.locator('#tuner').evaluate((dialog) => {
    const info = {}
    for (const selector of [
      '.t-board',
      '.t-controls',
      '.t-tools',
      '.t-foot',
      '.t-head',
      '.t-main',
    ]) {
      const box = dialog.querySelector(selector)
      info[selector] = [box.scrollWidth - box.clientWidth, box.scrollHeight - box.clientHeight]
    }
    return info
  })
  console.log(name, layout)
  await shot(a, name)
  for (const [sel, [x]] of Object.entries(layout))
    assert(x <= 2, name + ' ' + sel + ' overflowed by ' + x)
}
try {
  const [red, blue] = await d.pair()
  const r = red.page,
    b = blue.page
  assert.equal(await r.locator('[data-tune]').count(), 0)
  await r.click('[data-difficulty=hard]')
  await both((a) => a.s.difficulty === 'hard' && a.s.days === 12, 'Hard campaign')
  await ready(d.crew)
  const opened = structuredClone(t.s.orders),
    deadline = t.s.deadline
  await Promise.all(
    d.crew.map(async (a) => {
      const pos = { x: bench.x + (a.i ? 0.67 : -0.67), z: bench.z + 1.78 }
      t.pose(a.i, pos.x, pos.z, bench)
      await until(() => dist(a.p, pos) < 0.17)
      await a.page.locator('#prompt').filter({ hasText: 'Workbench' }).waitFor({ timeout: 15000 })
      await key(a, 'Tab')
      await a.page.locator('[data-tune]').waitFor()
    }),
  )
  await shot(red, 'bench')
  await Promise.all(
    d.crew.map(async (a) => {
      await a.page.click('[data-tune]')
      await active(a.page, '[data-level=hard][aria-pressed=true]').waitFor()
      await active(a.page, '.t-column[data-day="12"]').waitFor()
    }),
  )
  await active(r, '[data-online]').filter({ hasText: '2 editing' }).waitFor()
  assert.equal(
    await r
      .locator('#tuner')
      .evaluate((dialog) => getComputedStyle(dialog, '::backdrop').backdropFilter),
    'none',
    'Keep the live yard free of full-screen backdrop filters while tuning difficulty',
  )
  await b.focus('#tuner #t-target1')
  await active(r, '[data-setting=target1] .t-editor').filter({ hasText: 'Blue' }).waitFor()
  await check(red, 'orders')
  await Promise.all([fill(r, 'goalPercent', 66), fill(b, 'target1', 5)])
  await both(
    (a) => draftFor(a.s).target1 === 5 && draftFor(a.s).goalPercent === 66,
    'Concurrent proposed values',
  )
  assert.equal(rulesFor(t.s).goalPercent, 50)
  await count(r, 2)
  await count(b, 2)
  await shot(red, 'edited')
  await r.click('#tuner .t-column[data-day="8"]')
  await fill(r, 'target8', 9)
  await b.click('#tuner [data-section=wildlife]')
  await fill(b, 'speedPercent', 3)
  await r.click('#tuner [data-section=workshop]')
  const timber = active(r, '#t-timber')
  const crew = active(r, '[data-scenario=crew]')
  assert.equal(await timber.isEnabled(), true)
  await crew.selectOption('1')
  assert.equal(await timber.isDisabled(), true)
  assert.equal(await timber.inputValue(), 'sticks')
  await crew.selectOption('2')
  assert.equal(await timber.inputValue(), 'saw')
  await fill(r, 'upgradeCostPercent', 999)
  assert.equal(await active(r, '#t-upgradeCostPercent').inputValue(), '140')
  // Moving the slider quickly must still preview and share the final price.
  await active(r, '[data-setting=upgradeCostPercent] input[type=range]').evaluate((field) => {
    for (let n = 105; n <= 150; n++) {
      field.value = String(n)
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
  assert.equal(await active(r, '#t-upgradeCostPercent').inputValue(), '150')
  await fill(r, 'car_wood', 3)
  await count(r, 6)
  await active(r, '.t-plot-title').filter({ hasText: String(treeCost(150)) }).waitFor()
  for (const [family, label] of [
    ['Weapons', 'Bone Knife · 3 points'],
    ['Defenses', 'Explosive Barrel · 36 points'],
    ['Mobility', 'Millinery · 6 points'],
  ]) {
    await active(r, '.t-column').filter({ hasText: family }).click()
    await active(r, `.t-upgrades [aria-label="${label}"]`).waitFor()
  }
  for (const [size, shoes] of [
    [1, 5],
    [5, 8],
    [2, 6],
  ]) {
    await crew.selectOption(String(size))
    await active(r, '.t-plot-title')
      .filter({ hasText: String(treeCost(150, size)) })
      .waitFor()
    await active(r, '[aria-label^="Snowshoes · ' + shoes + ' points"]').waitFor()
  }
  await active(r, '.t-column[data-branch="3"]').click()
  await shot(red, 'cost')
  const radio = active(r, '.t-cost[data-jump="walkieTalkie_seconds"]')
  await radio.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  assert.equal(await radio.locator('[title=wisps]').innerText(), '1')
  assert.equal(await active(r, '#t-walkieTalkie_wisp').inputValue(), '1')
  assert(
    await radio.evaluate((el) =>
      [...el.children].every(
        (c) => c.scrollWidth <= c.clientWidth + 1 && c.clientHeight <= el.clientHeight,
      ),
    ),
  )
  await shot(red, 'radio-cost')
  await active(r, '.t-controls').evaluate((el) => (el.scrollTop = 0))
  await r.click('#tuner [data-simulate]')
  const upgrades = active(r, '[data-purchase=electronic]')
  await upgrades.waitFor({ timeout: 25000 })
  assert.match(await upgrades.innerText(), /6/)
  await check(red, 'purchases')
  await r.setViewportSize({ width: 430, height: 820 })
  await check(red, 'purchases-narrow')
  await r.setViewportSize({ width: 1280, height: 720 })
  await active(r, '[data-charts]').click()
  await check(blue, 'wildlife')
  await r.click('#tuner [data-level=easy]')
  await r.click('#tuner [data-length="5"]')
  assert.equal(await timber.isVisible(), false)
  await r.click('#tuner [data-section=santa]')
  await fill(r, 'santaPair', 5500)
  await count(b, 7)
  await check(red, 'santa')
  await b.click('#tuner [data-review]')
  await active(b, '.t-review-line').first().waitFor()
  assert.equal(await active(b, '.t-review-line').count(), 7)
  await check(blue, 'review')
  await b.click('#tuner [data-jump=target8]')
  await active(b, '#t-target8').waitFor()
  assert.equal(await active(b, '#t-target8').inputValue(), '9')
  await b.click('#tuner [data-simulate]')
  await active(b, '.t-results').waitFor({ timeout: 25000 })
  assert.equal(await active(b, '.t-duel').count(), 2)
  await active(b, '[data-charts]').focus()
  await fill(r, 'santaPair', 5600)
  await both((a) => a.s.tuning?.proposed['easy-5']?.santaPair === 5600, 'Other preset changed')
  assert(await active(b, '[data-charts]').evaluate((el) => el === document.activeElement))
  assert.equal(await active(b, '.t-duel').count(), 2)
  await fill(r, 'santaPair', 5500)
  await both((a) => a.s.tuning?.proposed['easy-5']?.santaPair === 5500, 'Other preset restored')
  await check(blue, 'simulation')
  await r.click('#tuner [data-publish]')
  await both(
    (a) =>
      rulesFor(a.s).goalPercent === 66 &&
      rulesFor(a.s).speedPercent === 3 &&
      rulesFor(a.s).upgradeCostPercent === 150 &&
      rulesFor(a.s).target8 === 9 &&
      rulesFor(a.s).car_wood === 3 &&
      a.s.tuning.active['easy-5']?.santaPair === 5500 &&
      !Object.keys(a.s.tuning.proposed).length,
    'Publish every change',
  )
  await count(r, 0)
  await count(b, 0)
  assert.deepEqual(t.s.orders, opened)
  assert.equal(t.s.deadline, deadline)
  await r.click('#tuner [data-defaults]')
  await count(b, 1)
  assert.equal(t.s.tuning.active['easy-5'].santaPair, 5500)
  await r.click('#tuner [data-revert]')
  await count(b, 0)
  await b.click('#tuner [data-section=mix]')
  await fill(b, 'robotHigh', 42)
  await count(r, 1)
  await active(b, '[data-undo=robotHigh]').click()
  await count(r, 0)
  await b.setViewportSize({ width: 1440, height: 900 })
  await check(blue, 'mix-large')
  await b.setViewportSize({ width: 1024, height: 660 })
  await check(blue, 'mix-small')
  await b.setViewportSize({ width: 800, height: 600 })
  await check(blue, 'compact')
  await b.setViewportSize({ width: 430, height: 820 })
  await check(blue, 'narrow')
  await key(red, 'Escape')
  await r.locator('#tuner').waitFor({ state: 'hidden' })
  await r.locator('[data-craft=axe]').waitFor()
  await r.click('[data-tune]')
  await active(r, '#t-goalPercent').waitFor()
  assert.equal(await active(r, '#t-goalPercent').inputValue(), '66')
  await r.click('#tuner [data-defaults]')
  await b.click('#tuner [data-level=easy]')
  await b.click('#tuner [data-length="5"]')
  await b.click('#tuner [data-defaults]')
  await count(r, 7)
  await r.click('#tuner [data-publish]')
  await both((a) => !a.s.tuning, 'Restore all original settings')
  await count(b, 0)
  await count(r, 0)
  // Let the day end while the other editor has the tuning window open.
  await b.setViewportSize({ width: 1280, height: 720 })
  await b.click('#tuner [data-dismiss]')
  await r.click('#tuner [data-section=workshop]')
  await fill(r, 'upgradeCostPercent', 150)
  await count(r, 1)
  await r.click('#tuner [data-publish]')
  await both((a) => rulesFor(a.s).upgradeCostPercent === 150, 'Scaled upgrade prices')
  t.change((s) => {
    s.bank = 31
  })
  await both((a) => a.s.bank === 31, 'Seed the vote')
  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'tally')
  t.advance(t.s.deadline - t.s.now)
  await phase(d.crew, 'snowflake')
  const purchases = [
    ['walk', 6, 2],
    ['skis', 9, 3],
    ['shoes', 6, 2],
    ['millinery', 6, 2],
    ['cane', 2, 1],
    ['boneKnife', 3, 1],
  ]
  let bank = 32 // The crew earned one point at the first bell.
  for (const [key, price] of purchases) {
    await b.click(`[data-node=${key}]`)
    await b.click(`[data-buy=${key}][data-price="${price}"]`)
    bank -= price
    await both(
      (a) => a.s.chosenPrices[key] === price && a.s.bank === bank,
      'Scaled purchase ' + key,
    )
  }
  assert.equal(bank, 0)
  await fill(r, 'upgradeCostPercent', 50)
  await count(r, 1)
  await r.click('#tuner [data-publish]')
  await both((a) => rulesFor(a.s).upgradeCostPercent === 50, 'New scaled price')
  for (const [key, paid, price] of purchases.reverse()) {
    await b.click(`[data-node=${key}]`)
    await b
      .locator(`#snowflake [data-undo=${key}]`)
      .filter({ hasText: paid + ' points' })
      .click()
    bank += paid
    await both((a) => a.s.bank === bank && !a.s.chosen[key], 'Original refund ' + key)
    await b.locator(`[data-buy=${key}][data-price="${price}"]`).waitFor()
  }
  assert.equal(bank, 32)
  await shot(blue, 'upgrade-vote')
  assert.deepEqual(d.errors, [])
  console.log('Two peers shared drafts, simulated, reviewed and published across calendars.')
} catch (e) {
  for (const a of d.crew) await shot(a, 'failed-' + a.i).catch(() => {})
  throw e
} finally {
  await d.browser.close()
  await game.close()
}

// Repeat the essential editing path on the shipped browser workers with
// no staged positions or clock skips. Verify a new seat receives both
// the active settings and an edit for a different preset.
async function liveRoom() {
  const game = await browserGame()
  const d = await driver(game)
  try {
    const [red, blue] = await d.pair(1440, 900)
    const r = red.page,
      b = blue.page,
      link = r.url()
    await ready(d.crew)
    await Promise.all(
      [red, blue].map(async (a) => {
        await station(a, 'bench', bench.x + (a.i ? 0.81 : -0.81), bench.z + 1.68)
        await a.page.locator('#prompt').filter({ hasText: 'Workbench' }).waitFor()
        await key(a, 'Tab')
        await a.page.click('[data-tune]')
        await a.page.waitForSelector('#tuner .t-column[data-day="5"]', { timeout: 18000 })
      }),
    )
    await r.locator('#tuner [data-online]').filter({ hasText: '2 editing' }).waitFor()
    await b.click('#tuner [data-section=workshop]')
    await Promise.all([r.fill('#t-goalPercent', '24'), b.fill('#t-upgradeCostPercent', '140')])
    await agree(
      d.crew,
      (a) => draftFor(a.s).goalPercent === 24 && draftFor(a.s).upgradeCostPercent === 140,
      12000,
      'draft not visible',
    )
    assert.equal(rulesFor(red.s).goalPercent, 0)
    await count(r, 2)
    await count(b, 2)
    await active(b, '.t-plot-title').filter({ hasText: String(treeCost(140)) }).waitFor()
    await shot(red, 'live-easy')
    await shot(blue, 'live-workshop')
    await r.click('#tuner [data-simulate]')
    await r.waitForSelector('#tuner .t-results', { timeout: 30000 })
    await shot(red, 'live-forecast')
    await b.click('#tuner [data-publish]')
    await agree(
      d.crew,
      (a) => rulesFor(a.s).goalPercent === 24 && rulesFor(a.s).upgradeCostPercent === 140,
      12000,
      'publish',
    )
    await b.click('#tuner [data-level=medium]')
    await b.fill('#t-upgradeCostPercent', '133')
    await agree(
      d.crew,
      (a) => a.s.tuning?.proposed['medium-5']?.upgradeCostPercent === 133,
      9000,
      'medium',
    )
    await d.open(link, 2)
    await agree(
      d.crew,
      (a) =>
        rulesFor(a.s).goalPercent === 24 &&
        a.s.tuning?.proposed['medium-5']?.upgradeCostPercent === 133,
      9000,
      'late join',
    )
    await r.click('#tuner [data-publish]')
    await agree(
      d.crew,
      (a) =>
        a.s.tuning?.active['medium-5']?.upgradeCostPercent === 133 &&
        !Object.keys(a.s.tuning?.proposed ?? {}).length,
      9000,
      'publish all',
    )
    await b.click('#tuner [data-defaults]')
    await r.click('#tuner [data-defaults]')
    await count(r, 3)
    await r.click('#tuner [data-publish]')
    await agree(d.crew, (a) => !a.s.tuning, 12000, 'clear')
    assert.deepEqual(d.errors, [])
    console.log('Live game workers passed edit, simulate, publish, late-join and reset checks')
  } catch (error) {
    for (const a of d.crew) await shot(a, 'live-failed-' + a.i).catch(() => {})
    throw error
  } finally {
    await d.browser.close()
    await game.close()
  }
}

await liveRoom()
