import { defaults } from '../src/game/profile.ts'
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, fit, phase, ready, shot, sleep } from './driver.mjs'

const game = await browserGame({ staged: true })
const t = game.room
const key = 'santa-survivor:high-score'
const d = await driver(game, {
  disableGpu: process.env.GPU_MODE === 'cpu',
  prepareContext: (ctx, i) =>
    ctx.addInitScript(
      ({ key, score, elf }) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, score)
        if (elf) localStorage.setItem('santa-survivor:elf', JSON.stringify(elf))
      },
      {
        key,
        score: i ? '42' : '250',
        elf: i ? { ...defaults[5], name: 'Hazel', glasses: 1, hair: 2 } : null,
      },
    ),
})

const stats = [
  [12, 4, 31, 140, 17, 18.5, 1, 1, 3],
  [8, 26, 39, 140, 6, 42.8, 4, 2, 0],
  [9, 6, 39, 346, 11, 24, 0, 1, 2],
  [6, 16, 25, 170, 7, 42.8, 3, 3, 1],
]
async function win(score, siege = false) {
  t.change((s, crew) => {
    s.day = s.days
    s.score = score - 7
    s.made = 7
    s.orders = [{ day: s.days, kind: 'train', qty: 7, done: siege ? 6 : 7 }]
    for (const [i, p] of crew.entries()) {
      const [presents, wood, resources, damage, slaps, ride, horseRides, nearDeaths, rescues] =
        stats[i % stats.length]
      Object.assign(s.stats[p.id], {
        presents,
        wood,
        resources,
        damage,
        slaps,
        ride,
        horseRides,
        nearDeaths,
        rescues,
      })
    }
  })
  t.advance(t.s.deadline - t.s.now + 10)
  await phase(d.crew, 'tally')
  t.advance(t.s.deadline - t.s.now + 10)
  if (siege) {
    await phase(d.crew, 'siege')
    t.change((s) => {
      s.enemies.find((e) => e.kind === 'santa').hp = s.retreat
    })
    t.advance(60)
  }
  await phase(d.crew, siege ? 'freedom' : 'vacation')
  await Promise.all(d.crew.map((a) => a.page.waitForSelector('#ending-caption:visible')))
  // Both wins hold for five seconds. Watch the live clock past the old
  // two-second cut, including on the reduced-motion client.
  await agree(d.crew, (a) => a.s.now - a.s.started >= 4300, 6500)
  for (const a of d.crew) {
    assert.equal(await a.page.innerText('#ending-caption strong'), siege ? 'Freedom' : 'Vacation')
    assert.equal(await a.page.isVisible('#crew-scores'), false)
    assert.equal(await a.page.isVisible('#again'), false)
  }
  if (t.crew.length === 4) await shot(d.crew[0], 'ending')
  await Promise.all(d.crew.map((a) => a.page.waitForSelector('#again:visible', { timeout: 3000 })))
  await sleep(590)
  for (const a of d.crew) {
    assert.equal(a.s.score, score)
    await fit(a, ['#closing-score', '#crew-scores', '#again'])
    assert(
      await a.page
        .locator('#crew-scores')
        .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight),
      'All nine rows and every player should fit the test viewport',
    )
  }
}

// The new valley still needs to render after the worker has reset the room.
async function lobbyLoaded() {
  await Promise.all(
    d.crew.map((a) => a.page.waitForSelector('#ready:visible', { timeout: 15_000 })),
  )
}

async function replay(others = []) {
  for (const guest of others) guest.send('ready')
  await Promise.all(d.crew.map((a) => a.page.click('#again')))
  await phase([...d.crew, ...others], 'waiting')
  await agree(d.crew, (a) => !Object.keys(a.s.stats).length)
  await lobbyLoaded()
  for (const guest of others) guest.send('ready')
  await agree(others, (g) => g.p.ready)
  await ready(d.crew)
  for (const a of d.crew) {
    assert(
      Object.values(a.s.stats).every(
        (row) => !row.presents && !row.damage && !row.slaps && !row.ride && !row.horseRides,
      ),
    )
    assert(Object.values(a.s.players).every((p) => p.previousBest === undefined))
  }
}

try {
  const [red, blue] = await d.pair()
  for (const { page } of d.crew)
    if (await page.isVisible('#graphics-warning .dismiss'))
      await page.click('#graphics-warning .dismiss')
  const read = (a) => a.page.evaluate((key) => localStorage.getItem(key), key)
  await ready(d.crew)
  await blue.page.emulateMedia({ reducedMotion: 'reduce' })
  // Hold the first frame so the colour and marker checks don't depend on GPU speed.
  const paused = await red.page.addStyleTag({
    content: '#crew-scores * { animation-play-state: paused !important }',
  })
  // The guest alone earns a personal best. Even the higher-scoring host
  // should celebrate, but must never replace their own record with 107.
  await win(107)
  await agree(
    d.crew,
    (a) => a.s.players[red.id].previousBest === 250 && a.s.players[blue.id].previousBest === 42,
  )
  for (const a of d.crew) {
    await a.page.waitForSelector('#record strong')
    assert.equal(await a.page.innerText('#record strong'), 'New High Score!')
    await a.page
      .locator('.record-credit')
      .filter({ hasText: 'Hazel beat their best of 42!' })
      .waitFor()
    assert.equal(await read(a), a === red ? '250' : '107')
    assert.equal(await a.page.innerText('#closing-score .personal strong'), await read(a))
    assert.equal(await a.page.locator('#outcome .sprig').count(), 0)
    assert.equal(await a.page.innerText('#crew-scores thead th:first-child'), 'Crew stats')
    assert.deepEqual(await a.page.locator('#crew-scores thead span').allTextContents(), [
      'Red',
      'Hazel',
    ])
    assert.deepEqual(await a.page.locator('#crew-scores tbody th').allTextContents(), [
      'Presents delivered',
      'Wood cut',
      'Resources gathered',
      'Damage inflicted',
      'Most slaps',
      'Longest sled ride',
      'Horse rides',
      'Near deaths',
      'Rescues',
    ])
    assert.equal(await a.page.locator('td.leader').count(), 10)
    assert.equal(await a.page.locator('[data-stat="damage"] .leader').count(), 2)
    assert.equal(await a.page.innerText('[data-stat="slaps"] .leader'), '17')
    assert.equal(await a.page.innerText('[data-stat="ride"] .leader'), '42.8 m')
    assert.equal(await a.page.innerText('[data-stat="horseRides"] .leader'), '4')
    const motion = await a.page
      .locator('#record strong')
      .evaluate((e) => getComputedStyle(e).animationName)
    assert.equal(motion, a === red ? 'unfurl' : 'none')
  }
  const awards = (a) =>
    a.page.locator('td.leader').evaluateAll((cells) =>
      cells.map((cell) => {
        const star = cell.querySelector('.i-star')
        const style = getComputedStyle(cell)
        return {
          white: style.color === getComputedStyle(document.querySelector('td:not(.leader)')).color,
          visible: getComputedStyle(star).opacity === '1',
          delay: parseFloat(style.animationDelay),
          starDelay: parseFloat(getComputedStyle(star).animationDelay),
        }
      }),
    )
  const initial = await awards(red)
  for (const [i, cell] of initial.entries()) {
    assert(cell.white && !cell.visible)
    assert.equal(cell.delay, cell.starDelay)
    // Both elves tied for damage. Every other award follows the previous row.
    if (i === 4) assert.equal(cell.delay, initial[i - 1].delay)
    else assert(cell.delay > (initial[i - 1]?.delay ?? 0))
  }
  const reduced = await awards(blue)
  assert(reduced.every((cell) => !cell.white && cell.visible && !cell.delay))
  await paused.evaluate((el) => el.remove())
  await red.page.locator('#crew-scores').evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
  })
  assert((await awards(red)).every((cell) => !cell.white && cell.visible))
  await shot(red, 'record')
  await red.page.click('#again')
  await blue.page.locator('#votes').filter({ hasText: '1 / 2 ready' }).waitFor()
  await red.page.click('#again')
  await agree(d.crew, (a) => !a.s.players[red.id].ready)

  await replay()
  await win(107, true)
  await agree(
    d.crew,
    (a) => a.s.players[red.id].previousBest === 250 && a.s.players[blue.id].previousBest === 107,
  )
  for (const a of d.crew) assert.equal(await a.page.locator('#record strong').count(), 0)
  await sleep(550)
  await shot(red, 'tied-record')

  await replay()
  const extras = [await t.join(), await t.join()]
  await agree(d.crew, (a) => Object.keys(a.s.stats).length === 4)
  await win(105)
  // Silence is different from a previous best of zero. The winning
  // comparison can arrive after both players have read the full board.
  await phase(extras, 'vacation')
  const round = t.s.round
  extras[0].peer.command({ type: 'best', data: { round: round - 1, score: 0 } })
  extras[1].peer.command({ type: 'best', data: { round, score: 105 } })
  await agree(d.crew, (a) => a.s.players[extras[1].id].previousBest === 105)
  for (const a of d.crew) {
    assert.equal(a.s.players[extras[0].id].previousBest, undefined)
    assert.equal(await a.page.locator('#record strong').count(), 0)
  }
  extras[0].peer.command({ type: 'best', data: { round, score: 93 } })
  for (const a of d.crew) {
    await a.page
      .locator('.record-credit')
      .filter({ hasText: 'Green beat their best of 93!' })
      .waitFor()
    assert.equal(await read(a), a === red ? '250' : '107')
  }
  await blue.page.setViewportSize({ width: 800, height: 600 })
  await sleep(1600)
  await shot(red, 'four-elves')
  await shot(blue, 'compact')
  await replay(extras)
  for (let i = 4; i < 10; i++) extras.push(await t.join())
  await agree(d.crew, (a) => Object.keys(a.s.stats).length === 10)
  await win(311)
  await sleep(1600)
  // A blank canvas has the same CSS dimensions as a completed portrait.
  // Check for real pixels, a transparent margin and distinct outfits.
  for (const a of d.crew) {
    const faces = await a.page.locator('#crew-scores canvas').evaluateAll((canvases) =>
      canvases.map((c) => {
        const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
        if (data[3] || !data.some((value, i) => i % 4 === 3 && value === 255)) return null
        return data.reduce((sum, value) => sum + value, 0)
      }),
    )
    assert.equal(faces.length, 10)
    assert(!faces.includes(null))
    assert(new Set(faces).size > 1)
  }
  assert.equal(await red.page.locator('tbody td').count(), 90)
  await shot(red, 'ten-elves')
  await shot(blue, 'ten-compact')
  await blue.page.setViewportSize({ width: 640, height: 360 })
  await fit(blue, ['#closing-score', '#crew-scores', '#again'])
  await blue.page.locator('#crew-scores').evaluate((el) => {
    el.scrollLeft = el.scrollWidth
    el.scrollTop = el.scrollHeight
  })
  const [board, name, rescue] = await fit(blue, [
    '#crew-scores',
    '#crew-scores thead th:last-child span',
    '[data-stat="rescues"] td:last-child',
    '[data-stat="rescues"] th',
  ])
  assert(name.top >= board.top - 1 && name.top + name.height < rescue.top)
  await shot(blue, 'small')
  assert.equal(await read(red), '311')
  assert.equal(await read(blue), '311')

  // Eight of ten is not enough. The ninth vote starts a shared grace
  // period, then the last undecided elf sees the clock on both screens.
  await phase(extras, 'vacation')
  for (const guest of extras) guest.send('ready')
  await agree(d.crew, (a) => Object.values(a.s.players).filter((p) => p.ready).length === 8)
  assert.equal(t.s.readyDeadline, 0)
  await red.page.click('#again')
  await agree(d.crew, (a) => a.s.readyDeadline > 0)
  assert.equal(await red.page.locator('#votes .ready-clock').count(), 0)
  t.advance(t.s.readyDeadline - t.s.now - 4800)
  for (const a of d.crew) {
    await a.page.waitForSelector('#votes .ready-clock')
    await fit(a, ['#votes .ready-clock', '#again'])
  }
  await phase(d.crew, 'waiting', 7000)
  assert(t.crew.every((p) => p.connected && !p.ready))
  await phase(extras, 'waiting')
  await lobbyLoaded()
  for (const guest of extras) guest.send('ready')
  await red.page.click('#ready')
  await agree(d.crew, (a) => a.s.readyDeadline > 0)
  assert.equal(t.s.readyDeadline, t.s.started + 35_000)
  t.advance(t.s.started + 30_100 - t.s.now)
  for (const a of d.crew) {
    await a.page.waitForSelector('#join-hint.ready-clock')
    await a.page.locator('#ready').scrollIntoViewIfNeeded()
    await fit(a, ['#join-hint', '#ready'])
  }
  await phase(d.crew, 'working', 7000)
  assert.equal(t.s.dayCrew, 10)
  assert.deepEqual(d.errors, [])
  console.log('Victory records, ties, nine rows, custom portraits, replay and ten seats agreed.')
} finally {
  await d.browser.close()
  await game.close()
}
