import { Matrix4 } from 'three'
import { voiceMeter, meterInterval } from '../../src/client/voice-audio.ts'
import { backgroundDip, duckBackground } from '../../src/client/voice-background.ts'
import { pan } from '../../src/client/spatial.ts'
import { positionSound, spatialPanner } from '../../src/audio.ts'
import { bench, mill } from '../../src/game/yard.ts'
import { dist } from '../../src/game/geometry.ts'
import { elevation } from '../../src/game/terrain.ts'

export const benchView = new Matrix4().makeTranslation(
  -bench.x,
  -elevation(bench.x, bench.z),
  -bench.z,
)

// Listen at the bench, facing north, with the standard mill turning
// at its unboosted speed. Restart the same four recordings for both passes.
export async function loadWorkshop() {
  const decoder = new OfflineAudioContext(2, 1, 24000)
  const range = dist(bench, mill)
  const t = (range - 4) / 22
  const level = (1 - t * t * (3 - 2 * t)) / (1 + range * 0.075)
  const side = pan(mill, 0.82)
  return Promise.all(
    [
      ['@FOREST@', 0.117 * 0.85, 1, undefined, 0.08 * 0.85],
      ['@GUST@', 0.032 * 0.82, 1, undefined, 0.166 * 0.82],
      ['@CLOCKWORK@', level * 0.47, 0.935, side],
      ['@FLYWHEEL@', level * 0.316, 0.935 * 1.12, side],
    ].map(async ([encoded, gain, speed, pan, stormGain = gain]) => {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      return { buffer: await decoder.decodeAudioData(bytes.buffer), gain, speed, pan, stormGain }
    }),
  )
}

export function playWorkshop(layers, output, voice, start, duration, position, hrtf, air) {
  const ctx = output.context
  const background = ctx.createGain()
  const fade = ctx.createGain()
  background.connect(fade).connect(output)
  fade.gain.setValueAtTime(0, start)
  fade.gain.linearRampToValueAtTime(1, start + 0.12)
  fade.gain.setValueAtTime(1, start + duration - 0.25)
  fade.gain.linearRampToValueAtTime(0, start + duration)
  const sources = layers.map(({ buffer, gain, speed, pan, stormGain }) => {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = speed
    source.loop = true
    const volume = ctx.createGain()
    volume.gain.value = air.storm ? stormGain : gain
    source.connect(volume)
    if (pan == null) volume.connect(background)
    else {
      const panner = spatialPanner(ctx)
      positionSound(panner, benchView, pan, 0, hrtf)
      volume.connect(panner).connect(background)
    }
    source.start(start)
    source.stop(start + duration)
    return source
  })
  let timer
  if (position) {
    const meter = voiceMeter(voice)
    timer = setInterval(() => {
      meter.sample(performance.now(), true)
      if (!meter.talking) return
      const { metres, playback } = position()
      const dip = backgroundDip(metres, meter.level, playback, air.range)
      if (dip) duckBackground(background, dip)
    }, meterInterval)
  }
  return () => {
    clearInterval(timer)
    const now = ctx.currentTime
    fade.gain.cancelScheduledValues(now)
    fade.gain.setTargetAtTime(0, now, 0.008)
    for (const source of sources) source.stop(now + 0.05)
  }
}
