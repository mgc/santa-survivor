const names = [
  'step',
  'slap',
  'clack',
  'mill',
  'chime',
  'bell',
  'bow',
  'blade',
  'boom',
  'chop',
  'strike',
  'surf',
  'wind',
  'growl',
  'howl',
  'wrap',
  'wisp',
  'ominous',
  'shot',
  'sled',
] as const
type Clip = (typeof names)[number]

// step.wav contains eight equal-length snow contacts, each with 16 ms of lead-in.
const snowTakes = 8

let silent = false
try {
  silent = localStorage.getItem('quiet') === 'yes'
} catch {}
export const muted = () => silent
let master: GainNode | undefined
export function toggleSound() {
  silent = !silent
  try {
    localStorage.setItem('quiet', silent ? 'yes' : 'no')
  } catch {}
  if (master) master.gain.setTargetAtTime(silent ? 0 : 0.85, master.context.currentTime, 0.015)
}

export function audio() {
  const loops = new Map<
    Clip,
    { vol: GainNode; source: AudioBufferSourceNode; gain: number; pitch: number }
  >()
  let ctx: AudioContext | undefined
  let previousStep = Math.floor(Math.random() * snowTakes)
  const cache = new Map<Clip, AudioBuffer>()
  const playing = new Set<AudioBufferSourceNode>()
  function unlock() {
    if (!ctx) {
      ctx = new AudioContext()
      const engine = ctx
      master = ctx.createGain()
      master.gain.value = silent ? 0 : 0.85
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -10
      limiter.ratio.value = 5
      master.connect(limiter).connect(ctx.destination)
      for (const name of names) {
        fetch('/sound/' + name + '.wav')
          .then((r) => r.arrayBuffer())
          .then((r) => engine.decodeAudioData(r))
          .then((clip) => cache.set(name, clip))
          .catch(() => console.warn('Unable to load effect', name))
      }
    }
    if (ctx.state === 'suspended') void ctx.resume()
  }
  addEventListener('pointerdown', unlock)
  addEventListener('keydown', unlock)
  function play(name: Clip, gain: number, pitch = 1) {
    const clip = cache.get(name)
    if (!clip || !ctx || ctx.state !== 'running' || playing.size > 18 || gain < 0.014) return
    const src = ctx.createBufferSource(),
      vol = ctx.createGain()
    src.buffer = clip
    src.playbackRate.value = pitch
    vol.gain.value = gain
    src.connect(vol).connect(master!)
    src.onended = () => playing.delete(src)
    playing.add(src)
    if (name !== 'step') {
      src.start()
      return
    }

    // Keep the attack on the footprint. Vary the cut inside the recording,
    // never delay the event or let the next take bleed into the release.
    const take = (previousStep + 1 + Math.floor(Math.random() * (snowTakes - 1))) % snowTakes
    previousStep = take
    const span = clip.duration / snowTakes
    const trim = Math.random() * 0.012
    const start = ctx.currentTime
    const duration = 0.15 + Math.random() * 0.045
    const end = start + duration
    const level = gain * (0.88 + Math.random() * 0.22)
    vol.gain.setValueAtTime(0, start)
    vol.gain.linearRampToValueAtTime(level, start + 0.002 + Math.random() * 0.005)
    vol.gain.setValueAtTime(level, end - 0.053 - Math.random() * 0.04)
    vol.gain.linearRampToValueAtTime(0, end)
    src.start(start, take * span + trim, duration * pitch)
  }
  // Looped beds retain gain nodes and glide to their new level without
  // retriggering as the listener moves. Three fixed sources at most.
  function ambience(name: 'wind' | 'surf' | 'sled', gain: number, pitch = 1) {
    const clip = cache.get(name)
    if (!ctx || !clip || ctx.state !== 'running') return
    let lane = loops.get(name)
    if (!lane && gain > 0.001) {
      const source = ctx.createBufferSource(),
        vol = ctx.createGain()
      source.buffer = clip
      source.loop = true
      vol.gain.value = 0
      source.connect(vol).connect(master!)
      source.start()
      lane = { source, vol, gain: 0, pitch: 1 }
      loops.set(name, lane)
    }
    if (!lane) return
    if (Math.abs(gain - lane.gain) > 0.001 || (!gain && lane.gain)) {
      lane.gain = gain
      lane.vol.gain.setTargetAtTime(gain, ctx.currentTime, 0.124)
    }
    if (Math.abs(pitch - lane.pitch) > 0.01) {
      lane.pitch = pitch
      lane.source.playbackRate.setTargetAtTime(pitch, ctx.currentTime, 0.138)
    }
  }
  return {
    play,
    ambience,
    reset() {
      for (const src of playing) src.stop()
      playing.clear()
      for (const lane of loops.values()) {
        lane.gain = 0
        lane.vol.gain.setTargetAtTime(0, lane.vol.context.currentTime, 0.087)
      }
    },
  }
}
