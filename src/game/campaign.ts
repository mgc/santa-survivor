import type { Difficulty } from './difficulty.ts'
import type { Product } from './items.ts'
import { builtIn, preset, rulesFor, type Rules, type Tuned } from './tuning.ts'

export const campaignDays = [5, 12] as const
export type CampaignDays = (typeof campaignDays)[number]

export function isCampaignDays(value: unknown): value is CampaignDays {
  return campaignDays.some((days) => days === value)
}

export function defaultDays(difficulty: Difficulty): CampaignDays {
  return difficulty === 'easy' ? 5 : 12
}

// Earlier orders can include either toy if the crew is ready for it.
export const robotDay = 6
export const consoleDay = 9
export function requiredToys(day: number, days: CampaignDays): Product[] {
  if (days !== 12 || day < robotDay) return []
  return day < consoleDay ? ['robot'] : ['robot', 'console']
}

export function canRequireExtraWood(s: Tuned) {
  return !!rulesFor(s).extraWood
}

export function shiftDuration(days: CampaignDays, rules: Rules = builtIn[preset('easy', days)]) {
  return rules.shiftSeconds * 1000
}

export function duskDuration(days: CampaignDays, s?: Tuned & { shiftDuskMs?: number }) {
  if (s?.shiftDuskMs !== undefined) return s.shiftDuskMs
  return (s ? rulesFor(s, days) : builtIn[preset('easy', days)]).duskSeconds * 1000
}

// The opening morning is sunny. Keep a single draw at each following
// dawn so the storm chance doesn't shift later order or wildlife rolls.
export function weatherAtDawn(day: number, roll: number) {
  if (day === 1) return 'sun'
  const nonStorm = day === 2 ? 0.6 : day === 3 ? 0.2 : 0.75
  if (roll >= nonStorm) return 'storm'
  return (['sun', 'fog', 'snow'] as const)[Math.floor((3 * roll) / nonStorm)]
}

// Roll in real time, then use the same shift fractions as the frozen defeat view.
export function stormTiming(shiftMs: number, roll: () => number) {
  const delay = Math.floor(roll() * 20_001)
  const buildup = 120_000 + Math.floor(roll() * 60_001)
  return { onset: delay / shiftMs, peak: (delay + buildup) / shiftMs }
}

// Both calendars end on December 24. Order lines keep their original shift number.
export function december(s: { days: CampaignDays; day: number }, day = s.day) {
  return 24 - s.days + day
}
