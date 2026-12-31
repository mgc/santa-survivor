// Two seamless local pigment fields. A stretched, warped grain also gives
// the wood and cloth a brushed surface without using photographic sources.
import sharp from 'sharp'
import { paintBark } from './bark.mjs'
import { paintNeedles } from './needles.mjs'
let seed = 18
const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const size = 512
function noise(w, h = w) {
  const p = Float32Array.from({ length: w * h }, () => random() - 0.5)
  const lerp = (a, b, f) => a + (b - a) * f * f * (3 - 2 * f)
  const get = (x, y) => p[((x + w) % w) + ((y + h) % h) * w]
  return (x, y) => {
    x *= w
    y *= h
    const i = Math.floor(x),
      j = Math.floor(y)
    return lerp(
      lerp(get(i, j), get(i + 1, j), x - i),
      lerp(get(i, j + 1), get(i + 1, j + 1), x - i),
      y - j,
    )
  }
}
const macro = noise(9),
  medium = noise(28, 42),
  grain = noise(120, 188),
  wash = noise(50, 127),
  warp = noise(5, 9),
  fiber = noise(160, 13),
  bark = noise(71, 7)
// Discard sub-visible noise before lossless encoding. Keep all samples
// and independent channels, especially the two slopes of the snow.
const pigment = (data, step) => data.map((n) => Math.round(n / step) * step)
const img = Buffer.alloc(size ** 2 * 3)
for (let i = 0; i < size ** 2; i++) {
  let u = (i % size) / size,
    v = Math.floor(i / size) / size
  const w = warp(u, v)
  const x = u + 0.021 * w,
    y = v + 0.071 * w
  img[3 * i] = Math.max(
    0,
    Math.min(255, 127 + medium(x, y) * 70 + macro(x, y) * 124 + grain(x, y) * 56 + wash(x, y) * 71),
  )
  img[3 * i + 1] = Math.max(
    0,
    Math.min(255, 128 + grain(x, y) * 127 + wash(x, y) * 102 + (random() - 0.5) * 57),
  )
  img[3 * i + 2] = Math.max(
    0,
    Math.min(
      255,
      128 + fiber(x, y) * 116 + bark(x, y) * 119 + macro(x, y) * 55 + (random() - 0.5) * 38,
    ),
  )
}
await sharp(pigment(img, 5), { raw: { width: size, height: size, channels: 3 } })
  .webp({ lossless: true, effort: 6 })
  .toFile('public/paint.webp')

// A seamless wind slab. Sharpen the downwind faces before differentiating
// so the two slope channels describe the same surface at every mip level.
// The independent blue channel is quarter-sawn wood with knots.
const swell = noise(5, 8)
const dune = noise(11, 23)
const crust = noise(28, 62)
const frost = noise(58, 125)
const pore = noise(191, 37)
const plank = noise(7, 3)
const height = new Float32Array(size * size)
const clamp = (n) => Math.min(255, Math.max(0, Math.round(n)))
for (let i = 0; i < height.length; i++) {
  const u = (i % size) / size,
    v = Math.floor(i / size) / size
  const a = swell(u, v)
  const b = dune(u + 0.063 * a, v + 0.048 * a)
  const c = crust(u, v + 0.012 * b + 0.03 * a)
  height[i] =
    a +
    0.48 * b +
    0.31 * Math.abs(b + 0.41 * c) +
    0.12 * c +
    0.063 * frost(u + 0.023 * b, v + 0.013 * c) +
    0.026 * grain(u, v)
  const knot = plank(u, v)
  const fibres = u + 0.034 * knot + 0.004 * warp(u, v) + 0.005 * bark(u, v)
  const ring = Math.cos(2 * Math.PI * (53 * fibres + 0.22 * knot))
  const heart = Math.abs(knot + 0.05)
  const stripe = Math.pow(0.5 + 0.5 * ring, 4)
  img[3 * i + 2] = clamp(
    145 +
      61 * knot +
      62 * pore(fibres, v) -
      84 * stripe +
      19 * Math.cos(208 * heart + 17 * plank(u + 0.1, v)),
  )
}
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const i = y * size + x
    const h = (a, b) => height[((y + b + size) % size) * size + ((x + a + size) % size)]
    img[i * 3] = clamp(127.5 + 1450 * (h(-1, 0) - h(1, 0)))
    img[i * 3 + 1] = clamp(127.5 + 1020 * (h(0, -1) - h(0, 1)))
  }
}
await sharp(pigment(img, 3), { raw: { width: size, height: size, channels: 3 } })
  .webp({ lossless: true, effort: 6 })
  .toFile('public/relief.webp')

// Refract parallel sunlight through a periodic wave field into a shallow
// receiver. Bilinear photon splats and 64 rays per texel resolve the cusps.
// RG store the matching wave slopes, B stores focused light above average.
const side = 256,
  samples = 8,
  rays = side * samples
const water = Buffer.alloc(side * side * 3)
const energy = new Float64Array(side * side)
const waves = [
  [3, 4],
  [2, -6],
  [-4, 7],
  [6, 3],
  [9, -1],
  [-7, -4],
  [8, 11],
  [-13, 5],
  [11, -9],
].map(([x, z], i) => {
  const amplitude = 0.093 / Math.hypot(x, z) / (1 + 0.16 * i)
  const slopes = Float64Array.from(
    { length: rays },
    (_, j) => amplitude * Math.cos((2 * Math.PI * j) / rays + 0.728 * i),
  )
  return { x, z, slopes }
})
const ratio = 1 / 1.333
const texel = (x, z) => (x & (side - 1)) + (z & (side - 1)) * side
for (let v = 0; v < rays; v++)
  for (let u = 0; u < rays; u++) {
    let dx = 0,
      dz = 0
    for (const w of waves) {
      const slope = w.slopes[(w.x * u + w.z * v) & (rays - 1)]
      dx += w.x * slope
      dz += w.z * slope
    }
    if (u % samples === 4 && v % samples === 4) {
      const i = texel(Math.floor(u / samples), Math.floor(v / samples)) * 3
      water[i] = clamp(127.5 + 352 * dx)
      water[i + 1] = clamp(127.5 + 352 * dz)
    }
    const ny = 1 / Math.hypot(dx, 1, dz)
    // Snell's law for vertical incidence, 1.4 m of water per 3 m tile.
    const ty = Math.sqrt(1 - ratio * ratio * (1 - ny * ny))
    const bend = (ty - ratio * ny) * ny
    const dist = (side * (1.4 / 3) * bend) / (ratio + bend)
    const x = u / samples - 0.5 + dx * dist,
      z = v / samples - 0.5 + dz * dist
    const ix = Math.floor(x),
      iz = Math.floor(z)
    const a = x - ix,
      b = z - iz
    energy[texel(ix, iz)] += (1 - a) * (1 - b)
    energy[texel(ix + 1, iz)] += a * (1 - b)
    energy[texel(ix, iz + 1)] += (1 - a) * b
    energy[texel(ix + 1, iz + 1)] += a * b
  }
for (let i = 0; i < energy.length; i++)
  water[3 * i + 2] = clamp((energy[i] / samples ** 2 - 0.62) * 76)
await sharp(water, { raw: { width: side, height: side, channels: 3 } })
  .webp({ lossless: true, effort: 6 })
  .toFile('public/ripples.webp')

await paintNeedles('public/needles.webp')
await paintBark('public/bark.webp', noise, random)
