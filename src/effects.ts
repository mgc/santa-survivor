import * as T from 'three'
import { dist } from './game/geometry.ts'
import { type Elf } from './game/player.ts'
import { type World } from './game/world.ts'
import { mill, tree } from './game/yard.ts'
const names = ['step', 'slap', 'clack', 'mill', 'chime'] as const
type Clip = (typeof names)[number]

// step.wav contains eight equal-length snow contacts, each with 16 ms of lead-in.
const snowTakes = 8

function audio() {
  let ctx: AudioContext | undefined
  let previousStep = Math.floor(Math.random() * snowTakes)
  const cache = new Map<Clip, AudioBuffer>()
  const playing = new Set<AudioBufferSourceNode>()
  function unlock() {
    if (!ctx) {
      ctx = new AudioContext()
      const engine = ctx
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
    src.connect(vol).connect(ctx.destination)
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
  return {
    play,
    reset() {
      for (const src of playing) src.stop()
      playing.clear()
    },
  }
}

export function effects(s: T.Scene) {
  const sounds = audio()
  const count = 220,
    positions = new Float32Array(count * 3),
    speed = new Float32Array(count * 3),
    age = new Float32Array(count)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  const sparks = new T.Points(
    g,
    new T.PointsMaterial({
      color: 0xffdf7d,
      size: 0.089,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sparks.frustumCulled = false
  s.add(sparks)
  let cursor = 0
  function burst(x: number, y: number, z: number, n: number, force: number) {
    for (let i = 0; i < n; i++) {
      const k = cursor++ % count
      age[k] = 0.35 + Math.random() * 0.39 * force
      positions.set([x, y, z], k * 3)
      const a = Math.random() * Math.PI * 2,
        r = Math.random() * force
      speed.set([Math.cos(a) * r, Math.random() * force * 2 - 0.21, Math.sin(a) * r], k * 3)
    }
  }
  const events = new Map<string, number>()
  let me: Elf | undefined
  function changed(key: string, value: number) {
    const old = events.get(key) ?? 0
    events.set(key, value)
    return value > 0 && old !== value
  }
  return {
    delivered(id: number, position: T.Vector3) {
      // Two deliveries can land in a single snapshot. Celebrate each at its own wheels.
      if (changed('parked' + id, 1)) burst(position.x, 0.51, position.z, 52, 2.23)
    },
    step(p: Elf) {
      const vol = me?.i === p.i ? 0.138 : 0.077 / (1 + 0.19 * dist(p, me ?? p))
      sounds.play('step', vol, 0.84 + Math.random() * 0.2)
    },
    reset() {
      sounds.reset()
      age.fill(0)
      events.clear()
    },
    update(state: World, people: Elf[], now: number, dt: number) {
      const { finish, output } = state.machines.mill
      me = people[0]
      for (const p of people) {
        const vol = 1 / (1 + dist(me, p) * 0.13)
        if (changed('hit' + p.i, p.hitAt)) {
          sounds.play('slap', 0.72 * vol)
          burst(p.x, 1.39, p.z, 34, 1.96)
        }
        if (changed('use' + p.i, p.useAt)) {
          sounds.play('clack', 0.32 * vol, 0.9 + Math.random() * 0.24)
          burst(p.x + 0.37 * Math.sin(p.aim), 0.9, p.z - 0.37 * Math.cos(p.aim), 9, 0.871)
        }
      }
      if (changed('whirr', !state.ended && finish && now >= finish - 790 ? finish : 0))
        sounds.play('mill', 0.56 / (1 + 0.052 * dist(me, mill)))
      if (changed('output', output?.id ?? 0)) burst(mill.x, 0.92, mill.z + 0.29, 43, 1.75)
      if (changed('won', state.phase === 'won' ? 1 : 0)) {
        sounds.play('chime', 0.65)
        burst(tree.x, 8.8, tree.z, 140, 3.7)
      }
      for (let i = 0; i < count; i++) {
        const k = i * 3
        if (age[i] <= 0) {
          positions[k + 1] = -5
          continue
        }
        age[i] -= dt
        speed[k + 1] -= 6.8 * dt
        for (let j = k; j < k + 3; j++) positions[j] += speed[j] * dt
      }
      g.attributes.position.needsUpdate = true
    },
  }
}
