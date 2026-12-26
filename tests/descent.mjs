// One take from Red's browser. Trim only the fixture setup at the beginning
// and the idle tail. No swaps of camera, edits on the trail or retiming.
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { checkClip, matchFrames } from './film-sync.mjs'

const raw = process.env.FILM_DIR || '.work/timber'
const output = process.env.EVIDENCE_DIR || 'evidence/full/review'
await mkdir(output, { recursive: true })
const data = async (name) => JSON.parse(await readFile(join(raw, name + '.json'), 'utf8'))
const run = await data('descent')
assert.deepEqual(run.errors, [])
assert(run.haul.route.length > 9 && run.haul.route.every((q) => q.riders === 2 && q.load === 16))
const cues = await data('cues')
const { video, start, delay } = await matchFrames(raw, cues, 0)
const { at, through } = await data('sound-red')
const begin = cues['sled-plan'].at - 290
const end = cues.tracks.end + 1040
const seconds = Math.floor((end - begin) / 40) / 25
assert(begin >= at && begin >= start && end <= through)
const videoSeek = (begin - start) / 1000,
  soundSeek = (begin - at) / 1000
// Match the quiet forest to the rest of the gallery with one static
// gain over the whole ride. Leave headroom for a louder take on replay.
const gainDb = 10.5
execFileSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    '-ss',
    String(videoSeek),
    '-i',
    video,
    '-ss',
    String(soundSeek),
    '-i',
    join(raw, 'sound-red.webm'),
    '-map',
    '0:v',
    '-map',
    '1:a',
    '-t',
    String(seconds),
    '-vf',
    'fps=25:start_time=0,format=yuv420p',
    '-af',
    `volume=${gainDb}dB,alimiter=limit=0.8:level=false:latency=true,` +
      'afade=t=in:st=0:d=0.06,afade=t=out:st=' +
      (seconds - 0.2).toFixed(2) +
      ':d=0.20',
    '-c:v',
    'libx264',
    '-crf',
    '19',
    '-preset',
    'fast',
    '-threads',
    '4',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    join(output, 'timber-run.mp4'),
  ],
  { stdio: 'inherit' },
)
checkClip(join(output, 'timber-run.mp4'), seconds)
const marks = Object.fromEntries(
  Object.entries(cues)
    .filter(([, cue]) => cue.at >= begin && cue.at <= end)
    .sort((a, b) => a[1].at - b[1].at)
    .map(([key, c]) => [key, (c.at - begin) / 1000]),
)
await copyFile(join(raw, 'side.png'), join(output, 'timber-run.png'))
const report = {
  source:
    'One uninterrupted Playwright recording. Red places the kit and pushes. Blue cuts and loads the wood, steers and unloads at the chest. All audio comes from Red’s view.',
  seconds,
  gainDb,
  videoSeek,
  soundSeek,
  delay,
  marks,
  run,
}
await writeFile(join(output, 'timber-run.json'), JSON.stringify(report, null, 2) + '\n')
console.log('Exported', seconds, 's, two riders,', run.haul.load, 'logs.')
