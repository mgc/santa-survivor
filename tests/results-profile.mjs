import { cpus } from 'node:os'
import { hurt } from '../src/game/damage.ts'
import { entry, indoors } from '../src/game/interior.ts'
import { stage } from '../src/game/orders.ts'
import { defaults } from '../src/game/profile.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { browserGame } from './browser-game.mjs'
import { agree, assert, driver, gpu, phase, ready, save, sleep } from './driver.mjs'

const rate = Number(process.env.RATE ?? 6)
const count = Number(process.env.ELVES ?? 10)
const endings = ['early', 'vacation', 'freedom', 'siege']
const cases = process.argv.length > 2 ? process.argv.slice(2) : endings
assert(
  cases.every((name) => endings.includes(name)),
  'Choose early, vacation, freedom or siege',
)
assert(Number.isFinite(rate) && rate >= 1)
assert(Number.isInteger(count) && count >= 2 && count <= defaults.length)

// Keep instrumentation out of the client. Timestamp arrival on the page,
// after the private test relay, in the same clock as the frame callbacks.
function measure() {
  const marks = {}
  const frames = []
  const tasks = []
  const mark = (key) => (marks[key] ??= performance.now())
  const receive = window.receiveFromPeer
  window.receiveFromPeer = (json) => {
    if (json.includes('"type":"snap"')) {
      const phase = json.match(/"phase":"([a-z]+)"/)?.[1]
      if (phase) mark(phase)
    }
    receive(json)
  }
  const caption = document.querySelector('#ending-caption')
  const board = document.querySelector('#outcome')
  const replay = document.querySelector('#again')
  const observe = new PerformanceObserver((list) => {
    for (const { startTime, duration } of list.getEntries()) tasks.push([startTime, duration])
  })
  observe.observe({ type: 'longtask' })
  const changes = new MutationObserver(() => {
    if (!board.hidden) mark('reveal')
    if (marks.click && replay.classList.contains('chosen')) mark('chosen')
  })
  for (const node of [board, replay])
    changes.observe(node, { attributes: true, attributeFilter: ['hidden', 'class'] })
  replay.addEventListener('click', () => mark('click'), { once: true, capture: true })
  function frame() {
    frames.push(performance.now())
    if (!caption.hidden) mark('caption')
    if (!board.hidden) mark('board')
    id = requestAnimationFrame(frame)
  }
  let id = requestAnimationFrame(frame)
  window.finishMeasurement = () => {
    cancelAnimationFrame(id)
    changes.disconnect()
    observe.disconnect()
    window.receiveFromPeer = receive
    return { frames, marks, tasks, visible: !document.hidden }
  }
}

function summary({ frames, marks: m, tasks }) {
  const ending = m.vacation ?? m.freedom ?? m.defeat
  function band(start, end) {
    // Charge a gap to the phase in which the next callback arrives.
    const gaps = frames.slice(1).flatMap((t, i) => (t > start && t <= end ? [t - frames[i]] : []))
    assert(gaps.length, 'Missing frames between ' + start + ' and ' + end)
    gaps.sort((a, b) => a - b)
    const long = tasks.filter(([t, dt]) => t < end && t + dt > start)
    return {
      p95: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1]),
      max: Math.round(gaps.at(-1)),
      over100: gaps.filter((dt) => dt >= 100).length,
      longestTask: Math.max(0, ...long.map(([, dt]) => dt)),
    }
  }
  assert(m.chosen >= m.click && m.board >= m.caption && m.caption >= ending)
  return {
    captionMs: Math.round(m.caption - ending),
    holdMs: Math.round(m.board - m.caption),
    voteMs: Math.round(m.chosen - m.click),
    tally: m.tally ? band(m.tally, m.siege ?? ending) : null,
    ending: band(ending, m.reveal),
    reveal: band(m.reveal, m.reveal + 2150),
    settled: band(m.reveal + 2150, m.click),
  }
}

const game = await browserGame({ staged: true, seed: 20 })
const room = game.room
const d = await driver(game, { disableGpu: process.env.GPU_MODE === 'cpu' })
try {
  const height = Number(process.env.GRAPHICS_HEIGHT ?? 720)
  const a = await d.open(game.url, 0, Math.round((height * 16) / 9), height)
  const page = a.page
  const view = await gpu(a)
  const software = isSoftwareRenderer(view.renderer)
  if (software) await page.click('#graphics-warning .dismiss')
  const cdp = await page.context().newCDPSession(page)
  const setup = {
    rate,
    count,
    cpu: cpus()[0].model,
    browser: d.browser.version(),
    view,
    height,
    indoor: process.env.INDOORS === '1',
    low: software || process.env.GRAPHICS_LOW === '1',
  }
  console.log(setup)
  const guests = []
  for (let i = 1; i < count; i++) {
    const look = { ...defaults[i], glasses: i % 5, hair: i % 5 }
    guests.push(await room.join(undefined, undefined, undefined, undefined, look))
  }
  await agree([a], (p) => Object.keys(p.s.players).length === count, 15000)
  for (const [index, name] of cases.entries()) {
    const early = name === 'early'
    const win = name === 'vacation' || name === 'freedom'
    for (const g of guests) g.send('ready')
    await agree(guests, (g) => g.p.ready)
    await ready([a])
    await agree([a], (p) => Object.keys(p.s.stats).length === count)
    room.change((s, crew) => {
      s.day = early ? 3 : s.days
      s.score = 60 + index * 4
      s.made = 9
      s.weather = 'sun'
      s.orders = [{ day: s.day, kind: 'train', qty: name === 'vacation' ? 8 : 10, done: 0 }]
      for (let i = 0; i < (early ? 3 : 9); i++)
        stage(s, { id: ++s.serial, kind: 'train', wrap: i < 4 ? 'fancy' : 'basic' })
      for (const [i, p] of crew.entries())
        Object.assign(s.stats[p.id], {
          presents: 5 + ((i * 7) % 11),
          wood: 12 + ((i * 4) % 17),
          resources: 20 + ((i * 4) % 13),
          damage: 110 + ((i * 89) % 275),
          ride: i % 3 === 1 ? 42.8 : 18.5,
          nearDeaths: i % 3,
          rescues: 1 + (i % 4),
        })
    })
    if (setup.indoor) {
      room.pose(0, entry.x, entry.z)
      await agree([a], (p) => indoors(p.p))
    }
    await sleep(850)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await sleep(450)
    await page.evaluate(measure)
    await sleep(400)
    if (!early) {
      // Skip to the last bell but keep the full 6.5 seconds of the tally.
      room.advance(room.s.deadline - room.s.now + 5)
      await phase([a], 'tally')
      if (name !== 'vacation') {
        await phase([a], 'siege', 12000)
        await sleep(850)
      }
    }
    if (!win)
      room.change((s, crew) => {
        for (const p of crew) hurt(s, p, p.hp)
      })
    if (name === 'freedom')
      room.change((s) => {
        s.enemies.find((e) => e.kind === 'santa').hp = s.retreat
      })
    await phase([a, ...guests], win ? name : 'defeat', 12000)
    if (win)
      for (const g of guests)
        g.peer.command({ type: 'best', data: { round: room.s.round, score: 0 } })
    await page.waitForSelector('#again:visible', { timeout: 15000 })
    await sleep(3400)
    await page.click('#again')
    await page.waitForSelector('#again.chosen')
    await sleep(220)
    const data = await page.evaluate(() => window.finishMeasurement())
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    assert(data.visible)
    assert.equal(await page.locator('#crew-scores tbody td').count(), count * 7)
    // The released version used PNGs. Include it in comparisons with
    // current builds that asynchronously copy the rendered pixels.
    const portraits = await page
      .locator('#crew-scores thead :is(canvas, img)')
      .evaluateAll(
        (nodes) =>
          nodes.filter((n) =>
            n instanceof HTMLImageElement ? n.complete && n.naturalWidth : n.width === n.height,
          ).length,
      )
    assert.equal(portraits, count)
    assert.equal(await page.locator('#record strong').count(), Number(win))
    assert.deepEqual(d.errors, [])
    const timings = summary(data)
    console.log(index, name, timings)
    await save(name + '-' + index, { ...setup, name, timings, ...data })
    if (index + 1 < cases.length) {
      for (const g of guests) g.send('ready')
      await phase([a, ...guests], 'waiting', 15000)
    }
  }
} finally {
  await d.browser.close()
  await game.close()
}
