import { indoors } from '../game/interior.ts'
import type { Elf } from '../game/player.ts'
import { live, type World } from '../game/world.ts'
import { muted } from '../audio.ts'
import {
  forestCover,
  forestReverb,
  reflectionGain,
  voiceCutoff,
  voiceFilter,
  voiceObstruction,
} from './forest-acoustics.ts'
import { stereo, voiceDistance, voiceGain, voiceRange } from './spatial.ts'
import { radioReceiver } from './radio.ts'
import { radioSpeaker, squelch } from './radio-audio.ts'
import { backgroundDip, duckBackground } from './voice-background.ts'

// Resolve the onset of short calls without waiting for a whole syllable.
// Neither microphone levels nor speaking flags go over sync.
export const meterInterval = 16
export function voiceMeter(source: AudioNode) {
  const node = source.context.createAnalyser()
  node.fftSize = source.context.sampleRate > 48000 ? 4096 : 2048
  source.connect(node)
  const samples = new Float32Array(node.fftSize)
  let until = 0
  let last = 0
  return {
    level: 0,
    talking: false,
    sample(now: number, active: boolean) {
      if (!active) {
        until = this.level = 0
        this.talking = false
        return
      }
      node.getFloatTimeDomainData(samples)
      let power = 0
      for (let i = 0; i < samples.length; i++) power += samples[i] * samples[i]
      const rms = Math.sqrt(power / samples.length)
      if (rms > 0.01) until = now + 220
      this.talking = now < until
      this.level = Math.max(rms, this.level * Math.exp((last - now) / 145))
      last = now
    },
  }
}

export function voiceMix(
  { ctx, master, background }: { ctx: AudioContext; master: GainNode; background: GainNode },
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
  let staticNoise: ReturnType<typeof squelch> | undefined
  let mic: MediaStreamAudioSourceNode | undefined
  let localMeter: ReturnType<typeof voiceMeter> | undefined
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
    const filter = voiceFilter(ctx)
    source.connect(gain).connect(filter)
    filter.connect(send).connect(reverb)
    filter.connect(pan).connect(bus)
    let speaker: ReturnType<typeof radioSpeaker> | undefined
    return {
      gain: gain.gain,
      pan: pan.pan,
      send: send.gain,
      frequency: filter.frequency,
      traceAt: 0,
      meter: voiceMeter(source),
      viaRadio: false,
      radio(active: boolean, muted: boolean) {
        this.viaRadio = active
        if (active && !muted) speaker ??= radioSpeaker(source, pan, (staticNoise ??= squelch(ctx)))
        speaker?.tune(active, muted)
      },
      close() {
        speaker?.close()
        source.disconnect()
        gain.disconnect()
        filter.disconnect()
        send.disconnect()
        pan.disconnect()
        audio.pause()
        audio.srcObject = null
      },
    }
  }

  return {
    inputLevel() {
      return localMeter?.level ?? 0
    },
    receiving(id: string) {
      return sources.get(id)?.meter.talking ?? false
    },
    viaRadio(id: string) {
      return sources.get(id)?.viaRadio ?? false
    },
    volume(value: number) {
      bus.gain.setTargetAtTime(value, ctx.currentTime, 0.02)
    },
    microphone(track: MediaStreamTrack | null) {
      if (track && mic?.mediaStream.getAudioTracks()[0] === track) return mic
      mic?.disconnect()
      mic = track ? ctx.createMediaStreamSource(new MediaStream([track])) : undefined
      localMeter = mic && voiceMeter(mic)
      return mic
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
    update(
      people: Elf[],
      world: World,
      right: readonly number[],
      time: number,
      radios?: ReadonlyMap<string, number>,
    ) {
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
        sampleAt = time + meterInterval
        speaking.clear()
        const track = mic?.mediaStream.getAudioTracks()[0]
        localMeter?.sample(time, !!track?.enabled && !track.muted && ctx.state === 'running')
        if (localMeter?.talking) speaking.add(me.id)
      }
      let dip = 0
      for (const [id, lane] of sources) {
        const other = people.find((p) => p.id === id)
        const metres = spatial && other ? voiceDistance(me, other) : 0
        const keyed = radios?.get(id)
        const receiver = radioReceiver(world, other, me, keyed, people)
        const inRange = !!other?.connected && (metres < voiceRange || !!receiver)
        const silent = silenced.has(id)
        // Only a key release should hiss. Walking away from a receiver
        // while someone is talking must go quiet, even at the cabin door.
        lane.radio(!!receiver, silent || (!!keyed && !receiver))
        const playback = !inRange || silent ? 0 : receiver ? 1 : voiceGain(metres)
        const gain = receiver ? 0 : playback
        const point = receiver ?? other
        const pan = playback && spatial && point ? stereo(me, point, right) : 0
        const wet = gain && woods ? reflectionGain(metres, cover) : 0
        if (gain && woods && other) {
          if (time >= lane.traceAt) {
            const blocked = voiceObstruction(me, other, world)
            lane.frequency.setTargetAtTime(
              voiceCutoff(metres, blocked, ctx.sampleRate),
              ctx.currentTime,
              0.07,
            )
            lane.traceAt = time + 125
          }
        } else if (lane.traceAt) {
          lane.frequency.setTargetAtTime(ctx.sampleRate / 2, ctx.currentTime, 0.02)
          lane.traceAt = 0
        }
        if (Math.abs(lane.send.value - wet) > 0.001)
          lane.send.setTargetAtTime(wet, ctx.currentTime, 0.06)
        if (Math.abs(lane.gain.value - gain) > 0.001)
          lane.gain.setTargetAtTime(gain, ctx.currentTime, receiver ? 0.006 : 0.04)
        if (Math.abs(lane.pan.value - pan) > 0.01)
          lane.pan.setTargetAtTime(pan, ctx.currentTime, 0.04)
        if (sample) {
          // A muted player may still be sending good audio. Measure before
          // our playback controls, but keep the in-world icon tied to audibility.
          lane.meter.sample(time, inRange && ctx.state === 'running')
          if (playback && bus.gain.value > 0.001 && !muted() && lane.meter.talking) {
            speaking.add(id)
            // Multiple callers share one dip. Never attenuate another voice.
            dip = Math.max(dip, backgroundDip(metres, lane.meter.level, playback * bus.gain.value))
          }
        }
      }
      if (dip) duckBackground(background, dip)
    },
    close() {
      duckBackground(background, 0)
      mic?.disconnect()
      reverb.disconnect()
      reflections.disconnect()
      bus.disconnect()
      speaking.clear()
    },
  }
}
