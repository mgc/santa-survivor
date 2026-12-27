// Re-read the exported movie without the recording machine or the raw takes.
// Probe both streams, then decode all frames. Only the tally and the upgrade
// menu have moments when the picture deliberately holds still for reading.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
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
