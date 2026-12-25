// Two seamless local pigment fields. A stretched, warped grain also gives
// the wood and cloth a brushed surface without using photographic sources.
import sharp from 'sharp'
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
await sharp(img, { raw: { width: size, height: size, channels: 3 } })
  .png()
  .toFile('public/paint.png')
