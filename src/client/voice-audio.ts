import { indoors } from '../game/interior.ts'
import type { Elf } from '../game/player.ts'
import { live, type World } from '../game/world.ts'
import { muted } from '../audio.ts'
import { forestCover, forestReverb, reflectionGain } from './forest-acoustics.ts'
import { stereo, voiceDistance, voiceGain } from './spatial.ts'

// Sample locally. Neither microphone levels nor speaking flags go over sync.
function meter(source: AudioNode) {
  const node = source.context.createAnalyser()
  node.fftSize = 4096
  source.connect(node)
  const samples = new Float32Array(node.fftSize)
  let until = 0
  return (now: number) => {
    node.getFloatTimeDomainData(samples)
    let power = 0
    for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i]
    if (power / samples.length > 0.0001) until = now + 220
    return now < until
  }
}

export function voiceMix(
  ctx: AudioContext,
  master: GainNode,
  speaking: Set<string>,
  silenced: Set<string>,
) {
  const bus = ctx.createGain()
  bus.connect(master)
  const reverb = forestReverb(ctx)
  const reflections = ctx.createGain()
  reflections.gain.value = 0
  reverb.connect(reflections).connect(bus)
  const sources = new Map<string, ReturnType<typeof listen>>()
  let mic: MediaStreamAudioSourceNode | undefined
  let localMeter: ReturnType<typeof meter> | undefined
  let sampleAt = 0
  let cover = 0
  let coverAt = 0
  let outside = false

  function listen(track: MediaStreamTrack) {
    // Keep a muted playback element alive for Chromium's remote audio path.
    // The only audible route is through the gain and pan nodes below.
    const audio = new Audio()
    audio.muted = true
    audio.srcObject = new MediaStream([track])
    void audio.play().catch(() => {})
    const source = ctx.createMediaStreamSource(audio.srcObject)
    const gain = ctx.createGain()
    gain.gain.value = 0
    gain.channelCount = 1
    gain.channelCountMode = 'explicit'
    const send = ctx.createGain()
    send.gain.value = 0
    const pan = ctx.createStereoPanner()
    gain.connect(send).connect(reverb)
    source.connect(gain).connect(pan).connect(bus)
    return {
      gain: gain.gain,
      pan: pan.pan,
      send: send.gain,
      talking: meter(source),
      close() {
        source.disconnect()
        gain.disconnect()
        send.disconnect()
        pan.disconnect()
        audio.pause()
        audio.srcObject = null
      },
    }
  }

  return {
    volume(value: number) {
      bus.gain.setTargetAtTime(value, ctx.currentTime, 0.02)
    },
    microphone(track: MediaStreamTrack | null) {
      mic?.disconnect()
      mic = track ? ctx.createMediaStreamSource(new MediaStream([track])) : undefined
      localMeter = mic && meter(mic)
    },
    play(id: string, track: MediaStreamTrack) {
      const lane = listen(track)
      sources.set(id, lane)
      return () => {
        lane.close()
        sources.delete(id)
        speaking.delete(id)
      }
    },
    update(people: Elf[], world: World, right: readonly number[], time: number) {
      const me = people[0]
      const spatial = live(world)
      const woods = spatial && !indoors(me)
      if (outside !== woods) {
        outside = woods
        coverAt = 0
        reflections.gain.setTargetAtTime(woods ? 1 : 0, ctx.currentTime, 0.015)
      }
      if (woods && time >= coverAt && sources.size) {
        cover = forestCover(me, world)
        coverAt = time + 250
      }
      const sample = time >= sampleAt
      if (sample) {
        sampleAt = time + 70
        speaking.clear()
        if (mic?.mediaStream.getAudioTracks()[0].enabled && localMeter?.(time)) speaking.add(me.id)
      }
      for (const [id, lane] of sources) {
        const other = people.find((p) => p.id === id)
        const metres = spatial && other ? voiceDistance(me, other) : 0
        const gain = !other?.connected || silenced.has(id) ? 0 : voiceGain(metres)
        const pan = gain && spatial && other ? stereo(me, other, right) : 0
        const wet = gain && woods ? reflectionGain(metres, cover) : 0
        if (Math.abs(lane.send.value - wet) > 0.001)
          lane.send.setTargetAtTime(wet, ctx.currentTime, 0.06)
        if (Math.abs(lane.gain.value - gain) > 0.001)
          lane.gain.setTargetAtTime(gain, ctx.currentTime, 0.04)
        if (Math.abs(lane.pan.value - pan) > 0.01)
          lane.pan.setTargetAtTime(pan, ctx.currentTime, 0.04)
        if (sample && gain && bus.gain.value > 0.001 && !muted() && lane.talking(time))
          speaking.add(id)
      }
    },
    close() {
      mic?.disconnect()
      reverb.disconnect()
      reflections.disconnect()
      bus.disconnect()
      speaking.clear()
    },
  }
}
