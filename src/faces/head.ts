import { Clay, paint, shapes } from './geometry.ts'
import { defaults, type Look } from '../game/profile.ts'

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

const tones = [
  ...seats.map(([skin, rose]) => [skin, rose]),
  ['794733', '662522'],
  ['54302a', '451c22'],
  ['a6e59a', '58a569'],
  ['50964f', '2e623c'],
]
const dyes = [
  ...seats.map(([, , hair, brow]) => [hair, brow]),
  ['b8bfca', '555569'],
  ['fff4df', '857776'],
  ['dd4874', '77224d'],
  ['b77adb', '552b76'],
  ['288da1', '163550'],
]
export const skinColor = (skin: number) => paint(tones[skin][0])
export const hairColor = (dye: number) => paint(dyes[dye][0])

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

// Keep the original cast's proportions until a trait is changed. The same
// surface drives the cheeks, eyes, brows and mouth in every expression.
function proportions(look: Look) {
  const { base, face, ears } = look
  const [reach, rise, opening, thickness, span, side, mid] = quirks[base]
  return {
    round: seats[base][5] + (face === 1 ? 0.1 : face === 2 ? -0.08 : 0),
    reach: reach * (ears === 1 ? 0.64 : ears === 2 ? 1.25 : ears === 3 ? 0.81 : 1),
    rise: rise + (ears === 3 ? 0.42 : ears === 1 ? -0.16 : 0),
    opening: opening * (face === 3 ? 1.3 : 1),
    thickness: thickness * (face === 4 ? 1.75 : 1),
    span,
    side,
    mid,
    skin: tones[look.skin][0],
    rose: tones[look.skin][1],
    brow: dyes[look.dye][1],
  }
}
type Face = ReturnType<typeof proportions>

function skull(c: Clay, { skin, rose, round }: Face) {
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

function hair(c: Clay, look: Look) {
  const seat = look.base
  const part = seats[seat][4]
  const base = dyes[look.dye][0]
  // A few large locks at the nape and a tuft under the low brim.
  c.oval([0, 0.058, -0.257], [0.9, 0.82, 0.789], paint(base, 0.72), 26, 14)
  if (look.hair === 4) return
  if (look.hair === 2) {
    for (let i = 0; i <= 10; i++) {
      const a = (i * PI) / 10
      for (const y of [-0.43, -0.09, 0.24])
        c.oval(
          [cos(a) * 0.88, y + 0.05 * cos(7 * a), 0.27 - sin(a) * 1.26],
          [0.25, 0.237, 0.24],
          paint(base, 0.89 + 0.19 * sin(5 * a + y)),
          10,
          7,
        )
    }
    for (let i = -2; i <= 2; i++)
      c.oval([i * 0.293, 0.38, 0.77 - i * i * 0.052], [0.213, 0.16, 0.148], base)
    return
  }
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
    if (look.hair === 3) {
      c.oval([s * 0.877, -0.436, 0.19], [0.154, 0.144, 0.17], 'f4ac36')
      for (let i = -1; i <= 1; i++)
        c.strand(
          [
            [s * 0.9, -0.445, 0.19, 0.123],
            [s * (1.085 + 0.082 * i), -0.758, 0.231 + i * 0.16, 0.203],
            [s * (1.135 + 0.125 * i), -1.059, 0.428 + i * 0.157, 0.171],
            [s * (1.368 + 0.1 * i), -1.216 + 0.104 * i, 0.473, 0.017],
          ],
          paint(base, 1 + 0.12 * i),
        )
    }
    if (look.hair === 1) {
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

function frames(c: Clay, glasses: number) {
  if (!glasses) return
  const metal = ['', '9e4819', '263044', 'c01b33', '11604f'][glasses]
  const square = glasses >= 3
  const lens = (v: number) => (square ? Math.sign(v) * sqrt(Math.abs(v)) : v)
  const wire = square ? 0.039 : 0.027
  for (const s of [-1, 1]) {
    c.grid(
      36,
      6,
      (u, v) => {
        const x = 0.372 + (0.315 + wire * cos(tau * v)) * lens(cos(tau * u))
        return [
          x * s,
          -0.063 + ((square ? 0.231 : 0.301) + wire * cos(tau * v)) * lens(sin(tau * u)),
          1.021 + wire * sin(tau * v) - 0.202 * x,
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

function details(c: Clay, look: Look, { round, rose, skin }: Face) {
  const dye = dyes[look.dye][0]
  for (const s of [-1, 1]) {
    if (look.detail === 1 || look.detail === 2) {
      const freckles = look.detail === 1
      const spots = freckles
        ? [
            [0.287, -0.287],
            [0.389, -0.24],
            [0.465, -0.305],
            [0.35, -0.347],
          ]
        : [[0.38, -0.31]]
      for (const [x, y] of spots)
        c.grid(
          12,
          3,
          (u, v) => {
            const a = x + v * cos(tau * u) * (freckles ? 0.031 : 0.166)
            const b = y + v * sin(tau * u) * (freckles ? 0.031 : 0.082)
            return [s * a, b, front(a, b, round) + 0.012]
          },
          freckles ? paint(skin, 0.32) : paint(skin).lerp(paint(rose), 0.67),
          { wrap: true, reverse: s > 0 },
        )
    }
    if (look.detail >= 3)
      c.strand(
        [
          [0, -0.32, 0.849, 0.046],
          [s * 0.15, -0.34, 0.879, 0.093],
          [s * 0.324, -0.409, 0.819, 0.069],
          [s * 0.456, -0.354, 0.787, 0.008],
        ],
        dye,
        11,
        9,
      )
    if (look.detail === 4) {
      for (let i = 0; i < 4; i++) {
        const f = i / 3
        c.strand(
          [
            [s * (0.39 + 0.218 * f), -0.485 + 0.211 * f, 0.451, 0.12],
            [s * (0.107 + 0.36 * f), -0.781 + 0.191 * f, 0.576, 0.186],
            [s * (0.03 + 0.257 * f), -1.254 + 0.32 * f, 0.758, 0.018],
          ],
          paint(dye, 1 - i * 0.067),
          9,
          8,
        )
      }
    }
  }
}

function ears(c: Clay, { skin, rose, reach, rise, side }: Face, s: number, p: Pose) {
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

function eye(c: Clay, face: Face, s: number, p: Pose) {
  const { brow, round, opening, thickness, side, mid } = face
  const { Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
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
function mouth(c: Clay, { round, span, side }: Face, p: Pose) {
  const { Smirk: m, Grin: g, Alarm: a, Focus: f, Doubt: q, Worry: w } = p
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

export function sculpt(subject: number | Look, light = false, shades = false) {
  const look = typeof subject === 'number' ? defaults[subject] : subject
  const shape = proportions(look)
  const clay = new Clay(light)
  skull(clay, shape)
  hair(clay, look)
  if (!shades) frames(clay, look.glasses)
  details(clay, look, shape)
  function animate(eyes: boolean) {
    return shapes(
      (values, morph) => {
        const c = new Clay(light, morph)
        const pose = Object.fromEntries(targets.map((name) => [name, values[name] ?? 0])) as Pose
        for (const s of [-1, 1]) {
          if (eyes) eye(c, shape, s, pose)
          else ears(c, shape, s, pose)
        }
        if (!eyes) mouth(c, shape, pose)
        return c.mesh()
      },
      eyes ? targets : features,
    )
  }
  return { head: clay.mesh(), moving: animate(false), eyes: animate(true) }
}
