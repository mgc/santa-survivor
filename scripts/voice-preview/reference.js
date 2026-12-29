// Keep historical settings here, outside the game. The first forest preview
// let successive tree trunks obstruct a path as much as a ridge.
const previousPaths = { 'Wisp Fen': 0.76939, 'Wisp Fen pond': 0.87185 }
export const previousForest = {
  duration: 1.5,
  mid: 1.45,
  broadband: 0.42,
  cutoff: Infinity,
  scatter: Infinity,
}
export function referenceMix(version, metres, blocked, pin, cover, rate) {
  const depth = Math.min(metres / 12, 1)
  const trees = (0.26 + 0.36 * depth) * (0.42 + 0.58 * cover)
  if (version === 'snow') return { send: trees }
  const live = version === 'live'
  const near = Math.min(1, Math.max(0, (50 - metres) / 25))
  const scale = live ? 10 : 10 + 4 * near * near * (3 - 2 * near)
  const fade = Math.min(1, Math.max(0, (70 - metres) / 4))
  const gain = (fade * fade * (3 - 2 * fade)) / (1 + (Math.max(0, metres - 3) / scale) ** 1.5)
  const far = Math.min(1, Math.max(0, (metres - 20) / 44))
  const haze = 0.6 * far * far * (3 - 2 * far)
  const path = previousPaths[pin] ?? blocked
  const loss = path + haze * (1 - path)
  const cutoff = live ? rate / 2 : Math.min(rate / 2, 24000 * 2 ** (-4.45 * loss))
  const send = live ? (0.055 + 0.16 * depth) * (0.5 + 0.5 * cover) : trees
  return { gain, cutoff, send }
}
