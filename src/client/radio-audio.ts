import { random } from '../random.ts'

// Two short spits of filtered static from the speaker as its squelch opens
// or closes. Generate once per mix, with no continuous noise under speech.
export function squelch(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.105), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  const roll = random(1847)
  const low = 1 - Math.exp((-2 * Math.PI * 4300) / ctx.sampleRate)
  const high = 1 - Math.exp((-2 * Math.PI * 650) / ctx.sampleRate)
  let hiss = 0
  let rumble = 0
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate
    hiss += low * (roll() * 2 - 1 - hiss)
    rumble += high * (hiss - rumble)
    const click = Math.min(1, 1200 * t) * Math.exp(-t * 205)
    const tail = Math.max(0, Math.min(1, 320 * (t - 0.012))) * Math.exp(-t * 47)
    data[i] = (hiss - rumble) * (0.16 * click + 0.19 * tail)
  }
  return buffer
}

// A small mono speaker with a narrow passband, a lift for consonants and
// soft saturation. This path bypasses the valley filter and reflections.
export function radioSpeaker(source: AudioNode, output: AudioNode, noise: AudioBuffer) {
  const ctx = source.context
  const gate = ctx.createGain()
  gate.channelCount = 1
  gate.channelCountMode = 'explicit'
  gate.gain.value = 0
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 315
  const presence = ctx.createBiquadFilter()
  presence.type = 'peaking'
  presence.frequency.value = 1750
  presence.gain.value = 3
  const drive = ctx.createWaveShaper()
  drive.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.6 * Math.tanh(2.2 * (i / 512 - 1)))
  const low = ctx.createBiquadFilter()
  low.frequency.value = 3600
  source.connect(gate).connect(high).connect(presence).connect(drive).connect(low).connect(output)

  let keyed = false
  let burst: AudioBufferSourceNode | undefined
  return {
    tune(active: boolean, muted: boolean) {
      if (muted && burst) {
        burst.stop()
        burst = undefined
      }
      const open = active && !muted
      if (open === keyed) return
      keyed = open
      gate.gain.setTargetAtTime(open ? 1 : 0, ctx.currentTime, 0.006)
      if (muted) return
      burst?.stop()
      burst = ctx.createBufferSource()
      burst.buffer = noise
      burst.playbackRate.value = open ? 1.5 : 1
      burst.connect(output)
      burst.start()
    },
    close() {
      burst?.stop()
      low.disconnect()
    },
  }
}
