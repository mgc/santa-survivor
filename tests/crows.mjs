import { browserGame } from './browser-game.mjs'
// The ordinary seeded room rolls a flock on its second dawn. Skip the
// uneventful shifts and the hike, then run the whole encounter in real time.
import { execFileSync } from 'node:child_process'
import { frames } from './sampling.mjs'
import { arch } from '../src/game/yard.ts'
import { crowPose, crowRoosts, crowRadius } from '../src/game/crows.ts'
import {
  agree,
  assert,
  dist,
  driver,
  folder,
  go,
  gpu,
  key,
  keys,
  look,
  phase,
  ready,
  save,
  shots,
  sleep,
  tune,
  until,
} from './driver.mjs'

// Keep the actual transitions and short-lived flashes received on both
// peers. Taking a screenshot must not cost the test a dive or a hit.
function watch(seat) {
  const legs = [],
    current = [],
    events = new Map()
  seat.flight = { legs, events, dives: [] }
  seat.observe = (s) => {
    if (s?.phase !== 'working' || s.day !== 2) return
    for (const c of s.crows) {
      if (current[c.id]?.mode !== c.mode) {
        current[c.id] = c
        legs.push(c)
        if (c.mode === 'dive') seat.flight.dives.push(c)
      }
    }
    for (const f of s.flashes) if (f.kind === 'caw' || f.kind === 'crowHit') events.set(f.id, f)
  }
}

async function calls(seat) {
  return seat.page.evaluate(() =>
    window.readCues().filter((e) => /^caw($|-)/.test(e.name) || (e.name === 'wings' && !e.offset)),
  )
}

// Add a seek index without transcoding the WebGL canvas and Web Audio mix.
async function film(page, seconds) {
  const { sample } = await page.evaluate(() => window.readAudio())
  const file = 'crows.webm'
  execFileSync(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-i', 'pipe:0', '-c', 'copy', '-y', folder + file],
    {
      input: Buffer.from(sample, 'base64'),
    },
  )
  const { streams, format } = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-show_format',
      '-count_packets',
      '-of',
      'json',
      folder + file,
    ]),
  )
  const video = streams.find((s) => s.codec_type === 'video')
  const audio = streams.find((s) => s.codec_type === 'audio')
  const frames = Number(video.nb_read_packets)
  assert.deepEqual([video.width, video.height, audio.channels], [1440, 900, 2])
  assert(Math.abs(Number(format.duration) - seconds) < 0.4, 'Incomplete flight recording')
  assert(frames > seconds * 20, 'Too few frames · ' + frames)
  return { file, seconds, frames, bytes: Number(format.size), seat: 'Red' }
}

const game = await browserGame({ staged: true, mapSeed: 0 })
const d = await driver(game, { audio: true, prepareSeat: watch })
const crew = d.crew
const both = (test, why, timeout = 5000) => agree(crew, test, timeout, why)
const perched = (a) => a.s.crows.length === 3 && a.s.crows.every((c) => c.mode === 'perch')
const seconds = (ms) => +(ms / 1000).toFixed(3)
const round = (n) => +n.toFixed(2)
try {
  const [red, blue] = await d.pair(1440, 900)
  const room = game.room
  const report = {
    mode: 'crows',
    seed: 628,
    clock: 'isolated fixture',
    renderers: await Promise.all(crew.map(gpu)),
    days: [],
    views: [],
    checks: [],
  }
  const check = (message) => {
    report.checks.push(message)
    console.log('✓', message)
  }
  async function dawn(day) {
    room.advance(room.s.deadline - room.s.now + 35)
    await phase(crew, 'tally')
    // A wingbeat can still start during the final dive while the players
    // are reading the clock. Take the baseline once both see the bell.
    const atBell = await Promise.all(crew.map(calls))
    room.advance(tune.tally + 40)
    if (day === 2) {
      await phase(crew, 'snowflake')
      await red.page.click('[data-node="barricade"]')
      await red.page.click('[data-buy="barricade"]')
      await both((a) => a.s.chosen.barricade, 'first night Barricade purchase')
      await Promise.all(crew.map((a) => a.page.click('[data-ready]')))
    }
    await both((a) => a.s.phase === 'working' && a.s.day === day, 'dawn ' + day)
    await Promise.all(crew.map((a) => a.page.waitForSelector('#play:visible')))
    assert.deepEqual(red.s.crows, blue.s.crows)
    report.days.push({ day, weather: red.s.weather, count: red.s.crows.length })
    return atBell
  }
  async function frameRoosts() {
    // Look up the arch between the spruces. Blue can see the swoop from
    // safety. Red has a straight path through the clearing and back out.
    room.pose(0, arch.x, arch.z + 13.4, red.p.yaw)
    room.pose(1, arch.x - 2, arch.z + 15.4, blue.p.yaw)
    await both((a) => a.p.z < arch.z + 16, 'at Timber Run')
    await Promise.all(
      crew.map((a) => a.page.locator('#shift-ribbon').waitFor({ state: 'hidden', timeout: 15_000 })),
    )
    await Promise.all(crew.map((a) => key(a, 'j')))
    await Promise.all([look(red, 0, -165), look(blue, 0.13, -148)])
    await Promise.all(crew.map((a) => a.page.waitForSelector('#note', { state: 'hidden' })))
    await red.page.bringToFront()
    await sleep(320)
  }

  await ready(crew)
  assert(crew.every((a) => a.s.crows.length === 0))
  report.days.push({ day: 1, weather: red.s.weather, count: 0 })
  await Promise.all(crew.map((a) => key(a, 'k')))
  await dawn(2)
  await frameRoosts()
  assert(crew.every(perched))
  assert.deepEqual(
    red.s.crows.map((c) => c.id),
    [0, 1, 2],
  )
  report.perches = red.s.crows.map((c) => {
    const p = crowPose(c, red.s.now)
    assert(p.y > 3 && dist(p, crowRoosts[c.id]) < 0.1)
    return [round(p.x), round(p.y), round(p.z)]
  })
  for (const a of crew) assert.deepEqual(await calls(a), [])
  check('Both players see the same three crows on the arch at dawn. No calls while perched.')

  await red.page.evaluate(() => window.beginSample(document.querySelector('#yard')))
  const start = Date.now()
  async function capture(name) {
    report.views.push({
      name,
      seconds: seconds(Date.now() - start),
      x: round(red.p.x),
      z: round(red.p.z),
      hp: red.p.hp,
      modes: red.s.crows.map((c) => c.mode),
    })
    await shots(crew, name)
  }
  const first = (mode) => red.flight.legs.find((c) => c.mode === mode)
  const at = (ms) => until(() => red.s.now >= ms, 5000, 'waiting for flight')
  await capture('perched')
  await sleep(620)
  await keys(red, 'w')
  await until(() => first('rise'), 2500, 'lift off')
  const rise = first('rise')
  await until(() => red.p.z < arch.z + 8.2, 2100, 'reach the clearing')
  await keys(red)
  await capture('rise')
  await both((a) => a.s.crows.every((c) => c.mode !== 'perch'), 'all three airborne')
  await at(rise.start + 735)
  await capture('flight')
  await until(() => first('circle'), 2800, 'circling')
  await capture('circle')
  await both((a) => a.flight.dives.length, 'first dive')
  const dive = red.flight.dives[0]
  assert.deepEqual(dive, blue.flight.dives[0])
  await at(dive.hitAt - 515)
  await capture('swoop')
  await both((a) => a.s.players[red.p.id].hp < 100 && a.s.blood.length, 'first contact')
  await capture('hit')
  assert.equal(red.p.hp, 85)
  assert.equal(blue.p.hp, 100)
  assert.deepEqual(red.s.blood, blue.s.blood)
  assert.equal(red.s.blood[0][6], 15)
  const hit = [...red.flight.events.values()].find((f) => f.kind === 'crowHit')
  assert.equal(hit.victimId, red.p.id)
  assert.equal(hit.crowId, dive.id)
  assert(dist(red.s.crows[dive.id].mark, red.p) < 1)
  assert(Math.abs(hit.at - dive.hitAt) < 120, 'late contact')
  assert(hit.at > rise.start && hit.at - rise.start < 4500, 'late first dive')
  report.hit = {
    crow: hit.crowId,
    damage: 15,
    victim: 'Red',
    fromRiseMs: hit.at - rise.start,
    timingErrorMs: hit.at - dive.hitAt,
    spill: red.s.blood[0].slice(2),
  }
  check('The first dive strikes Red for 15 HP. Both seats receive the same blood mark.')
  await at(dive.hitAt + 270)
  await capture('climb')

  // Evade the next pass with normal movement. No fixture edits or time
  // jumps from the first frame of the recording until the flock is calm.
  await until(() => red.flight.dives.length > 1, 4500, 'second dive')
  const next = red.flight.dives[1]
  await until(() => red.s.crows[next.id].mark, 2000, 'crow commits to the pass')
  const mark = red.s.crows[next.id].mark
  assert(dist(mark, red.p) < 1)
  await keys(red, 's')
  await at(next.hitAt)
  const miss = dist(mark, red.p)
  assert(miss > crowRadius)
  await capture('dodge')
  await go(red, arch.x, arch.z + 15)
  await until(() => first('return'), 6500, 'flight home')
  await at(first('return').start + 1010)
  await capture('return')
  await both(perched, 'back on the arch', 9000)
  assert.deepEqual(red.s.crows, blue.s.crows)
  assert.deepEqual(red.flight.legs, blue.flight.legs)
  assert.deepEqual(red.flight.events, blue.flight.events)
  for (const c of red.s.crows) {
    const states = red.flight.legs.filter((q) => q.id === c.id).map((q) => q.mode)
    for (const mode of ['rise', 'circle', 'return']) assert(states.includes(mode))
    assert.equal(states.at(-1), 'perch')
    assert(dist(crowPose(c, red.s.now), crowRoosts[c.id]) < 0.1)
  }
  assert(crew.every((a) => a.s.blood.length === 1 && a.p.hp > 0))
  assert.equal(blue.p.hp, 100)
  const flashes = [...red.flight.events.values()]
  assert.equal(flashes.filter((f) => f.kind === 'crowHit').length, 1)
  const voices = flashes.filter((f) => f.kind === 'caw')
  assert.deepEqual(
    voices.slice(0, 3).map((f) => f.crowId),
    [0, 1, 2],
  )
  assert.equal(voices.length, 3 + red.flight.dives.length)
  report.calls = voices.map((f) => ({ crow: f.crowId, fromRiseMs: f.at - rise.start }))
  report.dodge = {
    crow: next.id,
    movedMetres: round(miss),
    hp: red.p.hp,
    dives: red.flight.dives.length,
  }
  check('Red backs away from the second dive. Both elves survive and all three crows return.')

  const quiet = Date.now()
  const before = await Promise.all(crew.map(calls))
  await go(red, arch.x, arch.z + 13.4)
  await sleep(750)
  await capture('settled')
  await sleep(900)
  assert(crew.every(perched))
  await red.page.evaluate(() => window.endSample())
  const elapsed = seconds(Date.now() - start)
  assert.deepEqual(await Promise.all(crew.map(calls)), before)
  report.quietMs = Date.now() - quiet
  report.sounds = before.map((events, i) => {
    const caws = events.filter((e) => e.name.startsWith('caw'))
    const wings = events.filter((e) => e.name === 'wings')
    assert(caws.length >= 3)
    assert(wings.length >= 1)
    if (!i) {
      assert.equal(caws.length, voices.length)
      assert(wings.length >= 4)
    }
    assert(events.every((e) => e.state === 'running' && !e.loop))
    return {
      seat: crew[i].p.name,
      caws: caws.length,
      wings: wings.length,
      cues: events.map((e) => [e.name, seconds(e.at - start), round(e.rate)]),
    }
  })
  check('Caws and wing beats play during flight. The perched flock stays quiet.')
  report.mix = await film(red.page, elapsed)

  // Re-enter on foot, then keep strafing at normal speed. The first
  // encounter above proves Red can make a late escape. This time crossing
  // the bird's original line of attack should not be enough.
  const count = red.flight.dives.length
  await look(red, 0)
  await go(red, arch.x, arch.z + 7.25, 0.21)
  await both((a) => a.flight.dives.length > count, 'next encounter', 5500)
  const incoming = red.flight.dives[count]
  assert(incoming.aim && !incoming.mark)
  await keys(red, 'd')
  await until(() => red.s.crows[incoming.id].mark, 2000, 'change of course')
  const tracking = red.s.crows[incoming.id]
  assert.deepEqual(tracking.aim, incoming.aim)
  const speed = Math.hypot(red.p.vx, red.p.vz)
  assert(Math.abs(speed - tune.speed) < 0.05)
  const led = dist(tracking.aim, tracking.mark)
  assert(led > 4)
  await at(incoming.hitAt - 335)
  await shots(crew, 'tracking')
  await both((a) => a.s.blood.length === 2, 'contact at a run', 920)
  await keys(red)
  const spill = red.s.blood[1]
  assert.deepEqual(blue.s.blood[1], spill)
  assert.equal(spill[6], 15)
  assert(Math.abs(spill[1] - incoming.hitAt) < 110)
  const contact = { x: spill[2] / 100, z: spill[3] / 100 }
  assert(dist(tracking.mark, contact) <= crowRadius + 0.01)
  report.runner = {
    speed: round(speed),
    travelled: round(dist(contact, incoming.aim)),
    correction: round(led),
    finalApproachMs: tracking.hitAt - tracking.lockedAt,
    damage: spill[6],
  }
  await shots(crew, 'runner')
  check('The returning flock catches Red running straight at full speed for 15 HP.')

  // Stand together in the clearing for several complete passes. Measure
  // both clients with the recorder stopped and no screenshots in flight.
  await go(blue, arch.x + 1, arch.z + 7.3)
  await Promise.all([look(red, -1.26), look(blue, 1.27)])
  await at(incoming.hitAt + 2570)
  await shots(crew, 'sharing')
  await at(incoming.hitAt + 3700)
  const begin = red.s.now
  const windows = await Promise.all(crew.map((a) => frames(a.page, 10000)))
  const untilNow = red.s.now
  await sleep(160)
  const contacts = (a) =>
    [...a.flight.events.values()].filter(
      (f) => f.kind === 'crowHit' && f.at >= begin && f.at <= untilNow,
    )
  const strikes = contacts(red)
  assert.deepEqual(strikes, contacts(blue))
  assert(strikes.length >= 4)
  assert.equal(new Set(strikes.map((f) => f.victimId)).size, 2)
  for (const [i, hit] of strikes.entries()) {
    if (!i) continue
    assert.notEqual(hit.crowId, strikes[i - 1].crowId)
    assert.notEqual(hit.victimId, strikes[i - 1].victimId)
  }
  assert(windows.every((q) => q.visible && q.ms >= 10000))
  report.shared = {
    windows,
    hits: strikes.map((f) => ({
      seconds: seconds(f.at - begin),
      bird: f.crowId,
      elf: red.s.players[f.victimId].name,
    })),
  }
  check('Both views agree on the alternating attacks during ten seconds of sustained flight.')

  const dayThreeCalls = await dawn(3)
  for (const [seat, cues] of dayThreeCalls.entries())
    assert(cues.length >= before[seat].length + 4, 'second takeoff and dive')
  assert(crew.every((a) => perched(a) && !a.s.blood.length))
  const lastCalls = await dawn(4)
  await frameRoosts()
  assert(crew.every((a) => !a.s.crows.length && !a.s.blood.length))
  assert.deepEqual(await Promise.all(crew.map(calls)), lastCalls)
  await shots(crew, 'empty')
  check('Day three clears the snow marks. Day four leaves the same overlook quiet.')
  assert.deepEqual(d.errors, [])
  await save('crows', { ...report, network: d.network(), errors: d.errors })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
