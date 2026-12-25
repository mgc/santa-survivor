// The workshop interior is painted from shapes so it can follow the actual
// sleepers. The immutable layer is painted only once per night, under the UI.
type Paint = string | CanvasGradient
type Pen = CanvasRenderingContext2D
const wood = ['#ac6841', '#71412a', '#4f2d20', '#2b1919', '#190f12']
const brass = ['#f9bd5a', '#985126', '#4d291e', '#36181a', '#ad5c25']

function brush(c: Pen) {
  let seed = 71933
  const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  function mix(g: CanvasGradient, colors: string[]) {
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  const linear = (x: number, y: number, u: number, v: number, ...colors: string[]) =>
    mix(c.createLinearGradient(x, y, u, v), colors)
  const radial = (x: number, y: number, r: number, ...colors: string[]) =>
    mix(c.createRadialGradient(x, y, 0, x, y, r), colors)
  function fill(d: string | Path2D, color: Paint) {
    c.fillStyle = color
    c.fill(typeof d === 'string' ? new Path2D(d) : d)
  }
  function line(d: string | Path2D, color: Paint, width: number) {
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke(typeof d === 'string' ? new Path2D(d) : d)
  }
  function box(x: number, y: number, w: number, h: number, color: Paint) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  function dot(x: number, y: number, w: number, h: number, color: Paint) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
    c.fill()
  }
  function set(x: number, y: number, r = 0, sx = 1, sy = sx) {
    c.save()
    c.translate(x, y)
    c.rotate(r)
    c.scale(sx, sy)
  }
  function glow(x: number, y: number, r: number, color: string) {
    c.save()
    c.globalCompositeOperation = 'screen'
    dot(x, y, r, r, radial(x, y, r, color, color.slice(0, 7) + '21', color.slice(0, 7) + '00'))
    c.restore()
  }
  function plank(x: number, y: number, w: number, h: number, colors = wood) {
    box(x, y, w, h, linear(x, y, x, y + h, ...colors))
    line('M' + x + ' ' + y + 'h' + w, '#ffcb8a48', 1.35)
    for (let i = 0; i < h * 0.8; i++) {
      const l = x + rnd() * w * 0.75,
        b = y + 3 + rnd() * (h - 6),
        len = Math.min(w + x - l, rnd() * 240)
      line(
        'M' + l + ' ' + b + 'q' + len * 0.4 + ' ' + (rnd() * 5 - 3) + ' ' + len + ' 0',
        i % 3 ? '#170d1644' : '#dda96921',
        0.4 + rnd() * 1.4,
      )
    }
  }
  // Turned pine spindles, inlaid edges, grain and painted highlights.
  function post(x: number, y: number, h: number, w: number) {
    const sides = linear(
      x,
      y,
      x + w,
      y,
      '#4d2b19',
      '#ab5f2e',
      '#78421d',
      '#522a1a',
      '#2d1516',
      '#613623',
    )
    box(x, y, w, h, sides)
    for (let i = 0; i < w * 0.7; i++) {
      const l = x + rnd() * w
      line(
        'M' + l + ' ' + (y + rnd() * h * 0.7) + 'q2 3 1 ' + rnd() * h * 0.3,
        i % 3 ? '#170d163b' : '#e6ad6820',
        1,
      )
    }
    for (const yy of [y + 3, y + h * 0.1, y + h - 20]) {
      box(x - 2, yy, w + 4, 8, linear(0, yy, 0, yy + 8, ...brass))
    }
    dot(x + w * 0.5, y, w * 0.67, w * 0.67, radial(x + w * 0.3, y - w * 0.5, w, ...wood))
    dot(x + w * 0.5, y + w * 0.2, w * 0.66, w * 0.11, '#472216af')
  }
  function motif(x: number, y: number, size: number, color: Paint) {
    set(x, y)
    for (let i = 0; i < 6; i++) {
      set(0, 0, (i * Math.PI) / 3, size / 16)
      line('M0 0V-16M-4 -12L0 -8L4 -12M-2 -6L0 -4L2 -6', color, 1.5)
      c.restore()
    }
    c.restore()
  }
  function flame(x: number, y: number, size: number) {
    set(x, y, 0, size)
    glow(0, 0, 90, '#ff772597')
    glow(0, 0, 40, '#ff9116ab')
    fill(
      'M0 5Q-10 4 -5 -7L2 -24Q0 -19 5 -12Q13 6 0 5',
      linear(0, -21, 0, 4, '#ff8519', '#fff6a2', '#fffdfa'),
    )
    glow(0, -6, 22, '#ffa91e85')
    c.restore()
  }
  function candle(x: number, y: number, h: number) {
    box(x, y - h, 19, h, linear(x, y, x + 19, y, '#915126', '#f7ab5b', '#a35422', '#5c331e'))
    dot(x + 9, y - h, 10, 3, '#ffc67b')
    box(x + 9, y - h - 8, 2, 9, '#582217')
    dot(x + 9, y, 18, 5, linear(x - 10, y, x + 23, y, ...brass))
    flame(x + 9, y - h - 8, 0.84)
  }
  function lamp(x: number, y: number, s: number) {
    set(x, y, 0, s)
    dot(-4, 0, 65, 13, '#120c15d0')
    line('M-9 -134Q-21 -161 0 -162Q24 -161 9 -134', '#0f0d16', 9)
    line('M-9 -134Q-21 -161 0 -162Q24 -161 9 -134', '#8b4c25', 4)
    fill('M-53 -118L-18 -144H18L53 -118L38 0H-38Z', linear(-50, 0, 49, 0, ...brass))
    const front = 'M-39 -106H38L33 -13H-31Z'
    fill(front, radial(0, -53, 59, '#ffffcf', '#ffe064', '#f59528', '#8b3e14'))
    line(front, '#5e2c14', 4)
    line('M-21 -105L-15 -15M21 -105L15 -15M-8 -105Q-26 -75 0 -47Q23 -75 8 -105', '#673115', 3)
    plank(-49, -119, 98, 10, brass)
    plank(-44, -15, 88, 11, brass)
    flame(-2, -45, 1.15)
    glow(0, -56, 150, '#ff9a2165')
    c.restore()
  }
  c.lineCap = 'round'
  c.lineJoin = 'round'
  return {
    c,
    rnd,
    linear,
    radial,
    fill,
    line,
    box,
    dot,
    set,
    glow,
    plank,
    post,
    motif,
    flame,
    candle,
    lamp,
  }
}
type Brush = ReturnType<typeof brush>

function highlands(b: Brush) {
  const { c, rnd, linear, radial, box, dot, line, fill, set, glow } = b
  box(
    400,
    0,
    820,
    700,
    linear(0, 50, 0, 690, '#091127', '#102c52', '#186694', '#789abd', '#213154'),
  )
  for (let i = 0; i < 250; i++) {
    const x = 410 + rnd() * 780,
      y = rnd() * 570,
      r = rnd() * 1.8
    dot(x, y, r, r, '#d8fbff' + (i % 3 ? '83' : 'cc'))
  }
  for (let i = 0; i < 310; i++) {
    const x = 700 + i * 1.7,
      y = 237 + Math.sin(x * 0.012) * 41 + Math.sin(x * 0.028) * 35
    const h = 142 + rnd() * 65
    line(
      'M' + x + ' ' + y + 'q9 -5 33 -' + h,
      linear(x, y, x + 33, y - h, '#52ffd82b', '#00c8ea0e', '#3d8ffe00'),
      2.6,
    )
  }
  glow(652, 205, 124, '#65d0ff80')
  dot(652, 205, 27, 27, radial(645, 199, 34, '#fffdf0', '#fff7df', '#bbd8ef'))
  for (let i = 0; i < 34; i++) {
    const x = rnd() * 42 - 21,
      y = rnd() * 42 - 21
    if (x * x + y * y < 430) dot(x + 652, y + 205, rnd() * 4, rnd() * 4, '#809cbd34')
  }
  for (let l = 0; l < 3; l++) {
    for (let i = 0; i < 19; i++) {
      const x = 430 + rnd() * 765,
        y = 365 + 85 * l + rnd() * 74
      set(x, y, 0, 0.34 + rnd() * 0.4 + l * 0.25)
      for (let j = 0; j < 8; j++) {
        set(0, j * 29 - 195, 0, 0.2 + j * 0.125)
        fill(
          'M0 -86 C-14 -26 -24 -22 -66 4L-38 0L-49 14L-9 1L0 8L19 0L58 13L44 -4L65 1Q20 -20 0 -86',
          ['#385a80', '#203b61', '#0e2141'][l],
        )
        fill(
          'M0 -85 Q-19 -27 -57 -4L-30 -9L-34 -4L-7 -16L-3 -10L8 -19L45 -6Q12 -25 0 -85',
          linear(0, -69, 0, 0, '#cadee4', '#628ac0'),
        )
        c.restore()
      }
      c.restore()
    }
  }
}

function bough(b: Brush, x: number, y: number, r: number, size: number) {
  const { c, rnd, linear, radial, line, dot, fill, set } = b
  set(x, y, r, size)
  line('M0 0Q60 28 130 0', '#392219', 4)
  for (let i = 0; i < 24; i++) {
    const k = i / 24
    set(130 * k, 55 * k * (1 - k))
    for (const sign of [1, -1]) {
      set(0, 0, sign * (0.55 + rnd() * 0.9), 0.55 + rnd() * 0.6)
      line('M0 0L33 0', '#213a2f', 3)
      for (let j = 0; j < 11; j++) {
        const t = j * 3
        line(
          'M' + t + ' 0l15 ' + (j % 2 ? 1 : -1) * (6 + rnd() * 8),
          ['#132825', '#24463b', '#2a5141', '#568067'][j % 4],
          1.5,
        )
      }
      c.restore()
    }
    if (i % 7 === 1) {
      for (const z of [0, 1, 2]) {
        const u = z === 1 ? 0 : 8 * z - 8,
          v = z === 1 ? 4 : -5
        dot(u, v, 6, 6, radial(u - 1, v - 2, 7, '#fecc78', '#d43b1b', '#6d1920', '#421b1f'))
      }
    }
    c.restore()
  }
  // Folded silk bow.
  fill(
    'M56 12L38 34L45 32L45 42L65 14L80 44L83 34L90 38L68 12Z',
    linear(45, 10, 52, 38, '#e14028', '#620b18'),
  )
  fill(
    'M62 11Q24 -17 33 10Q28 34 62 16Q103 34 94 9Q100 -16 62 11',
    linear(0, 0, 0, 24, '#f9673a', '#af241a', '#4a1620'),
  )
  dot(63, 12, 8, 8, radial(62, 10, 9, '#fc7641', '#8f2218', '#641616'))
  c.restore()
}

function hut(b: Brush) {
  const { c, rnd, linear, radial, box, dot, line, fill, set, glow, plank, candle, post } = b
  box(0, 0, 1600, 900, '#170f15')
  for (let n = 0; n < 35; n++) {
    const x = n * 48
    set(x, 0, Math.PI / 2)
    plank(0, 0, 706, 47, ['#39211f', '#422821', '#2c1917', '#241519', '#18101a'])
    c.restore()
  }
  for (let j = 0; j < 7; j++) {
    const y = 622 + Math.round(j * j * 5.72 + j * 9.6)
    const h = 15 + j * 11
    plank(0, y, 1600, h, ['#422925', '#312027', '#32232a', '#241c25', '#181424'])
    for (let k = 0; k < 8; k++) {
      const x = rnd() * 1600
      line('M' + x + ' ' + y + 'l' + (x - 800) * 0.12 + ' ' + h, '#070b17b0', 2)
    }
  }
  const arch = new Path2D('M430 627L430 394Q430 163 800 61Q1170 163 1170 394V627Z')
  c.save()
  c.clip(arch)
  highlands(b)
  // Muntins with icy bevels.
  for (const x of [505, 622, 800, 978, 1095]) {
    box(
      x - 10,
      72,
      20,
      559,
      linear(x - 10, 0, x + 10, 0, '#5281ac', '#11203a', '#081324', '#1f3250', '#5c7495'),
    )
  }
  for (const y of [324, 503]) {
    box(
      428,
      y,
      744,
      21,
      linear(0, y, 0, y + 21, '#7490ab', '#243655', '#081122', '#162338', '#080d19'),
    )
  }
  box(400, 0, 820, 635, radial(800, 420, 431, '#07182726', '#06152460', '#071023c8'))
  c.restore()
  line(arch, '#090f19', 38)
  line(arch, '#412d28', 18)
  line(arch, '#7f5a41', 2)
  plank(402, 619, 796, 31)
  glow(795, 430, 576, '#15538c88')
  for (const mirror of [false, true]) {
    set(mirror ? 1600 : 0, 0, 0, mirror ? -1 : 1, 1)
    post(39, -49, 718, 40)
    post(385, 51, 582, 35)
    plank(0, 100, 427, 38)
    plank(0, 316, 430, 36)
    set(-12, 481, -0.773)
    plank(0, 0, 881, 87)
    line('M0 86H782', '#febb7e60', 7)
    line(
      'M180 57C219 55 238 49 254 31C267 13 240 11 244 27M184 62Q223 62 236 52L312 52L351 23M286 52L310 28 M263 51L294 22M355 52L388 25M302 54L336 74',
      '#f7bb776b',
      6,
    )
    c.restore()
    for (let i = 0; i < 6; i++) {
      set(179 + i * 25, 309, (i < 2 ? -0.2 : 0.05) + i * 0.011)
      const h = 79 + rnd() * 62
      box(
        0,
        -h,
        23,
        h,
        linear(0, 0, 23, 0, '#20141c', i % 2 ? '#543526' : '#5e2522', '#331a19', '#27161c'),
      )
      for (const y of [-h + 5, -h + 13, -16, -8]) box(2, y, 20, 2, '#dd98446f')
      c.restore()
    }
    candle(336, 313, 82)
    candle(361, 313, 109)
    candle(388, 313, 63)
    for (let i = 0; i < 4; i++) bough(b, 305 + 122 * i, 45 + Math.sin(0.9 * i) * 39, -0.09, 1)
    c.restore()
  }
  box(0, 0, 1600, 900, linear(0, 0, 0, 233, '#040a14ad', '#0710201a', '#09131d00'))
  glow(125, 550, 423, '#ff7a2544')
  glow(1475, 550, 423, '#ff7a2544')
  dot(800, 670, 572, 206, radial(800, 670, 526, '#06315629', '#0616291a', '#0c142600'))
  fill(
    'M0 845Q690 820 1600 848V900H0Z',
    linear(0, 825, 0, 900, '#0f0910', '#692726', '#772920', '#381923'),
  )
  for (const y of [859, 879, 885])
    line('M0 ' + y + 'Q725 ' + (y - 25) + ' 1600 ' + y, '#ffb87294', 2.5)
}
const quiltColors = [
  ['#fb7e51', '#cf462f', '#8f2525', '#46111a', '#210f17'],
  ['#7fa8dd', '#45669d', '#1e4977', '#122348', '#100f1a'],
  ['#7fbd8a', '#477c51', '#295d40', '#16362c', '#101b1c'],
  ['#f7c25a', '#d68a29', '#935824', '#48231c', '#1b1017'],
  ['#db99f0', '#a569c9', '#663d80', '#382054', '#190f24'],
  ['#7bded3', '#3da99a', '#226d6b', '#193849', '#0f1b2b'],
]
const hairColors = [
  ['#ffbe76', '#ab4822', '#612213', '#381518'],
  ['#ffe9ac', '#e6aa5c', '#b36325', '#472719'],
  ['#ab6346', '#743322', '#3c1b1d', '#19101a'],
]
function sleeper(b: Brush, i: number) {
  const { c, linear, radial, fill, line, dot, set, motif } = b
  const skin = ['#ffe5b1', '#fba260', '#c95836', '#5d241c']
  const cloak = quiltColors[i],
    hair = hairColors[i % 3]
  // Pillow behind the pointed ear.
  fill(
    'M93 549Q114 507 101 475Q112 452 187 460Q259 461 305 437Q351 439 334 480Q329 523 358 549Q294 586 151 567Z',
    linear(170, 465, 194, 563, '#ffdc9f', '#bd8664', '#8d5640', '#412224'),
  )
  fill(
    'M101 475Q181 500 147 553Q148 513 101 475M305 437Q256 458 324 490L296 476Q283 454 305 437',
    '#66382175',
  )
  line('M107 478Q122 453 177 466M316 446Q343 447 334 472', '#ffd697', 5)
  set(210, 478, -0.05)
  dot(0, 5, 74, 67, radial(-6, -21, 84, ...hair))
  // Furled cap and its folded wool brim.
  const cap =
    'M59 4Q38 -90 -55 -74Q-120 -62 -136 -26Q-151 -1 -148 21Q-145 -19 -95 -22Q-68 -17 -63 5Z'
  fill(cap, radial(-50, -90, 122, ...cloak))
  line('M44 -35Q3 -81 -55 -73Q-136 -53 -147 2', cloak[0] + '94', 4)
  fill(
    'M-57 -74Q-81 -37 -54 -18Q-115 -35 -57 -74M-104 -54Q-119 -25 -129 -23Q-100 -45 -104 -54',
    linear(0, -74, 0, -27, cloak[4] + 'b0', cloak[1] + '16'),
  )
  fill(
    'M-55 13Q-103 -11 -82 -27Q-74 -32 -50 -36Q-34 -53 -16 -50Q-6 -45 33 -37Q52 -26 58 -5Q11 -29 -55 13Z',
    radial(-47, -53, 77, ...cloak),
  )
  line('M-72 -24Q-21 -51 24 -40', cloak[0] + '94', 2)
  line('M-70 -3Q-20 -35 46 -20', cloak[3], 5)
  // Ears, hair, cheeks and closed lashes.
  fill('M31 -4Q60 -13 82 -20Q65 11 36 18Z', linear(51, -22, 64, 14, ...skin))
  fill('M35 -2Q59 -10 72 -15Q56 1 44 8Z', '#974429')
  fill('M-32 -9Q-9 -40 29 -28Q53 -17 50 10Q52 38 18 40Q-25 38 -32 11Z', radial(10, -8, 66, ...skin))
  dot(20, 32, 19, 4, '#9c381832')
  fill('M-32 -17Q-78 -27 -88 -24Q-65 9 -35 9Z', linear(-64, -24, -48, 9, ...skin))
  fill('M-35 -12L-76 -21Q-48 -6 -44 3Z', linear(0, -18, 0, 4, '#6b241d', '#c3532f', '#fcad69'))
  fill(
    'M-60 -17Q-2 -50 27 -25Q44 -24 48 -6Q30 -11 27 -20Q4 -17 -10 -3Q-16 6 -27 6L-22 -7Q-36 -1 -27 13Q-48 11 -51 -10Z',
    radial(-21, -29, 62, ...hair),
  )
  for (let j = 0; j < 4; j++) {
    line('M' + (-40 + j * 14) + ' -10q6 -14 27 -16', hair[0] + '6b', 1.7)
  }
  for (const x of [1, 37]) {
    set(x, 7, x === 1 ? 0.08 : -0.09, x === 1 ? 1 : 0.72, 1)
    dot(-2, 6, 17, 10, radial(-3, 7, 16, '#f75f42b0', '#f9684920', '#f9684900'))
    fill('M-14 -3Q0 6 11 -5Q0 11 -14 -3', '#511f17')
    line('M-10 -2Q-1 6 10 -4', '#391414', 2.7)
    line('M-11 -12Q-7 -16 2 -14', '#7c301a', 2.7)
    dot(-5, 4, 1.1, 1.1, '#fff3cc7f')
    c.restore()
  }
  fill('M20 1Q31 14 26 15L18 14Z', linear(24, 1, 24, 15, '#ffcc81', '#d1613a'))
  line('M11 21Q22 28 30 20', '#8e321d', 2.1)
  line('M16 24Q21 26 26 24', '#ffce95', 1.2)
  c.restore()
  // Quilt turned over a heavy sand-coloured sheet.
  fill(
    'M56 665Q96 548 181 538Q209 521 291 507Q335 488 390 536L398 670Z',
    linear(184, 508, 200, 586, '#fff2c4', '#f5b769', '#744633', '#412325'),
  )
  fill('M96 608Q145 558 217 541Q173 566 174 594M307 518L380 554L353 524Z', '#62342099')
  const quilt = new Path2D(
    'M131 635Q193 542 263 527Q356 500 390 546Q449 585 466 645Q445 695 430 728L185 753Z',
  )
  fill(quilt, radial(266, 485, 241, ...cloak))
  c.save()
  c.clip(quilt)
  fill(
    'M132 627Q288 566 407 564Q343 545 262 557Q203 574 132 627M362 520Q359 589 460 618Q377 569 362 520',
    cloak[3] + '76',
  )
  line('M145 620Q214 533 315 523Q378 508 402 554', cloak[0] + 'c6', 7)
  for (let k = 0; k < 10; k++) {
    const x = 145 + k * 33,
      y = 604 + (x - 320) ** 2 * 0.0014
    set(x, y, (x - 320) * 0.0024)
    motif(0, -26, k % 2 ? 13 : 8, '#ffdeadb7')
    fill('M-17 0L0 -10L17 0L0 10Z', '#ffcc8ab0')
    fill('M-12 0L0 -6L12 0L0 6Z', cloak[2])
    motif(0, 26, k % 2 ? 8 : 12, '#ffdb9e85')
    c.restore()
  }
  for (let j = 0; j < 12; j++) {
    const x = 165 + j * 20
    line('M' + x + ' 535l32 110', '#ffdfa117', 1)
  }
  c.restore()
  for (const [x, y] of [
    [199, 516],
    [290, 508],
  ]) {
    set(x, y, x < 270 ? 0.4 : -0.08)
    dot(-5, 2, 18, 9, radial(-8, -1, 20, ...skin))
    for (let j = 0; j < 4; j++) {
      const u = j * 6 - 11
      dot(u, 5, 4, 8 + (j % 2), linear(u, 0, u + 1, 16, ...skin))
    }
    c.restore()
  }
}
function bed(b: Brush, idx: number) {
  const { c, linear, radial, fill, line, dot, plank, post, glow, motif, set, lamp } = b
  set(242, 745, 0, 1, 0.32)
  dot(0, 0, 249, 241, radial(0, 0, 247, '#0d0914f5', '#0d0914e9', '#0d091400'))
  c.restore()
  plank(48, 349, 294, 240)
  post(52, 384, 339, 31)
  post(322, 384, 326, 24)
  const head = 'M67 411C118 426 114 343 200 345S286 424 327 404Q369 383 333 364Q329 375 338 378'
  line(head, '#301a1b', 30)
  line(head, linear(0, 348, 0, 439, '#c88445', '#814426', '#4c241b', '#be7536'), 20)
  line(head, '#e9a65865', 2.5)
  motif(202, 391, 31, '#e496536c')
  fill('M72 534L128 664L194 668L181 725L74 670Z', linear(90, 572, 131, 676, ...wood))
  fill(
    'M105 520L151 678L218 657L171 534Z',
    linear(126, 525, 176, 670, '#d99950', '#c58041', '#854026', '#452620'),
  )
  sleeper(b, idx)
  const foot = 'M186 657Q312 594 437 640L435 737Q331 689 186 747Z'
  fill(foot, radial(313, 594, 154, ...wood))
  line('M193 664Q314 595 433 641', '#d68d50', 5)
  line('M193 670Q314 603 433 649', '#69371f', 6)
  line('M193 688Q301 619 435 661', '#ffca7c33', 2)
  motif(320, 669, 34, '#ffd18a80')
  for (let i = 0; i < 2; i++) {
    set(320, 668, 0, i ? 1 : -1, 1)
    line('M27 0Q53 -11 66 5Q78 18 62 17Q50 16 54 9M29 4Q54 20 83 11', '#ecab6080', 4)
    c.restore()
  }
  post(170, 631, 154, 33)
  post(420, 617, 135, 29)
  fill('M18 640L112 644L163 686L164 815H6Z', linear(68, 633, 80, 811, ...wood))
  plank(2, 634, 138, 21)
  plank(19, 661, 138, 115)
  plank(3, 779, 174, 23)
  lamp(67, 635, 0.89)
  glow(71, 576, 185, '#ff8c3a6e')
  for (const x of [235, 298]) {
    set(x, 774, x < 280 ? -0.09 : 0.12, 0.9)
    dot(28, 0, 41, 12, '#0a0e17c8')
    const boot = 'M0 -60H35L34 -24Q61 -1 68 -25Q80 -2 63 5Q42 11 20 6H0Z'
    fill(boot, linear(0, -52, 16, 8, '#48211a', '#66341f', '#a55a2c', '#361b18'))
    dot(16, -61, 23, 7, '#eaa054')
    dot(16, -61, 18, 5, '#230e13')
    line('M3 -34H35M1 -31H36', '#df8b3e79', 2)
    c.restore()
  }
  for (const mirror of [false, true]) {
    set(mirror ? 79 : 13, 856, 0, mirror ? 0.58 : 0.8)
    plank(
      0,
      -66,
      79,
      73,
      mirror ? ['#452521', '#402328', '#241928'] : ['#ac3326', '#6e2220', '#5c1c1f'],
    )
    plank(-5, -66, 89, 12, brass)
    fill('M34 -66H44V9H34Z', linear(34, 0, 44, 0, ...brass))
    line('M41 -66Q2 -95 10 -70Q14 -64 44 -64Q96 -83 57 -87Q52 -85 38 -66', '#ba712a', 7)
    c.restore()
  }
}

// Each mattress and its sleeper has a separate layer for quiet breathing.
export function paintCabin(host: HTMLElement, crew: number[]) {
  const density = Math.min(1.45, Math.max(1, innerWidth / 1600))
  function layer(name: string, x: number, y: number, w: number, h: number) {
    const canvas = document.createElement('canvas')
    canvas.width = w * density
    canvas.height = h * density
    canvas.className = name
    host.append(canvas)
    const c = canvas.getContext('2d')!
    c.scale(density, density)
    c.translate(-x, -y)
    return brush(c)
  }
  host.replaceChildren()
  const b = layer('timbers', 0, 0, 1600, 900)
  hut(b)
  bed(layer('cot', 0, 300, 500, 600), crew[0] ?? 0)
  bed(layer('cot right', 0, 300, 500, 600), crew[1] ?? 1)
  const lights = document.createElement('div')
  lights.className = 'night-light'
  host.append(lights)
  const grain = document.createElement('canvas')
  grain.width = grain.height = 256
  const gc = grain.getContext('2d')!
  const raw = gc.createImageData(256, 256)
  for (let k = 0; k < raw.data.length; k += 4) {
    const color = b.rnd() < 0.45 ? 255 : 12
    raw.data[k] = raw.data[k + 1] = raw.data[k + 2] = color
    raw.data[k + 3] = b.rnd() * 11
  }
  gc.putImageData(raw, 0, 0)
  const speckle = document.createElement('div')
  speckle.className = 'grain'
  speckle.style.backgroundImage = 'url(' + grain.toDataURL() + ')'
  host.append(speckle)
}
