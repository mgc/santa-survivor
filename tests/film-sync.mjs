// Match unmodified browser screenshots to the 25 fps Playwright capture.
// A new context may spend a fraction of a second waiting for its first
// browser frame. WebM creation time alone does not account for that delay.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import sharp from 'sharp'
const seats = ['red', 'blue', 'green', 'gold']
export async function matchFrames(folder, cues, seat) {
  const video = join(folder, 'motion-' + seats[seat] + '.webm')
  const meta = JSON.parse(
    execFileSync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format_tags=creation_time',
      '-of',
      'json',
      video,
    ]),
  )
  const origin = Date.parse(meta.format.tags.creation_time)
  const pixels = 128 * 72
  const frames = execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-threads',
      '4',
      '-filter_threads',
      '2',
      '-i',
      video,
      '-vf',
      'fps=25,scale=128:72:flags=area',
      '-pix_fmt',
      'gray',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { maxBuffer: 128 * 1024 * 1024 },
  )
  const marks = []
  for (const [key, cue] of Object.entries(cues)) {
    if (cue.seat !== seat) continue
    const image = await sharp(join(folder, key + '.png'))
      .resize(128, 72)
      .greyscale()
      .raw()
      .toBuffer()
    const t = cue.at + Math.min(60, (cue.end - cue.at) * 0.28) - origin
    const errors = []
    for (
      let frame = Math.max(0, Math.floor((t - 2400) / 40));
      frame * 40 < t + 520 && (frame + 1) * pixels <= frames.length;
      frame++
    ) {
      let sum = 0
      for (let i = 0; i < pixels; i++) sum += Math.abs(frames[frame * pixels + i] - image[i])
      errors.push({ frame, mae: sum / pixels })
    }
    errors.sort((a, b) => a.mae - b.mae)
    if (!errors.length) continue
    const { frame, mae } = errors[0]
    const distinct = errors.find((v) => Math.abs(v.frame - frame) > 4)
    const weight = distinct ? Math.max(0, distinct.mae - mae) : 0
    marks.push({
      key,
      frame,
      delay: Math.round(t - frame * 40),
      mae: +mae.toFixed(3),
      weight: +weight.toFixed(3),
    })
  }
  // Favour images with movement or a UI change in the same interval.
  // A static view provides very little information about the offset.
  const ordered = marks.slice().sort((a, b) => a.delay - b.delay)
  const vote = (m) => Math.min(1.2, m.weight)
  const total = ordered.reduce((s, m) => s + vote(m), 0)
  let sum = 0
  const delay = ordered.find((m) => (sum += vote(m)) > total * 0.5)?.delay ?? 0
  return { video, origin, delay, marks, start: origin + delay }
}

// Seeking between two Playwright frames can leave the first one missing.
// Check the presentation times on the muxed file so a long sequence of
// camera changes cannot introduce gaps or desynchronise the effects.
export function checkClip(file, duration) {
  const { streams } = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]),
  )
  const [v, a] = streams
  assert.equal(streams.length, 2)
  assert.deepEqual(
    [v.codec_name, v.avg_frame_rate, +v.start_time, +v.nb_frames],
    ['h264', '25/1', 0, Math.round(duration * 25)],
    file,
  )
  assert.deepEqual([a.codec_name, a.channels, +a.start_time], ['aac', 2, 0])
  assert(Math.abs(+v.duration - duration) < 0.001)
  assert(Math.abs(+a.duration - duration) < 0.04)
}
