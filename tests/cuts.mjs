// Export uncropped clips at their original speed. Match the screenshot
// clock to each page independently, including the page's stereo audio.
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { checkClip, matchFrames } from './film-sync.mjs'

export async function edit(raw, name, seats) {
  const scratch = join(raw, 'edit')
  const output = process.env.EVIDENCE_DIR || '.work/evidence/review'
  for (const dir of [scratch, output]) await mkdir(dir, { recursive: true })
  const data = async (file) => JSON.parse(await readFile(join(raw, file + '.json'), 'utf8'))

  const play = await data(name)
  assert.deepEqual(play.errors, [])
  const cues = await data('cues')
  const tracks = await Promise.all(
    seats.map(async (name, i) => {
      const { video, start, delay } = await matchFrames(raw, cues, i)
      console.log(name, 'video frame offset', delay)
      const audio = join(raw, 'sound-' + name + '.webm')
      const { at, through } = await data('sound-' + name)
      assert(Number.isFinite(start) && at > start && through > at)
      return { name, video, start, audio, at, through }
    }),
  )
  const run = (args) =>
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', ...args], {
      stdio: 'inherit',
    })
  const cuts = []
  let seconds = 0
  const fx = (n) => Number(n.toFixed(3))
  function include(args, info, duration, fadeOut = 0.07) {
    const length = Math.round(duration * 25) / 25
    const part = cuts.length + '.mkv'
    run([
      ...args,
      '-t',
      String(length),
      '-vf',
      'fps=25:start_time=0,format=yuv420p',
      '-af',
      // Seeking into Opus can leave a millisecond or two at the start of
      // an excerpt. Align the first sample of each track to its picture.
      'aresample=48000:async=1:first_pts=0,asetpts=N/SR/TB,' +
        `afade=t=in:st=0:d=0.04,afade=t=out:st=${fx(length - fadeOut)}:d=${fadeOut}`,
      '-c:v',
      'libx264',
      '-crf',
      '18',
      '-preset',
      'fast',
      '-threads',
      '4',
      '-c:a',
      'pcm_s16le',
      '-ar',
      '48000',
      '-ac',
      '2',
      join(scratch, part),
    ])
    const cut = { time: fx(seconds), length, ...info }
    cuts.push(cut)
    console.log(cut.time, info.shot || info.title)
    seconds += length
  }
  function excerpt(shot, offset, duration, fadeOut) {
    const cue = cues[shot]
    assert(cue, 'Missing cue ' + shot)
    const { video, name, start, audio, at, through } = tracks[cue.seat]
    const from = cue.at + 1000 * offset
    const videoSeek = fx((from - start) / 1000),
      soundSeek = fx((from - at) / 1000)
    assert(
      videoSeek >= 0 && soundSeek >= 0 && from + 1000 * duration <= through,
      'Audio overlap at ' + shot,
    )
    include(
      [
        '-ss',
        String(videoSeek),
        '-i',
        video,
        '-ss',
        String(soundSeek),
        '-i',
        audio,
        '-map',
        '0:v',
        '-map',
        '1:a',
      ],
      { shot, player: name, videoSeek, soundSeek },
      duration,
      fadeOut,
    )
  }

  async function exportFilm(filename, source, gainDb = 0) {
    await writeFile(
      join(scratch, 'parts.txt'),
      cuts.map(({ length }, i) => `file ${i}.mkv\nduration ${length}`).join('\n') + '\n',
    )
    run([
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      join(scratch, 'parts.txt'),
      '-c:v',
      'copy',
      ...(gainDb ? ['-af', `volume=${gainDb}dB,alimiter=limit=0.8:level=false:latency=true`] : []),
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      '+faststart',
      join(output, filename + '.mp4'),
    ])
    checkClip(join(output, filename + '.mp4'), seconds)
    await writeFile(
      join(output, filename + '.json'),
      JSON.stringify(
        {
          source,
          gainDb,
          seconds: fx(seconds),
          cuts,
          run: play,
        },
        null,
        2,
      ) + '\n',
    )
    console.log('Exported', fx(seconds), 'seconds')
  }
  return { excerpt, exportFilm, include, scratch, cuts, play, cues }
}
