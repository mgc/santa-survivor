import { cpus } from 'node:os'
import { hurt } from '../src/game/damage.ts'
import { ice } from '../src/game/ice.ts'
import { entry, indoors } from '../src/game/interior.ts'
import { stage } from '../src/game/orders.ts'
import { defaults } from '../src/game/profile.ts'
import { pond } from '../src/game/terrain.ts'
import { isSoftwareRenderer } from '../src/graphics.ts'
import { browserGame } from './browser-game.mjs'
import {
  agree,
  assert,
  dist,
  driver,
  gpu,
  keys,
  phase,
  ready,
  save,
  sleep,
  until,
} from './driver.mjs'
import { iceSeeds } from './ice-seeds.ts'

const rate = Number(process.env.RATE ?? 6)
const endings = ['early', 'vacation', 'freedom', 'siege']
const cases = process.argv.length > 2 ? process.argv.slice(2) : endings
const fen = cases[0] === 'fen'
const count = Number(process.env.ELVES ?? (fen ? 1 : 10))
assert(
  cases.every((name) => (fen ? name === 'fen' : endings.includes(name))),
  'Choose early, vacation, freedom or siege. Run fen separately with one elf.',
)
assert(Number.isFinite(rate) && rate >= 1)
assert(fen ? count === 1 : Number.isInteger(count) && count >= 2 && count <= defaults.length)

// A linked shader can still stall on its first draw. Opt in separately
// from timing runs to avoid wrapping the render loop for every sample.
function watchPrograms() {
  const gl = WebGL2RenderingContext.prototype
  const { useProgram } = gl
  const used = new WeakSet()
  const events = (window.programEvents = [])
  for (const [name, kind] of [
    ['compileShader', 'compile'],
    ['linkProgram', 'link'],
  ]) {
    const original = gl[name]
    gl[name] = function (object) {
      if (this.canvas.id === 'yard') events.push([performance.now(), kind])
      return original.call(this, object)
    }
  }
  gl.useProgram = function (p) {
    if (p && !used.has(p) && this.canvas.id === 'yard') {
      used.add(p)
      events.push([performance.now(), 'firstUse'])
    }
    return useProgram.call(this, p)
  }
}

// Keep instrumentation out of the client. Timestamp arrival on the page,
// after the private test relay, in the same clock as the frame callbacks.
function measure(fen) {
  const marks = {}
  const frames = []
  const tasks = []
  const packets = fen ? [] : undefined
  const mark = (key) => (marks[key] ??= performance.now())
  const receive = window.receiveFromPeer
  window.receiveFromPeer = (json) => {
    if (json.includes('"type":"snap"')) {
      const phase = json.match(/"phase":"([a-z]+)"/)?.[1]
      if (phase) mark(phase)
      if (fen) {
        packets.push(performance.now())
        if (!marks.hole) {
          const { data: s } = JSON.parse(json)
          if (Object.values(s.players).some((p) => p.slip?.water)) mark('slip')
          if (s.iceHoles.fen?.victim) mark('hole')
        }
      }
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
    const programs = window.programEvents?.filter(([t]) => t >= frames[0])
    return { frames, marks, tasks, packets, programs, visible: !document.hidden }
  }
}

function summary({ frames, marks: m, tasks, packets, programs }) {
  const ending = m.vacation ?? m.freedom ?? m.defeat
  function band(start, end, overlap = false) {
    // A stall can skip the whole plunge. Include both edges for that
    // window. Elsewhere count gaps where the next callback arrives.
    const gaps = frames
      .slice(1)
      .flatMap((t, i) =>
        t > start && (overlap ? frames[i] < end : t <= end) ? [t - frames[i]] : [],
      )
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
  // A solo vote immediately returns to the lobby.
  const voted = fen ? m.waiting : m.chosen
  assert(voted >= m.click && m.board >= m.caption && m.caption >= ending)
  if (fen) assert(m.slip <= m.hole && m.hole < m.defeat)
  const during = programs?.filter(([t]) => t >= (m.hole ?? ending) && t < m.reveal)
  const packetGaps = packets
    ?.slice(1)
    .flatMap((t, i) => (t > m.slip && t <= m.caption ? [t - packets[i]] : []))
  return {
    approach: fen ? band(m.working, m.hole) : undefined,
    plunge: fen ? band(m.hole, m.defeat, true) : undefined,
    plungeMs: fen ? Math.round(m.defeat - m.hole) : undefined,
    plungeFrames: fen ? frames.filter((t) => t >= m.hole && t < m.defeat).length : undefined,
    packetGapMs: packetGaps && Math.round(Math.max(...packetGaps)),
    compiles: during?.filter(([, kind]) => kind === 'compile').length,
    links: during?.filter(([, kind]) => kind === 'link').length,
    firstUses: during?.filter(([, kind]) => kind === 'firstUse').length,
    captionMs: Math.round(m.caption - ending),
    holdMs: Math.round(m.board - m.caption),
    voteMs: Math.round(voted - m.click),
    tally: m.tally ? band(m.tally, m.siege ?? ending) : null,
    ending: band(ending, m.reveal),
    reveal: band(m.reveal, m.reveal + 2150),
    settled: band(m.reveal + 2150, m.click),
  }
}

const game = await browserGame({ staged: true, seed: 20 })
const room = game.room
const d = await driver(game, {
  disableGpu: process.env.GPU_MODE === 'cpu',
  prepareContext: (ctx) => process.env.PROGRAMS === '1' && ctx.addInitScript(watchPrograms),
})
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
    if (fen) {
      await page.click('#ready')
      await page.click('#solo-continue')
      await phase([a], 'working')
      await page.waitForSelector('#play:visible')
      await page.waitForSelector('#shift-ribbon', { state: 'hidden', timeout: 15000 })
      // Spawn the usual dusk wildlife and wisps. Seed the footing at
      // the bank, then let movement and the real ice fracture run.
      room.advance(a.s.deadline - a.s.now - a.s.shiftDuskMs + 3000)
      const bank = { x: pond.x, z: pond.z + 8 }
      room.pose(0, bank.x, bank.z, 0, iceSeeds.third)
      await until(() => a.s.dusk && dist(a.p, bank) < 0.12)
    } else await ready([a])
    await agree([a], (p) => Object.keys(p.s.stats).length === count)
    if (!fen)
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
            slaps: 5 + ((i * 7) % 17),
            ride: i % 3 === 1 ? 42.8 : 18.5,
            horseRides: i % 5,
            nearDeaths: i % 3,
            rescues: 1 + (i % 4),
          })
      })
    if (!fen && setup.indoor) {
      room.pose(0, entry.x, entry.z)
      await agree([a], (p) => indoors(p.p))
    }
    await sleep(850)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await sleep(450)
    await page.evaluate(measure, fen)
    await sleep(400)
    if (fen) {
      await keys(a, 'w')
      await until(() => a.p.slip || !a.p.hp)
      await keys(a)
    } else if (!early) {
      // Skip to the last bell but keep the full 6.5 seconds of the tally.
      room.advance(room.s.deadline - room.s.now + 5)
      await phase([a], 'tally')
      if (name !== 'vacation') {
        await phase([a], 'siege', 12000)
        await sleep(850)
      }
    }
    if (!win && !fen)
      room.change((s, crew) => {
        for (const p of crew) hurt(s, p, p.hp)
      })
    if (name === 'freedom')
      room.change((s) => {
        s.enemies.find((e) => e.kind === 'santa').hp = s.retreat
      })
    await phase([a, ...guests], win ? name : 'defeat', 12000)
    if (fen) {
      const hole = a.s.iceHoles.fen
      assert.equal(hole?.victim, a.id)
      assert(a.s.started - hole.at >= ice.plungeTime)
      assert.equal(a.s.stats[a.id].nearDeaths, 1)
    }
    if (win)
      for (const g of guests)
        g.peer.command({ type: 'best', data: { round: room.s.round, score: 0 } })
    await page.waitForSelector('#again:visible', { timeout: 15000 })
    await sleep(3400)
    await page.click('#again')
    if (fen) await phase([a], 'waiting')
    else await page.waitForSelector('#again.chosen')
    await sleep(220)
    const data = await page.evaluate(() => window.finishMeasurement())
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    assert(data.visible)
    assert.equal(await page.locator('#crew-scores tbody td').count(), count * 9)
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
