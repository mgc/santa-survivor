import { browserGame } from './browser-game.mjs'
// Two independent Web Audio destinations in a private room. The fixture
// supplies a saw, a wand, one load of wood and listening positions. Queueing,
// unloading, boosting and both production cycles run on the normal clock.
import { execFileSync } from 'node:child_process'
import { stat } from 'node:fs/promises'
import {
  agree,
  assert,
  dist,
  driver,
  folder,
  gpu,
  key,
  look,
  ready,
  save,
  sleep,
  until,
} from './driver.mjs'
import { chest, mill } from '../src/game/yard.ts'

const game = await browserGame({ staged: true })
const d = await driver(game, { audio: true })
const crew = d.crew
const layers = ['clockwork', 'flywheel']
const readings = {}
const checks = []
const note = (message) => {
  checks.push(message)
  console.log('✓', message)
}
const both = (test, why, timeout = 4000) => agree(crew, test, timeout, why)
const probe = (a) =>
  a.page.evaluate((layers) => {
    const mixRms = window.mixRms()
    return layers.map((name) => {
      const voice = window.playing(name)
      return voice && { ...voice, master: window.mixer(name).at(-1), mixRms }
    })
  }, layers)
const rounded = (v) => +v.toFixed(6)
const audible = (v) => v.level > 0.01 && v.rms > 0.0001 && v.master > 0.8
const quiet = (v) => v.level < 0.0001 && v.rms < 0.00002
// Listen through the actual gain/pan envelopes and allow the analyser's
// sample window to fill. Never infer the result from the room clock.
async function measure(a, label, test) {
  const end = Date.now() + 2300
  let voices
  for (;;) {
    voices = await probe(a)
    if (voices.every((v, i) => v?.loop && test(v, i))) break
    if (Date.now() > end) throw Error(label + ' ' + JSON.stringify(voices))
    await sleep(35)
  }
  const row = { seat: a.p.name, metres: +dist(a.p, mill).toFixed(2) }
  for (const field of ['level', 'pitch', 'pan', 'rms'])
    row[field] = voices.map((v) => rounded(v[field]))
  row.master = rounded(voices[0].master)
  row.mixRms = rounded(voices[0].mixRms)
  readings[label] = row
  return voices
}

try {
  const [red, blue] = await d.pair()
  await ready(crew)
  const t = game.room
  const r = red.page
  const position = async (dx, dz) => {
    const x = mill.x + dx,
      z = mill.z + dz
    t.pose(1, x, z)
    await until(() => dist(blue.p, { x, z }) < 0.25, 2000, 'Blue listening position')
    await sleep(360)
  }
  t.pose(0, mill.x, mill.z + 1.75)
  t.pose(1, chest.x, chest.z + 1.7)
  t.change((s, [a, b]) => {
    s.stock.wood = 0
    a.hand = { kind: 'saw', id: ++s.serial }
    b.hand = { kind: 'bundle', id: ++s.serial, items: Array(4).fill('wood') }
  })
  await both((a) => a.p.hand, 'equipment')
  await Promise.all(
    crew.map((a) => a.page.waitForFunction(() => window.mixer('forest')?.[0] > 0.04)),
  )
  await key(red, 'k') // Leave the workshop and weather in the recording.
  await key(red, 'Tab')
  await r.click('[data-quantity="1"]')
  await r.locator('#quantity').filter({ hasText: '2' }).waitFor()
  await r.click('[data-queue="car"]')
  await both((a) => a.s.mill.queue[0]?.qty === 2 && !a.s.mill.running, 'waiting for stock')
  await sleep(500)
  for (const a of crew) assert.deepEqual(await probe(a), [null, null])
  note('Two waiting cars and no wood produce no mill loops on either seat.')

  await r.bringToFront()
  await r.evaluate(() => window.beginSample(document.querySelector('#yard')))
  const start = Date.now()
  await sleep(420)
  await key(blue, 'e')
  await both((a) => a.s.mill.running?.kind === 'car', 'Blue unloads the wood')
  const first = red.s.mill.running.id
  await Promise.all(crew.map(probe))
  await sleep(680)
  const near = await measure(red, 'chute', (v) => audible(v) && v.level > 0.22)
  assert(near[1].pitch > near[0].pitch * 1.08)
  await measure(blue, 'west', (v, i) => audible(v) && v.pan > 0.35 && v.level < near[i].level * 0.8)
  await position(3.6, 1.8)
  // The mill is far to Blue's left even with the camera pulled back.
  const east = await measure(
    blue,
    'east',
    (v, i) => audible(v) && v.pan < -0.6 && v.level > near[i].level * 0.75,
  )
  await look(blue, Math.PI)
  await measure(blue, 'turned', (v) => audible(v) && v.pan > 0.35)
  await look(blue, 0)
  note('Two audible layers turn at distinct rates. Pan follows listener position and camera.')

  await position(-18, 6)
  await measure(blue, 'receding', (v, i) => audible(v) && v.level < east[i].level * 0.25)
  await position(-34, 6)
  await measure(blue, 'distant', quiet)
  await measure(red, 'stillNear', audible)
  await position(3.6, 1.8)
  await measure(blue, 'returned', audible)
  await key(blue, 'n')
  await measure(blue, 'muted', (v) => v.master < 0.0001 && v.level > 0.2 && v.mixRms < 0.00001)
  await measure(red, 'otherSeat', audible)
  await key(blue, 'n')
  await measure(blue, 'restored', (v) => audible(v) && v.mixRms > 0.001)
  note('Both layers fade out at a distance. Each player controls their own mute.')

  const before = red.s.mill.running.finish
  assert.equal(red.s.mill.running.id, first)
  await key(red, 'c')
  await both((a) => a.s.mill.running?.lastBoost > 0, 'saw boost')
  assert(red.s.mill.running.finish < before)
  const faster = (v, i) => audible(v) && v.pitch > near[i].pitch + 0.045
  await Promise.all([measure(red, 'saw', faster), measure(blue, 'heardSaw', faster)])
  const normal = (v, i) => audible(v) && Math.abs(v.pitch - near[i].pitch) < 0.015
  await measure(red, 'coasting', normal)
  note('A real saw stroke shortens the cycle and raises both pitches for both listeners.')

  await both(
    (a) => a.s.mill.output.length === 1 && a.s.mill.running && a.s.mill.running.id !== first,
    'second car',
    14000,
  )
  const second = red.s.mill.running.id
  await measure(red, 'nextCar', normal)
  // Cast from the guest. The held pose must reach the coordinator,
  // whose clock and mill pitch are then shared with both listeners.
  await position(-1.35, 1.67)
  t.change((s, [, b]) => {
    b.hand = { kind: 'wand', id: ++s.serial }
  })
  await until(() => blue.p.hand?.kind === 'wand')
  await blue.page
    .locator('#mill .punch')
    .filter({ hasText: /^Click or C to use wand$/ })
    .waitFor({ timeout: 3000 })
  const due = red.s.mill.running.finish
  await blue.page.mouse.move(640, 360)
  await blue.page.mouse.down()
  await both((a) => a.s.mill.running?.wandUntil > a.s.now, 'wand active')
  const danceStart = blue.p.activity.started
  assert(Number.isFinite(danceStart))
  const enchanted = (v, i) => audible(v) && Math.abs(v.pitch / near[i].pitch - 1.3) < 0.02
  await Promise.all([measure(red, 'wand', enchanted), measure(blue, 'casting', enchanted)])
  await sleep(980)
  // The other screen sees refreshed input but the same step of the loop.
  for (const client of crew) {
    const cast = client.s.players[blue.p.id].activity
    assert.equal(cast.kind, 'wand')
    assert.equal(cast.started, danceStart)
    assert(cast.at > danceStart)
  }
  await blue.page.mouse.up()
  await both((a) => !!a.s.mill.running && !a.s.mill.running.wandUntil, 'wand released')
  const saved = due - red.s.mill.running.finish
  assert(saved > 310 && saved < 1200, 'one continuous cast, saved ' + saved + ' ms')
  await Promise.all([measure(red, 'released', normal), measure(blue, 'ended', normal)])
  note('Holding a wand on Blue speeds up both seats by 30%. Releasing restores the original rate.')
  // Work the second job by hand too, leaving the final seconds unassisted.
  for (let i = 0; i < 7; i++) {
    await key(red, 'c')
    await sleep(320)
  }
  await both((a) => !a.s.mill.running && a.s.mill.output.length === 2, 'idle after two cars', 14000)
  assert.deepEqual(
    red.s.mill.output.map((t) => t.id),
    [first, second],
  )
  await Promise.all([measure(red, 'stopped', quiet), measure(blue, 'alsoStopped', quiet)])
  await sleep(340)
  await r.evaluate(() => window.endSample())
  const seconds = +(0.001 * (Date.now() - start)).toFixed(2)
  const counts = []
  const cues = {}
  for (const a of crew) {
    const events = await a.page.evaluate(() => window.readCues())
    const row = {}
    for (const name of [...layers, 'chop', 'mill', 'clack']) {
      const hits = events.filter((e) => e.name === name)
      assert(hits.every((e) => e.state === 'running'))
      row[name] = hits.length
      if (a === red) cues[name] = hits.map((e) => +((e.at - start) / 1000).toFixed(2))
    }
    assert.equal(row.clockwork, 1)
    assert.equal(row.flywheel, 1)
    assert.equal(row.mill, 2)
    assert(row.chop >= 1)
    assert.equal(row.clack, 2, 'one tap per toy landing in the chute')
    counts.push(row)
  }
  note('Two consecutive jobs reuse one source per layer, then fade to silence.')
  const { sample } = await r.evaluate(() => window.readAudio())
  assert(sample.length > 10000, 'Short recording · ' + sample.length + ' base64 characters')
  const file = 'mill-sound.webm'
  // Add a seek index to the original VP9/Opus streams without re-encoding.
  execFileSync(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-i', 'pipe:0', '-c', 'copy', '-y', folder + file],
    {
      input: Buffer.from(sample, 'base64'),
    },
  )
  const { size: bytes } = await stat(folder + file)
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
  assert.deepEqual([video.width, video.height, audio.channels], [1280, 720, 2])
  assert(Math.abs(Number(format.duration) - seconds) < 0.35, 'Incomplete mill capture')
  assert(frames > seconds * 20, 'Too few frames · ' + frames)
  console.log('Mill capture', { bytes, seconds, frames })
  assert.deepEqual(d.errors, [])
  await save('mill-sound', {
    mode: 'mill-sound',
    views: await Promise.all(crew.map(gpu)),
    checks,
    layers,
    readings,
    counts,
    mix: { file, seconds, frames, bytes, seat: 'Red', cues },
    network: d.network(),
    errors: d.errors,
  })
} catch (error) {
  await d.debug().catch(() => {})
  console.error(error)
  process.exitCode = 1
} finally {
  await d.browser.close()
  await game.close()
}
