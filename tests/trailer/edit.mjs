import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import * as minute from './plan.mjs'
import * as feature from './extended.mjs'
import { plates } from './plates.mjs'
import { trailerCaptions } from './captions.mjs'

const extended = process.argv.includes('--extended')
const { sequence, score } = extended ? feature : minute
const raw = process.env.TAKE_DIR || (extended ? '.work/extended/takes' : '.work/trailer')
const scratch = join(raw, 'cut')
const out =
  process.env.EVIDENCE_DIR ||
  (extended ? '.work/evidence/review/extended' : '.work/evidence/review')
const name = extended ? 'santa-survivor-extended' : 'santa-survivor-trailer'
const final = process.env.CUT_ONLY !== '1'
const fps = 60
const fx = (n) => +n.toFixed(5)
const run = (args) =>
  execFileSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  })
const cuts = []
const inputs = {}
let total = 0
function cut(take, anchor, offset, duration, label, { plate, gain = 0, crop, toBlack } = {}) {
  const source = (inputs[take] ??= JSON.parse(readFileSync(join(raw, take + '.json'))))
  const { start, at, through, marks, view, seat } = source
  assert(source.success && !source.errors.length && source.name === take, take)
  assert(view.width === 1920 && view.height === 1080 && source.fps === fps)
  assert(marks[anchor], take + '/' + anchor)
  // Seek on the capture grid. An in-point halfway between two 60 Hz
  // frames makes the 16/17 ms Matroska timestamps alternately round up
  // and down. Use the same instant for the audio and the visible actions.
  const first = Math.round(((marks[anchor].at - start) / 1000 + offset) * fps)
  const sync = start + Math.round((first * 1000) / fps)
  const frames = Math.round(duration * fps)
  assert(frames > 0)
  const length = fx(frames / fps)
  const videoSeek = fx((sync - start) / 1000),
    soundSeek = fx((sync - at) / 1000)
  assert(
    videoSeek >= 0 && soundSeek >= 0 && sync + length * 1000 < through,
    `${take} trim ${anchor} ${videoSeek} + ${length} of ${fx((through - start) / 1000)}`,
  )
  // Keep only the actions that made the cut, in seconds on the final timeline.
  const events = Object.fromEntries(
    Object.entries(marks)
      .filter(([, { at }]) => at >= sync && at < sync + length * 1000)
      .map(([label, { at }]) => [label, fx(total / fps + (at - sync) / 1000)]),
  )
  const info = {
    take,
    anchor,
    label,
    events,
    frame: total,
    time: fx(total / fps),
    frames,
    length,
    videoSeek,
    soundSeek,
    seat,
    gain,
    plate,
    crop,
    toBlack,
  }
  total += frames
  console.log('Edit', cuts.length, info.time, label)
  cuts.push(info)
}
sequence(cut)
// A retake from a newer build can otherwise sit beside months-old footage.
// An entirely untagged set can still be used to reproduce an archived cut.
const clients = new Set(Object.values(inputs).map(({ view }) => view.client ?? 'untagged'))
assert.equal(clients.size, 1, 'Mixed game builds in trailer takes: ' + [...clients].join(', '))
const seconds = fx(total / fps)
if (extended) assert(total > 60 * fps && total <= 150 * fps)
else assert.equal(total, 60 * fps, 'The edit must run exactly one minute')
const start = (anchor, i = 0) => cuts.filter((q) => q.anchor === anchor)[i].time
const music = score(start, seconds)
// Keep one gust running across the three cuts on the ice. Let it trail
// off under the footsteps after the explosion.
const wind = {
  name: 'gust',
  at: fx(start('sprint') - 0.55),
  duration: fx(start('sky') - start('sprint') + 2.05),
  offset: 15.4,
  db: -11,
}
// The full mix buries these contacts. Bring the game's own sounds up
// on each load and on the flash as each parcel lands under the tree.
function accent(anchor, event, name, offset, db) {
  const cut = cuts.find((q) => q.anchor === anchor)
  assert(Number.isFinite(cut.events[event]), 'Missing contact for ' + event)
  return { name, at: fx(cut.events[event] + offset), db }
}
const loading = extended ? 'haul' : 'load12'
const accents = [
  accent(loading, 'load12', 'clack', -0.05, 1),
  accent(loading, 'load16', 'clack', -0.05, 2),
  accent('creak', 'creak', 'ice-creak', 0, -3),
  ...(extended ? [accent('gift', 'blueGift', 'chime', -0.27, -3)] : []),
  accent('gift', 'gift', 'chime', -0.3, 2),
]
await mkdir(out, { recursive: true })
await mkdir(scratch, { recursive: true })
// Optional full-frame still replaces the animated crest for this export.
const card = process.env.TRAILER_CARD
await plates(scratch, extended, card)
const list = []
const anchorTail = (take) => (['morning', 'downhill', 'powder'].includes(take) ? 0.12 : 0.03)
const hd = ['-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709']

// Conform every cut to a constant frame rate, preserving real elapsed
// time. A 60 Hz frame holds exactly 800 stereo samples at 48 kHz.
for (const [i, info] of cuts.entries()) {
  const { take, videoSeek, soundSeek, plate, frames, length, gain, crop, toBlack } = info
  const args = [
    '-ss',
    String(videoSeek),
    '-threads',
    '4',
    '-i',
    join(raw, take + '.mkv'),
    '-ss',
    String(soundSeek),
    '-i',
    join(raw, take + '.webm'),
  ]
  const lockup = plate === 'title'
  const changes = [
    `fps=${fps}:start_time=0,trim=end_frame=${frames},setpts=PTS-STARTPTS`,
    ...(crop ? [`crop=${crop.join(':')},scale=1920:1080:flags=lanczos`] : []),
    ...(i === 0 ? ['fade=t=in:d=0.26'] : []),
  ]
  if (toBlack) {
    assert.equal(cuts[i + 1]?.plate, 'title')
    const fade = Math.round(toBlack.fade * fps)
    const black = Math.round(toBlack.hold * fps)
    const start = frames - fade - black
    assert(start > 0 && info.events.hitLast < info.time + start / fps, 'Fade after the last hit')
    changes.push(`fade=out:start_frame=${start}:nb_frames=${fade}`)
  }
  const graph = ['[0:v]' + changes.join(',') + '[game]']
  let video = 'game'
  if (plate) {
    const image = (key) =>
      args.push('-loop', '1', '-framerate', String(fps), '-i', join(scratch, key + '.png'))
    image(plate)
    // Clear the lower third in time to see the second release.
    const hide = plate === 'santa' ? 1.23 : 0.66
    const effect = lockup
      ? 'null'
      : `fade=in:st=0.1:d=0.37:alpha=1,fade=out:st=${fx(length - hide)}:d=0.48:alpha=1`
    const motion = lockup ? '0' : "'26*pow(max(0,1-t/0.55),3)'"
    graph.push(
      `[2:v]format=rgba,${effect}[text]`,
      `[game][text]overlay=0:${motion}:shortest=1[page]`,
    )
    video = 'page'
    if (lockup && !card) {
      const shine = [
        [960, 232, 0.2],
        [546, 385, 0.73],
        [983, 579, 1.34],
        [1532, 694, 1.91],
        [952, 791, 2.74],
      ]
      // Carry the animation through the longer hold on the two title stars.
      if (extended) shine.push([476, 438, 3.65], [1444, 438, 4.1])
      image('gleam')
      graph.push(
        `[3:v]format=rgba,split=${shine.length}` + shine.map((_, i) => `[light${i}]`).join(''),
      )
      for (const [k, [x, y, t]] of shine.entries()) {
        graph.push(
          `[light${k}]fade=in:st=${t}:d=0.17:alpha=1,fade=out:st=${fx(t + 0.17)}:d=0.63:alpha=1[g${k}]`,
        )
        graph.push(`[${video}][g${k}]overlay=x=${x - 120}:y=${y - 120}:shortest=1[shine${k}]`)
        video = 'shine' + k
      }
    }
  }
  graph.push(`[${video}]format=yuv420p[v]`)
  const tail = toBlack?.fade ?? (lockup ? 0.89 : anchorTail(take))
  const audioEnd = length - (toBlack?.hold ?? 0)
  // Keep only the title fanfare over the still snowfield.
  const volume = lockup && card ? '0' : gain + 'dB'
  graph.push(
    `[1:a]aresample=48000:async=1:first_pts=0,apad=whole_dur=${length},atrim=end_sample=${frames * 800},asetpts=PTS-STARTPTS,volume=${volume},afade=in:d=0.036,afade=out:st=${fx(audioEnd - tail)}:d=${tail}[a]`,
  )
  const key = createHash('sha256').update(JSON.stringify([info, graph, inputs[take].start]))
  if (plate) key.update(readFileSync(join(scratch, plate + '.png')))
  const temp = key.digest('hex').slice(0, 17) + '.mkv'
  const part = join(scratch, temp)
  if (!existsSync(part)) {
    console.log('Conform', info.label)
    run([
      ...args,
      '-filter_complex_threads',
      '3',
      '-filter_complex',
      graph.join(';'),
      '-map',
      '[v]',
      '-map',
      '[a]',
      '-t',
      String(length),
      '-c:v',
      'libx264',
      '-threads',
      '6',
      '-preset',
      'ultrafast',
      '-crf',
      '10',
      ...hd,
      '-c:a',
      'pcm_f32le',
      '-ar',
      '48000',
      '-ac',
      '2',
      part + '.part.mkv',
    ])
    await rename(part + '.part.mkv', part)
  }
  list.push(`file ${temp}\nduration ${length}`)
}
const timeline = join(scratch, 'cut.ffconcat')
await writeFile(timeline, 'ffconcat version 1.0\n' + list.join('\n') + '\n')
const base = ['-f', 'concat', '-safe', '0', '-i', timeline]

// Mix the player's own effects with the uncompressed score masters.
// Keep a PCM mix for headphone and peak checks before the AAC encode.
const audioArgs = []
const graph = ['[0:a]asetpts=N/SR/TB,aresample=48000[foley]']
const tracks = []
const beds = music.map(([cue, ...mix]) => [join('art/music', cue + '.wav'), ...mix])
beds.push([
  join('public/sound', wind.name + '.mp3'),
  wind.at,
  wind.offset,
  wind.duration,
  0.9,
  2.3,
  wind.db,
])
for (const [index, [file, at, seek, play, rise, fall, db]] of beds.entries()) {
  audioArgs.push('-ss', String(fx(seek)), '-i', file)
  graph.push(
    `[${index + 1}:a]aresample=48000,atrim=duration=${fx(play)},asetpts=PTS-STARTPTS,volume=${db}dB,afade=in:d=${rise},afade=out:st=${fx(play - fall)}:d=${fall},adelay=${Math.round(at * 48000)}S:all=1[m${index}]`,
  )
  tracks.push(`[m${index}]`)
}
for (const [i, { name, at, db }] of accents.entries()) {
  audioArgs.push('-i', join('public/sound', name + '.wav'))
  graph.push(
    `[${tracks.length + 1}:a]aresample=48000,volume=${db}dB,adelay=${Math.round(at * 48000)}S:all=1[fx${i}]`,
  )
  tracks.push(`[fx${i}]`)
}
graph.push(
  '[foley]' +
    tracks.join('') +
    `amix=inputs=${tracks.length + 1}:duration=first:normalize=0,acompressor=threshold=0.31:ratio=3:attack=8:release=118:makeup=1.63,aresample=192000,alimiter=limit=0.792:attack=5:release=87:level=false:latency=true,aresample=48000,atrim=end_sample=${total * 800}[mix]`,
)
const mix = join(scratch, 'mix.wav')
run([
  ...base,
  ...audioArgs,
  '-filter_complex',
  graph.join(';'),
  '-map',
  '[mix]',
  '-c:a',
  'pcm_s24le',
  mix,
])
const video = final ? join(out, name + '.mp4') : join(scratch, 'draft.mp4')
run([
  ...base,
  '-i',
  mix,
  '-map',
  '0:v:0',
  '-map',
  '1:a:0',
  '-vf',
  `settb=1/${fps},setpts=N` + (final ? '' : ',scale=960:540:flags=lanczos,fps=30'),
  '-c:v',
  'libx264',
  '-threads',
  '9',
  '-preset',
  final ? 'slow' : 'veryfast',
  '-crf',
  final ? '16' : '21',
  '-maxrate',
  '22000k',
  '-bufsize',
  '38000k',
  '-g',
  String(fps * 2),
  '-pix_fmt',
  'yuv420p',
  ...hd,
  '-c:a',
  'aac',
  '-b:a',
  '224k',
  '-ar',
  '48000',
  '-t',
  String(seconds),
  '-metadata',
  extended
    ? 'title=Santa Survivor | Extended Gameplay Trailer'
    : 'title=Santa Survivor | Gameplay Trailer',
  '-metadata',
  'comment=Recorded from the game with original in-game music.',
  '-movflags',
  '+faststart',
  video,
])
const probe = JSON.parse(
  execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]),
)
const [v, a] = probe.streams
const length = Number(probe.format.duration)
assert(Math.abs(length - seconds) < 0.055 && length <= (extended ? 150 : 60))
assert(v.codec_name === 'h264' && a.codec_name === 'aac' && a.channels === 2)
console.log('Exported', video, length, 'seconds', v.nb_frames, 'frames', probe.format.size, 'bytes')
if (!final)
  await writeFile(
    join(scratch, 'draft.json'),
    JSON.stringify({ fps, seconds, frames: total, cuts, music, wind, accents }, null, 2),
  )
if (final) {
  assert(v.width === 1920 && v.height === 1080 && v.avg_frame_rate === fps + '/1')
  assert(+v.nb_frames === total && v.pix_fmt === 'yuv420p')
  const poster = join(out, name + '.jpg')
  run([
    '-ss',
    String(fx(cuts.at(-1).time + 1.54)),
    '-i',
    video,
    '-frames:v',
    '1',
    '-q:v',
    '2',
    poster,
  ])
  const source = extended
    ? 'Multiplayer gameplay recorded on the built game client. The test fixture sets up equipment, initial positions, weather and time. Players use normal controls. The edit retains the kitchen, crafting and upgrade menus, with game audio, sound effects, original score and title cards.'
    : 'Real-time multiplayer gameplay on the built client. The test fixture sets the positions, equipment, weather and time of day. Players use the game controls. The HUD is hidden except for the Night 4 upgrade screen. The edit adds title cards, the original score, wind and four game sound effects over live audio.'
  const takes = Object.values(inputs).map(
    ({ name, seat, view, displayFps, p95, log, network, errors }) => ({
      name,
      seat,
      view,
      displayFps,
      p95,
      log,
      network,
      errors,
    }),
  )
  const songs = music.map(([name, at, offset, duration]) => ({
    name,
    at: fx(at),
    offset: fx(offset),
    duration: fx(duration),
  }))
  const data = {
    source,
    still: card ? basename(card) : undefined,
    fps,
    seconds,
    frames: total,
    width: v.width,
    height: v.height,
    bytes: +probe.format.size,
    sha256: createHash('sha256').update(readFileSync(video)).digest('hex'),
    cuts,
    songs,
    wind,
    accents,
    takes,
  }
  await writeFile(join(out, name + '.vtt'), trailerCaptions(cuts, songs))
  await writeFile(join(out, name + '.json'), JSON.stringify(data, null, 2) + '\n')
}
