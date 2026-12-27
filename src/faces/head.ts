import { Clay, paint, shapes } from './geometry.ts'

const { PI, sin, cos, exp, abs, sqrt, max, min } = Math
const tau = 2 * PI
const bell = (u: number, v: number) => exp(-u * u - v * v)
const seats = [
  // Skin, ear bowl, hair, eye, brow, part and temple width.
  ['ffb184', 'c4543c', '5c2921', '562915', '37181b', 1, 0.91],
  ['ffb48a', 'ce5b3e', 'e4a151', '295356', '6e3423', -1, 0.87],
  ['cc8056', 'a8392f', '572924', '313320', '321419', -1, 0.93],
  ['a9583d', '892228', '6c2413', '25213a', '301017', 1, 0.94],
  ['f9a37e', 'c35045', '352342', '365b70', '25132d', -1, 0.87],
  ['c98056', 'a23e34', 'edc879', '5a301d', '683120', 1, 0.92],
] as const
// Vary the resting proportions and which side leads the smirk.
// Red squints, Blue feigns innocence, and Green almost shows his teeth.
const quirks = [
  // ear reach, ear rise, eye opening, brow thickness, mouth span, smirk side
  [1.03, 0.06, 1, 1, 1, 1],
  [0.98, -0.07, 1.119, 0.75, 0.98, -1],
  [1.07, -0.017, 0.916, 0.97, 1.102, -1],
  [0.91, 0.15, 0.824, 1.13, 0.89, 1],
  [1.08, 0.093, 0.975, 0.81, 0.914, -1],
  [1, -0.106, 1.09, 0.915, 1.04, 1],
]
export const features = ['Smirk', 'Grin', 'Alarm', 'Focus', 'Doubt', 'Worry'] as const
export const targets = [...features, 'Blink', 'Wink', 'Left', 'Right'] as const
export type Expression = (typeof features)[number]
type Pose = Record<(typeof targets)[number], number>

// The chin comes forward and to a point. Leave a shelf at the cheekbones,
// then cut away under it. The eyes, freckles and mouth ride the same surface.
function width(y: number, round: number) {
  const low = max(0, -y - 0.21)
  return (1 - 0.44 * low - 0.19 * low * low) * sqrt(max(0.0001, 1 - y * y)) * round
}
const absPow = (x: number) => abs(x) ** 2.54
function relief(x: number, y: number) {
  const u = abs(x)
  return (
    0.212 * exp(-absPow(x / 0.135) - absPow((y + 0.274) / 0.084)) +
    0.122 * bell(x / 0.084, (y + 0.163) / 0.212) +
    0.08 * bell((u - 0.52) / 0.27, (y + 0.287) / 0.158) -
    0.062 * bell((u - 0.38) / 0.248, (y - 0.008) / 0.153) +
    0.048 * bell((u - 0.36) / 0.266, (y - 0.188) / 0.106) -
    0.034 * bell((u - 0.507) / 0.185, (y + 0.541) / 0.128) +
    0.044 * bell(x / 0.31, (y + 0.581) / 0.176)
  )
}
function profile(y: number) {
  return -0.115 * y + 0.27 * max(0, -y - 0.4) + 0.12 * max(0, -y - 0.68)
}
function front(x: number, y: number, round: number) {
  const t = x / width(y, round)
  return 0.88 * sqrt(max(0.005, 1 - y * y)) * sqrt(max(0.01, 1 - t * t)) + relief(x, y) + profile(y)
}

function skull(c: Clay, seat: number) {
  const [skin, rose, , , , , round] = seats[seat]
  const cheek = paint(rose),
    warm = paint(skin),
    shade = paint('672829')
  c.grid(
    64,
    44,
    (u, v) => {
      const a = tau * u - 0.375 * sin(tau * u),
        y = sin((v - 0.5) * (PI - 0.001))
      const x = width(y, round) * sin(a)
      return [x, y, 0.88 * sqrt(1 - y * y) * cos(a) + profile(y) + (cos(a) > 0 ? relief(x, y) : 0)]
    },
    (_u, _v, x, y, z) => {
      const blush =
        0.47 * bell((abs(x) - 0.548) / 0.185, (y + 0.329) / 0.087) +
        0.55 * bell(x / 0.148, (y + 0.298) / 0.115)
      const shadow =
        0.53 * bell((abs(x) - 0.368) / 0.286, (y - 0.017) / 0.17) +
        0.84 * bell(x / 0.105, (y + 0.361) / 0.058) +
        0.21 * bell((abs(x) - 0.525) / 0.165, (y + 0.514) / 0.142)
      const tone = warm.clone()
      if (z > 0) tone.lerp(cheek, blush).lerp(shade, shadow)
      return tone.multiplyScalar(
        1 - 0.65 * max(0, y - 0.1) - 0.36 * max(0, -y - 0.45) - 0.21 * abs(x) ** 3,
      )
    },
    { wrap: true },
  )
  for (const s of [-1, 1]) {
    for (const [x, y, r] of [
      [0.467, -0.321, 0.014],
      [0.544, -0.29, 0.021],
      [0.605, -0.322, 0.013],
    ]) {
      c.oval(
        [s * x, y, front(x, y, round) + 0.004],
        [r, r * 0.82, r * 0.86],
        paint(skin).lerp(paint('55202a'), 0.84),
        7,
        4,
      )
    }
    const nostril = [
      [0.015, -0.353, 0.005],
      [0.075, -0.334, 0.019],
      [0.115, -0.31, 0.004],
    ]
    c.strand(
      nostril.map(([x, y, r]) => [s * x, y, front(x, y, round) + 0.005, r]),
      paint(skin).lerp(shade, 0.92),
      7,
      5,
    )
  }
  // A slim neck keeps the strong angle of the jaw clear of the scarf.
  c.oval(
    [0, -0.972, -0.127],
    [0.31, 0.48, 0.336],
    (_u, v) => warm.clone().lerp(shade, 0.51 + 0.28 * v),
    14,
    8,
  )
}

function hair(c: Clay, seat: number) {
  const [, , base, , , part] = seats[seat]
  const tail = [0.61, 0.51, 0.69, 0.67, 0.88, 0.51][seat]
  const streak = (u: number, v: number) =>
    paint(
      base,
      (0.84 + 0.236 * sin(6 * PI * u + v * 3) + 0.085 * sin(10 * PI * u - v)) *
        (0.7 + 0.51 * sin(PI * v)),
    )
  // A continuous scalloped nape. Each crest has a lighter leading edge.
  const count = seat === 3 ? 16 : seat === 1 ? 9 : 12
  c.grid(
    count * 7,
    15,
    (u, v) => {
      const curl = u * count * 2 * PI
      const a =
        (u - 0.5) * 2.948 + (0.137 * sin(v * 3) * sin(u * 13 + seat) + 0.081 * v) * sin(PI * u)
      const end = -tail + 0.084 * cos(curl) + 0.073 * sin(u * 26 + seat) + 0.229 * (2 * u - 1) ** 6
      const y = 0.788 * (1 - v) + end * v
      const radius =
        (0.984 + 0.046 * cos(curl) * sin(PI * v * 0.82) + 0.045 * sin(17 * u + seat)) *
          sqrt(1 - 0.78 * y * y) +
        0.11 * v ** 7
      return [sin(a) * radius, y, -cos(a) * radius - 0.11 - 0.142 * (2 * u - 1) ** 4]
    },
    (u, v) =>
      paint(
        base,
        (0.75 + 0.247 * cos(tau * count * u - 0.64) + 0.08 * sin(37 * u + seat)) *
          (0.7 + 0.43 * sin(PI * v)),
      ),
  )
  c.oval([0, 0.058, -0.257], [0.885, 0.82, 0.789], paint(base, 0.55), 24, 12)
  for (const s of [-1, 1]) {
    // Sideburns and braids tuck behind the frames.
    c.strand(
      [
        [s * 0.733, 0.603, 0.31, 0.142],
        [s * 0.784, 0.286, 0.341, 0.153],
        [s * 0.795, -0.104, 0.312, 0.122],
        [s * 0.724, -0.363, 0.438, 0.016],
      ],
      streak,
      10,
      10,
    )
    if (seat % 2) {
      for (let i = 0; i < 7; i++) {
        const f = i / 7,
          w = 0.179 - f * 0.076
        c.oval(
          [
            s * (0.847 + 0.18 * sin(f * PI) - 0.084 * f + (-1) ** i * 0.038),
            -0.417 - 1.24 * f,
            0.385 + 0.69 * f,
          ],
          [w, w * 1.37, w],
          (u, v) => paint(base, 0.8 + sin(v * PI) * 0.37 + 0.119 * sin(u * 4 * PI)),
          10,
          7,
        )
      }
      c.oval([s * 0.788, -1.623, 1.05], [0.115, 0.096, 0.116], 'f4ac36')
      c.strand(
        [
          [s * 0.788, -1.655, 1.05, 0.074],
          [s * 0.778, -1.774, 1.084, 0.14],
          [s * 0.892, -1.918, 1.04, 0.016],
        ],
        streak,
      )
    }
  }
  // Sweep a broken fringe across the seam under the hat.
  const locks = [
    [
      [-0.19, 0.702, 0.55, 0.135],
      [0.229, 0.522, 0.753, 0.12],
      [0.54, 0.37, 0.747, 0.097],
      [0.728, 0.212, 0.591, 0.005],
    ],
    [
      [0.134, 0.702, 0.571, 0.092],
      [-0.262, 0.509, 0.753, 0.147],
      [-0.52, 0.355, 0.7, 0.128],
      [-0.786, 0.119, 0.547, 0.005],
    ],
    [
      [-0.224, 0.618, 0.643, 0.132],
      [-0.153, 0.426, 0.821, 0.136],
      [-0.079, 0.311, 0.899, 0.078],
      [0.008, 0.166, 0.935, 0.004],
    ],
    [
      [0.443, 0.61, 0.574, 0.135],
      [0.62, 0.437, 0.617, 0.133],
      [0.746, 0.24, 0.543, 0.074],
      [0.829, 0.031, 0.486, 0.005],
    ],
    [
      [-0.507, 0.59, 0.599, 0.11],
      [-0.673, 0.423, 0.55, 0.118],
      [-0.772, 0.186, 0.496, 0.064],
      [-0.777, 0.05, 0.489, 0.002],
    ],
  ]
  for (const strand of locks)
    c.strand(
      strand.map(([x, y, z, r]) => [x * part, y, z, r, r * 0.78]),
      streak,
      11,
      10,
    )
}

function frames(c: Clay, seat: number) {
  if (seat !== 2 && seat !== 5) return
  const metal = seat === 2 ? '9e4819' : '263044'
  for (const s of [-1, 1]) {
    c.grid(
      36,
      6,
      (u, v) => {
        const x = 0.372 + (0.315 + 0.027 * cos(tau * v)) * cos(tau * u)
        return [
          x * s,
          -0.063 + (0.301 + 0.027 * cos(tau * v)) * sin(tau * u),
          1.14 + 0.027 * sin(tau * v) - 0.166 * x,
        ]
      },
      (u, v) => paint(metal, 1.09 + 0.64 * cos(tau * (u + v))),
      { wrap: true, reverse: s < 0 },
    )
    c.strand(
      [
        [s * 0.69, -0.05, 1.026, 0.027],
        [s * 0.863, -0.033, 0.788, 0.022],
        [s * 0.928, 0.009, 0, 0.017],
      ],
      metal,
      10,
      6,
      [0, 1, 0],
    )
    c.oval([s * 0.69, -0.046, 1.044], [0.041, 0.044, 0.034], 'ffd385', 9, 5)
  }
  c.strand(
    [
      [-0.075, -0.055, 1.13, 0.024],
      [0, -0.03, 1.145, 0.023],
      [0.075, -0.055, 1.13, 0.024],
    ],
    metal,
  )
}

function ears(c: Clay, seat: number, s: number, p: Pose) {
  const [skin, rose] = seats[seat]
  const [reach, rise, , , , side] = quirks[seat]
  const tilt =
    rise +
    0.058 * p.Smirk * s * side +
    0.14 * p.Grin +
    0.32 * p.Alarm -
    0.149 * p.Focus -
    0.534 * p.Worry +
    (0.186 * s - 0.12) * p.Doubt
  // A long, thin blade folded along its length, almost level at rest.
  const leaf = (u: number, v: number) => {
    const a = tau * u,
      w = 0.227 * (1 - v) ** 0.88 * (0.85 + 0.511 * sin(PI * (v + 0.123)))
    const y = w * sin(a)
    const groove = 0.181 * bell(y / 0.118, (v - 0.295) / 0.387) * max(0, cos(a))
    return [
      s * (0.715 + 1.242 * reach * v - 0.17 * y),
      -0.263 + 0.273 * v + 0.155 * v * v + tilt * v + y,
      0.042 - 0.462 * v + 0.147 * cos(a) * (1 - v) ** 0.8 - groove,
    ]
  }
  c.grid(
    18,
    14,
    leaf,
    (u, v) =>
      paint(skin).lerp(
        paint(rose),
        0.99 * bell(sin(tau * u) / 0.652, (v - 0.352) / 0.488) * max(0, cos(tau * u)) + 0.16 * v,
      ),
    { wrap: true, reverse: s > 0 },
  )
}

function eye(c: Clay, seat: number, s: number, p: Pose) {
  const [, , , iris, brow, , round] = seats[seat]
  const { Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
  const [, , opening, thickness, , side] = quirks[seat]
  const b = p.Blink + (side === s ? p.Wink : 0)
  const m = p.Smirk + (side !== s ? p.Wink : 0)
  const mid = 0.362,
    distance = 0.212,
    base = -0.041
  const lift = -0.01 * m + 0.017 * a - 0.022 * f + 0.012 * q * s
  const arch = 0.01 - 0.019 * m - 0.015 * f - 0.011 * g + 0.027 * b
  const slant = 0.022 + 0.021 * m + 0.034 * f + 0.024 * g - 0.018 * q * s - 0.019 * a - 0.067 * w
  const h =
    (0.15 +
      0.034 * a -
      0.064 * f +
      (0.035 * s - 0.026) * q -
      0.018 * w -
      0.032 * g -
      0.019 * m -
      0.149 * b) *
    opening
  function surface(u: number, v: number, offset = 0) {
    const x = mid + distance * u
    const y = base + lift + slant * u + arch * (1 - u * u) + h * v
    return [x * s, y, front(x, y, round) + 0.022 + 0.078 * (1 - u * u - v * v) + offset]
  }
  c.grid(
    28,
    6,
    (u, v) => surface(v * cos(tau * u), v * sin(tau * u)),
    (u, v) => paint('fff3cd', 0.986 - 0.145 * v * v - 0.133 * v * sin(tau * u)),
    { reverse: s > 0, wrap: true },
  )
  // A small vertical bead against ivory. Intersect each vertical slice
  // with the moving lids so even the single pinprick can disappear.
  const gaze = -0.077 + s * 0.346 * (p.Right - p.Left)
  const dot = (
    x: number,
    y: number,
    rx: number,
    ry: number,
    depth: number,
    dye: string | ((u: number, v: number) => ReturnType<typeof paint>),
    n = 16,
    rows = 8,
  ) => {
    c.grid(
      n,
      rows,
      (u, v) => {
        const dx = -cos(PI * u)
        const k = gaze + x + rx * dx
        const span = sqrt(max(0, 1 - k * k))
        const dy = ry * sin(PI * u)
        const mid = lift + slant * k + arch * (1 - k * k)
        const clamp = (q: number) => max(-span, min(span, (q - mid) / h))
        return surface(k, clamp(y - dy) * (1 - v) + clamp(y + dy) * v, depth)
      },
      dye,
      { reverse: s < 0 },
    )
  }
  dot(0, 0.009, 0.407, 0.115, 0.012, '191120', 16, 9)
  dot(0, -0.008, 0.306, 0.091, 0.019, (_u, v) => paint(iris, 1.39 - 1.12 * v), 12, 7)
  dot(0, 0.018, 0.244, 0.073, 0.025, '160f1b', 12, 6)
  dot(-s * 0.132, 0.052, 0.082, 0.017, 0.03, 'fff8db', 8, 4)
  // Light lower edge and a dark upper edge with the weight at the nose.
  for (const edge of [1, -1]) {
    const points = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12,
        u = -cos(PI * t),
        v = edge * sin(PI * t)
      const [x, y, z] = surface(u, v, 0.015 + 0.123 * b * sin(PI * t))
      const r = (edge > 0 ? 0.024 : 0.006) * (0.36 + 0.746 * sin(t * PI) + 0.215 * (1 - t))
      return [x, y, z, r, r * 0.71]
    })
    c.strand(points, edge > 0 ? '2b141e' : '873d31', 16, 6)
  }
  const browline = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6,
      x = 0.126 + 0.474 * t
    const y =
      0.135 +
      0.057 * sin(t * PI) +
      0.058 * t +
      0.135 * a * (1 - 0.54 * t) +
      m * (0.088 * (t - 0.744) + s * 0.041 * side) +
      0.135 * f * (t - 0.762) +
      0.104 * g * (t - 0.74) +
      q * (s > 0 ? 0.091 - 0.056 * t : -0.085 + 0.093 * t) -
      0.04 * b +
      0.181 * w * (0.64 - t)
    return [
      s * x,
      y,
      front(x, y, round) + 0.044,
      0.003 + 0.066 * thickness * (1 - t) * (0.574 + 0.773 * sin(t * PI)),
      0.022,
    ]
  })
  c.strand(browline, brow, 12, 7)
}

function mouth(c: Clay, seat: number, p: Pose) {
  const round = seats[seat][6]
  const { Smirk: m, Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
  const [, , , , span, side] = quirks[seat]
  const width =
    (0.302 + 0.108 * m + 0.176 * g - 0.193 * a - 0.071 * f - 0.055 * q - 0.099 * w) * span
  const curve = 0.067 + 0.061 * m + 0.127 * g - 0.081 * a - 0.066 * f - 0.103 * q - 0.178 * w
  const height =
    0.006 +
    (seat === 2 ? 0.054 : 0.018) * m +
    0.117 * g +
    0.184 * a +
    0.012 * f +
    0.036 * q +
    0.044 * w
  function lip(u: number, v: number, depth: number) {
    const x = width * u
    const y =
      -0.551 +
      0.018 * g +
      0.047 * q +
      0.043 * w +
      0.018 * u * (1 - a) * side +
      curve * u * u +
      (0.068 * m + 0.017 * g + 0.036 * q) * u ** 3 * side +
      height * sqrt(max(0.00001, 1 - u * u)) * (v - 0.51)
    return [x, y, front(x, y, round) + depth]
  }
  c.grid(
    22,
    5,
    (u, v) => lip(2 * u - 1, v, 0.017),
    (_u, v) => paint('381321', 1.216 - 0.606 * v),
  )
  c.grid(
    18,
    3,
    (u, v) => {
      const t = u * 2 - 1
      return lip(
        t * (0.67 + 0.181 * g),
        0.564 + (v - 0.5) * (0.641 - 0.625 * a) * sqrt(1 - t * t),
        0.014 + 0.01 * g + 0.009 * m - 0.021 * a - 0.017 * q - 0.017 * w,
      )
    },
    'fff0cc',
  )
  for (const [v, r] of [
    [1, 0.017],
    [0, 0.01],
  ]) {
    c.strand(
      Array.from({ length: 15 }, (_, i) => {
        const u = (i - 7) / 7
        return [...lip(u, v, 0.026), r * (1 - 0.68 * u * u)]
      }),
      v ? '3a141e' : '7c332c',
      20,
      6,
    )
  }
  for (const s of [-1, 1]) {
    const [x, y] = lip(s, 0.5, 0)
    const k = 0.019 + 0.024 * m + 0.03 * g - 0.016 * a
    c.strand(
      [
        [-0.42, 1, 0.002],
        [0, 0, 0.012],
        [0.56, -0.66, 0.002],
      ].map(([u, v, r]) => {
        const px = x + s * u * k,
          py = y + v * k
        return [px, py, front(px, py, round) + 0.017, r]
      }),
      '7e3529',
      7,
      5,
    )
  }
}

export function sculpt(seat: number, light = false) {
  const clay = new Clay(light)
  skull(clay, seat)
  hair(clay, seat)
  frames(clay, seat)
  function animate(eyes: boolean) {
    return shapes(
      (values, morph) => {
        const c = new Clay(light, morph)
        const pose = Object.fromEntries(targets.map((name) => [name, values[name] ?? 0])) as Pose
        for (const s of [-1, 1]) {
          if (eyes) eye(c, seat, s, pose)
          else ears(c, seat, s, pose)
        }
        if (!eyes) mouth(c, seat, pose)
        return c.mesh()
      },
      eyes ? targets : features,
    )
  }
  return { head: clay.mesh(), moving: animate(false), eyes: animate(true) }
}
