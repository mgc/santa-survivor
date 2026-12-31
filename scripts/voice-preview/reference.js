import { terrainCutoff } from '../../src/client/forest-acoustics.ts'

// Keep historical settings here, outside the game. The first forest preview
// let successive tree trunks obstruct a path as much as a ridge.
const previousPaths = { 'Wisp Fen': 0.76939, 'Wisp Fen pond': 0.87185 }
export function referenceMix(version, metres, blocked, pin, rate) {
  const far = Math.min(1, Math.max(0, (metres - 20) / 44))
  const haze = 0.6 * far * far * (3 - 2 * far)
  if (version === 'gentle' || version === 'snow') {
    const t = Math.min(1, Math.max(0, (metres - 3) / 37))
    const snow = version === 'gentle' ? -4.5 * t * (2 - t) : 0
    return { snow, cutoff: terrainCutoff(haze, blocked, rate) }
  }
  const live = version === 'live'
  const near = Math.min(1, Math.max(0, (50 - metres) / 25))
  const scale = live ? 10 : 10 + 4 * near * near * (3 - 2 * near)
  const range = 70
  const fade = Math.min(1, Math.max(0, (range - metres) / 4))
  const gain = (fade * fade * (3 - 2 * fade)) / (1 + (Math.max(0, metres - 3) / scale) ** 1.5)
  const path = previousPaths[pin] ?? blocked
  const loss = path + haze * (1 - path)
  const cutoff = live ? rate / 2 : Math.min(rate / 2, 24000 * 2 ** (-4.45 * loss))
  return { gain, range, cutoff, snow: 0 }
}
