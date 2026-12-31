import { consoleDay, robotDay } from '../game/campaign.ts'
import { ingredientName, ingredients, productIds, products, type Ingredient } from '../game/items.ts'
import {
  bounds,
  builtIn,
  presets,
  ranges,
  toyFields,
  type Preset,
  type Rules,
  type Setting,
  type Tuning,
} from '../game/tuning.ts'
import { icon } from './icons.ts'

export const sections = {
  orders: ['Orders', 'parcel'],
  mix: ['Toy mix', 'robot'],
  workshop: ['Workshop', 'hammer'],
  wildlife: ['Wildlife', 'moon'],
  santa: ['Santa', 'threat'],
} as const
export type Section = keyof typeof sections

const labels = {
  upgradeCostPercent: ['Upgrade costs', '%'],
  shiftSeconds: ['Shift length', 's'],
  duskSeconds: ['Dusk length', 's'],
  goalPercent: ['Order increase', '%'],
  minExtraToys: ['Minimum extra toys'],
  finalPace: ['Christmas Eve pace', '%'],
  crewExponent: ['Crew scaling', '%'],
  pairCap: ['1–2 elf cap'],
  trioCap: ['3 elf cap'],
  secondPair: ['Day 2 · pair bonus'],
  secondTeam: ['Day 2 · larger crew bonus'],
  lockedExtra: ['Extra per locked family'],
  orderVariation: ['Day 4 onward · ± toys'],
  marginSeconds: ['Safety margin', 's'],
  reserveSeconds: ['Per future day', 's'],
  reserveCap: ['Reserve cap', 's'],
  robotLow: ['Robot share A', '%'],
  robotHigh: ['Robot share B', '%'],
  consoleLow: ['Console share A', '%'],
  consoleHigh: ['Console share B', '%'],
  carChance: ['Cars lead the mix', '%'],
  varietyChance: ['Swap car or train', '%'],
  birdEvery: ['Repeat bird every', 'days'],
  extraWood: ['Allow extra wood'],
  minWisps: ['Minimum wisps'],
  extraEnemies: ['Extra enemies'],
  speedPercent: ['Enemy speed', '%'],
  damagePercent: ['Enemy damage', '%'],
  gateWaves: ['Gate attacks'],
  gateChance: ['Raid chance', '%'],
  crewPerWolf: ['Elves per wolf'],
  earlyBear: ['Days 1–3', '%'],
  lateBear: ['Day 4 onward', '%'],
  crowChance: ['Timber Run', '%'],
  benchCrowChance: ['Workbench', '%'],
  santaSolo: ['Solo health', 'HP'],
  santaPair: ['Pair health', 'HP'],
  santaPerElf: ['Per extra elf', 'HP'],
  retreatPercent: ['Retreat at', '%'],
  santaDamage: ['Team hit', 'HP'],
  soloDamage: ['Solo hit', 'HP'],
  soloWaveSeconds: ['Solo interval', 's'],
  minionsPerElf: ['Minions per elf', '%'],
  waveSeconds: ['Base interval', 's'],
  waveExponent: ['Crew scaling', '%'],
} satisfies Record<keyof typeof ranges, [string, string?]>

const groups = {
  orders: [
    [
      'Order size',
      ['goalPercent', 'minExtraToys', 'crewExponent'],
      'Day 1 adds the minimum to the crew target. Solo starts at half the pair target rounded up, plus one. Later shifts use the larger of the percentage or minimum increase.',
    ],
    [
      'Shift clock',
      ['shiftSeconds', 'duskSeconds'],
      'Dusk is the final part of the shift. Clock changes start at dawn.',
    ],
    [
      'Small crews',
      ['pairCap', 'trioCap'],
      'On middle days, cap the adjusted base before bonuses. Set to 0 for no cap.',
    ],
    [
      'Extra deliveries',
      ['secondPair', 'secondTeam', 'lockedExtra', 'orderVariation'],
      'From day 3, each locked toy family adds extra basics. From day 4, the target can go up or down by the selected number of toys.',
    ],
    [
      'Planner time budget',
      ['marginSeconds', 'reserveSeconds', 'reserveCap', 'finalPace'],
      'Reserve time on middle days only. Christmas Eve assumes Swift Mill and Gift Bag when sizing the order.',
    ],
  ],
  mix: [
    [
      'Mechanical Robots',
      ['robotLow', 'robotHigh'],
      'From day 3 the planner picks A or B with equal odds for each unlocked family. Set both to 0 to skip it.',
    ],
    [
      'Game Consoles',
      ['consoleLow', 'consoleHigh'],
      `Save wisps for electronic toys. Later orders can include pairs of ${products.walkieTalkie.order}.`,
    ],
    [
      'Wooden Toys',
      ['carChance', 'varietyChance', 'birdEvery'],
      'Favor a bird on day 3. Set the repeat to 0 to stop there. The planner can substitute a feasible toy when supplies run short.',
    ],
  ],
  wildlife: [
    [
      'Combat',
      ['speedPercent', 'damagePercent', 'extraEnemies'],
      'Speed and damage also affect Santa. One extra enemy adds a trail wolf, three add a bear too. Solo gets one of each pair of siege guards.',
    ],
    [
      'Gate wolves',
      ['gateWaves', 'gateChance', 'crewPerWolf'],
      'One roll each dusk covers both gates. Wolves try the east gate, or the south if the east is shut. A second wave uses the north. Set elves per wolf to 0 for one per gate.',
    ],
    [
      'Bear chance',
      ['earlyBear', 'lateBear'],
      'Chance of a bear instead of a wolf at the northern trail.',
    ],
    [
      'Crow chance',
      ['crowChance', 'benchCrowChance'],
      'The ridge flock can appear between the first and last shifts. The Workbench chance rolls daily from day 4 in Quick Game or day 9 in 12 Days, until one attack starts.',
    ],
  ],
  santa: [
    [
      'Health by crew',
      ['santaSolo', 'santaPair', 'santaPerElf'],
      'Each elf above two adds health. The fight uses the crew counted at dawn.',
    ],
    [
      'Final fight',
      ['retreatPercent', 'santaDamage', 'soloDamage'],
      'Santa retreats at this share of his health. Enemy damage also scales his base hit.',
    ],
    [
      'Reinforcements',
      ['minionsPerElf', 'waveSeconds', 'waveExponent', 'soloWaveSeconds'],
      '100% means one minion per elf. Divide the interval by crew size raised to the scaling exponent. The first wave arrives after 14 seconds.',
    ],
  ],
} as const

export function sectionFor(key: Setting): Section {
  if (key.startsWith('target') || key.startsWith('limit')) return 'orders'
  for (const [section, set] of Object.entries(groups))
    if (set.some(([, keys]) => keys.some((k) => k === key))) return section as Section
  return 'workshop'
}

export const titleCase = (s: string) => s[0].toUpperCase() + s.slice(1)
export function presetLabel(id: Preset) {
  const [name, days] = id.split('-')
  return `${titleCase(name)} · ${days} days`
}
export function dayOf(key: Setting) {
  return Number(/^(?:target|limit)(\d+)$/.exec(key)?.[1]) || 0
}

export function describe(key: Setting): [string, string?] {
  if (Object.hasOwn(labels, key)) return labels[key as keyof typeof labels]
  const day = dayOf(key)
  if (day) return [`Day ${day} · ${key.startsWith('target') ? 'Base toys' : 'Base cap'}`]
  const [k, field] = key.split('_')
  const name = products[k as keyof typeof products].name
  return field === 'seconds'
    ? [name + ' · Build time', 's']
    : [name + ' · ' + ingredientName(field as Ingredient)]
}

export function display(key: Setting, value: number) {
  if (key === 'gateWaves') return ['None', 'One', 'Both'][value]
  if (key === 'extraWood') return value ? 'Can require' : 'Optional'
  const unit = describe(key)[1]
  return value + (unit ? (unit === '%' ? unit : ' ' + unit) : '')
}

export type Difference = { id: Preset; key: Setting; live: number; draft: number; section: Section }
export function differences(tuning: Tuning) {
  const changes: Difference[] = []
  for (const id of presets) {
    const live = tuning.active[id] ?? builtIn[id],
      draft = tuning.proposed[id]
    if (!draft) continue
    for (const key of Object.keys(live) as Setting[]) {
      if (draft[key] !== live[key])
        changes.push({ id, key, live: live[key], draft: draft[key], section: sectionFor(key) })
    }
  }
  const tabs = Object.keys(sections)
  return changes.sort(
    (a, b) =>
      presets.indexOf(a.id) - presets.indexOf(b.id) ||
      tabs.indexOf(a.section) - tabs.indexOf(b.section),
  )
}

function field(key: Setting, caption?: string) {
  const [label, unit] = describe(key)
  const [min, max] = bounds(key)
  const attributes = `min="${min}" max="${max}" step="1" data-field="${key}"`
  const choices =
    key === 'gateWaves'
      ? ['None', 'One wave', 'Two waves']
      : key === 'extraWood'
        ? ['Optional', 'Can require']
        : undefined
  return `<div class="t-field" data-setting="${key}">
      <div class="t-label"><label for="t-${key}">${caption ?? label}</label><span class="t-editor" hidden></span>
      <button class="t-old" data-undo="${key}" title="Undo this change" hidden></button></div>
      ${
        choices
          ? `<select id="t-${key}" data-field="${key}" aria-label="${label}">${choices.map((x, i) => `<option value="${i}">${x}</option>`).join('')}</select>`
          : `<div class="t-slider"><input type="range" ${attributes} aria-label="Adjust ${label}">
      <div class="t-value"><input id="t-${key}" type="number" inputmode="numeric" ${attributes} aria-label="${label}">${unit ? `<span>${unit}</span>` : ''}</div></div>`
      }
    </div>`
}

function group(title: string, fields: string, hint = '') {
  return `<section class="t-group"><h3>${title}</h3>${fields}${hint ? `<p>${hint}</p>` : ''}</section>`
}

export function controls(section: Section, day: number, days: number) {
  if (section === 'workshop') {
    return (
      group(
        'Snowflake',
        field('upgradeCostPercent'),
        'Prices round to the nearest point. Paid designs cost at least 1. Free designs stay free.',
      ) +
      group(
        'Yard supplies',
        field('extraWood', 'Redwoods & stick crafting') +
          field('minWisps') +
          `<div class="t-field" data-timber><label for="t-timber">Extra wood in preview only</label>
          <select data-scenario="timber" id="t-timber"><option value="saw">Buy a saw</option><option value="sticks">Use sticks only</option></select>
          <p hidden>A saw takes two elves. Solo previews use sticks.</p></div>`,
        'Extra wood lets the planner require a saw team or four sticks per wood. Wisps also scale with crew and unmet orders.',
      ) +
      productIds
        .map((k) =>
          group(
            icon(k) + products[k].name,
            field(`${k}_seconds`, 'Build time') +
              toyFields[k]
                .map((i) =>
                  field(`${k}_${i}` as Setting, icon(i) + titleCase(ingredients[i].plural)),
                )
                .join(''),
          ),
        )
        .join('')
    )
  }
  const daily =
    section === 'orders'
      ? group(
          `<span>Day ${day} <small>of ${days}</small></span><span class="t-step">
      <button data-day="${day - 1}" aria-label="Previous day" ${day === 1 ? 'disabled' : ''}>‹</button>
      <button data-day="${day + 1}" aria-label="Next day" ${day === days ? 'disabled' : ''}>›</button></span>`,
          field(`target${day}`, 'Base toys') + field(`limit${day}`, 'Base cap'),
          'Select a bar to edit a day. The cap applies after crew scaling, before extra toys.',
        )
      : ''
  return (
    daily +
    groups[section]
      .map(([name, keys, hint]) => {
        let text: string = hint
        if (days === 12 && keys[0] === 'robotLow')
          text = `A or B sets the share for unlocked robots. From day ${robotDay}, Santa requires at least one robot daily, even at 0%.`
        if (days === 12 && keys[0] === 'consoleLow')
          text = `From day ${consoleDay}, Santa requires at least one console daily, even at 0%. Bank wisps at dusk.`
        return group(name, keys.map((k) => field(k)).join(''), text)
      })
      .join('')
  )
}

// Keep the inputs in place as remote changes arrive. Replacing an active
// slider or number field here would lose pointer capture or the caret.
export function showValues(panel: HTMLElement, live: Rules, draft: Rules) {
  for (const row of panel.querySelectorAll<HTMLElement>('[data-setting]')) {
    const key = row.dataset.setting as Setting
    const changed = live[key] !== draft[key]
    row.classList.toggle('is-dirty', changed)
    const old = row.querySelector<HTMLButtonElement>('.t-old')!
    old.hidden = !changed
    if (changed) {
      old.textContent = `Live ${display(key, live[key])} ↶`
      old.setAttribute('aria-label', `Undo ${describe(key)[0]} to ${display(key, live[key])}`)
    }
    const [min, max] = bounds(key)
    row.style.setProperty('--fill', (100 * (draft[key] - min)) / (max - min) + '%')
    for (const input of row.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      '[data-field]',
    )) {
      if (input === document.activeElement && input.type === 'number' && input.dataset.typing)
        continue
      if (Number(input.value) !== draft[key] || !input.value) input.value = String(draft[key])
    }
  }
}
