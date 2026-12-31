import { carols, type Carol } from './game/carols.ts'
import { Matrix4 } from 'three'
import { soundPosition, type SoundPoint } from './client/spatial.ts'
import type { Vec } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import type { World } from './game/world.ts'
import { needsSeek, scoreAt, upcoming, type Cue } from './score.ts'

export const screams = ['elf-wilhelm', 'elf-wail', 'elf-whoop', 'elf-yell'] as const
// One loading group per effect. Keep the opening bells and howl ready
// in the lobby, even when the last vote starts a shift immediately.
const groups = {
  lobby: {
    mp3: ['forest', 'gust', 'birds', 'raven', 'snowfall', 'snowdrift', 'howl'],
    wav: ['step', 'slap', 'wallop', 'sled', 'ice-creak', 'wings', 'chime', 'cowbells', ...screams],
  },
  // Combat drills also use outdoor sounds, including ice and timber.
  play: {
    mp3: ['powder', 'december'],
    wav: [
      'clack',
      'bow',
      'arrow-hit',
      'blade',
      'axe-swing',
      'boom',
      'chop',
      'timber-split',
      'timber-strain',
      'timber-rush',
      'timber-crash',
      'timber-snow',
      'strike',
      'growl',
      'wrap',
      'wisp',
      'ominous',
      'shotgun',
      'rack',
      'ice-break',
      'snarl',
      'caw',
      'caw-rough',
      'wolf-bite',
      'bear-bite',
      'wolf-fall',
      'wolf-whine',
      'elf-cry',
      'glitter',
      'stomp',
      'pitch',
      'cinder',
    ],
  },
  // Toy making, the cabin and travel gear only appear in campaigns.
  campaign: {
    mp3: [...carols, 'recorder-squeak', 'cabin-bell', 'chorus'],
    wav: [
      'door',
      'floor',
      'mill',
      'clockwork',
      'flywheel',
      'horse-crash',
      'bell',
      'paper',
      'ski-pole',
      'ski-glide',
      'elf-haul',
      'wick',
    ],
  },
} as const
type Group = (typeof groups)[keyof typeof groups]
type Clip = Group['wav' | 'mp3'][number] | 'surf' | 'flake'
type Lane = { vol: GainNode; source: AudioBufferSourceNode; gain: number; pitch: number }

// step.wav contains eight equal-length snow contacts, each with 16 ms of lead-in.
const snowTakes = 8
function preference(key: string) {
  try {
    return localStorage.getItem(key) === 'yes'
  } catch {
    return false
  }
}
function remember(key: string, off: boolean) {
  try {
    localStorage.setItem(key, off ? 'yes' : 'no')
  } catch {}
}
let silent = preference('quiet'),
  noMusic = preference('no-music'),
  noHrtf = preference('santa-survivor:no-hrtf')
export const hrtfEnabled = () => !noHrtf
export function toggleHrtf() {
  noHrtf = !noHrtf
  remember('santa-survivor:no-hrtf', noHrtf)
}

// The game already applies distance loss. Keep one panner per source and
// change the model in place so live calls and loops don't have to restart.
export function spatialPanner(ctx: BaseAudioContext) {
  const node = ctx.createPanner()
  node.rolloffFactor = 0
  node.positionZ.value = -1
  return node
}
export function positionSound(
  node: PannerNode,
  view: Matrix4,
  point: SoundPoint | undefined,
  seconds = 0.04,
  hrtf = hrtfEnabled(),
) {
  const { model, x, y, z } = soundPosition(view, point, hrtf)
  const now = node.context.currentTime
  const snap = !seconds || model !== node.panningModel
  if (model !== node.panningModel) node.panningModel = model
  function move(param: AudioParam, value: number) {
    if (snap) param.setValueAtTime(value, now)
    else if (Math.abs(param.value - value) > 0.005) param.setTargetAtTime(value, now, seconds)
  }
  move(node.positionX, x)
  move(node.positionY, y)
  move(node.positionZ, z)
}

export const muted = () => silent
export const musicMuted = () => noMusic
let master: GainNode | undefined, orchestra: GainNode | undefined, background: GainNode | undefined
// Voice uses the same output mute and limiter as effects. The microphone
// is only for WebRTC, never our own speakers.
export function voiceOutput() {
  if (master && background && master.context instanceof AudioContext)
    return { ctx: master.context, master, background }
}
export const needsAudioGesture = () => !silent && master?.context.state === 'suspended'
export function toggleSound() {
  silent = !silent
  remember('quiet', silent)
  if (master) master.gain.setTargetAtTime(silent ? 0 : 0.85, master.context.currentTime, 0.015)
}
export function toggleMusic() {
  noMusic = !noMusic
  remember('no-music', noMusic)
  if (orchestra)
    orchestra.gain.setTargetAtTime(noMusic ? 0 : 1, orchestra.context.currentTime, 0.047)
}

// The listening preview uses the same headroom and limiter as the game.
export function gameOutput(ctx: BaseAudioContext) {
  const output = ctx.createGain()
  output.gain.value = 0.85
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.knee.value = 14
  limiter.ratio.value = 5
  output.connect(limiter).connect(ctx.destination)
  return output
}

export function audio() {
  const loops = new Map<Clip | number, Lane & { pan?: PannerNode }>()
  let ctx: AudioContext | undefined
  let decoder: OfflineAudioContext
  let previousStep = Math.floor(Math.random() * snowTakes)
  const cache = new Map<Clip, AudioBuffer>()
  const playing = new Set<AudioBufferSourceNode>()
  let local: Vec | undefined
  let view = new Matrix4()
  const moving = new Map<AudioBufferSourceNode, { pan: PannerNode; point: SoundPoint }>()
  const scores = new Map<Cue, AudioBuffer>()
  const pending = new Set<Cue>()
  const retry = new Map<Cue, number>()
  async function read(name: Clip | Cue, ext: string) {
    const result = await fetch(import.meta.env.BASE_URL + 'sound/' + name + '.' + ext)
    if (!result.ok) throw new Error('Sound unavailable')
    return decoder.decodeAudioData(await result.arrayBuffer())
  }
  function prefetch(name?: Cue) {
    if (
      !name ||
      noMusic ||
      silent ||
      !ctx ||
      pending.has(name) ||
      scores.has(name) ||
      ctx.currentTime < (retry.get(name) ?? 0)
    )
      return
    pending.add(name)
    read(name, 'mp3')
      .then((clip) => {
        scores.set(name, clip)
        // A long afternoon, or a replay, costs just two decoded passages.
        if (scores.size > 2) {
          for (const old of scores.keys()) {
            if (old !== name && old !== current?.name) {
              scores.delete(old)
              break
            }
          }
        }
      })
      .catch(() => {
        retry.set(name, ctx!.currentTime + 30)
        console.warn('Unable to load score', name)
      })
      .finally(() => pending.delete(name))
  }
  let triedAutoplay = false
  const requested = new Set<Group>()
  let requestedSurf = false
  let requestedFlake = false
  function loadClip(name: Clip, extension: string) {
    void read(name, extension)
      .then((clip) => cache.set(name, clip))
      .catch(() => console.warn('Unable to load effect', name))
  }
  function loadGroup(group: Group) {
    if (requested.has(group)) return
    requested.add(group)
    for (const name of group.mp3) loadClip(name, 'mp3')
    for (const name of group.wav) loadClip(name, 'wav')
  }
  function prepare() {
    if (!ctx && window.AudioContext && window.OfflineAudioContext) {
      ctx = new AudioContext()
      // Decode into a fixed sample rate, independent of the speaker's
      // native clock, without a second real-time output.
      decoder = new OfflineAudioContext(2, 1, 24000)
      master = gameOutput(ctx)
      if (silent) master.gain.value = 0
      orchestra = ctx.createGain()
      orchestra.gain.value = noMusic ? 0 : 1
      background = ctx.createGain()
      orchestra.connect(background).connect(master)
    }
  }
  function unlock() {
    prepare()
    if (ctx?.state === 'suspended') void ctx.resume().catch(() => {})
  }
  addEventListener('pointerdown', unlock)
  addEventListener('keydown', unlock)
  addEventListener('click', unlock)

  function play(
    name: Clip,
    gain: number,
    pitch = 1,
    pan: number | SoundPoint = 0,
    delay = 0,
    offset = 0,
    excerpt = 0,
  ) {
    const clip = cache.get(name)
    if (!clip || offset >= clip.duration) return
    const priority =
      name === 'recorder-squeak' ||
      name === 'howl' ||
      name.startsWith('ice-') ||
      name.startsWith('timber-') ||
      name === 'door' ||
      name === 'powder' ||
      name === 'stomp' ||
      name === 'wallop' ||
      name === 'horse-crash' ||
      name === 'arrow-hit' ||
      name === 'shotgun' ||
      name === 'rack' ||
      name === 'cinder' ||
      name === 'pitch' ||
      name === 'cowbells' ||
      name.startsWith('elf-') ||
      name.startsWith('wolf-') ||
      name.startsWith('caw') ||
      name === 'bear-bite'
    if (!ctx || ctx.state !== 'running' || gain < 0.014) return
    // The bell is rate-limited in the world. Reserve its voice through a volley.
    if (name !== 'cabin-bell' && playing.size >= (priority ? 24 : 18)) return
    const src = ctx.createBufferSource(),
      vol = ctx.createGain()
    src.buffer = clip
    src.playbackRate.value = pitch
    vol.gain.value = gain
    src.connect(vol)
    if (typeof pan !== 'number' && pan.at === local) pan = 0
    if (typeof pan !== 'number') {
      const panner = spatialPanner(ctx)
      positionSound(panner, view, pan, 0)
      moving.set(src, { pan: panner, point: pan })
      vol.connect(panner).connect(master!)
    } else if (Math.abs(pan) > 0.02) {
      const panner = ctx.createStereoPanner()
      panner.pan.value = Math.max(-1, Math.min(1, pan))
      vol.connect(panner).connect(master!)
    } else vol.connect(master!)
    src.onended = () => {
      playing.delete(src)
      moving.delete(src)
    }
    playing.add(src)
    if (excerpt) {
      // Offsets and lengths are measured in the recording. Fade the edges
      // of short excerpts so a pitched cut never clicks or leaves a tail.
      const start = ctx.currentTime + delay
      const length = Math.min(excerpt, clip.duration - offset)
      const end = start + length / pitch
      vol.gain.setValueAtTime(0, start)
      vol.gain.linearRampToValueAtTime(gain, start + 0.002)
      vol.gain.setValueAtTime(gain, start + (end - start) * 0.56)
      vol.gain.linearRampToValueAtTime(0, end)
      src.start(start, offset, length)
      return src
    }
    if (name !== 'step') {
      src.start(ctx.currentTime + delay, offset)
      return src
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

  function glide(lane: Lane, gain: number, seconds: number) {
    if (Math.abs(gain - lane.gain) > 0.001 || (!gain && lane.gain)) {
      lane.gain = gain
      lane.vol.gain.setTargetAtTime(gain, lane.vol.context.currentTime, seconds)
    }
  }
  // Reuse one lane per sound. The two parts of the mill turn at
  // different rates so a long queue never repeats as one short loop.
  function ambience(
    name:
      | 'forest'
      | 'gust'
      | 'surf'
      | 'sled'
      | 'ski-glide'
      | 'clockwork'
      | 'flywheel'
      | 'paper'
      | Carol,
    gain: number,
    pitch = 1,
    direction?: SoundPoint,
    instrument?: number,
  ) {
    const clip = cache.get(name)
    if (!ctx || !clip || ctx.state !== 'running') return
    const key = instrument ?? name
    let lane = loops.get(key)
    // A peer may receive two presses without an intervening release pose.
    if (lane && instrument !== undefined && lane.source.buffer !== clip) {
      recorder(instrument, 0)
      lane = undefined
    }
    if (!lane && gain > 0.001) {
      const source = ctx.createBufferSource(),
        vol = ctx.createGain()
      source.buffer = clip
      source.loop = true
      vol.gain.value = 0
      const pan = direction || instrument !== undefined ? spatialPanner(ctx) : undefined
      // Only sustained scenery, machinery and the score yield to calls.
      // Keep moving sleds, the recorder and one-shot warnings independent.
      const output =
        name === 'sled' || name === 'ski-glide' || instrument !== undefined ? master! : background!
      if (pan) {
        positionSound(pan, view, direction, 0)
        source.connect(vol).connect(pan).connect(output)
      } else source.connect(vol).connect(output)
      source.start(0, name === 'gust' ? Math.random() * clip.duration : 0)
      lane = { source, vol, pan, gain: 0, pitch: 1 }
      loops.set(key, lane)
    }
    if (!lane) return
    if (lane.pan && gain > 0.001) positionSound(lane.pan, view, direction, 0.066)
    glide(
      lane,
      gain,
      instrument !== undefined ? 0.004 : lane.pan ? 0.061 : name === 'sled' ? 0.124 : 0.49,
    )
    if (Math.abs(pitch - lane.pitch) > 0.01) {
      lane.pitch = pitch
      lane.source.playbackRate.setTargetAtTime(pitch, ctx.currentTime, 0.138)
    }
  }

  function recorder(id: number, level: number, carol: Carol = carols[0], direction?: SoundPoint) {
    if (level)
      return ambience(carols.includes(carol) ? carol : carols[0], 0.31 * level, 1, direction, id)
    const lane = loops.get(id)
    if (!lane) return
    // Stop the source after a short de-click ramp. Each new breath starts on beat one.
    glide(lane, 0, 0.003)
    lane.source.stop(lane.source.context.currentTime + 0.018)
    loops.delete(id)
  }
  function stopRecordersExcept(active?: Set<number>) {
    for (const key of loops.keys())
      if (typeof key === 'number' && !active?.has(key)) recorder(key, 0)
  }

  // The wick follows the authoritative countdown. A player entering
  // halfway through a burning fuse hears its remaining sputter.
  const wicks = new Map<number, { source: AudioBufferSourceNode; vol: GainNode; pan: PannerNode }>()
  function fuse(id: number, left: number, level: number, direction: SoundPoint) {
    const clip = cache.get('wick')
    if (!ctx || !clip || ctx.state !== 'running') return
    let wick = wicks.get(id)
    if (!wick) {
      const offset = Math.max(0, (tune.barrelFuse - left) / 1000)
      if (offset >= clip.duration || left <= 0 || level < 0.025) return
      const source = ctx.createBufferSource(),
        vol = ctx.createGain(),
        pan = spatialPanner(ctx)
      source.buffer = clip
      source.connect(vol).connect(pan).connect(master!)
      vol.gain.value = 0
      source.start(ctx.currentTime, offset, left / 1000)
      wick = { source, vol, pan }
      wicks.set(id, wick)
      source.onended = () => {
        if (wicks.get(id)?.source === source) wicks.delete(id)
      }
    }
    wick.vol.gain.setTargetAtTime(level, ctx.currentTime, 0.044)
    positionSound(wick.pan, view, direction, 0.078)
  }

  let current: (Lane & { name: Cue; origin: number; driftSince?: number }) | undefined
  function fade() {
    if (!current) return
    glide(current, 0, 0.135)
    current.source.stop(current.source.context.currentTime + 0.81)
    current = undefined
  }
  function music(s: World, now: number) {
    // Try once when the lobby opens. If the browser suspends the context,
    // an ordinary lobby gesture resumes it without a second audio graph.
    if (!ctx && s.phase === 'waiting' && !silent && !triedAutoplay) {
      triedAutoplay = true
      try {
        prepare()
      } catch {
        return
      }
    }
    if (!ctx) return
    const cue = scoreAt(s, now)
    if (!silent) {
      if (!requested.has(groups.lobby)) {
        prefetch(cue?.name)
        prefetch(upcoming(s))
        loadGroup(groups.lobby)
      }
      // A ready vote can arrive before the last player finishes loading.
      // A direct join needs the same sounds without waiting for a vote.
      if (
        !requested.has(s.drill ? groups.play : groups.campaign) &&
        (s.phase !== 'waiting' || Object.values(s.players).some((p) => p.ready))
      ) {
        loadGroup(groups.play)
        if (!s.drill) loadGroup(groups.campaign)
      }
      // The forecast precedes the first possible snow rustle by at least 8 s.
      if (!requestedFlake && (s.weather === 'storm' || s.weather === 'snow')) {
        requestedFlake = true
        loadClip('flake', 'wav')
      }
      if (
        !requestedSurf &&
        (s.phase === 'vacation' ||
          (s.phase === 'tally' && s.day === s.days && s.tally?.missing.length === 0))
      ) {
        requestedSurf = true
        loadClip('surf', 'wav')
      }
    }
    if (ctx.state !== 'running') return
    const time = ctx.currentTime
    if (current && (current.name !== cue?.name || needsSeek(current, time, cue.seconds))) fade()
    if (!current && cue) {
      const clip = scores.get(cue.name)
      if (!clip) prefetch(cue.name)
      else if (cue.loop || cue.seconds < clip.duration) {
        const source = ctx.createBufferSource(),
          vol = ctx.createGain()
        source.buffer = clip
        source.loop = !!cue.loop
        vol.gain.value = 0
        source.connect(vol).connect(orchestra!)
        source.start(time, cue.seconds % clip.duration)
        current = { name: cue.name, origin: time - cue.seconds, source, vol, gain: 0, pitch: 1 }
      }
    }
    if (current && cue) glide(current, cue.level, current.gain ? 0.26 : 0.11)
    prefetch(upcoming(s))
  }
  return {
    play,
    updatePans(me: Vec, listenerView: Matrix4) {
      local = me
      view = listenerView
      for (const { pan, point } of moving.values()) positionSound(pan, view, point)
    },
    music,
    fuse,
    ambience,
    recorder,
    stopRecordersExcept,
    reset(stopEffects = true) {
      stopRecordersExcept()
      fade()
      for (const wick of wicks.values()) wick.source.stop()
      wicks.clear()
      if (stopEffects) {
        for (const src of playing) src.stop()
        playing.clear()
        moving.clear()
      }
      for (const lane of loops.values()) glide(lane, 0, 0.087)
    },
  }
}
