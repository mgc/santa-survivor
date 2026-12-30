import { forward, type Vec } from './game/geometry.ts'
import { snowDepth } from './game/snowpack.ts'

// Head and heels follow the same line as the fallen rig's slope samples.
// The defeat camera can reconstruct this cut even after a reconnect.
export function bodyPrint(p: Vec, face: number, cover: number) {
  const axis = forward(face)
  const x = p.x + 0.81 * axis.x
  const z = p.z + 0.81 * axis.z
  const dx = 1.48 * axis.x
  const dz = 1.48 * axis.z
  const depth = Math.max(
    snowDepth(p.x, p.z, cover),
    snowDepth(x, z, cover),
    snowDepth(x - dx, z - dz, cover),
  )
  return { x, z, dx, dz, depth, width: 1.69 + 0.664 * depth }
}

// A small CPU copy of the large, continuous furrows. This lets loose
// objects settle into an existing trail and powder kick up only on fresh
// ground without reading back the GPU's 4096² track atlas. The cosmetic
// marks are local, just like bootprints. Movement always uses snowpack.ts.
const cells = 7
const n = 144 * cells + 1
export class PackedSnow {
  // Also the undisturbed snow multiplier shared by the materials.
  value = 0
  private marks?: Uint8Array

  clear() {
    this.marks?.fill(0)
  }

  // Sweep a strip into the atlas, rounded at both ends. Quantise
  // pressure just as in the alpha channel of the render target.
  press(x: number, z: number, dx: number, dz: number, width: number, pressure: number) {
    if (pressure < 1 / 255) return
    const field = (this.marks ??= new Uint8Array(n * n))
    const u = (x + 72) * cells
    const v = (z + 108) * cells
    const a = dx * cells,
      b = dz * cells
    const length2 = a * a + b * b
    const r = width * cells
    const left = Math.max(0, Math.ceil(u - Math.max(0, a) - r))
    const right = Math.min(n - 1, Math.floor(u - Math.min(0, a) + r))
    const top = Math.max(0, Math.ceil(v - Math.max(0, b) - r))
    const bottom = Math.min(n - 1, Math.floor(v - Math.min(0, b) + r))
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const t = length2 ? Math.min(1, Math.max(0, ((u - i) * a + (v - j) * b) / length2)) : 0
        const d = ((u - i - t * a) ** 2 + (v - j - t * b) ** 2) / (r * r)
        if (d >= 1) continue
        const k = i + j * n
        const cut = Math.min(1, 1.24 * (1 - d)) * pressure
        field[k] = Math.max(field[k], Math.round(255 * cut))
      }
  }

  pressure(x: number, z: number) {
    const field = this.marks
    if (!field || Math.abs(x) >= 72 || Math.abs(z + 36) >= 72) return 0
    const u = (x + 72) * cells,
      v = (z + 108) * cells
    const i = Math.floor(u),
      j = Math.floor(v),
      k = j * n + i
    const a = field[k] + (field[k + 1] - field[k]) * (u - i)
    const b = field[k + n] + (field[k + n + 1] - field[k + n]) * (u - i)
    return (a + (b - a) * (v - j)) / 255
  }

  // Local fraction remaining above the solid floor, including any snow
  // that has fallen since a traveller made the cut.
  remaining(x: number, z: number) {
    return this.value && Math.max(0, this.value - this.pressure(x, z))
  }
}
