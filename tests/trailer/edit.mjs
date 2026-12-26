import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { sequence, score } from './plan.mjs'
import { plates } from './plates.mjs'
import { trailerCaptions } from './captions.mjs'

const raw = process.env.TAKE_DIR || '.work/trailer'
const scratch = join(raw, 'cut')
const out = process.env.EVIDENCE_DIR || 'evidence/full/review'
const name = 'santa-survivor-trailer'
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
function cut(take, anchor, offset, duration, label, { plate, gain = 0, crop } = {}) {
  const source = (inputs[take] ??= JSON.parse(readFileSync(join(raw, take + '.json'))))
  const { start, at, through, marks, view, seat } = source
  assert(source.success && !source.errors.length && source.name === take, take)
  assert(view.width === 1920 && view.height === 1080 && source.fps === fps)
  assert(marks[anchor], take + '/' + anchor)
  const sync = marks[anchor].at + offset * 1000
  const span = Array.isArray(duration)
    ? (marks[duration[0]].at - sync) / 1000 + duration[1]
    : duration
  const frames = Math.round(span * fps)
  assert(frames > 0)
  const length = fx(frames / fps)
  const videoSeek = fx((sync - start) / 1000),
    soundSeek = fx((sync - at) / 1000)
  assert(
    videoSeek >= 0 && soundSeek >= 0 && sync + length * 1000 < through,
    `${take} trim ${anchor} ${videoSeek} + ${length} of ${fx((through - start) / 1000)}`,
  )
  const info = {
    take,
    anchor,
    label,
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
  }
  total += frames
  console.log('Edit', cuts.length, info.time, label)
  cuts.push(info)
}
sequence(cut)
const seconds = fx(total / fps)
assert(seconds <= 90)
const music = score((anchor, i = 0) => cuts.filter((q) => q.anchor === anchor)[i].time, seconds)
await mkdir(out, { recursive: true })
await mkdir(scratch, { recursive: true })
await plates(scratch)
const list = []
const anchorTail = (take) =>
  ['morning', 'pine-cone', 'riders', 'fen', 'rescue'].includes(take) ? 0.12 : 0.03
const hd = ['-colorspace', 'bt709', '-color_trc', 'bt709', '-color_primaries', 'bt709']

// Conform every cut to a constant frame rate, preserving real elapsed
// time. A 60 Hz frame holds exactly 800 stereo samples at 48 kHz.
for (const [i, info] of cuts.entries()) {
  const { take, videoSeek, soundSeek, plate, frames, length, gain, crop } = info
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
  const graph = ['[0:v]' + changes.join(',') + '[game]']
  let video = 'game'
  if (plate) {
    const image = (key) =>
      args.push('-loop', '1', '-framerate', String(fps), '-i', join(scratch, key + '.png'))
    image(plate)
    const effect = lockup
      ? 'fade=in:d=0.21:alpha=1'
      : `fade=in:st=0.1:d=0.37:alpha=1,fade=out:st=${fx(length - 0.66)}:d=0.48:alpha=1`
    const motion = lockup ? '0' : "'26*pow(max(0,1-t/0.55),3)'"
    graph.push(
      `[2:v]format=rgba,${effect}[text]`,
      `[game][text]overlay=0:${motion}:shortest=1[page]`,
    )
    video = 'page'
    if (lockup) {
      const shine = [
        [930, 273, 0.2],
        [546, 385, 0.73],
        [983, 579, 1.34],
        [1532, 694, 1.91],
        [952, 791, 2.74],
      ]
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
  const last = i === cuts.length - 1
  graph.push(
    `[${video}]${last ? 'fade=out:st=' + fx(length - 0.85) + ':d=0.78,' : ''}format=yuv420p[v]`,
  )
  const tail = last ? 0.89 : anchorTail(take)
  graph.push(
    `[1:a]aresample=48000:async=1:first_pts=0,apad=whole_dur=${length},atrim=end_sample=${frames * 800},asetpts=PTS-STARTPTS,volume=${gain}dB,afade=in:d=0.036,afade=out:st=${fx(length - tail)}:d=${tail}[a]`,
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
for (const [index, [cue, at, seek, play, rise, fall, db]] of music.entries()) {
  audioArgs.push('-ss', String(fx(seek)), '-i', join('art/music', cue + '.wav'))
  graph.push(
    `[${index + 1}:a]atrim=duration=${fx(play)},asetpts=PTS-STARTPTS,volume=${db}dB,afade=in:d=${rise},afade=out:st=${fx(play - fall)}:d=${fall},adelay=${Math.round(at * 48000)}S:all=1[m${index}]`,
  )
}
graph.push(
  '[foley]' +
    music.map((_, i) => `[m${i}]`).join('') +
    `amix=inputs=${music.length + 1}:duration=first:normalize=0,acompressor=threshold=0.31:ratio=3:attack=8:release=118:makeup=1.63,aresample=192000,alimiter=limit=0.792:attack=5:release=87:level=false:latency=true,aresample=48000,atrim=end_sample=${total * 800}[mix]`,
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
  final ? 'medium' : 'veryfast',
  '-crf',
  final ? '17' : '21',
  '-maxrate',
  '9700k',
  '-bufsize',
  '16400k',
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
  'title=Santa Survivor | Gameplay Trailer',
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
assert(Math.abs(length - seconds) < 0.055 && length <= 90)
assert(v.codec_name === 'h264' && a.codec_name === 'aac' && a.channels === 2)
console.log('Exported', video, length, 'seconds', v.nb_frames, 'frames', probe.format.size, 'bytes')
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
  const source =
    'Real-time multiplayer gameplay on the built client. A private test server sets up the scenes, positions, equipment and time of day. The crew uses the game controls. Most shots hide the HUD. The edit adds titles and uses the game’s original score over live game effects.'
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
    fps,
    seconds,
    frames: total,
    width: v.width,
    height: v.height,
    bytes: +probe.format.size,
    sha256: createHash('sha256').update(readFileSync(video)).digest('hex'),
    cuts,
    songs,
    takes,
  }
  await writeFile(join(out, name + '.vtt'), trailerCaptions(cuts))
  await writeFile(join(out, name + '.json'), JSON.stringify(data, null, 2) + '\n')
}
