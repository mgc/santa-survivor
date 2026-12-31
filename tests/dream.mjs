import { browserGame } from './browser-game.mjs'
// Isolated clock and shipments, two real browser seats. Jump to each bell,
// then let both clients paint at normal speed. Blue prefers reduced motion.
import {
  agree,
  assert,
  driver,
  fit,
  gpu,
  phase,
  ready,
  save,
  shot,
  sleep,
  tune,
} from './driver.mjs'
import { tallyCues } from '../src/client/tally-timing.ts'
import { stage } from '../src/game/orders.ts'
const game = await browserGame({ staged: true })
const d = await driver(game)
const waitFor = (a, selector, text) =>
  a.page.locator(selector).filter({ hasText: text }).waitFor({ state: 'visible' })

// Each lid opens onto one accessible value. The caption stays beneath the
// box, including on a narrow screen where one label may wrap to two lines.
async function checkPresents(page, expected) {
  const gifts = page.locator('#tally .shipment')
  assert.equal(await gifts.locator('.icon').count(), 0)
  assert.deepEqual(await gifts.locator('.surprise [data-count]').allTextContents(), expected)
  const aligned = await gifts.evaluateAll((list) =>
    list.every((row) => {
      const number = row.querySelector('[data-count]')
      const value = number.getBoundingClientRect()
      const mouth = row.querySelector('.shine').getBoundingClientRect()
      const caption = row.querySelector('p').getBoundingClientRect()
      return (
        number.getAttribute('aria-label') === number.textContent &&
        !number.closest('[aria-hidden=true]') &&
        getComputedStyle(number).opacity === '1' &&
        value.bottom < mouth.top &&
        caption.top > mouth.bottom &&
        Math.abs(value.x + value.width / 2 - (mouth.x + mouth.width / 2)) < mouth.width / 5
      )
    }),
  )
  assert(aligned, 'points above the open presents and category names below')
}

try {
  const [red, blue] = await d.pair()
  const t = game.room
  const report = {
    mode: 'dream',
    clock: 'isolated fixture',
    view: await gpu(red),
    days: [],
    errors: d.errors,
  }
  await blue.page.emulateMedia({ reducedMotion: 'reduce' })
  await ready(d.crew)

  // Fixed deadline independent of output. A client first seeing the
  // settled part of the reveal should not restart the lid sequence.
  async function bell(next, late = false) {
    t.advance(t.s.deadline - t.s.now)
    if (late) t.advance(tallyCues.santa + 500)
    await phase(d.crew, 'tally')
    const { tally, started, deadline } = red.s
    assert.equal(deadline - started, tally.day === 5 ? tune.lastTally : tune.tally)
    assert.deepEqual(tally, blue.s.tally)
    const label = 'Day ' + tally.day + ' complete'
    const prefix = 'dream-' + tally.day
    await Promise.all(d.crew.map((a) => waitFor(a, '#tally-heading', label)))
    const numbers = async (a) => a.page.locator('#tally [data-count]').allTextContents()
    const expected = (
      tally.day === 5
        ? []
        : [
            ...[tally.award, tally.giftBonus].filter(Boolean),
            tally.made,
            tally.extra,
            tally.fancy,
            ...[tally.bigPresentBonus].filter(Boolean),
          ]
    )
      .concat(tally.earned)
      .map((n) => '+' + n)
    assert.deepEqual(await numbers(blue), expected)
    assert.equal(await blue.page.locator('#tally .letter').isVisible(), false)
    assert.equal(
      await blue.page
        .locator('#tally .scoreline span')
        .first()
        .evaluate((e) => getComputedStyle(e, '::after').display),
      'none',
    )
    if (late) {
      assert.deepEqual(await numbers(red), expected)
      assert.equal(
        await red.page.locator('#tally .review').evaluate((e) => getComputedStyle(e).opacity),
        '1',
      )
    } else {
      await sleep(Math.max(0, started + 1150 - red.s.now))
      await shot(red, prefix + '-magic')
      await sleep(Math.max(0, started + 3100 - red.s.now))
      // The fixture receives a snapshot before the browser paints it. Wait
      // for the last counter to catch up, then verify every value on both seats.
      await red.page
        .locator('#tally [data-count]')
        .last()
        .filter({ hasText: expected.at(-1) })
        .waitFor({ timeout: 1200 })
    }
    await Promise.all(
      d.crew.map(async (a) => {
        await waitFor(a, '#next-night', next)
        assert.deepEqual(await numbers(a), expected)
        await checkPresents(a.page, tally.day === 5 ? expected : expected.slice(0, -1))
        assert.equal(
          await a.page.locator('#tally .scoreline b').last().textContent(),
          String(tally.score),
        )
        const bank = a.page.locator('#tally .scoreline span').filter({ hasText: 'Banked to spend' })
        if (tally.day === 5) assert.equal(await bank.count(), 0)
        else assert.equal(await bank.locator('b').textContent(), String(tally.bank))
        await fit(a, [
          '#tally .panel',
          '#tally .review',
          '#next-night',
          '#tally .shipment:first-child',
          '#tally .shipment:last-child',
        ])
      }),
    )
    await shot(red, prefix)
    report.days.push({ tally, next, seconds: (deadline - started) / 1000 })
    console.log(label, next, expected)
  }
  // The Axe is already available. A missed shift still earns one point.
  await bell('Slumber')
  const firstOrder = red.s.tally.target
  await phase(d.crew, 'snowflake', tune.tally)
  for (const a of d.crew) {
    await waitFor(a, '.night-head h1', 'Slumber')
    await waitFor(a, '#tomorrow', 'Up to 6 new toys')
    await waitFor(a, '#planning', `Plus ${firstOrder} unfinished toys`)
    await waitFor(a, '#planning [data-select="walk"]', '4 points')
    await waitFor(a, '#planning [data-select="walk"]', 'Nimbleness')
    await waitFor(a, '#planning', 'Unlock Nimbleness first, then get the Sled for 2 points.')
    await waitFor(a, '#plan', 'Nimbleness')
    assert.match(await a.page.getAttribute('[data-node="walk"]', 'aria-label'), /^Nimbleness · /)
    await waitFor(a, '[data-node="walk"].unaffordable .pin-state', '4')
    await a.page.locator('[data-node="sled"].locked .i-lock').waitFor()
    await a.page.locator('[data-node="mechanical"].locked .i-lock').waitFor()
    // Check the permanent snowflake artwork independently of the purchase highlights.
    for (const id of ['bag', 'bigPresent', 'armor', 'turret', 'trap', 'barrel']) {
      const aligned = await a.page.locator(`[data-node="${id}"]`).evaluate((node) => {
        const { x, y, width, height } = node.getBoundingClientRect()
        const center = new DOMPoint(x + width / 2, y + height / 2)
        const ribs = document.querySelectorAll('.tendrils path:not([data-line])')
        return Array.from(ribs).some((path) =>
          path.isPointInStroke(center.matrixTransform(path.getScreenCTM().inverse())),
        )
      })
      assert(aligned, id + ' is centered on a snowflake branch')
    }
    // Recorder and the fountain continue straight out from Barricade.
    const middle = await a.page.evaluate(() => {
      let y = 0
      return ['barricade', 'recorder', 'fountain'].every((id) => {
        const line = document.querySelector(`[data-line="${id}"]`)
        const start = line.getPointAtLength(0)
        const end = line.getPointAtLength(line.getTotalLength())
        if (start.x !== 0 || end.x !== 0 || start.y !== y || end.y >= y) return false
        y = end.y
        return true
      })
    })
    assert(middle, 'Recorder connects Barricade to Chocolate fountain on the middle branch')
    // The shared SVG stamps must take their colors from each upgrade diamond.
    for (const id of ['wand', 'armor', 'recorder']) {
      const paints = await a.page
        .locator(`#stamp-${id} [fill]`)
        .evaluateAll((shapes) =>
          shapes.flatMap((shape) => [shape.getAttribute('fill'), shape.getAttribute('stroke')]),
        )
      assert(paints.length > 0, id)
      for (const paint of paints)
        assert.match(paint, /^(none$|var\(--(enamel|ink-line|detail),)/, id)
    }
    assert.equal(await a.page.locator('#rates').count(), 0)
    assert.doesNotMatch(await a.page.innerText('#night-go'), /Anyone can undo|reset ready votes/)
    await waitFor(a, '#night-go', 'Ready for dawn')
    assert.equal(await a.page.getAttribute('[data-node="walk"]', 'aria-pressed'), 'true')
    assert(a.s.owned.includes('axe'))
    await fit(a, ['.night-head h1', '#planning', '#plan', '#night-go'])
  }
  await sleep(1420)
  await shot(red, 'slumber')

  // Sample the actual WebGL room without the animated frost UI. The view
  // through the window should only move for players who allow motion.
  const windowShot = (a) =>
    a.page.screenshot({
      style: 'main { visibility: hidden !important }',
      clip: { x: 455, y: 110, width: 360, height: 290 },
    })
  const [snow, still] = await Promise.all(d.crew.map(windowShot))
  await sleep(370)
  const [later, reduced] = await Promise.all(d.crew.map(windowShot))
  assert(!snow.equals(later), 'snow and northern lights move')
  assert(still.equals(reduced), 'reduced motion holds the cabin still')
  await blue.page.click('[data-ready]')
  await agree(d.crew, (a) => a.s.players[blue.id].ready && a.s.deadline > 0)
  const dawn = red.s.deadline
  await waitFor(red, '#dawn-countdown', 'Dawn in')
  await red.page.click('[data-node="barricade"]')
  await red.page.click('[data-buy="barricade"]')
  await agree(d.crew, (a) => a.s.bank === 0 && a.s.chosen.barricade === 'Red')
  await red.page.click('[data-undo="barricade"]')
  await agree(d.crew, (a) => a.s.bank === 1 && a.s.players[blue.id].ready)
  await red.page.click('[data-buy="barricade"]')
  await agree(
    d.crew,
    (a) => a.s.chosen.barricade && a.s.deadline === dawn && a.s.players[blue.id].ready,
  )
  await shot(red, 'countdown')
  await phase(d.crew, 'working', 6500)
  assert(red.s.started >= dawn && red.s.started < dawn + 400)
  assert(red.s.owned.includes('barricade'))

  // No new points and no bank skip the vote entirely.
  await bell('Dawn', true)
  await phase(d.crew, 'working', tune.tally)
  assert.equal(red.s.day, 3)
  await blue.page.setViewportSize({ width: 1440, height: 900 })

  // Pack two cars and both advanced toys. The final ribbon car also
  // qualifies as an extra. Both bonus rows and the debt stay visible.
  t.change((s) => {
    s.owned.push('ribbon', 'bigPresent')
    s.orders = [
      { day: 2, kind: 'car', qty: 1, done: 0 },
      { day: 3, kind: 'car', qty: 4, done: 0 },
      { day: 3, kind: 'bird', qty: 2, done: 0 },
      { day: 3, kind: 'robot', qty: 1, done: 0 },
      { day: 3, kind: 'console', qty: 1, done: 0 },
    ]
    s.made = 8
    const box = ++s.serial
    for (const kind of ['car', 'car', 'robot', 'console'])
      assert(stage(s, { kind, id: ++s.serial }, box))
    for (let i = 0; i < 4; ++i) assert(stage(s, { kind: 'car', id: ++s.serial, wrap: 'ribbon' }))
  })
  await bell('Slumber')
  assert.equal(red.s.tally.earned, 30)
  assert.equal(red.s.tally.giftBonus, 3)
  assert.equal(red.s.tally.bigPresentBonus, 14)
  await waitFor(red, '#tally .shipment', 'Robots & electronics')
  await waitFor(red, '#tally .shipment', 'Big present · 3×')
  assert.equal(red.s.tally.makeup, 1)
  await waitFor(red, '[data-missing="bird"]', '2 birds')
  await shot(blue, 'dream-reduced')
  await blue.page.setViewportSize({ width: 360, height: 740 })
  await checkPresents(blue.page, ['+3', '+8', '+1', '+4', '+14'])
  await fit(blue, ['#tally .panel', '#tally .shipment:last-child', '#next-night'])
  await shot(blue, 'dream-narrow')
  await blue.page.setViewportSize({ width: 1440, height: 900 })
  await phase(d.crew, 'snowflake', tune.tally)
  await Promise.all(d.crew.map((a) => a.page.click('[data-ready]')))
  await phase(d.crew, 'working')

  // The final shortfall lands on the siege directly. No bank or fifth vote.
  t.change((s) => {
    s.day = 5
    s.orders = [
      { day: 4, kind: 'robot', qty: 1, done: 0 },
      { day: 5, kind: 'car', qty: 3, done: 3 },
    ]
    s.made = 3
  })
  await bell('Siege')
  await waitFor(red, '#tally .shipment', 'Earned this shift')
  assert.equal(await red.page.locator('#tally .scoreline b').count(), 1)
  await waitFor(red, '[data-missing="robot"]', '1 robot')
  await phase(d.crew, 'siege', tune.lastTally)
  assert.equal(red.s.score, 34)
  assert.deepEqual(d.errors, [])
  report.network = d.network()
  await save('dream', report)
  await d.finishVideo()
} finally {
  await d.browser.close()
  await game.close()
}
