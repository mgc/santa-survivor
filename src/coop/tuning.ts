import {
  builtIn,
  presets,
  validSetting,
  type Overrides,
  type Preset,
  type RuleMaps,
  type Rules,
  type Setting,
  type Tuning,
} from '../game/tuning.ts'

export type TuningDoc = {
  difficultyTuning?: RuleMaps
  proposedDifficultyTuning?: RuleMaps
}
export type TuningEdit =
  | { op: 'set'; preset: Preset; key: Setting; value: number }
  | { op: 'undo'; preset: Preset; key: Setting }
  | { op: 'defaults' | 'revert'; preset: Preset }
  | { op: 'publish' }

// Seed stable map identities before different actors start editing. Empty
// maps inherit the defaults, including values added in later game builds.
function maps(): RuleMaps {
  return Object.fromEntries(presets.map((id) => [id, {}]))
}

export function initialTuning(tuning?: Tuning): TuningDoc {
  const active = maps(),
    drafts = maps()
  if (tuning)
    for (const id of presets) {
      const live = tuning.active[id] ?? builtIn[id]
      const draft = tuning.proposed[id] ?? live
      for (const k of Object.keys(builtIn[id]) as Setting[]) {
        if (live[k] !== builtIn[id][k]) active[id]![k] = live[k]
        if (draft[k] !== live[k]) drafts[id]![k] = draft[k]
      }
    }
  return { difficultyTuning: active, proposedDifficultyTuning: drafts }
}

function isMap(value: unknown) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function hasTuningMaps(doc: TuningDoc) {
  return presets.every(
    (id) => isMap(doc.difficultyTuning?.[id]) && isMap(doc.proposedDifficultyTuning?.[id]),
  )
}

export function prepareTuning(doc: TuningDoc) {
  for (const name of ['difficultyTuning', 'proposedDifficultyTuning'] as const) {
    const profiles = doc[name]
    if (!profiles || !isMap(profiles)) doc[name] = maps()
    else for (const id of presets) if (!isMap(profiles[id])) profiles[id] = {}
  }
}

function resolve(id: Preset, base: Rules, overrides?: Overrides): Rules {
  if (!overrides || !isMap(overrides)) return base
  let result: Overrides | undefined
  for (const [key, value] of Object.entries(overrides)) {
    const k = key as Setting
    if (validSetting(id, k, value) && value !== base[k]) {
      result ??= { ...base }
      result[k] = value
    }
  }
  return result ? (Object.freeze(result) as Rules) : base
}

// Resolve only changed profiles. This operates on detached JSON, never
// exposing mutable document proxies to physics or the browser.
export function readTuning(doc: TuningDoc): Tuning {
  const active: Tuning['active'] = {},
    proposed: Tuning['proposed'] = {}
  for (const id of presets) {
    const live = resolve(id, builtIn[id], doc.difficultyTuning?.[id])
    const draft = resolve(id, live, doc.proposedDifficultyTuning?.[id])
    if (live !== builtIn[id]) active[id] = live
    if (draft !== live) proposed[id] = draft
  }
  return { active, proposed }
}

// Run inside a single handle.change. Publishing copies only the actual
// edited leaves across ALL six presets. Concurrent unseen edits in other
// cells survive as proposals, including ones made while publishing.
export function editTuning(doc: TuningDoc, edit: TuningEdit) {
  if (edit.op !== 'publish' && !presets.includes(edit.preset)) return
  prepareTuning(doc)
  const live = doc.difficultyTuning!,
    drafts = doc.proposedDifficultyTuning!
  if (edit.op === 'publish') {
    for (const id of presets) {
      const draft = drafts[id]!,
        active = live[id]!
      for (const k of Object.keys(draft) as Setting[]) {
        const value = draft[k]
        if (validSetting(id, k, value)) {
          if (value === builtIn[id][k]) delete active[k]
          else active[k] = value
        }
        delete draft[k]
      }
    }
    return
  }
  const id = edit.preset
  const draft = drafts[id]!
  const defaults = builtIn[id]
  const active = resolve(id, defaults, live[id])
  if (edit.op === 'set' || edit.op === 'undo') {
    if (!Object.hasOwn(defaults, edit.key)) return
    if (edit.op === 'undo' || edit.value === active[edit.key]) delete draft[edit.key]
    else if (validSetting(id, edit.key, edit.value)) draft[edit.key] = edit.value
    return
  }
  if (edit.op !== 'defaults' && edit.op !== 'revert') return
  for (const k of Object.keys(defaults) as Setting[]) {
    if (edit.op === 'defaults' && defaults[k] !== active[k]) draft[k] = defaults[k]
    else if (Object.hasOwn(draft, k)) delete draft[k]
  }
}
