// Re-read the exported movie without the recording machine or the raw takes.
// Probe both streams, then decode all frames. Older trailers have a brief
// deliberate pause to read the tally and the upgrade menu.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { hasBow } from '../../src/game/items.ts'
import { trailerCaptions } from './captions.mjs'

const path = join(process.env.EVIDENCE_DIR || '.work/evidence/review', 'santa-survivor-trailer')
const movie = path + '.mp4'
assert(
  existsSync(movie),
  `Missing ${movie}. Run pnpm record:trailer and pnpm review:trailer first, or set EVIDENCE_DIR to an existing export.`,
)
const film = JSON.parse(readFileSync(path + '.json', 'utf8'))
const data = readFileSync(movie)
assert.equal(readFileSync(path + '.vtt', 'utf8'), trailerCaptions(film.cuts))
assert.equal(createHash('sha256').update(data).digest('hex'), film.sha256)
assert(data.indexOf('moov') > 0 && data.indexOf('moov') < data.indexOf('mdat'), 'fast start')

const probe = JSON.parse(
  execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', movie]),
)
const [v, a] = probe.streams
assert.equal(probe.streams.length, 2)
assert.deepEqual(
  [v.codec_name, v.width, v.height, v.pix_fmt, v.avg_frame_rate, v.color_space],
  ['h264', 1920, 1080, 'yuv420p', '60/1', 'bt709'],
)
assert.deepEqual([a.codec_name, a.channels, a.sample_rate], ['aac', 2, '48000'])
assert(+probe.format.duration <= 90 && +v.duration <= 90 && +a.duration <= 90)
assert(Math.abs(+v.duration - +a.duration) < 1 / film.fps)
assert(Math.abs(+v.start_time - +a.start_time) < 1 / film.fps)
assert.equal(+v.nb_frames, film.frames)
assert.equal(
  film.frames,
  film.cuts.reduce((n, cut) => n + cut.frames, 0),
)
if (film.cuts.some((cut) => cut.take === 'loading')) {
  assert.equal(film.frames, 3600)
  assert.deepEqual([film.seconds, +v.duration, +a.duration], [60, 60, 60])
  let frame = 0
  for (const cut of film.cuts) {
    assert.equal(cut.frame, frame, cut.label)
    assert(Math.abs(cut.time - frame / film.fps) < 0.00001, cut.label)
    frame += cut.frames
  }
  // Check what the players did on the selected takes, including the
  // far end of the run where a collision can throw off a rider or logs.
  const logs = Object.fromEntries(film.takes.map(({ name, log }) => [name, log]))
  assert.deepEqual(logs.timber.tree.cutters, ['Red', 'Blue'])
  assert.deepEqual(logs.loading.loads, [8, 12, 16])
  const storm = Boolean(logs.downhill)
  const ride = storm ? ['sled', 'downhill'] : ['sled', 'crossing', 'riders']
  for (const name of ride) {
    assert(logs[name].path.length >= 10)
    assert(
      logs[name].path.every((p) => p.riders === 2 && p.load === 16),
      name,
    )
  }
  const { kind, forDay } = logs.workshop.present
  assert.deepEqual([kind, hasBow(logs.workshop.present), forDay], ['robot', true, 4])
  assert(logs.wolf.chase.metres > 14 && logs.wolf.chase.gap < 4)
  if (storm) {
    assert.deepEqual(logs.timber.tree.loads, [4, 4])
    assert.deepEqual(logs.falling.tree.loads, [4, 4])
    const { partner, present } = logs.workshop
    assert.notEqual(partner.id, present.id)
    assert.deepEqual([partner.kind, partner.wrap, partner.forDay], ['robot', 'fancy', 4])
    const { day, design, chosenBy, price, remaining, owned } = logs.window.upgrade
    assert.deepEqual(
      [day, design, chosenBy, price, remaining, owned],
      [4, 'bow', 'Red', 10, 0, true],
    )
    for (const { chase } of [logs.wolf, logs.skid]) {
      assert.equal(chase.weather, 'storm')
      assert(chase.partner > 13)
    }
    assert.equal(logs.powder.escape.weather, 'storm')
    assert(logs.powder.escape.blast && logs.powder.escape.hp && logs.powder.escape.cover)
    // The gameplay checks above cover complete takes. Check the actual
    // in/out points too, so a good take cannot hide a missed action.
    for (const cut of film.cuts) {
      const tick = Math.round(cut.videoSeek * film.fps)
      assert.equal(cut.videoSeek, Math.round((tick * 1000) / film.fps) / 1000, cut.label)
    }
    const events = Object.assign({}, ...film.cuts.map((cut) => cut.events))
    for (const key of [
      'axe',
      'split',
      'crash',
      'buck',
      'bundles',
      'load12',
      'load16',
      'board',
      'wrapped',
      'blueGift',
      'gift',
      'select',
      'buy',
      'ready',
      'startle',
      'slip',
      'cover',
      'blast',
      'looseRed',
      'hitRed',
      'looseBlue',
      'hitBlue',
      'looseAgain',
      'hitAgain',
      'looseLast',
      'hitLast',
    ]) {
      assert(Number.isFinite(events[key]), 'Cut missed ' + key)
    }
    assert(events.gift < events.select && events.select < events.buy && events.buy < events.cover)
    assert(!('gate9' in events || 'swing' in events || 'wave' in events || 'coal-hit' in events))
    assert.deepEqual(
      film.cuts.filter((cut) => ride.includes(cut.take)).map((cut) => cut.take),
      ride,
    )
    assert.equal(film.cuts.find((cut) => cut.take === 'wolf').anchor, 'sprint')
    assert.deepEqual(
      film.cuts.slice(-3).map((cut) => cut.anchor),
      ['looseBlue', 'looseAgain', 'sky'],
    )
    assert.equal(film.cuts.at(-3).plate, 'santa')
    assert.equal(film.cuts.at(-1).plate, 'title')
  }
  const shots = storm ? ['archers', 'arrows'] : ['volley', 'archers', 'arrows']
  for (const name of shots) {
    assert.deepEqual(
      logs[name].arrows.map((a) => a.archer),
      storm ? ['Red', 'Blue', 'Red', 'Blue'] : ['Red', 'Blue', 'Red'],
    )
    assert(
      logs[name].arrows.every((a) => a.power === 1 && a.flightMs > 0),
      name,
    )
    assert(logs[name].damage > 0)
  }
}

const result = spawnSync(
  'ffmpeg',
  [
    '-nostdin',
    '-xerror',
    '-hide_banner',
    '-nostats',
    '-v',
    'info',
    '-threads',
    '3',
    '-filter_threads',
    '2',
    '-i',
    movie,
    '-vf',
    'blackdetect=d=0.12:pix_th=0.055,freezedetect=n=-64dB:d=0.37',
    '-af',
    'silencedetect=n=-59dB:d=0.5,ebur128=peak=true:framelog=verbose',
    '-f',
    'null',
    '-',
  ],
  { encoding: 'utf8' },
)
if (result.error) throw result.error
const log = result.stderr
assert.equal(result.status, 0, log)
assert.equal(Number(log.match(/frame=\s*(\d+)/)?.[1]), film.frames, log)
assert.doesNotMatch(log, /black_start|silence_start/)
const holds = [...log.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => +m[1])
const ends = [...log.matchAll(/freeze_end:\s*([\d.]+)/g)].map((m) => +m[1])
assert.equal(holds.length, ends.length, 'Unexpected frozen ending')
for (const [index, t] of holds.entries()) {
  const cut = film.cuts.findLast((q) => t + 0.001 >= q.time)
  assert.equal(cut.take, 'window', 'No gameplay movement at ' + t + ' in ' + cut.label)
  assert(ends[index] - t < 1.55, 'Stalled menu at ' + t)
}
const loudness = Number(log.match(/I:\s*([\d.-]+) LUFS/)?.[1])
const peak = Number(log.match(/Peak:\s*([\d.-]+) dBFS/)?.[1])
assert(loudness > -23 && loudness < -13 && peak <= -0.5, log)
console.log(
  JSON.stringify(
    {
      frames: film.frames,
      seconds: film.seconds,
      cuts: film.cuts.length,
      truePeakDb: peak,
      integratedLUFS: loudness,
      menuHolds: holds,
      bytes: data.length,
      sha256: film.sha256,
    },
    null,
    2,
  ),
)
