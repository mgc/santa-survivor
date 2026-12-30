import type { Vec } from '../game/geometry.ts'
import type { World } from '../game/world.ts'
import { elevation } from '../game/terrain.ts'
import { cutHeight, timberById, trunkSize } from '../game/timber.ts'

export const treeLimit = 0.65

// Keep the trunk contribution separate. A rise in the ground can have the
// same cutoff as a stand of trees, but only trunks produce reflections.
// Trace between the elves at head height. A grazing path should change
// gradually, including when the camera rotates independently of the listener.
export function voiceObstruction(a: Vec, b: Vec, world: World) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const length2 = dx * dx + dz * dz
  if (length2 < 1) return { blocked: 0, trees: 0 }
  const start = elevation(a.x, a.z) + 1.35
  const end = elevation(b.x, b.z) + 1.35
  const height = (t: number) => start + (end - start) * t
  const steps = Math.ceil(Math.sqrt(length2))
  let blocked = 0
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const clearance = height(t) - elevation(a.x + t * dx, a.z + t * dz)
    blocked = Math.max(blocked, (0.6 - clearance) / 1.2)
    if (blocked >= 1) return { blocked: 1, trees: 0 }
  }
  // Several trunks leave gaps for speech. Only a solid rise in the
  // terrain should take away the entire upper range of a call.
  if (blocked >= treeLimit) return { blocked, trees: 0 }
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
    if (trees >= treeLimit) return { blocked: treeLimit, trees: 1 }
  }
  return { blocked: Math.max(blocked, trees), trees: trees / treeLimit }
}

// Keep close conversation clear. Most of the change happens in the first
// 20 m, so the snow is audible even across the workshop yard.
function snowAmount(metres: number, snow: number) {
  // Deep drifts bring the muffling twice as close without touching the first 3 m.
  return 1 - Math.exp((-Math.max(0, metres - 3) * (1 + snow)) / 8)
}

// Exaggerate the broad loss around 100–500 Hz measured above snow.
// See docs/voice.md for the measurements and the in-game tuning.
export function snowGainDb(metres: number, snow = 0) {
  return metres <= 3 ? 0 : -(16 + 10 * snow) * snowAmount(metres, snow)
}

// Soften the top end with the existing terrain filter as the voice loses body.
export function voiceCutoff(metres: number, blocked: number, rate: number, snow = 0) {
  return terrainCutoff((0.65 + 0.25 * snow) * snowAmount(metres, snow), blocked, rate)
}

export function terrainCutoff(haze: number, blocked: number, rate: number) {
  // Don't count the same lost consonants twice on long wooded paths.
  const main = Math.max(haze, blocked)
  const loss = main + 0.3 * Math.min(haze, blocked) * (1 - main)
  return Math.min(rate / 2, 24000 * 2 ** (-4.45 * loss))
}

// Two early arrivals in the first 100 ms, coloured by the 1 kHz band
// prominent in the Koli recordings. No feedback or long decay. Both
// reflections use the already muffled voice and the same spatial panner.
function treeReflections(terrain: BiquadFilterNode, pan: PannerNode) {
  const ctx = terrain.context
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 1000
  band.Q.value = 1
  const early = ctx.createDelay(0.1)
  const late = ctx.createDelay(0.1)
  early.delayTime.value = 0.029
  late.delayTime.value = 0.068
  const half = ctx.createGain()
  half.gain.value = 0.5
  const mix = ctx.createGain()
  mix.gain.value = 0
  terrain.connect(band)
  band.connect(early).connect(mix)
  band.connect(late).connect(half).connect(mix)
  mix.connect(pan)
  return {
    level: mix.gain,
    close() {
      terrain.disconnect(band)
      mix.disconnect()
    },
  }
}

export function voiceFilters(pan: PannerNode) {
  const ctx = pan.context
  const snow = ctx.createBiquadFilter()
  snow.type = 'peaking'
  snow.frequency.value = 300
  snow.Q.value = 0.55
  snow.gain.value = 0
  const terrain = ctx.createBiquadFilter()
  terrain.type = 'lowpass'
  terrain.Q.value = -3
  terrain.frequency.value = ctx.sampleRate / 2
  snow.connect(terrain).connect(pan)
  let echo: ReturnType<typeof treeReflections> | undefined
  return {
    snow,
    terrain,
    reflect(trees: number, smooth = false) {
      if (trees) echo ??= treeReflections(terrain, pan)
      if (!echo) return
      // Fade on movement, then release the delays at the next trace.
      // Mute, radio and indoor transitions discard queued audio immediately.
      if (!trees && (!smooth || echo.level.value < 0.0001)) {
        echo.close()
        echo = undefined
      } else if (smooth) {
        echo.level.setTargetAtTime(0.1 * trees, ctx.currentTime, trees ? 0.035 : 0.015)
      } else {
        echo.level.setValueAtTime(0.1 * trees, ctx.currentTime)
      }
    },
    close() {
      echo?.close()
      snow.disconnect()
      terrain.disconnect()
    },
  }
}
