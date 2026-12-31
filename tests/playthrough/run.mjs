import { readdir, writeFile } from 'node:fs/promises'
import { cpus, loadavg } from 'node:os'
import { browserGame } from '../browser-game.mjs'
import { assert, driver, keys, gpu, until, sleep, folder, go, look, use } from '../driver.mjs'
import { starter } from '../parcel.mjs'
import { wood, chest } from '../../src/game/yard.ts'
import { santaStats, rulesFor } from '../../src/game/tuning.ts'
import { checkWisps } from './visibility.mjs'
import { siege } from './siege.mjs'
import { tow, fen, ice } from './field.mjs'
import { tracing } from './trace.mjs'
import { profilers } from './profile.mjs'
import { probe } from './probe.mjs'
import { helpers, controls, traffic } from './crew.mjs'
import { wire } from './wire.mjs'
import { analyze, transitions } from './stats.mjs'

const count = Number(process.env.SEATS ?? 10)
const scenario = process.env.SCENARIO ?? 'playthrough'
const quick = ['battle', 'field', 'ice'].includes(scenario)
const field = scenario === 'field' || scenario === 'playthrough'
const trace = process.env.TRACE === '1'
const width = Number(process.env.VIEW_WIDTH || 1440),
  height = Number(process.env.VIEW_HEIGHT || 900)
const rate = Number(process.env.RATE ?? 1)
const full = scenario === 'playthrough'
const timers = process.env.GPU_TIMERS === '1'
const duration = Number(process.env.FIGHT_SECONDS ?? 150)
const build = process.env.BROWSER_BUILD ?? 'dist-game'
assert(Number.isFinite(duration) && duration >= 10)
assert(Number.isFinite(rate) && rate >= 1)
if (trace) assert(!quick, 'Tracing requires the opening shift and the first vote')
assert(Number.isInteger(count) && count >= 2 && count <= 10)
if (field || scenario === 'ice') assert.equal(count, 10)
assert(['playthrough', 'battle', 'field', 'ice', 'transitions'].includes(scenario))
const difficulty = process.env.DIFFICULTY ?? 'easy'
assert(['easy', 'medium', 'hard'].includes(difficulty))
const draws = process.env.DRAWS === '1'
const game = await browserGame({ seed: 628, mapSeed: Number(process.env.MAP_SEED ?? 1) })
const { room } = game
game.attach = async (page, observe) => {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Runtime.enable')
  await cdp.send('Runtime.addBinding', { name: 'notice' })
  cdp.on('Runtime.bindingCalled', ({ name, payload }) => {
    if (name === 'notice') observe(JSON.parse(payload))
  })
  if (process.env.GRAPHICS_LOW === '1')
    await page.addInitScript(() => localStorage.setItem('santa-survivor:low-graphics', 'yes'))
  if (process.env.STILLS === '1') await page.addInitScript(checkWisps)
  await page.addInitScript(probe, { relay: room.url, gpu: timers, draws, ice: scenario === 'ice' })
}
const d = await driver(game)
let march,
  stop = false
try {
  // Start every replica before the first vote. The coordinator lives in
  // this process so only the fixture can stage positions and skip time.
  const host = await room.join()
  const a = await d.open(game.url + '#' + room.roomId, 0, width, height)
  if (process.env.OVERRIDE_CSS) await a.page.addStyleTag({ content: process.env.OVERRIDE_CSS })
  const traces = trace ? await tracing(a.page, folder) : null
  if (rate !== 1) {
    const cdp = await a.ctx.newCDPSession(a.page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
  }
  const profiles = process.env.PROFILE_CPU === '1' && (await profilers(d.browser, a.page, folder))
  const client = traffic(room.sockets.at(-1))
  const publisher = traffic(room.sockets[0])
  const worker = (await readdir(build + '/assets')).find((file) => /^worker-.*\.js$/.test(file))
  assert(worker)
  const bots = await helpers(d.browser, game.url, {
    count: count - 2,
    worker: '/assets/' + worker,
    relay: room.url,
    room: room.roomId,
  })
  await until(() => room.crew.length === count)
  await a.page.bringToFront()
  const measured = a.page.workers().find((w) => w.url().includes('/assets/worker-'))
  assert(measured, 'Missing simulation worker')
  const timeline = () =>
    measured.evaluate(() => {
      const measures = performance.getEntriesByType('measure')
      return {
        at: performance.now(),
        marks: performance.getEntriesByType('mark').length,
        measures: measures.length,
        subduction: measures.filter((entry) => entry.name.includes('subduction_core::')).length,
      }
    })
  const begin = await timeline()
  const view = await gpu(a)
  // The optional CBOR audit runs after each timing window.
  const payload = process.env.WIRE === '1' ? await wire(room, folder) : null
  const segments = {}
  const now = () => a.page.evaluate(() => performance.now())
  const sample = async (name, action) => {
    const load = loadavg()[0]
    if (profiles) await profiles.start()
    payload?.start()
    const before = room.bytes,
      previous = client(),
      leader = publisher()
    const start = await now()
    await action()
    const end = await now()
    const current = client()
    segments[name] = {
      start,
      end,
      load,
      bytes: room.bytes - before,
      down: current.down - previous.down,
      up: current.up - previous.up,
      host: publisher().up - leader.up,
      packets: current.packets - previous.packets,
      wire: payload?.stop(name),
    }
    if (profiles) await profiles.stop(name)
    if (process.env.GRAPHICS_LOW === '1')
      segments[name].resolution = await a.page.evaluate(() => {
        const { width, height } = document.querySelector('#yard')
        return { width, height }
      })
    console.log(name, Math.round(end - start), room.s.phase, room.s.enemies[0]?.hp)
  }
  if (room.s.difficulty !== difficulty) {
    host.send('difficulty', { choice: difficulty })
    await until(() => room.s.difficulty === difficulty && a.s.difficulty === difficulty)
  }
  const controlsForPeers = controls(room, host, bots, a.id)
  console.log(count, view)
  assert.equal(room.sockets.length, count)
  await sleep(800)
  if (!quick) await sample('lobby', () => sleep(5000))
  await controlsForPeers.ready()
  await until(() => room.crew.filter((p) => p.ready).length === count - 1)
  if (!quick) await traces?.start('start')
  await a.page.click('#ready')
  const phase = (key) =>
    until(
      () => a.s.phase === key && room.s.phase === key,
      15000,
      () => key + ' missing, got ' + a.s.phase + ' ' + room.s.phase,
    )
  await phase('working')
  assert.equal(room.s.dayCrew, count)
  march = (async () => {
    while (!stop) {
      await controlsForPeers.move()
      await sleep(99)
    }
  })()
  if (!quick) {
    await sleep(1600)
    await traces?.stop('start')
  }
  if (full) {
    await sample('gather', async () => {
      await starter(a, wood, 4)
      await go(a, chest.x, -4.26)
      await look(a, 0)
      await use(a)
      await until(() => room.s.stock.wood === 4)
    })
    await go(a, 0, 12)
    await sample('yard', async () => {
      for (let i = 0; i < 8; i++) {
        await keys(a, i % 2 ? 'a' : 'd')
        await sleep(1110)
      }
      await keys(a)
    })
  }
  // Skip quiet minutes, keeping the same crew through each morning vote.
  while (room.s.day < room.s.days) {
    const old = room.s.day
    if (scenario === 'ice' && old === 3) {
      await ice(a, room, sample)
      break
    }
    if (field && old === 3) {
      await tow(a, room, sample, process.env.UNHITCHED !== '1')
    }
    if (field && old === 4) await fen(a, room, sample)
    room.advance(room.s.deadline - room.s.now + 1)
    await phase('tally')
    if (!quick && old === 1) {
      await sleep(6800)
      await traces?.start('upgrades')
      await phase('snowflake')
    } else room.advance(room.s.deadline - room.s.now + 1)
    if (room.s.phase === 'snowflake') {
      await phase('snowflake')
      if (!quick && old === 1) {
        await sample('upgrades', () => sleep(4500))
        await traces?.stop('upgrades')
      }
      await controlsForPeers.ready()
      await a.page.click('#snowflake [data-ready]')
    }
    await phase('working')
    assert.equal(room.s.day, old + 1)
    if ((full || scenario === 'transitions') && old === 1) await sleep(2000)
  }
  const battle = scenario !== 'field' && scenario !== 'ice'
  if (battle) await siege(a, room, sample, phase, { count, quick, traces, duration, width, height })
  await sleep(600)
  const expected = santaStats(rulesFor(room.s), count)
  assert.equal(room.s.difficulty, difficulty)
  const report = {
    scenario,
    difficulty,
    days: room.s.days,
    mapSeed: room.s.mapSeed,
    draws,
    stress: process.env.STRESS === '1',
    rate,
    timers,
    override: process.env.OVERRIDE_CSS,
    cpuProfile: !!profiles,
    trace,
    browser: d.browser.version(),
    cpu: cpus()[0].model,
    view,
    endView: await gpu(a),
    count,
    expected,
    segments,
    timeline: [begin, await timeline()],
    result: room.s.phase,
    helpers: await bots.report(),
    errors: d.errors,
    ...(await a.page.evaluate(() => window.results())),
  }
  await writeFile(folder + 'samples.json', JSON.stringify(report))
  const summary = analyze(report)
  console.table(
    Object.fromEntries(
      Object.entries(summary).map(([name, v]) => [
        name,
        {
          sec: v.seconds,
          fps: v.fps,
          p95: v.cpu.p95,
          gpu: v.gpu?.p95,
          worst: v.interval.max,
          over25: v.over25,
          hz: v.hz,
          net: v.clientInKBs,
          moving: v.moving,
          hp: v.santa[1],
          minions: v.minions?.max,
          draws: v.draws?.p50,
          triangles: v.triangles?.p50,
          shots: v.shots,
        },
      ]),
    ),
  )
  await writeFile(folder + 'transitions.json', JSON.stringify(transitions(report), null, 2) + '\n')
  await writeFile(folder + 'summary.json', JSON.stringify(summary, null, 2) + '\n')
  assert(report.visible)
  assert.equal(report.helpers.length, count - 2)
  assert(report.helpers.every((seat) => !seat.error))
  assert.deepEqual(d.errors, [])
  assert(Object.values(summary).every((row) => row.crew === count))
  if (battle && duration >= 25) assert(summary.battle.santa[1] < summary.battle.santa[0])
  if (report.stress && battle) {
    assert(summary.approach.bodies >= 51)
    assert(summary.approach.enemies.max >= 10)
  }
  if (timers) for (const row of Object.values(summary)) assert(row.gpu?.n > 0)
  if (payload) for (const { wire } of Object.values(segments)) assert(wire.poses > 0)
  if (scenario === 'ice') {
    const { start, end } = segments.ground
    const view = report.snapshots.filter((v) => v.at >= start && v.at < end)
    assert(view.every((v) => v.ice === 0 && v.shards === 12 && v.alive === 9))
    assert.equal(summary.harvest.shots, 2)
  }
  if (field) {
    const ride = segments.tow ?? segments.horse
    const seats = report.snapshots.filter((v) => v.at >= ride.start && v.at < ride.end)
    assert(seats.length > 100)
    assert(seats.every((v) => v.saddle === 2 && v.seat === 'front'))
    if (segments.tow) {
      assert(seats.every((v) => v.riders === 2 && v.carried === 2 && v.wood === 4))
      const rig = report.snapshots.filter((v) => v.at >= ride.start && v.rope !== undefined)
      assert(
        rig.every((v) => v.rope <= 4.51),
        'Stretched hitch after staging the crew',
      )
    }
    assert((summary.tow ?? summary.horse).speed.max > 13)
    assert.equal(summary.fen10.wisps.mean, 10)
    assert.equal(summary.fen0.wisps.mean, 0)
    if (process.env.STILLS === '1') {
      assert(report.wispDraws, 'The WebGL visibility probe did not run')
      const { start, end } = segments.fen10
      const draws = report.wispDraws.filter((v) => v.at >= start && v.at < end)
      assert(draws.length > 100 && draws.every((v) => v.instances === 2250 && v.visible === 10))
      const empty = segments.fen0
      assert(!report.wispDraws.some((v) => v.at >= empty.start && v.at < empty.end))
    }
  }
} catch (error) {
  await d.debug()
  throw error
} finally {
  stop = true
  try {
    await march
  } finally {
    await d.browser.close()
    await game.close()
  }
}
