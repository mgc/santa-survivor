import { random } from '../random.ts'

// A damped resonator for each of the two prominent bands in the static.
// Feed it the difference of white noise samples two frames apart.
function resonator(rate: number, hz: number, width: number) {
  const r = Math.exp((-Math.PI * width) / rate)
  const feedback = 2 * r * Math.cos((2 * Math.PI * hz) / rate)
  const gain = Math.sqrt(1 - r)
  let last = 0
  let prior = 0
  return (input: number) => {
    const out = gain * input + feedback * last - r * r * prior
    prior = last
    last = out
    return out
  }
}

// Milliseconds, with a 1 ms attack and a 3 ms release to avoid digital pops.
function pulse(ms: number, start: number, end: number) {
  return Math.max(0, Math.min(1, ms - start, (end - ms) / 3))
}

// A short key-down crackle leaves the first syllable clear. On release the
// gate chatters, lets a much louder rush of static through, then snaps shut.
function squelchBurst(ctx: BaseAudioContext, opening: boolean) {
  const rate = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(rate * (opening ? 0.09 : 0.22)), rate)
  const data = buffer.getChannelData(0)
  const roll = random(opening ? 1847 : 1943)
  const body = resonator(rate, 840, 360)
  const hiss = resonator(rate, 3680, 1100)
  const rolloff = 1 - Math.exp((-2 * Math.PI * 5100) / rate)
  let filtered = 0
  let last = 0
  let prior = 0
  for (let i = 0; i < data.length; i++) {
    const ms = (i * 1000) / rate
    const noise = roll() * 2 - 1
    const bass = body(noise - prior)
    const treble = hiss(noise - prior)
    prior = last
    last = noise
    const click = opening
      ? pulse(ms, 0, 12)
      : pulse(ms, 0, 9) + pulse(ms, 41, 50) + pulse(ms, 63, 69) + pulse(ms, 201, 219)
    const rush = opening ? pulse(ms, 25, 60) : pulse(ms, 83, 188)
    const bed = pulse(ms, 0, opening ? 90 : 195)
    const level = 0.1 * bed + 0.33 * click + (opening ? 0.2 : 0.34) * rush
    filtered += rolloff * (bass * (1 + click) + treble * (0.5 + 0.96 * rush) - filtered)
    data[i] = 0.46 * Math.tanh(level * filtered)
  }
  return buffer
}

// Only allocate the two mono clips once per mix, on the first incoming call.
export function squelch(ctx: BaseAudioContext) {
  return { open: squelchBurst(ctx, true), close: squelchBurst(ctx, false) }
}

// A small mono speaker with a narrow passband, a lift for consonants and
// heavy saturation. This path bypasses the outdoor snow and terrain filters.
export function radioSpeaker(
  source: AudioNode,
  output: AudioNode,
  noise: ReturnType<typeof squelch>,
) {
  const ctx = source.context
  const gate = ctx.createGain()
  gate.channelCount = 1
  gate.channelCountMode = 'explicit'
  gate.gain.value = 0
  const high = ctx.createBiquadFilter()
  high.type = 'highpass'
  high.frequency.value = 685
  const presence = ctx.createBiquadFilter()
  presence.type = 'peaking'
  presence.frequency.value = 1800
  presence.gain.value = 10
  const drive = ctx.createWaveShaper()
  drive.curve = Float32Array.from({ length: 1025 }, (_, i) => 0.245 * Math.tanh(16 * (i / 512 - 1)))
  const low = ctx.createBiquadFilter()
  low.frequency.value = 2420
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
      burst.buffer = open ? noise.open : noise.close
      burst.connect(output)
      burst.start()
    },
    close() {
      burst?.stop()
      low.disconnect()
    },
  }
}
