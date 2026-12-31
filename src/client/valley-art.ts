import { summits } from '../alpine.ts'
import { bridge, mapCenter, pond, routes, valley } from '../game/terrain.ts'
import { icePatches } from '../game/ice.ts'
import {
  arch,
  berry,
  birches,
  cliffs,
  crane,
  fences,
  flags,
  forest,
  orchard,
  redwoods,
  runes,
  tree,
  wood,
} from '../game/yard.ts'
import type { Vec } from '../game/geometry.ts'
import type { Valley } from '../game/valley.ts'
import { splitMix } from '../random.ts'

// Both SVG terrain and live map markers use the moving snow grid.
// The top margin above the playable area is one metre.
export const mapScaleY = () => (valley ? 133 / 139 : 1)
export const projectMap = (p: Vec) => [
  p.x - mapCenter.x + 80,
  (p.z - mapCenter.z + 65) * mapScaleY(),
]
const f = (n: number) => Math.round(n * 10) / 10
const xy = (p: Vec) => f(p.x + 80) + ' ' + f(p.z + 101)
const use = (name: string, x: number, y: number, scale = 1) =>
  `<use href="#v-${name}" transform="translate(${f(x)} ${f(y)}) scale(${f(scale)})"/>`

// Trace closed contour lines on a 2 m lattice. A low outer frame closes
// the slopes at the sheet edges. Give each crossing a key made from the
// grid index and edge direction to avoid comparing rounded coordinates.
function relief(v: Valley) {
  const w = 85,
    h = 75,
    n = w * h
  const field = new Float32Array(n)
  for (let j = 1; j < h - 1; j++) {
    for (let i = 1; i < w - 1; i++)
      field[j * w + i] = v.hills(i * 2 - 84 + v.frame.x, j * 2 - 69 + v.frame.z)
  }
  const colors = [
    '#9ac3cf',
    '#a9ced8',
    '#b9d9df',
    '#c8e1e5',
    '#d7e8e8',
    '#e4eeec',
    '#edf3ef',
    '#f5f7ed',
  ]
  const next = new Int16Array(n * 2),
    prev = new Int16Array(n * 2)
  const join = (a: number, b: number) => {
    if (next[a] < 0) next[a] = b
    else prev[a] = b
    if (next[b] < 0) next[b] = a
    else prev[b] = a
  }
  return colors
    .map((color, k) => {
      const level = 1.35 + k * 2.7
      next.fill(-1)
      for (let j = 0; j < h - 1; j++)
        for (let i = 0; i < w - 1; i++) {
          const q = j * w + i
          const a = field[q] > level,
            b = field[q + 1] > level,
            c = field[q + 1 + w] > level,
            d = field[q + w] > level
          const top = q * 2,
            right = top + 3,
            bottom = top + 2 * w,
            left = top + 1
          if (a !== b) {
            if (b !== c) join(top, right)
            else if (c !== d) join(top, bottom)
            else join(top, left)
            if (b !== c && c !== d && d !== a) join(bottom, left)
          } else if (b !== c) join(right, c !== d ? bottom : left)
          else if (c !== d) join(bottom, left)
        }
      let d = ''
      for (let start = 0; start < next.length; start++) {
        if (next[start] < 0) continue
        let at = start,
          before = -1
        d += 'M'
        do {
          const i = at >>> 1,
            vertical = at & 1
          const t = (level - field[i]) / (field[i + (vertical ? w : 1)] - field[i])
          const x = (i % w) + (vertical ? 0 : t),
            y = Math.floor(i / w) + (vertical ? t : 0)
          d += f(x * 2 - 4) + ' ' + f(y * 2 - 4) + ' '
          const following = next[at] === before ? prev[at] : next[at]
          next[at] = -1
          before = at
          at = following
        } while (at !== start)
        d += 'Z'
      }
      return d
        ? `<path d="${d}" fill-rule="evenodd" fill="${color}" stroke="#496e87" stroke-width=".26" stroke-opacity=".36"/>`
        : ''
    })
    .join('')
}

function symbols() {
  return `<defs>
  <radialGradient id="v-edge"><stop offset=".62" stop-color="#14354a" stop-opacity="0"/>
    <stop offset="1" stop-color="#14354a" stop-opacity=".43"/></radialGradient>
  <linearGradient id="v-ice" x1="0" y1="1" x2="1" y2="0"><stop stop-color="#286c99"/>
    <stop offset=".53" stop-color="#6dccdd"/><stop offset="1" stop-color="#3d8cae"/></linearGradient>
  <linearGradient id="v-water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#10758c"/>
    <stop offset="1" stop-color="#50acc0"/></linearGradient>
  <g id="v-peak">
    <path d="M-13 0L-6 -6L-4 -6.7L.3 -13L5 -8.5L6 -8L13 0L4 -1L2 .1L-1 -.6L-2.4 .5L-8 -.74Z" fill="#779eb3" stroke="#46667f" stroke-width=".39"/>
    <path d="M.3 -13L-2 -4L.1 -5L-2.4 .5L-1 -.6L2 .1L4 -1L13 0L5 -8.5Z" fill="#395b78"/>
    <path d="M-7 -5L-4 -6.7L.3 -13L5 -8.5L6 -8L8 -5.7L3 -8L2 -7L.7 -9.4L-.4 -6.3L-2 -7L-5 -3.4L-4.5 -5.9Z" fill="#fff6df"/>
    <path d="M.1 -11L.4 -12L5 -8.5L6 -8L8 -5.7L3 -8L2 -7L.7 -9.4L-.4 -6.3Z" fill="#c7deea"/>
    <path d="M-11 -1L-6 -5L-9 -1.65L-6 -2.54L-7.3 -1.62M2 -5.6L4.6 -3.4L3.6 -3.5L5.8 -1.8L1.1 -4.1L2.92 -3.7Z" fill="#b1cdd6"/>
  </g>
  <g id="v-fir">
    <ellipse cy=".1" rx="1.78" ry=".62" fill="#1e455d" opacity=".36"/>
    <path d="M0 -5L1.25 -2.36L.67 -2.57L1.9 -.35L.28 -.62L.23 .5H-.22L-.32 -.62L-1.95 -.35L-.9 -2.56L-1.28 -2.35Z" fill="#205162" stroke="#19394d" stroke-width=".23"/>
    <path d="M0 -5L1 -3L.08 -3.52L-.51 -2.75L-.15 -2.84L-1.7 -.7L-.77 -2.6L-1.2 -2.45Z" fill="#eef7ef"/>
    <path d="M0 -2.56L1.28 -1.3L.1 -1.86L-.55 -1.34Z" fill="#7cb5b9"/>
  </g>
  <g id="v-birch" fill="none" stroke-linecap="round">
    <path d="M-.24 .1L-.45 -3L.38 -5.8M-.39 -2.6L-2 -4.6M-.3 -1.74L1.82 -3.6" stroke="#43465a" stroke-width="1.05"/>
    <path d="M-.44 -.1L-.58 -2.96L.26 -5.81M-.53 -2.77L-2.14 -4.57M-.28 -2L1.6 -3.78" stroke="#f5f2de" stroke-width=".58"/>
    <path d="M-1.3 -4.7L-2.43 -5.04M1 -4L2.08 -4.07M-.53 -5.85L1 -6.04" stroke="#f5f6ed" stroke-width=".92"/>
  </g>
  <g id="v-berry">
    <path d="M-2.36 .31Q-3.02 -1.8 -1.16 -2.5Q.02 -4 1.27 -2.38Q2.88 -1.76 2.38 .08Q.03 .94 -2.36 .31" stroke="#254e42" stroke-width=".32" fill="#388266"/>
    <path d="M-2.37 -1.55Q-.15 -4.67 2.09 -1.84L.57 -1.93L-.13 -1.5L-.82 -1.97Z" fill="#fbfcf2"/>
    <path d="M-1.52 -.64h.15M.66 -.95H.5M-.18 -.2H-.37" stroke="#ce3020" stroke-width="1.06" stroke-linecap="round"/>
  </g>
  <g id="v-flag" stroke="#722f2c" stroke-width=".47">
    <path d="M0 0V-5.8"/>
    <path d="M0 -5.6L4.4 -4.2L0 -2.71Z" fill="#dd382b"/>
    <path d="M.22 -5.28L2.2 -4.54" stroke="#ffbf56" stroke-width=".4"/>
  </g>
  <g id="v-rock" stroke="#556578" stroke-width=".37">
    <path d="M-2.5 -.1L-2.15 -1.98L-.47 -3.52L1.78 -2.98L2.41 -.15L1.4 .41L-1.73 .3Z" fill="#697785"/>
    <path d="M-2.15 -1.98L-.47 -3.52L1.78 -2.98L1.06 -1.82L-.73 -1.48Z" fill="#edf6f1"/>
  </g>
  <g id="v-grove">
    <path d="M0 .2V-7" stroke="#85412c" stroke-width="1.38"/>
    <path d="M-2.94 -2.2L-1.33 -5L-2.23 -4.64L-1.1 -7.46L-1.71 -7L0 -11.7L1.78 -7L1.08 -7.35L2.39 -4.58L1.46 -5L3.02 -2.23L0 -3Z" fill="#255944" stroke="#173d40" stroke-width=".46"/>
    <path d="M0 -11.7L1.54 -7.49L.22 -8.66L-1.2 -7.32ZM-1.16 -6L-.2 -7.29L1.69 -5.5L.11 -6.4L-2.13 -4.41ZM-.64 -5L1.72 -3.9L-.25 -4.14L-2.45 -3.03Z" fill="#f3f7ed"/>
  </g>
  </defs>`
}

// Project distant peaks onto the frame by their true bearings. Let the
// lit faces and the tiny sun on the compass follow the sky in the game.
function skyline(v: Valley) {
  const side = v.sun[0] < 0 ? 1 : -1
  const peaks = summits.flatMap(([x, z, h, w]) => {
    const dx = x - v.frame.x,
      dz = z - v.frame.z
    if (dz > 68) return []
    const k = Math.max(Math.abs(dx) / 74, -dz / 51)
    const u = dx / k + 80,
      y = dz / k + 65
    return [
      `<use href="#v-peak" transform="translate(${f(u)} ${f(y + 1)}) scale(${f((side * w) / 33)} ${f(0.32 + h / 47)})"/>`,
    ]
  })
  return peaks.join('')
}
// Prefer the north-east margin. If a trail or the pond runs through
// it, move the compass to the first clear corner of the same sheet.
export function compassPosition(v: Valley) {
  const trail = v.links.flatMap((l) => l.path.map(projectMap))
  const [u, w] = projectMap(v.pond)
  const corners = [
    [146, 14],
    [14, 14],
    [146, 119],
    [14, 119],
  ]
  let best = -Infinity,
    x = 146,
    y = 14
  for (const [a, b] of corners) {
    let clearance = Math.hypot(a - u, b - w) - 6
    for (const [i, j] of trail) clearance = Math.min(clearance, Math.hypot(a - i, b - j) - 2)
    if (clearance > best) {
      best = clearance
      x = a
      y = b
      if (best >= 15) break
    }
  }
  return { x, y, w: 25, h: 25 }
}
function compass(v: Valley) {
  const { x, y } = compassPosition(v)
  const sun = f((Math.atan2(v.sun[0], -v.sun[2]) * 180) / Math.PI)
  return `<g transform="translate(${x} ${y})" stroke="#24425b" stroke-width=".43">
    <circle r="9.7" fill="#173448" fill-opacity=".92" stroke="#fbe3aa"/>
    <path d="M-7 .6L-1.6 -.34L0 -3.91L1.55 -.34L7 .6L1.34 1.55L0 7.44L-1.4 1.55Z" fill="#e8f0e7"/>
    <path d="M-1.8 2.46L0 -4.12L1.8 2.46L0 1.24Z" fill="#e7452d"/>
    <text y="-4.6" font-size="3.95" text-anchor="middle" stroke="none" fill="#fff3d1" font-weight="bold">N</text>
    <g transform="rotate(${sun}) translate(0 -10.8)" fill="#f8bb45" stroke="#fce4a6">
      <path d="M-3 0H3M0 -3V3M-2 -2L2 2M-2 2L2 -2" stroke-width=".62"/>
      <circle r="1.89" stroke-width=".55"/>
    </g>
  </g>`
}
function water(v: Valley) {
  const { river } = v
  const points = []
  for (let z = river.north; z <= river.south + 4; z += 0.81) points.push(z)
  const bank = (side: number) => (z: number) =>
    f(80 + river.center(z) + side * river.width(z)) + ' ' + f(101 + z)
  const riverPath =
    'M' + points.map(bank(1)).join(' ') + ' ' + points.reverse().map(bank(-1)).join(' ') + 'Z'
  const pools = icePatches
    .map(
      (p) =>
        `<g transform="translate(${xy(p)}) rotate(${f((Math.atan2(p.sin, p.cos) * 180) / Math.PI)})">
      <ellipse rx="${f(p.rx)}" ry="${f(p.rz)}" stroke="#f3ffff" stroke-width=".59" fill="url(#v-ice)"/>
      <path d="M-2.8 1L-.77 -.77L-.9 .4L1.35 -.94M1.09 1L2.11 .13" fill="none" stroke="#e8ffff" stroke-width=".37"/>
    </g>`,
    )
    .join('')
  return (
    `<path d="${riverPath}" fill="url(#v-water)" stroke="#effefe" stroke-width=".88"/>
    <path d="${riverPath}" fill="none" stroke="#285d73" stroke-width=".23"/>
    <g transform="translate(${xy(pond)})">
      <circle r="${pond.r}" stroke="#ecffff" stroke-width="1" fill="#1c6483"/>
      <circle r="${pond.r - 0.91}" stroke="#5ededa" stroke-width=".63" fill="#378eaa"/>
      <path d="M-4 .1Q-3 -2 -1 -2.49M-2.5 .85L0 -.65M-.86 2.15L3 -.4" stroke="#b9faf6" stroke-width=".4" fill="none"/>
    </g>` + pools
  )
}

function paths() {
  const d = Object.values(routes)
    .filter((path) => path.length > 1)
    .map((path) => 'M' + path.map(xy).join(' '))
    .join('')
  return `<g fill="none" stroke-linejoin="round" stroke-linecap="round">
    <path d="${d}" stroke="#304e62" stroke-width="3.88"/>
    <path d="${d}" stroke="#fff1c8" stroke-width="2.35"/>
    <path d="${d}" stroke="#cf9351" stroke-width=".52" stroke-dasharray="1.02 1.66"/>
    <g transform="translate(${xy(bridge)})" stroke="#593f31">
      <path d="M-5 -2.42H5V2.42H-5Z" fill="#c68d56" stroke-width=".71"/>
      <path d="M-4 -1.96H4" stroke="#fff6cd" stroke-width=".46"/>
      <path d="M-3 -1.97V2M-1 -1.97V2M1 -1.97V2M3 -1.97V2" stroke-width=".43"/>
    </g>
  </g>`
}

function woods(v: Valley) {
  const roll = splitMix(v.seed ^ 0xfe11c8)
  const meadows = v.meadows
    .map(
      (m) =>
        `<ellipse rx="${f(m.rx)}" ry="${f(m.rz)}" transform="translate(${xy(m)}) rotate(${f((m.yaw * 180) / Math.PI)})" fill="#eef6e3" opacity=".46"/>`,
    )
    .join('')
  const trees = forest
    .filter((t) => t.z > v.frame.north + 11 || (t.z > v.frame.north + 7 && roll() < 0.48))
    .sort((a, b) => a.z - b.z)
    .map(({ x, z, size }) => use('fir', x + 80, z + 101, size * 0.75))
  for (const [x, z] of birches) trees.push(use('birch', x + 80, z + 101, 0.85))
  for (const [x, z, w, d, h] of cliffs) {
    for (let i = -w + 1; i < w; i += 2.73) {
      trees.push(use('rock', x + i + 80, z + 101 + d * roll(), h * 0.21 + roll() * 0.56))
    }
  }
  return meadows + trees.join('')
}

function landmarks() {
  const wall = fences
    .map(({ x, z, w, d }) =>
      w > d
        ? `M${f(x - w + 80)} ${f(z + 101)}H${f(x + w + 80)}`
        : `M${f(x + 80)} ${f(z - d + 101)}V${f(z + d + 101)}`,
    )
    .join('')
  const posts = flags.map(([x, z]) => use('flag', x + 80, z + 101)).join('')
  const stones = runes.map(([x, z, r]) => use('rock', x + 80, z + 101, r * 0.62)).join('')
  const grove = redwoods
    .map((p) => use('grove', p.x + 80, p.z + 101, p.heightScale * 0.62))
    .join('')
  return `<g transform="translate(${xy(arch)})">
      <path d="M-3.48 0Q-3.8 -5 -.6 -3.43Q2.83 -5 3.49 .13" fill="none" stroke="#513329" stroke-width="1.34"/>
      <path d="M-3 -2.8Q-1 -4.69 1 -3.94L2.91 -2.7" fill="none" stroke="#f8f8eb" stroke-width="1.07"/>
    </g>
    <g transform="translate(${xy(crane)})" stroke="#76462a" stroke-width=".97">
      <path d="M-2 .5L0 -7L2 .5M-4 -5.91H3L.2 -3Z" fill="none"/>
      <path d="M-3.2 -5.9V-2" stroke-width=".5"/>
      <circle cx="-3.2" cy="-1.7" r=".8" fill="#ec922e" stroke-width=".5"/>
    </g>
    <g transform="translate(${xy(orchard)})">
      <path d="M0 .3L.82 -3.5L-2.37 -5.28M.82 -3.5L3 -5.12" stroke="#70452f" stroke-width="1.22" fill="none"/>
      ${use('berry', -1.92, -3.7, 1.26)}${use('berry', 2.09, -3.7, 1.12)}${use('berry', 0.34, -5.4, 1.3)}
    </g>
    <path d="${wall}" fill="none" stroke="#69432c" stroke-width="1.1"/>
    <g stroke="#49352d" fill="#a94231" stroke-width=".72">
      <path d="M61.6 97.3V89.5H70V97.3ZM77.1 97.3V89.5H96.1V97.3Z"/>
      <path d="M61.6 97.3L63.7 93.4H68L70 97.3M77.1 97.3L79.2 93.4H94.1L96.1 97.3" fill="#f8f4e3"/>
      <path d="M64.5 93.4V90.67M79.2 93.4H94.1" stroke-width=".46"/>
      <path d="M62.85 92.4V88.73H64.55V92.4Z" fill="#a45f44" stroke-width=".44"/>
      <path d="M62.42 88.6H64.98" stroke="#f9fbf8" stroke-width=".95"/>
      <path d="M81.04 95.62H93.35" stroke="#ffdf71" stroke-width="1.02" stroke-dasharray="1 1"/>
    </g>
    <g transform="translate(${xy(wood)})" fill="#c98a45" stroke="#6d4933" stroke-width=".55">
      <path d="M-2.44 .5V-1.5H1L2.72 -1V.36ZM-1.42 -1.5V-3H1.64L2.36 -2.36V-1.5Z"/>
      <circle cx="-1.7" cy="-.38" r=".99"/><circle cy="-.38" r=".99"/><circle cx="-.82" cy="-2" r=".99"/>
    </g>
    ${use('berry', berry.x + 80, berry.z + 101)}
    <g transform="translate(${xy(tree)})">
      ${use('fir', 0, 0, 1.74)}
      <path d="M0 -10.35L.57 -9.26L1.8 -9.06L.88 -8.12L1.14 -6.96L0 -7.41L-1.17 -6.96L-.87 -8.12L-1.83 -9.06L-.59 -9.26Z" fill="#ffdf70" stroke="#a66932" stroke-width=".3"/>
      <path d="M-1.42 -4h.1M.36 -5h.1M-1.63 -1.94h.1M1.4 -2.52h.1" stroke="#fa4934" stroke-linecap="round" stroke-width=".82"/>
    </g>
    ${posts}${stones}${grove}`
}

let cached: Valley | undefined
let artwork = ''
// Cache only the static sheet. Party members, wisps and waypoints move
// independently of it, even while the menu stays open through dusk.
export function valleyArt(): string {
  if (!valley) return ''
  if (cached === valley) return artwork
  artwork = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" class="map-art" viewBox="0 0 160 133" stroke-linejoin="round">
    ${symbols()}
    <rect width="160" height="133" fill="#85b0bf"/>
    <g transform="scale(1 ${mapScaleY()})">
    ${relief(valley)}
    <rect width="160" height="139" fill="#f2f9f8" opacity="${f(valley.snow.cover * 0.42)}"/>
    ${skyline(valley)}
    <g transform="translate(${-mapCenter.x} ${-36 - mapCenter.z})">
    ${woods(valley)}
    ${water(valley)}
    ${paths()}
    ${landmarks()}
    </g></g>
    <rect width="160" height="133" fill="url(#v-edge)"/>
    ${compass(valley)}
  </svg>`
  cached = valley
  return artwork
}
