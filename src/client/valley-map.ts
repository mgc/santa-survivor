import { wispAt, wispSites } from '../game/wisps.ts'
import { indoors, porchDoor } from '../game/interior.ts'
import { keyName } from './keys.ts'
import {
  arch,
  berry,
  wood,
  crane,
  forest,
  routes,
  west,
  east,
  patches,
  flags,
  onYard,
  redwoods,
} from '../game/yard.ts'
import { bridge, pond, valley } from '../game/terrain.ts'
import type { Valley } from '../game/valley.ts'
import { dist, type Vec } from '../game/geometry.ts'
import { freezing, icePatches } from '../game/ice.ts'
import { hasHighJump, type Elf } from '../game/player.ts'
import { type World, online } from '../game/world.ts'
import { branches, departure, destination, places, type Destination } from './guide.ts'
import { icon } from './icons.ts'
import { colors, duskTime, txt } from './signs.ts'
import { compassPosition, mapScaleY, projectMap as xy, valleyArt } from './valley-art.ts'

export { valleyArt }

const width = 160,
  height = 133
const at = (x: number, y: number) =>
  'left:' + (x / width) * 100 + '%;top:' + (y / height) * 100 + '%'
const point = (o: Vec) => xy(o).join(' ')
const pin = (k: keyof typeof places, x: number, y: number, size = '') =>
  '<button class="map-pin" data-pin="' +
  k +
  '" style="' +
  at(x, y) +
  size +
  '">' +
  (k === 'meadow' ? '' : icon(places[k]!.icon)) +
  places[k]!.label +
  '</button>'

// Same landmarks and trail bends as the walkable valley. The small cut on
// each side of the wall is the actual gate. Up is the Timber Run ridge.
function woodcut() {
  const track = Object.values(routes)
    .map((path) => 'M' + path.map(point).join('L'))
    .join('')
  const firs = forest
    .filter((_, i) => i % 2 === 0)
    .map((t) => {
      const [x, y] = xy(t),
        size = +(t.size * 0.68).toFixed(1)
      return (
        '<use href="#tiny-fir" transform="translate(' +
        x.toFixed(1) +
        ' ' +
        y.toFixed(1) +
        ') scale(' +
        size +
        ')"/>'
      )
    })
    .join('')
  const [westX, westY] = xy(west),
    [eastX, eastY] = xy(east)
  const ice = icePatches
    .map((p) => {
      const [x, y] = xy(p)
      return `<g transform="matrix(${p.cos} ${p.sin} ${-p.sin} ${p.cos} ${x} ${y})">
      <ellipse rx="${p.rx}" ry="${p.rz}" fill="#398ab9" stroke="#e7fcff" stroke-width=".55"/>
      <path d="M-3 1L-1 -1M-.5 1L1 -.5" fill="none" stroke="#b9f2ff" stroke-width=".6"/>
    </g>`
    })
    .join('')
  const pins = [
    ['split', 34, 15],
    ['timber', 97, 10],
    ['redwoods', 131, 23],
    ['fen', 131, 39],
    ['holly', 30, 93],
    ['kitchen', 53, 116],
    ['chest', 119, 116],
  ] as const
  const anchors = pins
    .map(([id, x, y]) => {
      const [u, v] = xy(places[id])
      return (
        '<path d="M' +
        x +
        ' ' +
        y +
        'L' +
        u +
        ' ' +
        v +
        '" stroke="#443623" stroke-width=".7"/><circle cx="' +
        u +
        '" cy="' +
        v +
        '" r="1.7" stroke="#4f3521" stroke-width=".65" fill="#ffe59c"/>'
      )
    })
    .join('')
  return (
    '<svg aria-hidden="true" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" class="map-art">' +
    '<defs><radialGradient id="paper"><stop stop-color="#abd1d9"/><stop offset=".7" stop-color="#789aae"/><stop offset="1" stop-color="#344e62"/></radialGradient>' +
    '<g id="tiny-fir"><path d="M-2 2L0 -4L2 2Z" fill="#234257"/><path d="M-1.7 0L0 -5L1 0L0 -1Z" fill="#f1eedf"/></g></defs>' +
    '<rect width="' +
    width +
    '" height="' +
    height +
    '" fill="url(#paper)"/>' +
    '<path d="M0 14L12 2L18 7L26 0L41 12L55 5L63 10L73 2L90 19L0 49Z" fill="#587794"/>' +
    '<path d="M9 6L12 2L18 7L26 0L41 12L26 6L23 8L24 4L17 10L11 5Z" fill="#e6e2d9"/>' +
    '<path d="M33 7Q51 46 37 70Q46 103 34 125L28 134" fill="none" stroke="#4c8faf" stroke-width="2.5"/>' +
    '<ellipse cx="135" cy="53" rx="7" ry="6" fill="#206d80" stroke="#d4f5fa"/>' +
    '<path d="' +
    track +
    '" fill="none" stroke="#314b62" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="' +
    track +
    '" fill="none" stroke="#fff3d2" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<path d="M57 87H69M76 87H103V98M103 105V127H57V105M57 98V87" fill="none" stroke="#68442c" stroke-width="1.26"/>' +
    '<path d="M61 98V91H70V98ZM77 98V91H96V98Z" fill="#674536" stroke="#ffe3b9" stroke-width=".78"/>' +
    ice +
    firs +
    [
      [westX, westY],
      [eastX, eastY],
      [73.5, 73],
      [38, 26],
      [93, 32],
    ]
      .map(
        ([x, y]) =>
          '<path d="M' +
          x +
          ' ' +
          y +
          'v-7l5 1.8l-5 1.5" fill="#e73820" stroke="#832b1f" stroke-width=".6"/>',
      )
      .join('') +
    anchors +
    '<path d="M148 18L151 7L154 18L151 15Z" fill="#fff0c4" stroke="#142831" stroke-width=".7"/><text x="151" y="6" fill="#fff0c4" text-anchor="middle" font-size="5">N</text></svg>' +
    pins.map(([id, x, y]) => pin(id, x, y)).join('')
  )
}
type Box = { x: number; y: number; w: number; h: number }
const boughs = new Map<string, Box>()
const dimensions = ({ w, h }: Box) =>
  ';width:' + (100 * w) / width + '%;height:' + (100 * h) / height + '%'

function leader(o: Vec, b: Box) {
  const [u, v] = xy(o).map((n) => +n.toFixed(1))
  const path = `M${b.x} ${b.y}L${u} ${v}`
  return `<path d="${path}" stroke="#fff6db" stroke-width="1.28"/>
    <path d="${path}" stroke="#493423" stroke-width=".66"/>
    <circle cx="${u}" cy="${v}" r="1.53" stroke="#4f3521" stroke-width=".65" fill="#ffe59c"/>`
}

// Test the whole leader against a label, including oblique approaches
// that would look clear if only the midpoint were sampled.
function cutsLabel(x: number, y: number, u: number, v: number, b: Box) {
  const dx = x - u,
    dy = y - v
  const w = b.w + 1,
    h = b.h + 1
  return (
    Math.abs(x + u - 2 * b.x) < w + Math.abs(dx) &&
    Math.abs(y + v - 2 * b.y) < h + Math.abs(dy) &&
    2 * Math.abs((b.x - u) * dy - (b.y - v) * dx) < w * Math.abs(dy) + h * Math.abs(dx)
  )
}

// Work in map units so a resized window never changes label positions.
// Reserve the compass, the outpost and the precise destination dots, then
// choose the nearest free pocket that leaves the trail and landmarks clear.
function drawValley(v: Valley) {
  type Site = 'split' | 'timber' | 'redwoods' | 'fen' | 'holly' | 'meadow'
  const labels: [Site, number][] = [
    ['split', 32],
    ['timber', 33],
    ['redwoods', 29],
    ['fen', 28],
    ['holly', 34],
  ]
  const box = (p: Vec, w: number, h: number): Box => {
    const [x, y] = xy(p)
    return { x, y, w, h: h * mapScaleY() }
  }
  const pins: Box[] = []
  if (places.meadow) labels.push(['meadow', 22])
  const yard = box({ x: 0, z: 6 }, 46, 40)
  const occupied = [
    compassPosition(v),
    box(places.kitchen, 5, 5),
    box(places.chest, 5, 5),
    box(bridge, 10, 6),
    box(pond, 11, 11),
    box(v.nodes.fork, 5, 5),
    ...flags.map(([x, z]) => box({ x, z: z - 3 }, 4, 6)),
    ...labels.map(([id]) => box(places[id]!, 5, 5)),
  ]
  const landmarks = [
    box(berry, 6, 5),
    box(wood, 6, 5),
    box(arch, 8, 7),
    box(crane, 8, 9),
    ...redwoods.map((p) => box(p, 4, 10)),
    ...icePatches.map((p) => box(p, 8, 6)),
  ]
  const roads: Box[] = []
  for (const { path } of v.links) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      const n = Math.ceil(dist(a, b) / 2)
      for (let j = 0; j < n; j++) {
        roads.push(
          box({ x: a.x + ((b.x - a.x) * j) / n, z: a.z + ((b.z - a.z) * j) / n }, 1.3, 1.3),
        )
      }
    }
  }
  const sources = patches
    .filter((p) => Object.hasOwn(branches, p.id))
    .map((p) => ({ ...box(p, 3.5, 3.5), p }))
  const leaders: [number, number, number, number][] = []
  function place(p: Vec, labelWidth?: number, heightHint = 10) {
    const [u, v] = xy(p)
    const bough = labelWidth === undefined
    const station = p === places.kitchen || p === places.chest
    const side = p === places.kitchen ? -1 : 1
    const preferBelow = v > 54
    const best = { x: u, y: v, w: labelWidth ?? 9.5, h: bough ? 9.5 : heightHint }
    let cost = Infinity
    function tryAt(x: number, y: number, w: number, h: number, penalty: number) {
      // The two workshop labels can tuck into the edges of the yard.
      // Keep the doors, player lineup and gate mouths unobstructed.
      if (station && (side * (x - yard.x) < w / 2 + 5 || y < yard.y + 4)) return
      const distance2 = (x - u) ** 2 + (y - v) ** 2
      let score = distance2 + 4 * Math.max(0, distance2 - 1089) + penalty
      if (!bough && (preferBelow ? y < v : y > v)) score += 110
      if (
        score >= cost ||
        x < w / 2 + 1 ||
        x > width - w / 2 - 1 ||
        y < h / 2 + 1 ||
        y > height - h / 2 - 1
      )
        return
      const overlaps = (b: Box) =>
        Math.abs(b.x - x) < (w + b.w) / 2 + 1 && Math.abs(b.y - y) < (h + b.h) / 2 + 1
      if (
        (!station && overlaps(yard)) ||
        occupied.some(overlaps) ||
        sources.some((b) => b.p !== p && overlaps(b))
      )
        return
      if (!bough) {
        const label = { x, y, w, h }
        if (leaders.some(([a, b, c, d]) => cutsLabel(a, b, c, d, label))) score += 1800
        for (const b of landmarks) if (overlaps(b)) score += station ? 195 : 75
        if (pins.some((b) => cutsLabel(x, y, u, v, b))) score += 1800
      }
      // Crossing a trail costs space, but a long leader across several
      // valleys makes the destination even harder to read.
      let roadCost = 0
      for (const b of roads) {
        if (!overlaps(b)) continue
        roadCost += bough ? 18 : 250
        if (score + roadCost >= cost) return
      }
      score += roadCost
      if (score >= cost) return
      best.x = x
      best.y = y
      best.w = w
      best.h = h
      cost = score
    }
    function search(w: number, h: number, penalty = 0) {
      tryAt(u, bough ? v : v + (preferBelow ? 10 : -10), w, h, penalty)
      // Expand from the destination. All penalties are nonnegative,
      // so a more distant ring can stop as soon as it cannot win.
      for (let r = 2; r < width && r * r + penalty < cost; r += 2) {
        for (let t = -r; t < r; t += 2) {
          tryAt(u + t, v - r, w, h, penalty)
          tryAt(u + r, v + t, w, h, penalty)
          tryAt(u - t, v + r, w, h, penalty)
          tryAt(u - r, v - t, w, h, penalty)
        }
      }
    }
    search(best.w, best.h)
    // In a crowded corner, a two-line label beats a long pointer
    // stretching across the river or through the next destination.
    if (cost > 400 && !station && best.w >= 28 && p !== places.redwoods) search(23, 12, 145)
    if (cost > 950 && p === places.chest) search(22, 12, 100)
    occupied.push(best)
    pins.push(best)
    leaders.push([best.x, best.y, u, v])
    return best
  }
  const kitchen = place(places.kitchen, 23, 9)
  const chest = place(places.chest, 27, 11)
  for (const { p } of sources) boughs.set(p.id, place(p))
  let anchors = '',
    buttons = ''
  for (const [id, b] of [
    ['kitchen', kitchen],
    ['chest', chest],
  ] as const) {
    anchors += leader(places[id], b)
    buttons += pin(id, b.x, b.y, dimensions(b))
  }
  // Place corners and outlying landmarks first as they have less space.
  const room = (id: Site) => {
    const [x, y] = xy(places[id]!)
    return Math.min(x, width - x, y, height - y)
  }
  labels.sort(([a], [b]) => room(a) - room(b))
  for (const [id, w] of labels) {
    const p = places[id]!,
      b = place(p, w, id === 'meadow' ? 13 : 10)
    anchors += leader(p, b)
    buttons += pin(id, b.x, b.y, dimensions(b))
  }
  return valleyArt().replace('</svg>', anchors + '</svg>') + buttons
}

let backdrop = ''
onYard(() => {
  backdrop = ''
  boughs.clear()
})
// A lobby preview can share the illustration and named places without a
// running shift, its crew or the remaining pinecone stock.
export function valleyIllustration() {
  if (!backdrop) backdrop = valley ? drawValley(valley) : woodcut()
  return backdrop
}

// The crossing is already drawn to scale. Give it a keyboard and pointer
// target in the atlas without adding another label over the road.
export function atlasView() {
  const [x, y] = xy(bridge)
  return (
    `<button data-visit="bridge" style="${at(x, y)}"
    title="Visit the stone bridge" aria-label="Visit the stone bridge"></button>` +
    valleyIllustration()
  )
}

export function mapView(s: World, p: Elf, where?: Destination) {
  const chart = valleyIllustration()
  const crew = online(s)
    .map(
      (q) =>
        '<span class="map-elf' +
        (p.i === q.i ? ' self' : '') +
        (!q.hp ? ' down' : '') +
        '" data-map-elf="' +
        q.i +
        '" title="' +
        q.name +
        (freezing(s, q.id) ? ' · Freezing' : '') +
        '">' +
        (p.i === q.i ? icon('arrow') : '') +
        '</span>',
    )
    .join('')
  const wisps =
    s.dusk && s.phase === 'working'
      ? wispSites
          .filter((k) => s.patches[k.id])
          .map((k) => `<span class="map-wisp" data-wisp="${k.id}" title="Wisp"></span>`)
          .join('')
      : ''
  // Mark the four boughs in reach of a lift or a high jump. Stacks of three can
  // use the pinecone stock button to find the nearest high bough.
  const cones =
    s.phase === 'working'
      ? patches
          .filter((k) => s.patches[k.id] && Object.hasOwn(branches, k.id))
          .map((k) => {
            const title =
              branches[k.id as keyof typeof branches] +
              ' · Get a lift, jump with a crow hat or hotdog, or shoot down pinecones'
            const [x, y] = xy(k)
            const b = boughs.get(k.id)
            const line =
              b && Math.hypot(b.x - x, b.y - y) > b.w / 2
                ? '<svg aria-hidden="true" class="map-line" viewBox="0 0 160 133">' +
                  leader(k, b) +
                  '</svg>'
                : ''
            return (
              line +
              '<button class="map-pin bough" data-pin="' +
              k.id +
              '" aria-label="' +
              title +
              '" title="' +
              title +
              '" style="' +
              (b ? at(b.x, b.y) + dimensions(b) : at(x, y)) +
              '">' +
              icon('cone') +
              '</button>'
            )
          })
          .join('')
      : ''
  const key = where
    ? '<button data-clear>Clear waypoint</button>'
    : '<button data-guide>' +
      (s.phase === 'siege' ? 'Locate Santa' : 'Show next step') +
      '</button>'
  return (
    (valley ? '<div class="map generated">' : '<div class="map">') +
    chart +
    cones +
    wisps +
    crew +
    '<i class="map-target" hidden></i></div><div class="map-note"><span></span>' +
    key +
    '</div>'
  )
}
export function movePins(root: HTMLElement, s: World, p: Elf, pinned?: Destination) {
  if (indoors(p)) p = { ...p, ...porchDoor }
  // A moving teammate should never replace a button under a cursor.
  for (const q of online(s)) {
    const [x, y] = xy(indoors(q) ? porchDoor : q)
    const pin = root.querySelector<HTMLElement>('[data-map-elf="' + q.i + '"]')!
    pin.style.cssText =
      at(x, y) + ';--elf:' + colors[q.profile?.color ?? q.i] + ';--heading:' + q.yaw + 'rad'
  }
  if (s.dusk && s.phase === 'working') {
    for (const site of wispSites) {
      if (!s.patches[site.id]) continue
      const pin = root.querySelector<HTMLElement>('[data-wisp="' + site.id + '"]')!
      const [x, y] = xy(wispAt(s, site))
      pin.style.cssText = at(x, y)
    }
  }
  // Preview a destination before committing. The stock buttons are also
  // waypoints, so the party can inspect the nearest source of a material.
  const modal = root.closest('#modal')
  const hovered =
    modal?.querySelector<HTMLElement>('[data-pin][data-pad-focus]') ??
    modal?.querySelector<HTMLElement>('[data-pin]:hover, [data-pin]:focus-visible')
  const place = (hovered?.dataset.pin as Destination | undefined) ?? pinned
  const marker = root.querySelector<HTMLElement>('.map-target')!
  const goal = place ? destination(place, s, p) : undefined
  const target = goal && indoors(goal) ? places.kitchen : goal
  marker.hidden = !target
  let caption = place
    ? 'No supplies left here.'
    : valley
      ? 'Choose a waypoint. Outpost signs lead home.'
      : 'Choose a waypoint. Red flags lead home.'
  if (target) {
    const [x, y] = xy(target)
    marker.style.cssText = at(x, y)
    caption = target.label + ' · ' + Math.ceil(dist(p, target)) + ' m'
    const gate = place && departure(place, p)
    if (gate) caption += ' · ' + gate.label
    if (target.high && !['bow', 'shotgun'].includes(p.hand?.kind ?? ''))
      caption +=
        target.icon === 'cone' && target.high === 1 && hasHighJump(p, s) && !p.on
          ? ' · ' + keyName('Space') + ' jump · ' + keyName('E') + ' pick'
          : online(s).length <= target.high
            ? ' · ' + keyName('I') + ' to invite'
            : ' · ' + keyName('Q') + ' lift · ' + keyName('E') + ' pick'
    else if (target.tool && p.hand?.kind !== target.tool) caption += ' · Bring ' + target.tool
    else if (
      (place === 'wisp' || place === 'fen') &&
      !s.dusk &&
      target.icon === 'wisp' &&
      target.label === places.fen.label
    )
      caption += ' · Dusk at ' + duskTime(s)
  }
  txt(root.querySelector('.map-note span')!, caption)
}
