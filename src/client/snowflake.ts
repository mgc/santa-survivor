import { keyHint } from './keys.ts'
import {
  buyBlock,
  nextDesign,
  premium,
  price,
  pricing,
  designIds,
  designs,
  known,
  undoBlock,
  type Design,
  type Family,
} from '../game/designs.ts'
import { gearIds, stockText, type Gear } from '../game/items.ts'
import type { Elf } from '../game/player.ts'
import { orderGoal } from '../game/planner.ts'
import { crafts } from '../game/recipes.ts'
import type { World } from '../game/world.ts'
import { tune } from '../game/rules.ts'
import { paintCabin } from './cabin.ts'
import { icon } from './icons.ts'
import { count, el, html, points, txt, votes, type Send } from './signs.ts'

const arms: Family[] = ['Wrapping', 'Toys', 'Tools', 'Weapons', 'Defenses', 'Mobility']
// Coordinates along each arm, before rotating the whole branch into place.
const positions: Record<Design, [number, number]> = {
  basic: [0, 104],
  fancy: [-54, 179],
  ribbon: [54, 179],
  bag: [0, 260],
  wooden: [0, 104],
  mechanical: [-54, 179],
  electronic: [-103, 263],
  swiftMill: [54, 179],
  bigChute: [103, 263],
  axe: [0, 104],
  pickaxe: [-54, 179],
  saw: [54, 179],
  scissors: [-103, 263],
  screwdriver: [0, 263],
  iron: [103, 263],
  cane: [0, 104],
  sword: [-54, 179],
  bow: [54, 179],
  shotgun: [-103, 263],
  grenade: [103, 263],
  barricade: [0, 104],
  trap: [-62, 210],
  turret: [62, 210],
  walk: [0, 104],
  sled: [-62, 210],
  shoes: [62, 210],
}
function position(family: Family, x: number, r: number) {
  const a = (arms.indexOf(family) * Math.PI) / 3
  const left = 50 + (x * Math.cos(a) + r * Math.sin(a)) / 8,
    top = 50 + (x * Math.sin(a) - r * Math.cos(a)) / 8
  // Align the same fraction of each tooltip with its node to keep it over the glass.
  return '--x:' + left.toFixed(2) + '%;left:var(--x);top:' + top.toFixed(2) + '%'
}
function filigree() {
  let crystals = ''
  for (let i = 0; i < 6; i++) {
    const tip = '<path d="M0 -324L-8 -295L0 -278L8 -295ZM0 -281V-318" />'
    const ribs = Array.from({ length: 2 }, (_, m) => {
      const twigs = [48, 128, 201, 276]
        .map(
          (r) =>
            '<g transform="translate(0 -' +
            r +
            ')"><path d="M0 0L25 -18L28 -28L17 -25ZM11 -9L23 -21M3 -6L4 -19L10 -25L11 -15Z"/></g>',
        )
        .join('')
      return (
        '<g transform="scale(' +
        (m ? -1 : 1) +
        ' 1)"><path d="M0 -105L54 -179L118 -287M0 -155L62 -210L85 -246" fill="none" stroke-width="2.5"/>' +
        twigs +
        '<g transform="translate(54 -179) rotate(27)">' +
        twigs.substring(0, twigs.indexOf('<g transform="translate(0 -128)')) +
        '</g>' +
        '<path d="M23 -144L44 -156L38 -144ZM37 -175L40 -207L45 -193ZM54 -184L72 -201L87 -202L73 -192ZM93 -236L102 -257L91 -253ZM118 -287L118 -266L108 -258Z"/></g>'
      )
    }).join('')
    crystals +=
      '<g transform="rotate(' +
      60 * i +
      ')"><path d="M0 0L-3 -84L0 -307L3 -84Z" stroke-width="2"/>' +
      ribs +
      tip +
      '</g>'
  }
  const lines = designIds
    .map((k) => {
      const { family, requires } = designs[k]
      const parent = requires.find((id) => designs[id].family === family)
      const [px, py] = parent ? positions[parent] : [0, 0]
      const [x, y] = positions[k]
      // The short arms share a little more stem before the second fork.
      const bend = y === 210 ? 'V-155' : ''
      const path = `M${px} ${-py}${bend}L${x} ${-y}`
      return `<path data-line="${k}" transform="rotate(${arms.indexOf(family) * 60})" d="${path}"/>`
    })
    .join('')
  return (
    '<svg class="tendrils" viewBox="0 0 800 800" aria-hidden="true"><defs><radialGradient id="ice"><stop stop-color="#fff"/><stop offset=".67" stop-color="#ccf7ff"/><stop offset="1" stop-color="#6cb1ff"/></radialGradient></defs><g transform="translate(400 400)" stroke-linejoin="round" stroke-linecap="round" stroke="#e3fbff" fill="url(#ice)">' +
    crystals +
    '<g stroke="none" fill="none">' +
    lines +
    '</g></g></svg>'
  )
}
function nodes() {
  const buttons = designIds
    .map((k) => {
      const d = designs[k]
      const [x, y] = positions[k]
      const label = d.name + (d.price ? ' · ' + points(d.price) : '')
      return (
        '<button class="node" data-node="' +
        k +
        '" aria-label="' +
        d.name +
        '" style="' +
        position(d.family, x, y) +
        ';--delay:' +
        Math.round(y * 2.4) +
        'ms">' +
        '<span class="crystal">' +
        icon(k) +
        '</span><span class="pin-state"></span><span class="tooltip">' +
        label +
        '</span></button>'
      )
    })
    .join('')
  const labels = arms
    .map((f) => '<span class="arm" style="' + position(f, 0, 361) + '">' + f + '</span>')
    .join('')
  return (
    filigree() +
    labels +
    buttons +
    '<span class="center-gem">' +
    icon('flake') +
    '<strong id="central-points"></strong></span>'
  )
}

function state(s: World, k: Design) {
  if (s.owned.includes(k)) return 'owned'
  if (s.chosen[k]) return 'tonight'
  if (designs[k].requires.some((id) => !known(s, id))) return 'locked'
  return price(s, k) > s.bank ? 'unaffordable' : 'available'
}

type NodeState = ReturnType<typeof state>

function badge(mode: NodeState, cost: number) {
  switch (mode) {
    case 'available':
      return ''
    case 'owned':
      return icon('tick')
    case 'tonight':
      return icon('undo')
    case 'locked':
      return icon('lock')
    case 'unaffordable':
      return String(cost)
  }
}

function legend() {
  const sample = (mode: 'available' | 'tonight' | 'owned', label: string) =>
    '<div><i aria-hidden="true" class="node ' +
    mode +
    '"><span class="crystal"></span><span class="pin-state">' +
    badge(mode, 0) +
    '</span></i>' +
    label +
    '</div>'
  return (
    sample('available', 'Available') + sample('tonight', 'Proposed') + sample('owned', 'Unlocked')
  )
}

// The first suggestion can take the last slot at the current price.
function reserveCost(s: World, id: Design) {
  const designOrder = [...s.designOrder]
  designOrder[nextDesign(s)] = id
  return { ...s, designOrder, bank: s.bank - price(s, id) }
}
function mobilityPick(s: World) {
  return known(s, 'walk') ? 'sled' : 'walk'
}
function sledTip(s: World) {
  const id = mobilityPick(s)
  const chosen = known(s, 'sled')
  const cost = price(s, id)
  const tip =
    id === 'walk'
      ? 'Unlock Walk faster first, then get the Sled for ' +
        points(price(reserveCost(s, id), 'sled')) +
        '.'
      : chosen
        ? 'Craft it tomorrow at the Workbench.'
        : cost > s.bank
          ? 'Save your points for another night.'
          : 'Unlock tonight and craft it tomorrow.'
  return (
    '<div class="eyebrow">' +
    (chosen ? 'Bought tonight' : 'Recommended upgrade') +
    '</div><button class="suggestion" data-select="' +
    id +
    '">' +
    icon(id) +
    designs[id].name +
    ' <b>' +
    (chosen ? icon('tick') : points(cost)) +
    '</b></button><p>' +
    tip +
    ' Haul ' +
    tune.sledCapacity +
    ' items in one trip.</p>'
  )
}

function lastNightPicks(s: World) {
  const toy = (['mechanical', 'electronic'] as const).find((id) => !buyBlock(s, id))
  const gear = designIds
    .filter(
      (id) =>
        (designs[id].family === 'Weapons' || designs[id].family === 'Defenses') && !buyBlock(s, id),
    )
    .sort((a, b) => price(s, b) - price(s, a))

  // Reserve the recipe's slot when possible, including any price rise on the next purchase.
  if (toy) {
    const afterToy = reserveCost(s, toy)
    const pair = gear.find((id) => !buyBlock(afterToy, id))
    if (pair) return { gear: pair, toy }
  }
  return { gear: gear[0], toy }
}

function christmasEve(s: World, saving: number) {
  const { gear, toy } = lastNightPicks(s)
  function suggestion(id: Design) {
    return (
      '<button class="suggestion" data-select="' +
      id +
      '">' +
      icon(id) +
      designs[id].name +
      '<b>' +
      (id === toy ? '−' + saving + ' toys · ' : '') +
      points(price(s, id)) +
      '</b></button>'
    )
  }
  return (
    (gear || toy ? '<div class="eyebrow">Recommended</div>' : '') +
    (gear ? suggestion(gear) : '') +
    (toy ? suggestion(toy) : '') +
    '<p>Fill every order or prepare to fight Santa.</p>'
  )
}

function tomorrow(s: World, crew: number) {
  const day = s.day + 1
  const mechanical = known(s, 'mechanical')
  const electronic = known(s, 'electronic')
  const goal = (robots: boolean, consoles: boolean) =>
    orderGoal(day, crew, robots, consoles, s.difficulty)
  const base = goal(false, false)
  const target = goal(mechanical, electronic)
  const remaining = s.orders.reduce((n, o) => n + o.qty - o.done, 0)
  const heading =
    '<h3>' +
    (day === 5 ? 'Christmas Eve' : 'Tomorrow’s order') +
    '</h3>' +
    '<div id="tomorrow">Up to ' +
    (target < base ? '<s aria-hidden="true">' + base + '</s> ' : '') +
    '<strong>' +
    target +
    '</strong> new toys</div>' +
    (remaining ? '<small>Plus ' + count(remaining, 'unfinished toy') + '</small>' : '')
  if (day === 2) return heading + sledTip(s)

  const minimum = goal(true, true)
  const each = base - goal(true, false)
  if (day === 5) return heading + christmasEve(s, each)

  function recipe(id: 'mechanical' | 'electronic') {
    const applied = known(s, id)
    return (
      '<button class="suggestion' +
      (applied ? ' applied' : '') +
      '" data-select="' +
      id +
      (applied ? '" aria-label="' + designs[id].name + ' applied, ' + each + ' fewer toys' : '') +
      '">' +
      icon(id) +
      designs[id].name +
      '<b>' +
      (applied ? icon('tick') : '') +
      '−' +
      each +
      ' toys</b></button>'
    )
  }
  const hint = !known(s, 'pickaxe')
    ? '<small>Start with the <button data-select="pickaxe">Pickaxe ↗</button></small>'
    : !mechanical
      ? '<small>Unlock Mechanical toys first.</small>'
      : ''
  return (
    heading +
    '<div class="eyebrow">' +
    (target === minimum ? 'Order reduced' : 'Unlock to reduce the order') +
    '</div>' +
    recipe('mechanical') +
    recipe('electronic') +
    hint
  )
}

function pricingNote(s: World) {
  const i = nextDesign(s)
  if (i < pricing[0].until - 2) return ''
  const level = pricing.findIndex((tier) => i < tier.until)
  if (level < 0) return '<small>All designs chosen.</small>'
  const current = premium(i)
  const next = pricing[level + 1]
  const when = pricing[level].until + 1
  const today = current
    ? 'Prices include +' + current + ' points.'
    : 'Base prices through design ' + (when - 1) + '.'
  const change = next ? '<br>Design ' + when + ' onward · +' + next.extra + ' each.' : ''
  return '<small class="rates">' + today + change + '</small>'
}

function preview(s: World, k: Design) {
  const d = designs[k],
    purchase = s.chosen[k],
    owned = s.owned.includes(k)
  const quoted = price(s, k)
  const blocked = purchase ? undoBlock(s, k) : buyBlock(s, k)
  const name = owned
    ? 'Owned'
    : purchase
      ? 'Chosen tonight · ' + purchase
      : state(s, k) === 'unaffordable'
        ? 'Cost'
        : blocked
          ? 'Locked'
          : 'Available'
  const install =
    d.station === 'wrap' ? 'Wrapping table' : d.station === 'mill' ? 'Magic Mill' : 'Workbench'
  const station = d.station
    ? '<span class="location">' +
      icon(d.station === 'mill' ? 'mill' : d.station === 'wrap' ? 'basic' : 'hammer') +
      (d.station === 'bench' ? 'Craft at the ' : owned ? 'At the ' : 'Upgrades the ') +
      install +
      '</span>'
    : ''
  const cost = gearIds.some((g) => g === k)
    ? '<span class="unit-cost">' + stockText(crafts[k as Gear]) + ' per unit</span>'
    : ''
  const needs = d.requires
    .filter((id) => !s.owned.includes(id))
    .map(
      (id) =>
        '<button data-select="' +
        id +
        '" class="' +
        (known(s, id) ? 'positive' : '') +
        '">' +
        designs[id].name +
        ' ↗</button>',
    )
    .join(' ')
  const children = designIds.filter((id) => s.chosen[id] && designs[id].requires.includes(k))
  const dependent =
    purchase && children.length
      ? '<p>Undo first ' +
        children
          .map((id) => '<button data-select="' + id + '">' + designs[id].name + ' ↗</button>')
          .join(' ') +
        '</p>'
      : ''
  const blockedLabel =
    blocked && !owned && !purchase
      ? blocked.startsWith('Requires')
        ? 'Prerequisite needed'
        : blocked
      : ''
  let action = ''
  if (!owned) {
    action = purchase
      ? '<button data-undo="' +
        k +
        '" class="undo"' +
        (blocked ? ' disabled' : '') +
        '>Undo · +' +
        points(quoted) +
        '</button>'
      : '<button data-buy="' +
        k +
        '" data-price="' +
        quoted +
        '" class="gold"' +
        (blocked ? ' disabled' : '') +
        '>' +
        (blockedLabel || 'Unlock · ' + points(quoted)) +
        '</button>'
  }
  return (
    '<header>' +
    icon(k) +
    '<div><h2>' +
    d.name +
    '</h2><small>' +
    name +
    (quoted ? ' · ' + points(quoted) : '') +
    '</small></div></header>' +
    '<p>' +
    (k === 'electronic' ? icon('wisp') + ' ' : '') +
    keyHint(d.effect) +
    '</p>' +
    (d.family === 'Defenses' ? '<p>Build at the Workbench · Carry · Place</p>' : '') +
    station +
    cost +
    (needs ? '<p>Requires ' + needs + '</p>' : '') +
    dependent +
    action
  )
}

function frame(s: World) {
  return (
    '<div id="bedroom"></div><div class="night-head">' +
    '<span>' +
    icon('moon') +
    ' Night ' +
    s.day +
    '</span><h1 class="etching">Dream Upgrades</h1>' +
    '<div class="bank"><span>' +
    icon('star') +
    '<b id="team-points"></b></span><div id="rates"></div></div></div>' +
    '<div id="branches">' +
    nodes() +
    '</div>' +
    '<section id="plan" class="plaque panel"></section>' +
    '<section id="planning" class="plaque panel" aria-live="polite"></section>' +
    '<section id="night-go"><div id="sleepers"></div><button data-ready class="gold">Ready for dawn</button></section>' +
    '<section id="key" aria-label="Upgrade key">' +
    legend() +
    '</section>'
  )
}

export function snowflake(send: Send) {
  const host = el('#snowflake')
  let selected: Design = 'walk'
  let drawn = -1,
    lastState = '',
    lastVotes = '',
    lastCrew = ''
  function choose(k: Design) {
    selected = k
    lastState = ''
  }
  host.onclick = (e) => {
    const button = (e.target as Element).closest('button')
    if (!button || button.disabled) return
    const d = button.dataset
    if (d.node || d.select) choose((d.node ?? d.select) as Design)
    else if (d.buy) send({ key: 'buy', choice: d.buy, price: Number(d.price) })
    else if (d.undo) send({ key: 'undo', choice: d.undo })
    else if ('ready' in d) send({ key: 'ready' })
  }
  function update(s: World, p: Elf) {
    if (drawn !== s.round) {
      host.innerHTML = frame(s)
      drawn = s.round
      const picks = s.day === 4 ? lastNightPicks(s) : undefined
      selected =
        s.day === 1
          ? mobilityPick(s)
          : (picks?.gear ?? picks?.toy ?? designIds.find((k) => !buyBlock(s, k)) ?? 'sled')
      lastState = lastVotes = lastCrew = ''
    }
    const crew = Object.values(s.players)
      .filter((q) => q.connected)
      .sort((a, b) => a.i - b.i)
    const sleepers = crew.slice(0, 2).map((q) => q.i)
    if (lastCrew !== sleepers.join()) {
      lastCrew = sleepers.join()
      paintCabin(el('#bedroom'), sleepers)
    }
    const voting = crew.map((q) => q.i + (q.ready ? 'yes' : 'no')).join('')
    if (lastVotes !== voting) {
      lastVotes = voting
      html(el('#sleepers'), votes(s))
      const btn = el('button[data-ready]')
      txt(btn, p.ready ? 'Ready · Undo' : 'Ready for dawn')
      btn.className = p.ready ? 'chosen' : 'gold'
    }
    const status = selected + ' ' + s.bank + JSON.stringify([s.chosen, s.designOrder, crew.length])
    if (lastState === status) return
    lastState = status
    txt(el('#team-points'), s.bank + ' team ' + (s.bank === 1 ? 'point' : 'points'))
    html(el('#rates'), pricingNote(s))
    txt(el('#central-points'), String(s.bank))
    for (const k of designIds) {
      const node = el('[data-node="' + k + '"]'),
        mode = state(s, k)
      const cost = price(s, k)
      const detail =
        mode === 'tonight'
          ? 'chosen by ' + s.chosen[k]
          : mode === 'owned'
            ? 'Owned'
            : (buyBlock(s, k) ?? 'Available') + ' · ' + points(cost)
      node.className = 'node ' + mode + (selected === k ? ' selected' : '')
      node.setAttribute('aria-pressed', String(selected === k))
      const label = designs[k].name + ' · ' + detail
      node.setAttribute('aria-label', label)
      txt(node.querySelector('.tooltip')!, label)
      html(node.querySelector('.pin-state')!, badge(mode, cost))
      el('[data-line="' + k + '"]').setAttribute('class', mode)
    }
    html(el('#plan'), preview(s, selected))
    html(el('#planning'), tomorrow(s, crew.length))
  }
  return { update }
}
