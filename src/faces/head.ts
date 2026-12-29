import { Clay, paint, shapes } from './geometry.ts'

const { PI, sin, cos, sqrt, max } = Math
const tau = 2 * PI
const seats = [
  // Skin, ear inset, hair, brow, part and temple width.
  ['ffb184', 'bb553e', '5c2921', '3e1c19', 1, 0.91],
  ['ffb48a', 'c85f40', 'e4a151', '703622', -1, 0.87],
  ['cc8056', '983e30', '572924', '321419', -1, 0.93],
  ['a9583d', '7a2c27', '6c2413', '301017', 1, 0.94],
  ['f9a37e', 'b9513b', '352342', '25132d', -1, 0.87],
  ['c98056', '9e4335', 'edc879', '683120', 1, 0.92],
  ['985137', '6e2c25', '2d1b24', '24181b', -1, 0.88],
  ['ffc297', 'c46956', 'b84923', '76341f', 1, 0.94],
  ['d9885e', 'a0483a', '553129', '3d201a', 1, 0.9],
  ['b86744', '87352e', 'ebcda6', '60302b', -1, 0.93],
] as const

export function skinColor(seat: number) {
  return paint(seats[seat][0])
}

// Vary the resting proportions and which side leads the smirk.
const quirks = [
  // ear reach, ear rise, eye opening, brow thickness, mouth span, smirk side, eye spacing
  [1.03, 0.06, 0.99, 1.12, 1, 1, 0.351],
  [0.98, -0.07, 1.087, 0.75, 0.98, -1, 0.321],
  [1.07, -0.017, 0.916, 0.97, 1.102, -1, 0.37],
  [0.91, 0.15, 0.875, 1.25, 0.89, 1, 0.346],
  [1.08, 0.093, 0.922, 0.91, 0.914, -1, 0.362],
  [1, -0.106, 1.09, 0.915, 1.04, 1, 0.37],
  [0.96, 0.12, 1.04, 0.95, 0.94, -1, 0.34],
  [1.06, -0.05, 0.91, 1.19, 1.07, 1, 0.36],
  [1.02, 0.04, 1.06, 0.83, 1.01, 1, 0.35],
  [0.95, 0.09, 0.95, 1.06, 0.98, -1, 0.33],
]
export const features = ['Smirk', 'Grin', 'Alarm', 'Focus', 'Doubt', 'Worry'] as const
export const targets = [...features, 'Blink', 'Wink', 'Left', 'Right'] as const
export type Expression = (typeof features)[number]
type Pose = Record<(typeof targets)[number], number>

// Keep the width at the temples, then taper to a small forward chin.
// Paint the eyes and mouth on the same surface as the cheeks.
const jawLength = 0.88
function taper(y: number) {
  const jaw = max(0, -y - 0.22) / (jawLength - 0.22)
  return sqrt(max(0, 1 - jaw * jaw))
}

function width(y: number, round: number) {
  const low = max(0, -y - 0.2)
  return round * (1 - 0.24 * y * y - 0.56 * low) * taper(y)
}

function depth(y: number) {
  return (0.84 - 0.185 * y * y) * taper(y)
}

function profile(y: number) {
  const jaw = max(0, -y - 0.26)
  return -0.092 * y + 0.68 * jaw * jaw
}

function front(x: number, y: number, round: number) {
  const t = x / width(y, round)
  return depth(y) * sqrt(max(0, 1 - t * t)) + profile(y)
}

function skull(c: Clay, seat: number) {
  const [skin, rose, , , , round] = seats[seat]
  c.grid(
    40,
    23,
    (u, v) => {
      const a = tau * u
      const y = (v < 0.5 ? jawLength : 0.73) * sin((v - 0.5) * PI)
      return [width(y, round) * sin(a), y, depth(y) * cos(a) + profile(y)]
    },
    skin,
    { wrap: true },
  )
  // One warm wedge with a rounded tip. Sink the wide end into the cheeks.
  c.grid(
    16,
    8,
    (u, v) => {
      const t = sin(v * PI * 0.5)
      const r = cos(v * PI * 0.5) * (1 - 0.55 * t)
      const h = sin(tau * u)
      return [
        0.13 * r * cos(tau * u) * (1 - 0.32 * h),
        -0.22 + 0.124 * h * r - 0.04 * t,
        0.814 + 0.23 * t,
      ]
    },
    paint(skin).lerp(paint(rose), 0.4),
    { wrap: true },
  )
  c.oval([0, -0.86, -0.06], [0.38, 0.5, 0.43], paint(skin, 0.72), 14, 8)
}

function hair(c: Clay, seat: number) {
  const [, , base, , part] = seats[seat]
  // A few large locks at the nape and a tuft under the low brim.
  c.oval([0, 0.058, -0.257], [0.9, 0.82, 0.789], paint(base, 0.72), 26, 14)
  for (let i = 0; i < 9; i++) {
    const a = (i * PI) / 8
    c.strand(
      [
        [cos(a) * 0.78, 0.397, -sin(a) * 0.78 - 0.1, 0.235],
        [cos(a) * 0.841, -0.227, -sin(a) * 0.866 - 0.14, 0.189],
        [cos(a) * 0.986, -0.59 + 0.09 * cos(5 * a + seat), -sin(a) * 0.987 - 0.17, 0.014],
      ],
      paint(base, 0.89 + 0.17 * cos(7 * a)),
      7,
      12,
    )
  }
  c.strand(
    [
      [part * 0.13, 0.532, 0.598, 0.117],
      [part * 0.023, 0.334, 0.744, 0.111],
      [-part * 0.113, 0.156, 0.858, 0.004],
    ],
    base,
    7,
    11,
  )
  for (const s of [-1, 1]) {
    c.strand(
      [
        [s * 0.676, 0.532, 0.384, 0.158],
        [s * 0.765, 0.174, 0.39, 0.181],
        [s * 0.773, -0.241, 0.397, 0.033],
      ],
      base,
      7,
      12,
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
        base,
      )
    }
  }
}

function frames(c: Clay, seat: number) {
  if (seat % 3 !== 2) return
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
          1.021 + 0.027 * sin(tau * v) - 0.202 * x,
        ]
      },
      (u, v) => paint(metal, 1.09 + 0.64 * cos(tau * (u + v))),
      { wrap: true, reverse: s < 0 },
    )
    c.strand(
      [
        [s * 0.69, -0.05, 0.884, 0.027],
        [s * 0.863, -0.033, 0.57, 0.022],
        [s * 0.928, 0.009, 0, 0.017],
      ],
      metal,
      10,
      6,
      [0, 1, 0],
    )
    c.oval([s * 0.69, -0.046, 0.892], [0.041, 0.044, 0.034], 'ffd385', 9, 5)
  }
  c.strand(
    [
      [-0.075, -0.055, 1.012, 0.024],
      [0, -0.03, 1.027, 0.023],
      [0.075, -0.055, 1.012, 0.024],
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
  // The broad, upswept wedges of the first cast, with one painted inset.
  function leaf(v: number, y: number, z: number) {
    const w = (0.199 + 0.144 * Math.min(1, 5 * v) + 0.065 * sin(PI * v)) * (1 - v)
    return [
      s * (0.611 + 1.322 * reach * v - 0.37 * w * y),
      -0.209 + (0.609 + tilt) * v + y * w,
      0.038 - 0.54 * v + z * 0.19 * (1 - v),
    ]
  }
  c.grid(14, 10, (u, v) => leaf(v, sin(tau * u), cos(tau * u)), skin, {
    wrap: true,
    reverse: s > 0,
  })
  c.grid(
    14,
    6,
    (u, v) => {
      const y = (2 * v - 1) * (0.54 - 0.29 * u) * sin(PI * u) ** 0.4
      return leaf(0.197 + u * 0.658, y, sqrt(1 - y * y) + 0.042)
    },
    rose,
    { reverse: s < 0 },
  )
}

function eye(c: Clay, seat: number, s: number, p: Pose) {
  const [, , , brow, , round] = seats[seat]
  const { Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
  const [, , opening, thickness, , side, mid] = quirks[seat]
  const closed = p.Blink + (side === s ? p.Wink : 0)
  const m = p.Smirk + (side !== s ? p.Wink : 0)
  const base = -0.018
  const tilt = 0.009 + 0.028 * f - 0.035 * w + 0.014 * m - s * 0.015 * q
  const height =
    (0.119 +
      0.042 * a -
      0.048 * f -
      0.018 * g -
      0.015 * m -
      0.119 * closed +
      (0.028 * s - 0.014) * q) *
    opening
  const ink = '211820'
  function mark(x: number, y: number, layer: number) {
    return [s * x, y, front(x, y, round) + layer]
  }
  const glance = s * 0.054 * (p.Right - p.Left)
  // A flat top at rest and round eyes for alarm. During a blink the
  // dark oval stretches into a stroke that covers the closing ivory.
  for (const pupil of [false, true]) {
    c.grid(
      24,
      6,
      (u, v) => {
        const t = -cos(PI * u)
        const x = pupil
          ? glance + (0.089 - 0.007 * a + 0.062 * closed) * t
          : (0.169 - 0.04 * closed) * t
        const arc = sin(PI * u)
        const top = (pupil ? 0.69 + 0.111 * a : 0.75 + 0.295 * a) * arc ** (0.31 + 0.69 * a)
        const bottom = (pupil ? -0.865 + 0.122 * a : -1.09) * arc
        const y =
          base +
          (tilt * x) / 0.169 +
          height * (bottom + (top - bottom) * v) +
          closed * (0.031 * (1 - t * t) + (pupil ? 0.048 : 0.001) * (v - 0.5) * arc)
        return mark(mid + x, y, pupil ? 0.026 : 0.014)
      },
      pupil ? ink : 'ffe9be',
      { reverse: s < 0 },
    )
  }
  const slant = 0.029 + 0.068 * f - 0.118 * w + 0.028 * m - 0.033 * a - 0.046 * q * s
  const lift =
    0.144 +
    0.083 * a -
    0.05 * f -
    0.023 * g +
    0.044 * q * s +
    (0.037 * side * s - 0.017) * m +
    s * side * 0.012 * (1 - f - w - a - q)
  c.grid(
    14,
    3,
    (u, v) => {
      const x = mid - 0.194 + 0.392 * u
      const y = lift + slant * (u - 0.5) + 0.017 * sin(PI * u)
      return mark(
        x,
        y + (v - 0.5) * thickness * (0.068 - 0.03 * u) * (0.59 + 0.49 * sin(PI * u)),
        0.028,
      )
    },
    brow,
    { reverse: s < 0 },
  )
}

// One stroke bends for a grin and opens to a small O for alarm.
function mouth(c: Clay, seat: number, p: Pose) {
  const round = seats[seat][5]
  const { Smirk: m, Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
  const [, , , , span, side] = quirks[seat]
  const width =
    (0.217 + 0.058 * m + 0.117 * g - 0.147 * a - 0.037 * f - 0.026 * q - 0.049 * w) * span
  const bend = 0.023 + 0.033 * m + 0.09 * g - 0.023 * a - 0.023 * f - 0.056 * q - 0.094 * w
  c.grid(
    18,
    4,
    (u, v) => {
      const t = -cos(PI * u)
      const x = width * t
      const y =
        -0.475 -
        0.016 * g +
        0.015 * w +
        bend * t * t +
        (0.01 + 0.05 * m - 0.01 * a + 0.036 * q) * t * side
      const h = (0.046 + 0.022 * g + 0.099 * a) * sin(PI * u) ** (0.36 + 0.64 * a)
      const py = y + (v - 0.5) * h
      return [x, py, front(x, py, round) + 0.018]
    },
    '441c21',
  )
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
