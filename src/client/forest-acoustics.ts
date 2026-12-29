import { clamp, type Vec } from '../game/geometry.ts'
import type { World } from '../game/world.ts'
import { timberById } from '../game/timber.ts'
import { random } from '../random.ts'

// A stereo impulse for the reflected sound only. See docs/voice.md for the
// snow and forest measurements. Keep the direct, panned speech unfiltered.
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
  return (0.055 + 0.16 * clamp(metres / 12, 0, 1)) * (0.5 + 0.5 * cover)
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
