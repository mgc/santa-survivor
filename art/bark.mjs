import sharp from 'sharp'

// Split a continuous sheet into long scales. The distance between the
// closest two cell centres gives the width of the lip above each fissure.
// Wrap the seed grid as well as the noise so neighbouring tiles meet.
function scales(cols, rows, random) {
  const cells = Array.from({ length: cols * rows }, () => [
    0.08 + 0.84 * random(),
    0.04 + 0.92 * random(),
    random() - 0.5,
  ])
  return (u, v) => {
    const x = u * cols,
      y = v * rows
    const cx = Math.floor(x),
      cy = Math.floor(y)
    let first = Infinity,
      second = Infinity,
      tint = 0
    for (let j = cy - 1; j <= cy + 1; j++)
      for (let i = cx - 1; i <= cx + 1; i++) {
        const [ox, oy, ink] = cells[((i + cols) % cols) + ((j + rows) % rows) * cols]
        const distance = (i + ox - x) ** 2 + (j + oy - y) ** 2
        if (distance < first) {
          second = first
          first = distance
          tint = ink
        } else second = Math.min(second, distance)
      }
    return [Math.sqrt(second) - Math.sqrt(first), tint]
  }
}

const size = 512
// Give both slopes and the pigment six significant bits before packing.
const byte = (v) => Math.max(0, Math.min(255, 4 * Math.round(v / 4)))
const edge = (d, width) => Math.min(1, Math.sqrt(d / width))

export async function paintBark(path, noise, random) {
  const plates = scales(15, 6, random),
    splits = scales(34, 10, random)
  const lean = noise(4, 6),
    wave = noise(17, 8)
  const curl = noise(34, 28),
    check = noise(79, 43)
  const grain = noise(110, 13),
    fibre = noise(214, 35),
    pores = noise(245, 214)
  const height = new Float32Array(size * size)
  const pixels = Buffer.alloc(height.length * 3)
  for (let i = 0; i < height.length; i++) {
    const u = (i % size) / size,
      v = Math.floor(i / size) / size
    const warp = 0.037 * lean(u, v) + 0.018 * wave(u, v) + 0.007 * curl(u, v) + 0.004 * check(u, v)
    const x = u + warp,
      y = v + 0.042 * wave(u, v) + 0.017 * check(u, v)
    const [d, shade] = plates(x, y)
    const [s, chip] = splits(x + 0.42 * warp, y)
    const shelf = edge(d, 0.31),
      flake = edge(s, 0.25)
    const furrow = grain(x, v),
      ridges = fibre(x, v),
      dust = pores(x, v)
    height[i] =
      0.58 * shelf * (1 + 0.32 * shade) +
      0.18 * flake +
      0.14 * furrow +
      0.093 * ridges +
      0.05 * dust
    // Blue carries pigment, including deep crevices and the lighter
    // edge where a strip of bark has pulled away from the trunk.
    pixels[i * 3 + 2] = byte(
      142 +
        72 * shade +
        38 * chip +
        47 * furrow +
        34 * ridges +
        21 * dust -
        98 * (1 - shelf) -
        33 * (1 - flake) +
        19 * Math.exp(-((d - 0.124) ** 2) / 0.002),
    )
  }
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (x + y * size) * 3
      pixels[i] = byte(127.5 + 187 * (h(x - 1, y) - h(x + 1, y)))
      pixels[i + 1] = byte(127.5 + 175 * (h(x, y - 1) - h(x, y + 1)))
    }
  await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(path)
}
