import { clamp, type Vec } from '../game/geometry.ts'
import type { World } from '../game/world.ts'
import { elevation } from '../game/terrain.ts'
import { cutHeight, timberById, trunkSize } from '../game/timber.ts'
import { random } from '../random.ts'

// A stereo impulse for the reflected sound only. See docs/voice.md for the
// snow and forest measurements.
export function forestImpulse(rate: number, ear: 0 | 1) {
  const samples = new Float32Array(Math.round(1.5 * rate))
  const roll = random(925 + ear)
  // Weak, high-frequency-absorbing ground reflection through porous snow.
  const start = Math.round(0.002 * rate)
  const loss = Math.exp((-2 * Math.PI * 1000) / rate)
  for (let i = 0; i < start; i++) samples[start + i] = 0.18 * (1 - loss) * loss ** i

  // A few resolvable trunk reflections, arriving at the two ears at
  // slightly different times, then increasingly diffuse scattering.
  for (const [ms, side, level] of [
    [17, -1, 0.24],
    [29, 1, -0.2],
    [43, 1, 0.16],
    [68, -1, 0.12],
    [97, 1, -0.08],
  ]) {
    const near = ear === 0 ? -side : side
    samples[Math.round(((ms - near * 0.28) * rate) / 1000)] = level * (1 + near * 0.3)
  }

  // Short wavelets concentrate the long decay in the 1 kHz octave. Scale
  // the pulse by sample period so the colour holds across device rates.
  const width = 0.00045
  const pulse = new Float32Array(Math.round(rate * 0.004))
  for (let i = 0; i < pulse.length; i++) {
    const t = i / rate - 0.002
    pulse[i] =
      (Math.cos(2 * Math.PI * 1000 * t) * Math.exp(-0.5 * (t / width) ** 2) * 2) /
      (rate * width * Math.sqrt(2 * Math.PI))
  }
  for (let t = 0.03; t < 1.49; t += (0.5 + roll()) / 2800) {
    const at = Math.round(t * rate)
    // -60 dB after 1.45 s in the mid band, much sooner elsewhere.
    samples[at] += (roll() - 0.5) * 0.1 * 10 ** ((-3 * t) / 0.42)
    const mid = (roll() - 0.5) * 0.2 * 10 ** ((-3 * t) / 1.45)
    for (let i = 0; i < pulse.length; i++) samples[at + i] += mid * pulse[i]
  }
  return samples
}

export function forestCover(me: Vec, world: World) {
  let trees = 0
  for (const tree of timberById.values()) {
    const d2 = (tree.x - me.x) ** 2 + (tree.z - me.z) ** 2
    if (d2 < 400 && world.patches[tree.id] !== 0 && !world.timber[tree.id]?.fall)
      trees += 1 - d2 / 400
  }
  return clamp(trees / 12, 0, 1)
}

// As the direct sound recedes the reflections become relatively stronger.
// This send is downstream of distance attenuation and individual mute.
export function reflectionGain(metres: number, cover: number) {
  return (0.26 + 0.36 * clamp(metres / 12, 0, 1)) * (0.42 + 0.58 * cover)
}

// Trace between the elves at head height. A grazing path should change
// gradually, including when the camera rotates independently of the listener.
export function voiceObstruction(a: Vec, b: Vec, world: World) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  if (length2 < 1) return 0
  const start = elevation(a.x, a.z) + 1.35
  const end = elevation(b.x, b.z) + 1.35
  const height = (t: number) => start + (end - start) * t
  const steps = Math.ceil(Math.sqrt(length2))
  let blocked = 0
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const clearance = height(t) - elevation(a.x + t * dx, a.z + t * dz)
    blocked = Math.max(blocked, (0.6 - clearance) / 1.2)
    if (blocked >= 1) return 1
  }
  // Several trunks leave gaps for speech. Only a solid rise in the
  // terrain should take away the entire upper range of a call.
  if (blocked >= 0.65) return blocked
  let trees = 0
  for (const tree of timberById.values()) {
    const x = tree.x - a.x,
      z = tree.z - a.z
    const t = (x * dx + z * dz) / length2
    if (t <= 0 || t >= 1) continue
    const size = trunkSize(tree.id)
    const width = size.radius + 0.45
    const offset2 = (x - t * dx) ** 2 + (z - t * dz) ** 2
    if (offset2 >= width * width || world.patches[tree.id] === 0 || world.timber[tree.id]?.fall)
      continue
    if (height(t) > elevation(tree.x, tree.z) + cutHeight + size.length) continue
    trees += 0.6 * (1 - offset2 / (width * width))
    if (trees >= 0.65) return 0.65
  }
  return Math.max(blocked, trees)
}

// Lose high frequencies in the distance. Intervening trees and terrain
// bring the cutoff down sooner, leaving the low end of speech audible.
export function voiceCutoff(metres: number, blocked: number, rate: number) {
  const far = clamp((metres - 20) / 44, 0, 1)
  const haze = 0.6 * far * far * (3 - 2 * far)
  // Don't count the same lost consonants twice on long wooded paths.
  const main = Math.max(haze, blocked)
  const loss = main + 0.3 * Math.min(haze, blocked) * (1 - main)
  return Math.min(rate / 2, 24000 * 2 ** (-4.45 * loss))
}

export function voiceFilter(ctx: BaseAudioContext) {
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = -3
  filter.frequency.value = ctx.sampleRate / 2
  return filter
}

// One convolver for the whole crew. No impulse asset or per-speaker FFT.
export function forestReverb(ctx: BaseAudioContext) {
  const impulse = ctx.createBuffer(2, Math.round(1.5 * ctx.sampleRate), ctx.sampleRate)
  for (const ear of [0, 1] as const) impulse.copyToChannel(forestImpulse(ctx.sampleRate, ear), ear)
  const node = ctx.createConvolver()
  node.normalize = false
  node.buffer = impulse
  return node
}
