import { mapCenter } from './terrain.ts'

// A byte per 14 cm of snow. The movement field and the renderer's
// finer set of cosmetic marks use the same swept strips and interpolation.
const cells = 7
const n = 144 * cells + 1
export class SnowPressure {
  private marks?: Uint8Array

  clear() {
    this.marks?.fill(0)
  }

  // The visual field can give a boot stroke shorter, elliptical ends.
  // The movement field uses the ordinary round ends in either direction.
  press(
    x: number,
    z: number,
    dx: number,
    dz: number,
    width: number,
    pressure: number,
    cap = width,
    facing = 0,
  ) {
    if (pressure < 1 / 255) return false
    const field = (this.marks ??= new Uint8Array(n * n))
    const u = (x - mapCenter.x + 72) * cells
    const v = (z - mapCenter.z + 72) * cells
    const a = dx * cells,
      b = dz * cells
    const length2 = a * a + b * b
    const r = width * cells
    const squeeze = (width / cap) ** 2 - 1
    const fx = squeeze ? Math.sin(facing) : 0
    const fz = squeeze ? -Math.cos(facing) : 0
    const left = Math.max(0, Math.ceil(u - Math.max(0, a) - r))
    const right = Math.min(n - 1, Math.floor(u - Math.min(0, a) + r))
    const top = Math.max(0, Math.ceil(v - Math.max(0, b) - r))
    const bottom = Math.min(n - 1, Math.floor(v - Math.min(0, b) + r))
    let changed = false
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const t = length2 ? Math.min(1, Math.max(0, ((u - i) * a + (v - j) * b) / length2)) : 0
        const rx = u - i - t * a
        const rz = v - j - t * b
        let square = rx * rx + rz * rz
        if (squeeze) square += squeeze * (rx * fx + rz * fz) ** 2
        const d = square / (r * r)
        if (d >= 1) continue
        const k = i + j * n
        const cut = Math.min(1, 1.24 * (1 - d)) * pressure
        const next = Math.round(255 * cut)
        if (next <= field[k]) continue
        field[k] = next
        changed = true
      }
    return changed
  }

  pressure(x: number, z: number) {
    const field = this.marks
    if (!field || Math.abs(x - mapCenter.x) >= 72 || Math.abs(z - mapCenter.z) >= 72) return 0
    const u = (x - mapCenter.x + 72) * cells,
      v = (z - mapCenter.z + 72) * cells
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * n + i
    const a = field[k] + (field[k + 1] - field[k]) * (u - i)
    const b = field[k + n] + (field[k + n + 1] - field[k + n]) * (u - i)
    return (a + (b - a) * (v - j)) / 255
  }
}
