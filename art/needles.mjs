// Linear data, no base color. Red is covered area. Green carries the
// amount of light on a needle. Blue distinguishes stem, needle and frost.
// Accumulate the last two over black so linear filtering and mip generation
// keep them premultiplied by the same coverage.
import sharp from 'sharp'

const width = 256,
  height = 384,
  detail = 2
export const shoots = {
  dense: {
    pairs: 7,
    reach: 1.04,
    branch: 1.08,
    needles: 1.02,
    thick: 1.18,
    tufts: 0.56,
    frost: 0,
  },
  rime: {
    pairs: 6,
    reach: 1.02,
    branch: 1.08,
    needles: 1.04,
    thick: 0.99,
    tufts: 0.54,
    frost: 0.22,
  },
}

export async function needleSpray(settings) {
  const { pairs, reach, branch, needles, thick, tufts, frost } = settings
  let seed = 2384
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const span = (a, b) => a + (b - a) * random()
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const byte = (x) => Math.round(255 * clamp(x))
  const marks = []
  function stem(x, y, X, Y, r, R, value, tint, depth) {
    const dist = Math.hypot(X - x, Y - y)
    const ux = (Y - y) / dist,
      uy = -(X - x) / dist
    const p = [
      x + r * ux,
      y + r * uy,
      X + R * ux,
      Y + R * uy,
      X - R * ux,
      Y - R * uy,
      x - r * ux,
      y - r * uy,
    ]
    marks.push({
      depth,
      d: 'M' + p.map((x) => x.toFixed(2)).join(' ') + 'Z',
      v: byte(value),
      c: byte(tint),
    })
  }
  function spray(x, y, X, Y, size, density, bend, z, level) {
    const d = Math.hypot(X - x, Y - y),
      dx = (X - x) / d,
      dy = (Y - y) / d
    const point = (t) => [
      x + t * (X - x) - bend * t * (1 - t) * dy,
      y + t * (Y - y) + bend * t * (1 - t) * dx,
    ]
    const [root, tip] = [level === 0 ? 3.5 : level === 1 ? 2.05 : 1.05, 0.46]
    for (let i = 0; i < 7; i++) {
      const a = i / 7,
        b = (i + 1) / 7
      stem(
        ...point(a),
        ...point(b),
        root * (1 - a) + tip,
        root * (1 - b) + tip,
        span(0.27, 0.48),
        0.055,
        z,
      )
    }
    // Project a spiral of tapered needles around the twig. The viewing
    // angle affects apparent length, brightness and the depth ordering.
    const phase = random() * Math.PI * 2
    const n = Math.round(d * density)
    for (let i = 0; i < n; i++) {
      const t = (i + span(0.12, 0.88)) / n
      const [a, b] = point(t)
      const length = size * (1.12 - 0.345 * t) * span(0.66, 1.16)
      const axis = phase + i * 2.399963 + span(-0.31, 0.31)
      const roll = Math.sin(axis),
        up = Math.cos(axis)
      const sweep = span(0.19, 0.66) + t * t * 0.52
      const theta = (bend * (1 - 2 * t)) / d
      const along = sweep - roll * theta
      const across = roll + theta * sweep
      const h = length / Math.hypot(sweep, 1)
      const ex = a + h * (dx * along - dy * across),
        ey = b + h * (dy * along + dx * across)
      const width = thick * span(0.61, 1.31) * (1 - 0.21 * t)
      const angle = clamp(0.44 + 0.28 * up + 0.22 * t + span(-0.22, 0.15))
      const tone = clamp(0.42 + 0.15 * t + 0.077 * up + span(-0.073, 0.069))
      const ice = up > 0 && random() < frost * (0.48 + t)
      const depth = z + up * 2 + span(-0.17, 0.17)
      stem(a, b, ex, ey, width, 0.09, angle, ice ? 0.86 : tone, depth)
      // A narrow, lit bevel follows one shoulder of the blade. It
      // shares coverage with the needle, so mipmaps retain its colour.
      const side = (width * 0.38) / Math.max(0.1, Math.hypot(ex - a, ey - b))
      stem(
        a + (ey - b) * side,
        b - (ex - a) * side,
        ex,
        ey,
        width * 0.39,
        0.035,
        angle + 0.18,
        ice ? 0.92 : tone + 0.044,
        depth + 0.007,
      )
      if (ice)
        stem(
          a * 0.22 + ex * 0.78,
          b * 0.22 + ey * 0.78,
          ex,
          ey,
          width * 0.76,
          0.19,
          0.96,
          0.96,
          depth + 0.02,
        )
    }
    stem(X - dx * 4, Y - dy * 4, X + dx * 2, Y + dy * 2, 0.86, 0.48, 0.61, 0.206, z + 0.08)
  }
  // A curved leader and an unequal fan of secondary and tertiary shoots.
  const lean = span(-12, 14)
  const base = (t) => [128 + t * lean + 13 * t * (1 - t), 3 + 356 * t]
  for (let j = 0; j < 2 * pairs; j++) {
    const f = (j + span(0.27, 0.73)) / (2 * pairs)
    const start = 0.038 + 0.724 * f
    const side = j % 2 ? 1 : -1
    const [x, y] = base(start)
    const X = x + side * span(81, 106) * reach * (1.015 - 0.482 * f)
    const Y = y + span(87, 146) * branch * (1.09 - 0.41 * f)
    const z = span(-3.7, 1.4)
    const curve = -side * span(10, 40)
    const length = Math.hypot(X - x, Y - y)
    const vx = (X - x) / length,
      vy = (Y - y) / length
    const arms = 1 + Math.floor(6 * tufts * random() + 0.95)
    for (let k = 0; k < arms; k++) {
      const t = 0.28 + ((k + span(0.2, 0.75)) / arms) * 0.46
      const a = x + (X - x) * t - curve * vy * t * (1 - t)
      const b = y + (Y - y) * t + curve * vx * t * (1 - t)
      const dir = k % 2 ? 1 : -1
      const m = span(35, 65) * (1.07 - 0.23 * f)
      spray(
        a,
        b,
        a + vx * m * 0.75 + vy * m * 0.54 * dir,
        b + vy * m * 0.75 - vx * m * 0.54 * dir,
        span(9, 13) * needles,
        0.722,
        span(-10, 10),
        z + span(-2.4, 1.6),
        2,
      )
    }
    spray(x, y, X, Y, span(11, 17) * needles, 0.72, curve, z, 1)
  }
  spray(...base(0.0), ...base(1), 19 * needles, 0.91, -13, 1.52, 0)
  const paths = marks
    .sort((a, b) => a.depth - b.depth)
    .map((s) => '<path fill="rgb(255,' + s.v + ',' + s.c + ')" d="' + s.d + '"/>')
  // A bit of clear space between the two sprays keeps their filtered edges separate.
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '"><rect width="100%" height="100%"/><g transform="translate(10 0) scale(.921875 1)">' +
    paths.join('') +
    '</g></svg>'
  return sharp(Buffer.from(svg), { density: 288 })
    .removeAlpha()
    .resize(width * detail, height * detail)
    .raw()
    .toBuffer()
}

export async function paintNeedles(path) {
  const [a, b] = await Promise.all(Object.values(shoots).map(needleSpray))
  const stride = width * detail * 3
  const pixels = Buffer.alloc(stride * height * detail * 2)
  for (let y = 0; y < height * detail; y++) {
    a.copy(pixels, 2 * y * stride, y * stride, (y + 1) * stride)
    b.copy(pixels, (2 * y + 1) * stride, y * stride, (y + 1) * stride)
  }
  // Keep full precision in the coverage channel used for alpha tests.
  // Rounding illumination and tint to six bits makes the lossless map
  // smaller, even on the tiny bevels along each blade.
  for (let i = 0; i < pixels.length; i += 3)
    for (const c of [i + 1, i + 2]) pixels[c] = Math.min(pixels[i], 4 * Math.round(pixels[c] / 4))
  await sharp(pixels, { raw: { width: width * detail * 2, height: height * detail, channels: 3 } })
    .webp({ lossless: true, effort: 6 })
    .toFile(path)
}
