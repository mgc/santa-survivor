import type { Difficulty } from './difficulty.ts'
import { builtIn, preset, rulesFor, type Rules, type Tuned } from './tuning.ts'

export const campaignDays = [5, 12] as const
export type CampaignDays = (typeof campaignDays)[number]

export function isCampaignDays(value: unknown): value is CampaignDays {
  return campaignDays.some((days) => days === value)
}

export function defaultDays(difficulty: Difficulty): CampaignDays {
  return difficulty === 'easy' ? 5 : 12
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

// Both calendars end on December 24. Order lines keep their original shift number.
export function december(s: { days: CampaignDays; day: number }, day = s.day) {
  return 24 - s.days + day
}
