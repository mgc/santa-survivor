import type { CampaignDays } from './campaign.ts'
import { difficultyRules, gateRules, type Difficulty } from './difficulty.ts'
import type { Ingredient, Product } from './items.ts'
import { recipes, type Recipe } from './recipes.ts'
import { tune } from './rules.ts'

export type Preset = `${Difficulty}-${CampaignDays}`
export function preset(difficulty: Difficulty, days: CampaignDays): Preset {
  return `${difficulty}-${days}`
}

// Every editable leaf is a number, including day cells. Separate keys let
// two elves change different days or ingredients in the same Automerge map.
const targets = {
  5: [24, 4, 6, 7, 26],
  12: [19, 4, 5, 6, 5, 6, 6, 5, 6, 7, 6, 21],
}
const limits = {
  5: [27, 16, 16, 16, 32],
  12: [21, 7, 7, 8, 7, 8, 9, 8, 9, 10, 9, 32],
}

export const toyFields = {
  car: ['wood'],
  train: ['wood', 'berry'],
  bird: ['stick', 'cone'],
  robot: ['wood', 'ore'],
  console: ['ore', 'wisp'],
  walkieTalkie: ['ore', 'stick', 'wisp'],
} as const satisfies Record<Product, readonly Ingredient[]>

type DayKey = `${'target' | 'limit'}${number}`
type RecipeKey = {
  [P in Product]: `${P}_${(typeof toyFields)[P][number] | 'seconds'}`
}[Product]

// A solo defender has no rescuer. In co-op, the first pair carries
// most of the fight while extra players also face more reinforcements.
const siegeRules = {
  easy: {
    santaSolo: 1000,
    santaPair: tune.santaPair,
    santaPerElf: 900,
    soloDamage: tune.easySantaDamage,
    santaDamage: tune.easySantaDamage,
    soloWaveSeconds: 32,
    waveSeconds: 14,
    waveExponent: 91,
  },
  medium: {
    santaSolo: 1200,
    santaPair: 7600,
    santaPerElf: 1250,
    soloDamage: 40,
    santaDamage: tune.santaDamage,
    soloWaveSeconds: 42,
    waveSeconds: 11,
    waveExponent: 80,
  },
  hard: {
    santaSolo: 12000,
    santaPair: 24000,
    santaPerElf: 12000,
    soloDamage: tune.santaDamage,
    santaDamage: tune.santaDamage,
    soloWaveSeconds: 9,
    waveSeconds: 9,
    waveExponent: 100,
  },
}

function base(difficulty: Difficulty, days: CampaignDays) {
  const long = days === 12
  const hard = difficulty === 'hard'
  const easy = difficulty === 'easy'
  return {
    ...difficultyRules[difficulty],
    shiftSeconds: long ? 240 : tune.duration / 1000,
    duskSeconds: long ? 30 : tune.duskStart / 1000,
    upgradeCostPercent: long ? { easy: 120, medium: 130, hard: 140 }[difficulty] : 100,
    finalPace: { easy: long ? 102 : 110, medium: 113, hard: 135 }[difficulty],
    crewExponent: 58,
    pairCap: long ? 10 : 0,
    trioCap: long ? 13 : 0,
    secondPair: 2,
    secondTeam: 3,
    lockedExtra: long ? 1 : 2,
    orderVariation: 1,
    marginSeconds: hard ? 20 : easy ? 44 : 32,
    reserveSeconds: long ? 5 : 24,
    reserveCap: long ? 40 : 0,
    robotLow: 25,
    robotHigh: 35,
    consoleLow: 18,
    consoleHigh: 25,
    carChance: 62,
    varietyChance: 34,
    birdEvery: long ? 3 : 0,
    extraWood: Number(long && hard),
    minWisps: 3,
    ...gateRules[difficulty],
    earlyBear: 40,
    lateBear: 80,
    crowChance: 80,
    benchCrowChance: 25,
    ...siegeRules[difficulty],
    retreatPercent: 16,
    minionsPerElf: 135,
  }
}

export type Setting = keyof ReturnType<typeof base> | DayKey | RecipeKey
export type Rules = Readonly<Record<Setting, number>>
// Ephemeral workshop presence. No player identity is stored in settings.
export type TuningView = { preset: Preset; field?: Setting }
export type Overrides = Partial<Record<Setting, number>>
export type RuleMaps = Partial<Record<Preset, Overrides>>
// Resolved, immutable snapshots. A missing draft follows the live settings.
export type Tuning = {
  active: Partial<Record<Preset, Rules>>
  proposed: Partial<Record<Preset, Rules>>
}
export type Tuned = { difficulty: Difficulty; days: CampaignDays; tuning?: Tuning }

export const ranges = {
  shiftSeconds: [90, 600],
  duskSeconds: [10, 90],
  upgradeCostPercent: [10, 300],
  finalPace: [50, 200],
  goalPercent: [0, 150],
  minExtraToys: [0, 12],
  crewExponent: [0, 100],
  pairCap: [0, 40],
  trioCap: [0, 40],
  secondPair: [0, 10],
  secondTeam: [0, 10],
  lockedExtra: [0, 8],
  orderVariation: [0, 4],
  marginSeconds: [0, 90],
  reserveSeconds: [0, 60],
  reserveCap: [0, 180],
  robotLow: [0, 100],
  robotHigh: [0, 100],
  consoleLow: [0, 100],
  consoleHigh: [0, 100],
  carChance: [0, 100],
  varietyChance: [0, 100],
  birdEvery: [0, 12],
  extraWood: [0, 1],
  minWisps: [0, 10],
  extraEnemies: [0, 4],
  speedPercent: [-50, 100],
  damagePercent: [-75, 200],
  gateWaves: [0, 2],
  gateChance: [0, 100],
  crewPerWolf: [0, 10],
  earlyBear: [0, 100],
  lateBear: [0, 100],
  crowChance: [0, 100],
  benchCrowChance: [0, 100],
  santaSolo: [100, 15000],
  santaPair: [100, 40000],
  santaPerElf: [0, 20000],
  retreatPercent: [1, 90],
  soloDamage: [1, 250],
  soloWaveSeconds: [5, 90],
  santaDamage: [1, 250],
  minionsPerElf: [0, 300],
  waveSeconds: [5, 90],
  waveExponent: [0, 100],
} as const satisfies Record<keyof ReturnType<typeof base>, readonly [number, number]>

export function bounds(key: Setting): readonly [number, number] {
  if (Object.hasOwn(ranges, key)) return ranges[key as keyof typeof ranges]
  if (key.startsWith('target') || key.startsWith('limit')) return [1, 32]
  return key.endsWith('_seconds') ? [2, 60] : [1, 8]
}

function defaults(difficulty: Difficulty, days: CampaignDays): Rules {
  const rules: Overrides = base(difficulty, days)
  for (const [i, n] of targets[days].entries()) {
    rules[`target${i + 1}`] = n
    rules[`limit${i + 1}`] = limits[days][i]
  }
  for (const k of Object.keys(toyFields) as Product[]) {
    rules[`${k}_seconds`] = recipes[k].duration / 1000
    for (const a of toyFields[k]) rules[`${k}_${a}` as RecipeKey] = recipes[k].inputs[a]!
  }
  return Object.freeze(rules) as Rules
}

export const builtIn = {
  'easy-5': defaults('easy', 5),
  'easy-12': defaults('easy', 12),
  'medium-5': defaults('medium', 5),
  'medium-12': defaults('medium', 12),
  'hard-5': defaults('hard', 5),
  'hard-12': defaults('hard', 12),
} satisfies Record<Preset, Rules>
export const presets = Object.keys(builtIn) as Preset[]

export function validSetting(id: Preset, key: Setting, value: unknown): value is number {
  if (!Object.hasOwn(builtIn[id], key) || typeof value !== 'number' || !Number.isInteger(value))
    return false
  const [min, max] = bounds(key)
  return value >= min && value <= max
}

export function rulesFor(s: Tuned, days = s.days): Rules {
  const id = preset(s.difficulty, days)
  return s.tuning?.active[id] ?? builtIn[id]
}

export function draftFor(s: Tuned): Rules {
  return s.tuning?.proposed[preset(s.difficulty, s.days)] ?? rulesFor(s)
}

// A profile can be live on one peer and under simulation on the same
// machine. Never mutate the shared recipe table or install global rules.
const recipeCache = new WeakMap<Rules, Partial<Record<Product, Recipe>>>()
export function recipeFor(s: Tuned, k: Product): Recipe {
  const rules = rulesFor(s)
  if (rules === builtIn[preset(s.difficulty, s.days)]) return recipes[k]
  let cache = recipeCache.get(rules)
  if (!cache) recipeCache.set(rules, (cache = {}))
  if (cache[k]) return cache[k]
  const inputs = Object.fromEntries(toyFields[k].map((a) => [a, rules[`${k}_${a}` as RecipeKey]]))
  return (cache[k] = { ...recipes[k], inputs, duration: rules[`${k}_seconds`] * 1000 })
}

export function santaHit(r: Rules, crew: number) {
  return crew === 1 ? r.soloDamage : r.santaDamage
}

export function santaStats(r: Rules, crew: number) {
  const maxHp = crew < 2 ? r.santaSolo : r.santaPair + (crew - 2) * r.santaPerElf
  const retreat = Math.ceil((maxHp * r.retreatPercent) / 100)
  return { maxHp, retreat }
}

export function reinforcements(r: Rules, crew: number, dawnCrew = crew) {
  // A last survivor still has teammates to revive. Solo timing belongs
  // only to a siege that was sized for one at the final dawn.
  const seconds = dawnCrew === 1 ? r.soloWaveSeconds : r.waveSeconds
  return {
    cap: Math.ceil(crew * (r.minionsPerElf / 100)) + 1 + r.extraEnemies,
    interval: Math.round((seconds * 1000) / Math.max(1, crew) ** (r.waveExponent / 100)),
  }
}
