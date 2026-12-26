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
import { paintCabin } from './cabin.ts'
import { icon } from './icons.ts'
import { el, html, points, txt, votes, type Send } from './signs.ts'

const arms: Family[] = ['Wrapping', 'Toys', 'Tools', 'Weapons', 'Defenses', 'Mobility']
// Position forks independently of the prerequisite graph. For example both
// advanced toy recipes point across the glass to Pickaxe on the Tools arm.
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
  return 'left:' + left.toFixed(2) + '%;top:' + top.toFixed(2) + '%'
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
      const [x, y] = positions[k],
        a = arms.indexOf(designs[k].family) * 60
      return (
        '<path data-line="' +
        k +
        '" transform="rotate(' +
        a +
        ')" d="M0 0V-105L' +
        x * 0.52 +
        ' -' +
        (y * 0.55 + 47) +
        'L' +
        x +
        ' -' +
        y +
        '"/>'
      )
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
  return s.owned.includes(k)
    ? 'owned'
    : s.chosen[k]
      ? 'tonight'
      : buyBlock(s, k)
        ? 'locked'
        : 'available'
}

function tomorrow(s: World, crew: number) {
  if (s.day === 1) {
    const sled = known(s, 'sled')
    return (
      '<h3>' +
      (sled ? 'Sled chosen' : 'Try the sled') +
      '</h3><p>' +
      (sled
        ? 'Craft a sled at the Workbench. Push it with G or hop on with V.'
        : 'Load up at Timber Run, ride downhill and press E near the chest to unload everything.') +
      '</p><small>Make an axe at the Workbench with 2 sticks and 1 stone.</small>'
    )
  }
  const day = s.day + 1
  const mechanical = known(s, 'mechanical')
  const electronic = known(s, 'electronic')
  const target = orderGoal(day, crew, mechanical, electronic, s.difficulty)
  const each =
    orderGoal(day, crew, false, true, s.difficulty) - orderGoal(day, crew, true, true, s.difficulty)
  const tip =
    mechanical && electronic
      ? 'Your crew can make robots and consoles, so Santa asks for ' + 2 * each + ' fewer toys.'
      : mechanical || electronic
        ? (mechanical
            ? 'Learn to make consoles with Electronic toys.'
            : 'Learn to make robots with Mechanical toys.') +
          ' Santa will ask for ' +
          each +
          ' fewer toys tomorrow.'
        : 'Learn to make robots or consoles. Each new recipe means ' +
          each +
          ' fewer toys to deliver tomorrow.'
  return (
    '<h3 id="tomorrow" aria-live="polite">Tomorrow · up to ' +
    target +
    ' new toys</h3>' +
    '<p>' +
    tip +
    '</p>'
  )
}
function pricingNote(s: World) {
  const i = nextDesign(s)
  if (i < pricing[0].until - 2) return '<small>Unspent points carry forward.</small>'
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
    d.effect +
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
    '<span>' +
    icon('star') +
    '<b id="team-points"></b></span></div>' +
    '<div id="branches">' +
    nodes() +
    '</div>' +
    '<section id="plan" class="plaque panel"></section>' +
    '<section id="planning"></section><section id="night-go"><div id="sleepers"></div><button data-ready class="gold">Ready for dawn</button></section>' +
    '<section id="key"><span><i></i> Available</span><span><i>' +
    icon('tick') +
    '</i> Owned</span><span><i>' +
    icon('star') +
    '</i> Tonight</span><span><i>' +
    icon('lock') +
    '</i> Locked</span></section>'
  )
}

export function snowflake(send: Send) {
  const host = el('#snowflake')
  let selected: Design = 'sled'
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
      selected = s.day === 1 ? 'sled' : (designIds.find((k) => !buyBlock(s, k)) ?? 'sled')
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
    txt(el('#central-points'), String(s.bank))
    for (const k of designIds) {
      const node = el('[data-node="' + k + '"]'),
        mode = state(s, k)
      node.className = 'node ' + mode + (selected === k ? ' selected' : '')
      node.setAttribute('aria-pressed', String(selected === k))
      node.setAttribute(
        'aria-label',
        designs[k].name + ' · ' + (mode === 'tonight' ? 'chosen by ' + s.chosen[k] : mode),
      )
      txt(
        node.querySelector('.tooltip')!,
        designs[k].name +
          (s.chosen[k]
            ? ' · ' + s.chosen[k]
            : mode === 'owned'
              ? ' · Owned'
              : ' · ' + points(price(s, k))),
      )
      html(
        node.querySelector('.pin-state')!,
        mode === 'available'
          ? ''
          : icon(mode === 'locked' ? 'lock' : mode === 'owned' ? 'tick' : 'star'),
      )
      el('[data-line="' + k + '"]').setAttribute('class', mode)
    }
    html(el('#plan'), preview(s, selected))
    html(
      el('#planning'),
      tomorrow(s, crew.length) +
        '<small class="planning-vote">Anyone can undo tonight’s choices. Changes reset ready votes.</small>' +
        pricingNote(s),
    )
  }
  return { update }
}
