import type { TuningEdit } from '../coop/tuning.ts'
import { campaignDays, type CampaignDays } from '../game/campaign.ts'
import { difficulties, type Difficulty } from '../game/difficulty.ts'
import { sampleSize, type Forecast, type Scenario } from '../game/forecast.ts'
import type { Query, Result } from '../game/forecast-worker.ts'
import {
  builtIn,
  preset,
  validSetting,
  type Preset,
  type Setting,
  type Tuning,
  type TuningView,
} from '../game/tuning.ts'
import { online, type World } from '../game/world.ts'
import { icon } from './icons.ts'
import { charts, review, simulation } from './tuning-charts.ts'
import {
  controls,
  dayOf,
  describe,
  differences,
  presetLabel,
  sectionFor,
  sections,
  showValues,
  titleCase,
  type Section,
} from './tuning-controls.ts'
import './tuner.css'

const shell = `<header class="t-head">
  <div class="t-brand"><span>${icon('swiftMill')}</span><div><h1 id="t-title">Tune Difficulty</h1>
  <div class="t-sync">Shared draft · <span data-online></span></div></div></div>
  <div class="t-choices" role="group" aria-label="Difficulty">
    ${difficulties.map((d) => `<button data-level="${d}">${titleCase(d)}</button>`).join('')}
  </div>
  <div class="t-choices" role="group" aria-label="Calendar">
    ${campaignDays.map((n) => `<button data-length="${n}">${n} days</button>`).join('')}
  </div>
  <div class="t-time"><small data-clock-phase></small><strong data-clock></strong></div>
  <button data-dismiss aria-label="Close difficulty tuning">×</button>
</header>
<div class="t-tools">
  <nav aria-label="Settings">
  ${Object.entries(sections)
    .map(
      ([key, [label, image]]) => `<button data-section="${key}">${icon(image)} ${label}</button>`,
    )
    .join('')}
  </nav>
  <div class="t-scenario">
    <span>Preview</span>
    <select data-scenario="crew" aria-label="Preview crew size">${Array.from({ length: 10 }, (_, i) => `<option value="${i + 1}">${i + 1} ${i ? 'elves' : 'elf'}</option>`).join('')}</select>
    <select data-scenario="strategy" aria-label="Preview toy designs">
      <option value="advanced">All toys</option><option value="mechanical">Up to robots</option><option value="wooden">Wooden only</option>
    </select>
    <select data-scenario="pace" aria-label="Simulation pace">
      <option value="learning">Learning</option><option value="steady">Steady</option><option value="fast">Fast</option>
    </select>
  </div>
</div>
<div class="t-main">
  <div class="t-edit">
    <div class="t-controls"></div>
    <div class="t-reset">
      <button data-defaults title="Propose original values for this preset">Use defaults</button>
      <button data-revert title="Undo all pending changes to this preset">Discard preset edits</button>
    </div>
  </div>
  <div class="t-board" aria-label="Difficulty preview"></div>
</div>
<footer class="t-foot">
  <div class="t-pending"><button data-review></button><span role="status" data-note></span></div>
  <button data-simulate><span>▶</span> Simulate</button>
  <button data-publish>${icon('tick')} Update Game</button>
</footer>`

const empty: Tuning = { active: {}, proposed: {} }
type Preview = { preview: Forecast; baseline: Forecast }
type Results = Extract<Result, { outcomes: unknown }>

export function difficultyTuner(
  send: (edit: TuningEdit) => void,
  presence: (view: TuningView | null) => void,
) {
  const dialog = document.createElement('dialog')
  dialog.id = 'tuner'
  dialog.setAttribute('aria-labelledby', 't-title')
  dialog.innerHTML = shell
  document.body.append(dialog)
  const find = <T extends HTMLElement = HTMLElement>(selector: string) =>
    dialog.querySelector<T>(selector)!
  const action = (selector: string) => find<HTMLButtonElement>(selector)
  const panel = find('.t-controls'),
    board = find('.t-board')
  const publish = action('[data-publish]'),
    reviewButton = action('[data-review]')
  const note = find('[data-note]'),
    simulate = action('[data-simulate]')
  const scenario: Scenario = {
    crew: 2,
    difficulty: 'easy',
    days: 5,
    strategy: 'advanced',
    pace: 'steady',
    timber: 'saw',
  }
  let roomPreset: Preset
  let mapSeed: number | undefined
  let ownId = '',
    viewing = ''
  let lastEditors: string | undefined
  let tuning = empty
  let lastTuning: Tuning | undefined
  let lastEncoded = ''
  let section: Section = 'orders',
    day = 1,
    branch = 2
  let pane: 'charts' | 'review' | 'simulation' = 'charts'
  let changes: ReturnType<typeof differences> = []
  let worker: Worker | undefined,
    queryId = 0,
    signature = ''
  let preview: Preview | undefined, results: Results | undefined
  let progress = 0,
    error = false,
    publishing = false
  let pending: Extract<TuningEdit, { op: 'set' }> | undefined
  let debounce: ReturnType<typeof setTimeout> | undefined

  const id = () => preset(scenario.difficulty, scenario.days)
  const live = () => tuning.active[id()] ?? builtIn[id()]
  const draft = () => tuning.proposed[id()] ?? live()
  const local = () => changes.filter((c) => c.id === id())

  let busy = false
  let queued: Query | undefined

  function draw() {
    const scroll = board.scrollTop
    // Keep the user's place when a collaborator edits another setting.
    const focused = document.activeElement
    const restore =
      focused instanceof HTMLButtonElement && board.contains(focused)
        ? [...focused.attributes]
            .filter((a) => a.name.startsWith('data-'))
            .map((a) => `[${a.name}="${a.value}"]`)
            .join('')
        : ''
    let markup: string
    if (pane === 'review') markup = review(changes)
    else if (error)
      markup = '<div class="t-loading">Forecast unavailable. Press Simulate to retry.</div>'
    else if (pane === 'simulation') {
      markup = results
        ? simulation(results, scenario, draft(), live(), section)
        : `<div class="t-loading" role="status"><span>Simulating ${sampleSize} seasons…</span><progress value="${progress}" max="${sampleSize}"></progress></div>`
    } else if (preview) {
      markup = charts({
        ...preview,
        scenario,
        live: live(),
        rules: draft(),
        day,
        branch,
        changes: local(),
        section,
      })
    } else markup = '<div class="t-loading">Planning the season…</div>'
    board.innerHTML = markup
    if (restore) board.querySelector<HTMLButtonElement>(restore)?.focus({ preventScroll: true })
    board.scrollTop = scroll
  }

  function stopWorker() {
    worker?.terminate()
    worker = queued = undefined
    busy = false
  }
  // Keep at most one outstanding chart request and the latest drag position.
  // A slider can move much faster than a whole new season can be planned.
  function request(query: Query) {
    if (busy) queued = query
    else {
      busy = true
      worker!.postMessage(query)
    }
  }
  function calculate(run: boolean) {
    if (!worker) {
      worker = new Worker(new URL('../game/forecast-worker.ts', import.meta.url), {
        type: 'module',
        name: 'difficulty-forecast',
      })
      worker.onerror = () => {
        stopWorker()
        error = true
        simulate.disabled = false
        draw()
      }
      worker.onmessage = ({ data }: MessageEvent<Result>) => {
        if ('preview' in data) {
          busy = false
          if (queued) {
            request(queued)
            queued = undefined
          }
        }
        if (data.id !== queryId) return
        if ('preview' in data) preview = data
        else if ('progress' in data) {
          progress = data.progress
          const bar = board.querySelector('progress')
          if (bar) {
            bar.value = progress
            if (progress === sampleSize)
              bar.previousElementSibling!.textContent = 'Testing Santa’s siege…'
          }
          return
        } else {
          results = data
          simulate.disabled = false
        }
        if (pane !== 'review') draw()
      }
    }
    error = false
    simulate.disabled = run
    progress = 0
    request({
      id: ++queryId,
      mapSeed,
      scenario: { ...scenario },
      rules: draft(),
      live: local().length ? live() : undefined,
      simulate: run,
    })
  }

  function refresh(forceDraw = false) {
    changes = differences(tuning)
    const here = local()
    const count = changes.length
    for (const btn of dialog.querySelectorAll<HTMLButtonElement>(
      '[data-level],[data-length],[data-section]',
    )) {
      const { level, length, section: tab } = btn.dataset
      const n = tab
        ? here.filter((c) => c.section === tab).length
        : changes.filter((c) =>
            level
              ? c.id.startsWith(level + '-')
              : c.id === preset(scenario.difficulty, Number(length) as CampaignDays),
          ).length
      const chosen = tab
        ? tab === section
        : level
          ? level === scenario.difficulty
          : Number(length) === scenario.days
      btn.setAttribute('aria-pressed', String(chosen))
      btn.classList.toggle('is-dirty', n > 0)
      btn.title = n ? n + ' unsaved ' + (n === 1 ? 'change' : 'changes') : ''
    }
    showValues(panel, live(), draft())
    const timber = panel.querySelector<HTMLElement>('[data-timber]')
    if (timber) {
      const select = timber.querySelector('select')!
      timber.hidden = !draft().extraWood
      select.disabled = scenario.crew === 1
      select.value = select.disabled ? 'sticks' : scenario.timber
      timber.querySelector('p')!.hidden = !select.disabled
    }
    action('[data-revert]').disabled = !here.length
    action('[data-defaults]').disabled = !(Object.keys(builtIn[id()]) as Setting[]).some(
      (k) => draft()[k] !== builtIn[id()][k],
    )
    publish.disabled = !count || publishing
    publish.title = `Apply all ${count} changes across every preset`
    reviewButton.disabled = !count && pane !== 'review'
    reviewButton.classList.toggle('is-dirty', !!count)
    reviewButton.textContent = count
      ? `${count} unsaved ${count === 1 ? 'change' : 'changes'} · Review ›`
      : 'All changes saved'
    note.textContent = publishing
      ? 'Updating all presets…'
      : count
        ? 'Update Game applies all presets. Orders change at dawn.'
        : `Playing ${presetLabel(roomPreset)} · Combat updates live. Orders change at dawn.`
    const key = JSON.stringify([scenario, live(), draft()])
    if (signature !== key) {
      forceDraw = true
      signature = key
      results = undefined
      if (pane === 'simulation') pane = 'charts'
      calculate(false)
    }
    if (forceDraw || pane === 'review') draw()
  }

  function flush() {
    clearTimeout(debounce)
    if (pending) send(pending)
    pending = undefined
  }

  // Draw while dragging locally. Coalesce intermediate positions before
  // sending to the shared document, always flushing before another action.
  function previewEdit(edit: NonNullable<typeof pending>) {
    const active = tuning.active[edit.preset] ?? builtIn[edit.preset]
    const old = tuning.proposed[edit.preset] ?? active
    tuning = {
      ...tuning,
      proposed: { ...tuning.proposed, [edit.preset]: { ...old, [edit.key]: edit.value } },
    }
  }
  function change(field: HTMLInputElement | HTMLSelectElement, commit: boolean) {
    const key = field.dataset.field as Setting
    if (!key) return
    if (field.type === 'number' && !commit) field.dataset.typing = 'yes'
    if (commit) delete field.dataset.typing
    const value = Number(field.value)
    if (!field.value || !validSetting(id(), key, value)) {
      if (commit) {
        field.value = String(draft()[key])
        const [min, max] = [field.getAttribute('min'), field.getAttribute('max')]
        note.textContent = `Enter a whole number from ${min} to ${max}.`
      }
      return
    }
    if (value !== draft()[key]) {
      if (pending && pending.key !== key) flush()
      pending = { op: 'set', preset: id(), key, value }
      previewEdit(pending)
      clearTimeout(debounce)
      debounce = setTimeout(flush, 100)
      refresh()
    }
    if (commit) flush()
  }

  function viewingField(field?: Setting) {
    const key = id() + (field ?? '')
    if (key === viewing || !dialog.open) return
    viewing = key
    presence(field ? { preset: id(), field } : { preset: id() })
  }

  function showEditors(s: World) {
    const others = online(s).filter((p) => p.id !== ownId && p.tuningView)
    const info = others
      .map((p) => {
        const view = p.tuningView!
        return (
          p.name +
          ' · ' +
          presetLabel(view.preset) +
          (view.field ? ' · ' + describe(view.field)[0] : '')
        )
      })
      .join('\n')
    if (lastEditors === info) return
    lastEditors = info
    const summary = find('[data-online]')
    summary.textContent = others.length ? others.length + 1 + ' editing' : '1 editor'
    summary.title = info || 'Only you are tuning'
    for (const row of panel.querySelectorAll<HTMLElement>('[data-setting]')) {
      const names = others
        .filter((p) => p.tuningView?.preset === id() && p.tuningView.field === row.dataset.setting)
        .map((p) => p.name)
      const badge = row.querySelector<HTMLElement>('.t-editor')!
      badge.hidden = !names.length
      badge.textContent = names.join(', ')
      badge.title = names.join(', ') + ' editing'
    }
  }
  function select(next: Section, nextDay = day) {
    section = next
    day = Math.max(1, Math.min(scenario.days, nextDay))
    pane = 'charts'
    panel.innerHTML = controls(section, day, scenario.days)
    lastEditors = undefined
    viewingField()
    panel.scrollTop = board.scrollTop = 0
    for (const select of dialog.querySelectorAll<HTMLSelectElement>('[data-scenario]'))
      select.value = String(scenario[select.dataset.scenario as keyof Scenario])
    refresh(true)
  }
  dialog.addEventListener('focusin', (e) => {
    if (e.target instanceof HTMLElement) viewingField(e.target.dataset.field as Setting | undefined)
  })
  dialog.addEventListener('input', (e) => {
    if (e.target instanceof HTMLInputElement) change(e.target, false)
  })
  dialog.addEventListener('change', (e) => {
    const field = e.target
    if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) return
    if (field.dataset.scenario) {
      flush()
      Object.assign(scenario, {
        [field.dataset.scenario]:
          field.dataset.scenario === 'crew' ? Number(field.value) : field.value,
      })
      pane = 'charts'
      refresh()
    } else change(field, true)
  })
  dialog.addEventListener('focusout', (e) => {
    if (!e.relatedTarget) viewingField()
    if (e.target instanceof HTMLInputElement && e.target.dataset.typing) change(e.target, true)
  })
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.target.blur()
  })
  dialog.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('button') : null
    if (!btn || btn.disabled) return
    flush()
    const d = btn.dataset
    if ('dismiss' in d) return dialog.close()
    if (d.level || d.length) {
      if (d.level) scenario.difficulty = d.level as Difficulty
      if (d.length) scenario.days = Number(d.length) as CampaignDays
      preview = undefined
      signature = ''
      return select(section)
    }
    if (d.section) return select(d.section as Section)
    if (d.day) return select(section, Number(d.day))
    if (d.branch) {
      branch = Number(d.branch)
      return draw()
    }
    if (d.crew) {
      scenario.crew = Number(d.crew)
      return select(section)
    }
    const profile = (d.preset as Preset) ?? id()
    if (d.jump) {
      const key = d.jump as Setting
      if (profile !== id()) {
        const [level, n] = profile.split('-')
        scenario.difficulty = level as Difficulty
        scenario.days = Number(n) as CampaignDays
        preview = undefined
      }
      select(sectionFor(key), dayOf(key) || day)
      const field = find<HTMLInputElement>('#t-' + key)
      field.focus({ preventScroll: true })
      field.closest('.t-field')!.scrollIntoView({ block: 'center' })
      return
    }
    if (d.undo) return send({ op: 'undo', preset: profile, key: d.undo as Setting })
    if ('defaults' in d || 'revert' in d)
      return send({ op: 'defaults' in d ? 'defaults' : 'revert', preset: id() })
    if ('publish' in d) {
      publishing = true
      publish.disabled = true
      note.textContent = 'Updating all presets…'
      send({ op: 'publish' })
      return
    }
    if ('review' in d) pane = pane === 'review' ? 'charts' : 'review'
    else if ('charts' in d) pane = 'charts'
    else if ('simulate' in d) {
      pane = 'simulation'
      results = undefined
      calculate(true)
    } else return
    board.scrollTop = 0
    draw()
  })
  dialog.addEventListener('close', () => {
    flush()
    presence(null)
    viewing = ''
    stopWorker()
    preview = results = undefined
    signature = ''
  })

  function update(s: World) {
    if (!dialog.open) return
    if (s.phase === 'waiting' || s.trial) return dialog.close()
    roomPreset = preset(s.difficulty, s.days)
    showEditors(s)
    const clock = Math.max(0, Math.ceil((s.deadline - s.now) / 1000))
    const put = (selector: string, value: string) => {
      const el = find(selector)
      if (el.textContent !== value) el.textContent = value
    }
    put('[data-clock-phase]', `Day ${s.day} of ${s.days}`)
    put(
      '[data-clock]',
      s.phase === 'working'
        ? Math.floor(clock / 60) + ':' + String(clock % 60).padStart(2, '0')
        : titleCase(s.phase),
    )
    if (s.tuning === lastTuning) return
    lastTuning = s.tuning
    const encoded = JSON.stringify(s.tuning ?? empty)
    if (encoded === lastEncoded) return
    lastEncoded = encoded
    tuning = s.tuning ?? empty
    if (pending) previewEdit(pending)
    publishing = false
    refresh()
  }
  function show(s: World, seat: string) {
    if (dialog.open || s.trial || s.phase === 'waiting') return
    mapSeed = s.mapSeed
    roomPreset = preset(s.difficulty, s.days)
    scenario.difficulty = s.difficulty
    scenario.days = s.days
    scenario.crew = Math.max(1, online(s).length)
    lastTuning = s.tuning
    tuning = s.tuning ?? empty
    lastEncoded = JSON.stringify(tuning)
    publishing = false
    ownId = seat
    lastEditors = undefined
    dialog.showModal()
    update(s)
    select('orders', s.day)
  }
  return { dialog, show, update }
}
