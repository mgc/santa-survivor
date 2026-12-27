// Use Chromium's wall-clock stamps and the Playwright screenshot log.
// These are frame strips, read back from the original untrimmed recordings.
import { execFileSync } from 'node:child_process'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { matchFrames } from './film-sync.mjs'

const base = process.env.EVIDENCE_DIR || '.work/evidence'
const out = join(base, 'review')
await mkdir(out, { recursive: true })
const cues = JSON.parse(await readFile(join(base, 'yard/cues.json'), 'utf8'))
const jobs = [
  ['boots', 'red', 'day-one', 0.42, 8],
  ['shoulder', 'red', 'reverse', -0.56, 6],
  ['car', 'red', 'chute', 0.12, 8],
  ['slap-red', 'red', 'swing-red', -0.29, 10],
  ['slap-blue', 'blue', 'swing-red', -0.29, 10],
  ['tree', 'blue', 'orbit0', -0.23, 5],
  ['lift', 'blue', 'lift-blue', -0.94, 10],
  ['landing', 'red', 'lowered-red', -0.93, 10],
]
const red = await matchFrames(join(base, 'yard'), cues, 0)
const blue = await matchFrames(join(base, 'yard'), cues, 1)
const timings = []
for (const [label, name, cue, offset, fps] of jobs) {
  const path = join(base, 'yard/motion-' + name + '.webm')
  const { start } = name === 'red' ? red : blue
  const from = (cues[cue].at - start) / 1000 + offset
  const output = join(out, 'motion-' + label + '.webp')
  execFileSync('ffmpeg', [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    '-ss',
    String(from),
    '-i',
    path,
    '-vf',
    'fps=' + fps + ',scale=428:-2,tile=4x3:padding=4:color=0x102631',
    '-frames:v',
    '1',
    '-quality',
    '94',
    output,
  ])
  timings.push({ label, name, from: +from.toFixed(3), frames: 12, fps })
}
red.video = '../yard/motion-red.webm'
blue.video = '../yard/motion-blue.webm'
await writeFile(join(out, 'motion.json'), JSON.stringify({ red, blue, timings }, null, 2) + '\n')
