import {
  designs,
  designFamilies as branches,
  designIds,
  treeCost,
  upgradePrice,
  type Family,
} from '../game/designs.ts'
import type { Result } from '../game/forecast-worker.ts'
import { creature } from '../game/combat.ts'
import { crowDamage } from '../game/crows.ts'
import { enemyDamage, gatePackSize } from '../game/difficulty.ts'
import { sampleSize, upgradePlan, type Forecast, type Scenario } from '../game/forecast.ts'
import { ingredients, productIds, products, stockText, type Ingredient } from '../game/items.ts'
import { openFlank } from '../game/terrain.ts'
import { shotgun } from '../game/shotgun.ts'
import {
  reinforcements,
  santaStats,
  santaHit,
  toyFields,
  type Preset,
  type Rules,
  type Setting,
} from '../game/tuning.ts'
import { icon } from './icons.ts'
import {
  describe,
  display,
  presetLabel,
  sections,
  titleCase,
  type Difference,
  type Section,
} from './tuning-controls.ts'

export type Chart = {
  scenario: Scenario
  live: Rules
  rules: Rules
  section: Section
  day: number
  branch: number
  changes: Difference[]
  preview: Forecast
  baseline: Forecast
}
const seconds = (ms: number) => Math.round(ms / 1000) + 's'
const percent = (n: number) => Math.round((n / sampleSize) * 100)
const dot = (k: string) => `<i class="t-swatch t-${k}"></i>`
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
const fmt = (n: number) => n.toLocaleString('en-US')
const selected = (n: number) => (n > 0 ? '+' + n : String(n))
function delta(value: number, old: number) {
  const diff = Math.round((value - old) * 10) / 10
  return diff ? `<small class="t-diff">${selected(diff)} vs live</small>` : ''
}

function meter(value: number, max: number, old?: number, kind = '') {
  const width = (n: number) => Math.min(100, Math.max(0, (100 * n) / Math.max(1, max)))
  return `<span class="t-meter ${kind}"><i style="width:${width(value)}%"></i>${old !== undefined && old !== value ? `<b title="Live · ${old}" style="left:${width(old)}%"></b>` : ''}</span>`
}

type Bar = {
  label: string
  values: [string, number][]
  live: number
  hint: string
  edited?: boolean
}

function bars(data: Bar[], index: number, action: 'day' | 'crew' | 'branch', compare: boolean) {
  const totals = data.map((d) => sum(d.values.map(([, n]) => n)))
  const max = Math.max(1, ...totals, ...data.map((d) => d.live))
  const h = (n: number) => (100 * n) / max + '%'
  return `<div class="t-bars">${data
    .map((d, i) => {
      const hint = d.hint + (compare ? ' · Live ' + fmt(d.live) : '')
      return `<button data-${action}="${i + 1}" class="t-column" title="${hint}" aria-label="${hint}" aria-pressed="${i + 1 === index}">
      <span class="t-well"><b style="bottom:${h(totals[i])}">${fmt(totals[i])}</b>
      ${d.values
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `<i class="t-${k}" style="height:${h(n)}"></i>`)
        .join('')}
      ${compare && d.live !== totals[i] ? `<i class="t-mark" style="bottom:${h(d.live)}"></i>` : ''}</span>
      <span class="t-x ${d.edited ? 't-edited' : ''}">${d.label}</span>
    </button>`
    })
    .join('')}</div>`
}
function legend(rows: string[], compare: boolean) {
  return `<div class="t-legend">${rows.join('')}${compare ? '<span><i class="t-live-key"></i> Live total</span>' : ''}</div>`
}

function costPlate({ rules, live }: Chart) {
  const longest = Math.max(
    ...productIds.map((k) => Math.max(rules[`${k}_seconds`], live[`${k}_seconds`])),
  )
  return `<section class="t-plate t-costs"><h3>Build costs<small>Per toy · base mill</small></h3>
    ${productIds
      .map((k) => {
        const time = `${k}_seconds` as const
        return `<button class="t-cost" data-jump="${time}" title="Edit ${products[k].name.toLowerCase()} recipe">
      <span>${icon(k)} ${products[k].order}</span>
      <span>${toyFields[k]
        .map((item) => {
          const key = `${k}_${item}` as Setting
          return `<span class="${rules[key] !== live[key] ? 't-dirty-ink' : ''}" title="${ingredients[item].plural}">${rules[key]}${icon(item)}</span>`
        })
        .join('')}</span>
      ${meter(rules[time], longest, live[time], 't-' + k)}
      <b class="${rules[time] !== live[time] ? 't-dirty-ink' : ''}">${rules[time]}s</b></button>`
      })
      .join('')}</section>`
}

function supplyPlate({ preview: f, baseline, scenario }: Chart) {
  const ids: Ingredient[] = ['wood', 'stick', 'berry', 'cone', 'ore', 'wisp', 'stone']
  const converted = sum(f.shifts.map((d) => d.craftWood))
  const logs = sum(f.shifts.map((d) => d.redwoodWood))
  return `<section class="t-plate t-supply"><h3>Yard supplies<small>Used / base supply</small></h3>
    ${ids
      .map((k) => {
        const n = f.used[k],
          max = f.supply[k]
        const name = titleCase(ingredients[k].plural)
        const extra = k === 'wood' ? f.extraTimber : k === 'stick' ? f.extraSticks : 0
        return `<div class="t-stock" title="${name} · ${n} used including tools · ${max} base${extra ? ' + ' + extra + ' from trees' : ''} · Live usage ${baseline.used[k]}">
        <span>${icon(k)} ${name}</span>${meter(n, max, baseline.used[k], n > max ? 't-over' : n >= max * 0.8 && n > 0 ? 't-close' : '')}
        <span><b>${n}</b> / ${max}</span>
      </div>`
      })
      .join('')}
    ${stockText(f.windfall) ? `<p><b class="t-dirty-ink">Valley depleted.</b> The planner added ${stockText(f.windfall)} on the trail.</p>` : ''}
    <p>${f.extraSticks ? `${f.extraTimber ? logs + ' / ' + f.extraTimber + ' redwood logs · ' : ''}${converted} wood crafted · ${fmt(f.extraSticks)} tree sticks available` : 'Base supply excludes redwoods and saplings.'}
      ${scenario.crew < 2 ? 'Solo crews cannot lift for cones.' : ''}</p></section>`
}

function toys(chart: Chart) {
  const { scenario, preview, baseline, day, changes } = chart
  const { shifts } = preview
  const selected = shifts[day - 1]
  const total = sum(shifts.map((d) => d.requested))
  const live = sum(baseline.shifts.map((d) => d.requested))
  const compare = baseline.shifts.some((d, i) => d.requested !== shifts[i].requested)
  const data: Bar[] = shifts.map((d, i) => ({
    label: scenario.days === 5 ? 'Day ' + d.day : String(d.day),
    live: baseline.shifts[i].requested,
    values: productIds.map((k) => [k, d.toys[k]]),
    hint: `Day ${d.day} · ${d.requested} of ${d.target} target toys · ${productIds
      .filter((k) => d.toys[k])
      .map((k) => d.toys[k] + ' ' + products[k].order.toLowerCase())
      .join(' · ')}`,
    edited: changes.some((c) => c.key === 'target' + d.day || c.key === 'limit' + d.day),
  }))
  return `<section class="t-plot">
    <div class="t-plot-title"><h2>Toy orders by day</h2><span><b>${total}</b> toys ${delta(total, live)}</span></div>
    ${legend(
      productIds.map((k) => `<span>${dot(k)}${products[k].order}</span>`),
      compare,
    )}
    ${bars(data, day, 'day', compare)}
    <div class="t-day-info"><b>Day ${day}</b>
      ${selected.requested < selected.target ? `<span class="t-dirty-ink" title="The order planner reduced the target to fit time, tools and supplies">${selected.requested} / ${selected.target} target</span>` : ''}
      ${
        productIds
          .filter((k) => selected.toys[k])
          .map((k) => `<span title="${products[k].order}">${icon(k)} × ${selected.toys[k]}</span>`)
          .join('') || '<span>Catch up</span>'
      }
      <span class="t-end">${seconds(selected.millMs)} mill · ${selected.loads} trips</span>
    </div>
    </section><div class="t-plates">${costPlate(chart)}${supplyPlate(chart)}</div>`
}

function upgrades(chart: Chart) {
  const { preview, rules, live, branch } = chart
  const { crew } = chart.scenario
  const costs = (r: Rules) => treeCost(r.upgradeCostPercent, crew)
  const byBranch = (name: Family) =>
    designIds.filter((k) => designs[k].family === name && designs[k].price)
  const data: Bar[] = branches.map((name) => {
    const ids = byBranch(name)
    const total = sum(ids.map((k) => upgradePrice(k, rules.upgradeCostPercent, crew)))
    const paid = sum(
      ids
        .filter((k) => preview.shifts.some((d) => d.upgrades.includes(k)))
        .map((k) => upgradePrice(k, rules.upgradeCostPercent, crew)),
    )
    return {
      label: name,
      live: sum(ids.map((k) => upgradePrice(k, live.upgradeCostPercent, crew))),
      hint: `${name} · ${paid} of ${total} points spent`,
      values: [
        ['car', paid],
        ['floor', total - paid],
      ],
    }
  })
  const compare = rules.upgradeCostPercent !== live.upgradeCostPercent
  return `<section class="t-plot">
    <div class="t-plot-title"><h2>Snowflake upgrades</h2><span><b>${costs(rules)}</b> points ${delta(costs(rules), costs(live))}</span></div>
    ${legend([`<span>${dot('car')}Bought in preview</span>`, `<span>${dot('floor')}Other upgrades</span>`, `<span>${preview.score} points earned</span>`], compare)}
    ${bars(data, branch, 'branch', compare)}
    <div class="t-day-info t-upgrades"><b>${branches[branch - 1]}</b>${byBranch(
      branches[branch - 1],
    )
      .map((id) => {
        const name = designs[id].name
        const night = preview.shifts.find((d) => d.upgrades.includes(id))?.day
        const price = upgradePrice(id, rules.upgradeCostPercent, crew)
        const label = `${name} · ${price} ${price === 1 ? 'point' : 'points'}${night ? ' · Chosen night ' + night : ''}`
        return `<span title="${label}" aria-label="${label}">${icon(id)} ${price}${night ? ' ✓' : ''}</span>`
      })
      .join('')}</div></section>
    <div class="t-plates">${costPlate(chart)}${supplyPlate(chart)}</div>`
}

function wildlife(chart: Chart) {
  const { preview, baseline, scenario, rules, live, day } = chart
  const kinds = ['wolves', 'bears', 'raiders', 'crows'] as const
  const total = (d: Forecast['shifts'][number]) => sum(kinds.map((k) => d[k]))
  const compare = preview.shifts.some((d, i) => total(d) !== total(baseline.shifts[i]))
  const gate = openFlank('east') === 'east' ? 'East' : 'South'
  const pack = (crew: number, r: Rules) => gatePackSize(scenario.difficulty, crew, r)
  const data: Bar[] = preview.shifts.map((d, i) => ({
    values: kinds.map((k) => [k, d[k]]),
    live: total(baseline.shifts[i]),
    label: String(d.day),
    hint: `Day ${d.day} · ${kinds.map((k) => d[k] + ' ' + k).join(' · ')}`,
  }))
  return `<section class="t-plot">
    <div class="t-plot-title"><h2>Threats by day</h2><span><b>${pack(scenario.crew, rules) * rules.gateWaves}</b> wolves per raid</span></div>
    ${legend(
      kinds.map(
        (k) =>
          `<span>${dot(k)}${k === 'raiders' ? 'Gate wolves' : k === 'wolves' ? 'Trail wolves' : titleCase(k)}</span>`,
      ),
      compare,
    )}
    ${bars(data, day, 'day', compare)}
    <div class="t-day-info"><b>Day ${day}</b>${kinds.map((k) => `<span>${preview.shifts[day - 1][k]} ${k}</span>`).join('')}</div></section>
    <div class="t-plates">
      <section class="t-plate"><h3>Clean hits<small>Damage to an elf</small></h3>
       ${(
         [
           ['Wolf', creature.wolf.damage],
           ['Bear', creature.bear.damage],
           ['Crow', crowDamage],
           ['Minion', creature.minion.damage],
           ['Santa', santaHit(rules, scenario.crew)],
         ] as const
       )
         .map(([k, n]) => {
           const hit = enemyDamage(scenario.difficulty, n, rules)
           const old = enemyDamage(
             scenario.difficulty,
             k === 'Santa' ? santaHit(live, scenario.crew) : n,
             live,
           )
           return `<div class="t-stock"><span>${k}</span>${meter(hit, 100, old, hit >= 100 ? 't-over' : '')}<b>${hit} HP</b></div>`
         })
         .join('')}
       <p>One full bar is 100 HP. Speed is ${100 + rules.speedPercent}% of base.</p></section>
      <section class="t-plate"><h3>Gate raids<small>Wolves per gate</small></h3>
       ${[2, 4, 6, 8, 10].map((n) => `<div class="t-stock"><span>${n} elves</span>${meter(pack(n, rules), Math.max(pack(10, rules), pack(10, live)), pack(n, live))}<b>${pack(n, rules)}</b></div>`).join('')}
       <p>${pack(scenario.crew, rules) ? rules.gateChance + '% chance at dusk. ' + (rules.gateWaves === 2 ? gate + ' first, north halfway through.' : gate + ' gate only.') : 'Quiet at both gates.'}</p></section>
    </div>`
}

function santa(chart: Chart) {
  const {
    scenario: { crew, difficulty },
    rules,
    live,
  } = chart
  const hp = santaStats(rules, crew),
    old = santaStats(live, crew)
  const wave = reinforcements(rules, crew)
  const hits = Math.ceil((hp.maxHp - hp.retreat) / shotgun.damage)
  const data: Bar[] = Array.from({ length: 10 }, (_, i) => {
    const n = i + 1
    const { maxHp, retreat } = santaStats(rules, n)
    return {
      values: [
        ['floor', retreat],
        ['boss', maxHp - retreat],
      ],
      live: santaStats(live, n).maxHp,
      label: String(n),
      hint: `${n} ${n === 1 ? 'elf' : 'elves'} · ${fmt(maxHp)} HP · ${fmt(retreat)} retreat`,
    }
  })
  const compare = data.some((d) => d.live !== sum(d.values.map(([, n]) => n)))
  const stats = [
    ['Santa’s health', fmt(hp.maxHp) + ' HP'],
    ['Retreat threshold', fmt(hp.retreat) + ' HP'],
    ['Damage needed', fmt(hp.maxHp - hp.retreat) + ' HP'],
    ['Close shotgun hits', hits],
    ['Damage per hit', enemyDamage(difficulty, santaHit(rules, crew), rules) + ' HP'],
  ]
  const waves = [
    ['At arrival', crew === 1 ? 1 + Math.ceil(rules.extraEnemies / 2) : 2 + rules.extraEnemies],
    ['Reinforcement cap', wave.cap],
    ['First check', '14s'],
    ['Next checks', (wave.interval / 1000).toFixed(1) + 's'],
  ]
  const list = (rows: (string | number)[][]) =>
    rows.map(([name, n]) => `<div class="t-stat"><span>${name}</span><b>${n}</b></div>`).join('')
  return `<section class="t-plot">
    <div class="t-plot-title"><h2>Santa’s health by crew</h2><span><b>${fmt(hp.maxHp)}</b> HP ${delta(hp.maxHp, old.maxHp)}</span></div>
    ${legend([`<span>${dot('boss')}Damage needed</span>`, `<span>${dot('floor')}Retreat HP</span>`], compare)}
    ${bars(data, crew, 'crew', compare)}
    <div class="t-day-info"><b>${crew} ${crew === 1 ? 'elf' : 'elves'}</b><span>${hits} full hits · ${Math.ceil(hits / crew)} per elf if shared</span></div>
    </section><div class="t-plates"><section class="t-plate"><h3>Final fight</h3>${list(stats)}</section>
      <section class="t-plate"><h3>Minion waves</h3>${list(waves)}
        <p>One new minion per check while below the cap. Reinforcements scale down with the standing crew.</p></section></div>`
}

export function charts(c: Chart) {
  if (c.section === 'workshop') return upgrades(c)
  if (c.section === 'santa') return santa(c)
  if (c.section === 'wildlife') return wildlife(c)
  return toys(c)
}

export function review(changes: Difference[]) {
  const ids = new Set<Preset>(changes.map((c) => c.id))
  return `<div class="t-sheet"><div class="t-plot-title"><h2>Review all changes</h2><button data-charts>Back to charts</button></div>
    <p>Update Game applies everything listed here, including other players’ edits. Combat updates live. New orders and clocks start at dawn.</p>
    ${
      changes.length
        ? [...ids]
            .map(
              (id) => `<section><h3>${presetLabel(id)}</h3>
      ${changes
        .filter((c) => c.id === id)
        .map(
          (c) => `<div class="t-review-line">
      <button data-jump="${c.key}" data-preset="${id}"><span><small>${sections[c.section][0]}</small> ${describe(c.key)[0]}</span>
        <span>${display(c.key, c.live)} → <b>${display(c.key, c.draft)}</b></span></button>
      <button data-undo="${c.key}" data-preset="${id}" aria-label="Undo ${presetLabel(id)} · ${sections[c.section][0]} · ${describe(c.key)[0]}">${icon('undo')} Undo</button></div>`,
        )
        .join('')}</section>`,
            )
            .join('')
        : '<h3>All presets match the game.</h3>'
    }</div>`
}

export function simulation(
  result: Extract<Result, { outcomes: unknown }>,
  scenario: Scenario,
  rules: Rules,
  liveRules: Rules,
  section: Section,
) {
  const { outcomes: draft, baseline: live, fight, liveFight } = result
  const priority = new Set([...upgradePlan(scenario, rules), ...upgradePlan(scenario, liveRules)])
  const compared = (before: string, after: string) =>
    before === after ? after : `<small>${before} →</small> <b>${after}</b>`
  const purchases = `<section class="t-purchases">
    <h3>Upgrade timing <small>Live → draft</small></h3>
    <div class="t-purchase t-out-head"><span>Purchase order</span><span>Points</span><span>Mean night</span><span>Bought</span></div>
    ${[...priority]
      .map((k) => {
        const a = live.purchases[k],
          b = draft.purchases[k]
        const cost = (r: Rules) => String(upgradePrice(k, r.upgradeCostPercent, scenario.crew))
        return `<div class="t-purchase" data-purchase="${k}">
        <span>${icon(k)} ${designs[k].name}</span>
        <span>${compared(cost(liveRules), cost(rules))}</span>
        <span>${meter(b?.night ?? 0, scenario.days - 1, a?.night, 't-robot')}
          <span>${compared(a?.night.toFixed(1) ?? '—', b?.night.toFixed(1) ?? '—')}</span></span>
        <span>${compared(String(a?.count ?? 0), String(b?.count ?? 0))} / ${sampleSize}</span>
      </div>`
      })
      .join('')}
    <p>Bars show the average night among crews that bought each upgrade. The dark marker is the live average. Crews buy in order as points allow.</p>
  </section>`
  const verdict = (phase: string) =>
    phase === 'freedom' ? 'Retreat' : phase === 'defeat' ? 'Crew down' : 'Time limit'
  const duel = `<section class="t-fight">
    <h3>Santa’s siege <small>One scripted fight · unarmed</small></h3>
    ${[fight, liveFight]
      .map((r, i) => {
        const dealt = r.initial - r.remaining
        const total = r.initial - r.retreat
        return `<div class="t-duel"><b>${i ? 'Live' : 'Draft'}</b><span>${verdict(r.outcome)} · ${r.seconds.toFixed(1)}s</span>
        <span>${meter(dealt, total, undefined, r.outcome === 'freedom' ? '' : 't-over')}${fmt(dealt)} / ${fmt(total)} HP</span>
        <span>${r.revives} revives</span></div>`
      })
      .join('')}
    <p>The same crew dodges, slaps and revives for up to 750 seconds without upgrades. Bars show damage dealt toward retreat.</p>
  </section>`
  const gap = draft.complete - live.complete
  const max = Math.max(rules.shiftSeconds * 1000, ...draft.shifts.map((d) => d.slow))
  return `<div class="t-sheet t-results">
    <div class="t-plot-title"><h2>Simulated outcomes</h2><button data-charts>Back to charts</button></div>
    <p>${sampleSize} seasons · ${scenario.crew} ${scenario.crew === 1 ? 'elf' : 'elves'} · ${scenario.days} days · ${scenario.pace} pace · Assumes the crew survives each shift</p>
    ${section === 'santa' ? duel : ''}
    <div class="t-metrics">
      <div><span>All orders filled</span><b>${draft.complete} / ${sampleSize}</b><small>${gap ? selected(gap) + ' vs live' : 'Same as live'}</small></div>
      <div><span>Face Santa</span><b>${sampleSize - draft.complete} / ${sampleSize}</b><small>${draft.remaining.toFixed(1)} owed on average</small></div>
      <div><span>Toys delivered</span><b>${draft.delivered.toFixed(1)}</b><small>Average · ${live.delivered.toFixed(1)} live</small></div>
    </div>
    ${draft.windfalls || live.windfalls ? `<p><b class="t-dirty-ink">Supplies ran out.</b> The planner added trail bundles in ${draft.windfalls} of ${sampleSize} seasons (${live.windfalls} live).</p>` : ''}
    ${section === 'workshop' ? purchases : ''}
    ${section !== 'santa' ? duel : ''}
    <div class="t-out-row t-out-head"><span>Day</span><span>All caught up</span><span>Median time · slower 10%</span></div>
    ${draft.shifts
      .map(
        (d, i) => `<div class="t-out-row"><b>${i + 1}</b>
      <span>${meter(percent(d.onTime), 100, percent(live.shifts[i].onTime), d.onTime < sampleSize * 0.7 ? 't-close' : '')}<b>${percent(d.onTime)}%</b></span>
      <span><span class="t-zone">
        <i style="width:${(100 * d.slow) / max}%"></i><i style="width:${(100 * d.median) / max}%"></i>
        <b style="left:${(100 * rules.shiftSeconds * 1000) / max}%"></b>
      </span><b class="${d.slow > rules.shiftSeconds * 1000 ? 't-dirty-ink' : ''}">${seconds(d.median)} · ${seconds(d.slow)}</b></span>
    </div>`,
      )
      .join('')}
    <p>Each bar includes older orders. The dark marker shows the live on-time rate. The red line marks the ${rules.shiftSeconds}s bell.</p>
    ${section !== 'workshop' ? purchases : ''}
    <p>Same seeds for draft and live. Runs use the order planner, finite supplies and earned designs. Travel, pace and interruptions are estimates. The siege test is independent.</p>
  </div>`
}
