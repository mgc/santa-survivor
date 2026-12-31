import { keyHint } from './keys.ts'
import { consoleDay, robotDay } from '../game/campaign.ts'
import {
  buyBlock,
  designFamilies as arms,
  designIds,
  designs,
  known,
  priceFor,
  undoBlock,
  type Design,
  type Family,
} from '../game/designs.ts'
import { defenses } from '../game/items.ts'
import type { Elf } from '../game/player.ts'
import { rulesFor } from '../game/tuning.ts'
import { orderGoal } from '../game/planner.ts'
import { benchIds, benchCost } from '../game/recipes.ts'
import type { World } from '../game/world.ts'
import { tune } from '../game/rules.ts'
import { icon } from './icons.ts'
import { count, el, html, points, toySchedule, txt, votes, type Send } from './signs.ts'

// Coordinates along each arm, before rotating the whole branch into place.
const positions: Record<Design, [number, number]> = {
  basic: [0, 104],
  fancy: [-54, 179],
  ribbon: [54, 179],
  bag: [-103, 263],
  bigPresent: [103, 263],
  wooden: [0, 104],
  mechanical: [-54, 179],
  electronic: [-103, 263],
  swiftMill: [54, 179],
  bigChute: [103, 263],
  axe: [0, 104],
  pickaxe: [-54, 179],
  saw: [54, 179],
  scissors: [-103, 263],
  wand: [0, 263],
  cane: [0, 104],
  boneKnife: [-54, 179],
  bow: [54, 179],
  sword: [-103, 263],
  grenade: [0, 263],
  shotgun: [103, 263],
  barricade: [0, 104],
  // Three paths share this arm. Space the middle row far enough apart
  // for the square buttons to stay separate after the 240° rotation.
  trap: [-82, 194],
  recorder: [0, 194],
  armor: [82, 194],
  barrel: [-114, 276],
  fountain: [0, 276],
  turret: [114, 276],
  walk: [0, 104],
  sled: [-74, 229],
  skis: [0, 183],
  millinery: [0, 263],
  shoes: [74, 229],
}
function position(family: Family, x: number, r: number) {
  const a = (arms.indexOf(family) * Math.PI) / 3
  const left = 50 + (x * Math.cos(a) + r * Math.sin(a)) / 8,
    top = 50 + (x * Math.sin(a) - r * Math.cos(a)) / 8
  // Align the same fraction of each tooltip with its node to keep it over the glass.
  return '--x:' + left.toFixed(2) + '%;left:var(--x);top:' + top.toFixed(2) + '%'
}
function filigree() {
  const innerRib = (side: number) => `L${side * 62} -210L${side * 85} -246`
  let crystals = ''
  for (let i = 0; i < 6; i++) {
    const [fork, radius] = arms[i] === 'Defenses' ? positions.armor : [54, 179]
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
        ` 1)"><path d="M0 -105L${fork} -${radius}L118 -287M0 -155${innerRib(1)}" fill="none" stroke-width="2.5"/>` +
        twigs +
        `<g transform="translate(${fork} -${radius}) rotate(27)">` +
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
      // Route outer nodes with a direct link to the root along the inner rib.
      const outerTip = Math.abs(x) >= 103 && py === 104
      const bend = outerTip
        ? 'V-155' + innerRib(Math.sign(x))
        : y === 229
          ? `V-155L${Math.sign(x) * 62} -210`
          : ''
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
function nodes(s: World) {
  const buttons = designIds
    .map((k) => {
      const d = designs[k]
      const [x, y] = positions[k]
      const price = priceFor(s, k)
      const label = d.name + (price ? ' · ' + points(price) : '')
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
  return priceFor(s, k) > s.bank ? 'unaffordable' : 'available'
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

function mobilityPick(s: World) {
  return known(s, 'walk') ? 'sled' : 'walk'
}
function sledTip(s: World) {
  const id = mobilityPick(s)
  const chosen = known(s, 'sled')
  const cost = priceFor(s, id)
  const tip =
    id === 'walk'
      ? `Unlock ${designs.walk.name} first, then get the Sled for ${points(priceFor(s, 'sled'))}.`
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
  const recipe = (['mechanical', 'electronic'] as const).find((id) => !buyBlock(s, id))
  // After both recipe branches, give a crew saving for a faster workshop
  // a choice alongside the best gear it can afford with the same points.
  const workshop = recipe ?? (['swiftMill', 'bag'] as const).find((id) => !buyBlock(s, id))
  const gear = designIds
    .filter(
      (id) =>
        (designs[id].family === 'Weapons' || designs[id].family === 'Defenses') && !buyBlock(s, id),
    )
    .sort((a, b) => priceFor(s, b) - priceFor(s, a))

  if (recipe) {
    const pair = gear.find((id) => priceFor(s, id) + priceFor(s, recipe) <= s.bank)
    if (pair) return { gear: pair, workshop }
  }
  return { gear: gear[0], workshop }
}

function christmasEve(s: World, saving: number) {
  const { gear, workshop } = lastNightPicks(s)
  function suggestion(id: Design) {
    const fewer = (id === 'mechanical' || id === 'electronic') && saving
    return (
      '<button class="suggestion" data-select="' +
      id +
      '">' +
      icon(id) +
      designs[id].name +
      '<b>' +
      (fewer ? '−' + saving + (saving === 1 ? ' toy · ' : ' toys · ') : '') +
      points(priceFor(s, id)) +
      '</b></button>'
    )
  }
  return (
    (gear || workshop ? '<div class="eyebrow">Recommended</div>' : '') +
    (gear ? suggestion(gear) : '') +
    (workshop ? suggestion(workshop) : '') +
    '<p>Fill every order or prepare to fight Santa.</p>'
  )
}

function nextToyDesign(s: World) {
  if (s.days !== 12 || s.day + 1 < robotDay) return
  if (!known(s, 'pickaxe')) return 'pickaxe'
  if (!known(s, 'mechanical')) return 'mechanical'
  if (s.day + 1 >= consoleDay && !known(s, 'electronic')) return 'electronic'
}

function tomorrow(s: World, crew: number) {
  const day = s.day + 1
  const mechanical = known(s, 'mechanical')
  const electronic = known(s, 'electronic')
  const rules = rulesFor(s)
  const goal = (robots: boolean, consoles: boolean, change = 0) =>
    orderGoal(day, crew, robots, consoles, s.difficulty, s.days, rules, change)
  const range = (robots: boolean, consoles: boolean) => {
    const low = goal(robots, consoles, -rules.orderVariation)
    const high = goal(robots, consoles, rules.orderVariation)
    return low === high ? String(low) : low + '–' + high
  }
  const base = goal(false, false)
  const target = goal(mechanical, electronic)
  const remaining = s.orders.reduce((n, o) => n + o.qty - o.done, 0)
  const schedule = s.days === 12 && day >= 3 ? `<small>${toySchedule}</small>` : ''
  const heading =
    '<h3>' +
    (day === s.days ? 'Christmas Eve' : 'Tomorrow’s order') +
    '</h3>' +
    '<div id="tomorrow">' +
    (day > 3 && rules.orderVariation ? 'Target ' : 'Up to ') +
    (target < base ? '<s aria-hidden="true">' + range(false, false) + '</s> ' : '') +
    '<strong>' +
    range(mechanical, electronic) +
    '</strong> new toys</div>' +
    (remaining ? '<small>Plus ' + count(remaining, 'unfinished toy') + '</small>' : '') +
    schedule
  if (day === 2) return heading + sledTip(s)

  const minimum = goal(true, true)
  const each = base - goal(true, false)
  if (day === s.days) return heading + christmasEve(s, each)
  if (!each && s.days === 5)
    return heading + '<p>Toy designs add variety. Your order size stays the same.</p>'

  function recipe(id: 'mechanical' | 'electronic') {
    const applied = known(s, id)
    return (
      '<button class="suggestion' +
      (applied ? ' applied' : '') +
      '" data-select="' +
      id +
      (applied && each
        ? '" aria-label="' + designs[id].name + ' applied, ' + count(each, 'fewer toy')
        : '') +
      '">' +
      icon(id) +
      designs[id].name +
      '<b>' +
      (applied ? icon('tick') : '') +
      (each ? '−' + count(each, 'toy') : '') +
      '</b></button>'
    )
  }
  const hint = !known(s, 'pickaxe')
    ? '<small>Start with the <button data-select="pickaxe">Pickaxe ↗</button></small>'
    : !mechanical
      ? `<small>Unlock ${designs.mechanical.name} first.</small>`
      : ''
  let label = target === minimum ? 'Order reduced' : 'Unlock to reduce the order'
  if (!each) label = 'Toy designs'
  if (nextToyDesign(s)) label = 'Unlock for tomorrow'
  return (
    heading +
    '<div class="eyebrow">' +
    label +
    '</div>' +
    recipe('mechanical') +
    recipe('electronic') +
    hint
  )
}

function preview(s: World, k: Design) {
  const d = designs[k],
    purchase = s.chosen[k],
    owned = s.owned.includes(k)
  const quoted = priceFor(s, k)
  let effect = d.effect
  if (k === 'electronic') effect += ' Both need wisps from Wisp Fen at dusk.'
  if ((k === 'mechanical' || k === 'electronic') && rulesFor(s).lockedExtra)
    effect += ' Fewer basic orders from day 3.'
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
  const recipe = benchIds.find((g) => g === k)
  const cost = recipe ? '<span class="unit-cost">' + benchCost(recipe) + ' per unit</span>' : ''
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
    keyHint(effect) +
    '</p>' +
    (k === 'barrel' || defenses.some((kind) => kind === k)
      ? '<p>' + keyHint('Carry the kit outside. Press E to place.') + '</p>'
      : '') +
    station +
    cost +
    (needs ? '<p>Requires ' + needs + '</p>' : '') +
    dependent +
    action
  )
}

function frame(s: World) {
  return (
    '<div class="night-head">' +
    '<span>' +
    icon('moon') +
    ' Night ' +
    s.day +
    '</span><h1 class="etching">Slumber</h1>' +
    '<div class="bank"><span>' +
    icon('star') +
    '<b id="team-points"></b></span></div></div>' +
    '<div id="branches">' +
    nodes(s) +
    '</div>' +
    '<section id="plan" class="plaque panel"></section>' +
    '<section id="planning" class="plaque panel" aria-live="polite"></section>' +
    '<section id="night-go"><div id="dawn-countdown" role="timer" hidden></div><div id="sleepers"></div><button data-ready class="gold">Ready for dawn</button></section>' +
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
    lastVotes = ''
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
      const picks = s.day === s.days - 1 ? lastNightPicks(s) : undefined
      selected =
        s.day === 1
          ? mobilityPick(s)
          : (nextToyDesign(s) ??
            picks?.gear ??
            picks?.workshop ??
            designIds.find((k) => !buyBlock(s, k)) ??
            'sled')
      lastState = lastVotes = ''
    }
    const crew = Object.values(s.players)
      .filter((q) => q.connected)
      .sort((a, b) => a.i - b.i)
    const voting = crew.map((q) => q.i + (q.ready ? 'yes' : 'no')).join('')
    const countdown = el('#dawn-countdown')
    countdown.hidden = !s.deadline
    if (s.deadline)
      txt(countdown, 'Dawn in ' + Math.max(0, Math.ceil((s.deadline - s.now) / 1000)) + 's')
    if (lastVotes !== voting) {
      lastVotes = voting
      html(el('#sleepers'), votes(s))
      const btn = el('button[data-ready]')
      txt(btn, p.ready ? 'Ready · Undo' : 'Ready for dawn')
      btn.className = p.ready ? 'chosen' : 'gold'
    }
    const status =
      selected + ' ' + s.bank + JSON.stringify([s.chosen, s.chosenPrices, crew.length, rulesFor(s)])
    if (lastState === status) return
    lastState = status
    txt(el('#team-points'), s.bank + ' team ' + (s.bank === 1 ? 'point' : 'points'))
    txt(el('#central-points'), String(s.bank))
    for (const k of designIds) {
      const node = el('[data-node="' + k + '"]'),
        mode = state(s, k)
      const cost = priceFor(s, k)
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
