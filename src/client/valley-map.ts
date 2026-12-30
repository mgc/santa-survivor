import { wispAt, wispSites } from '../game/wisps.ts'
import { indoors, porchDoor } from '../game/interior.ts'
import { keyName } from './keys.ts'
import { forest, routes, west, east, patches } from '../game/yard.ts'
import { dist, type Vec } from '../game/geometry.ts'
import { freezing, icePatches } from '../game/ice.ts'
import { hasHighJump, type Elf } from '../game/player.ts'
import { type World, online } from '../game/world.ts'
import { branches, destination, places, type Destination } from './guide.ts'
import { icon } from './icons.ts'
import { colors, duskTime, txt } from './signs.ts'

const width = 160,
  height = 133
const xy = (o: Vec) => [o.x + width / 2, o.z + 101]
const at = (x: number, y: number) =>
  'left:' + (x / width) * 100 + '%;top:' + (y / height) * 100 + '%'
const point = (o: Vec) => xy(o).join(' ')
const pin = (k: keyof typeof places, x: number, y: number) =>
  '<button class="map-pin" data-pin="' +
  k +
  '" style="' +
  at(x, y) +
  '">' +
  icon(places[k].icon) +
  places[k].label +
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
let backdrop = ''
export function mapView(s: World, p: Elf, where?: Destination) {
  if (!backdrop) backdrop = woodcut()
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
            return (
              '<button class="map-pin bough" data-pin="' +
              k.id +
              '" aria-label="' +
              title +
              '" title="' +
              title +
              '" style="' +
              at(x, y) +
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
    '<div class="map">' +
    backdrop +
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
    pin.style.cssText = at(x, y) + ';--elf:' + colors[q.profile?.color ?? q.i] + ';--heading:' + q.yaw + 'rad'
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
  let caption = place ? 'No supplies left here.' : 'Choose a waypoint. Red flags lead home.'
  if (target) {
    const [x, y] = xy(target)
    marker.style.cssText = at(x, y)
    caption = target.label + ' · ' + Math.ceil(dist(p, target)) + ' m'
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
