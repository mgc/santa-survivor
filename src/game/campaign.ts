import type { Difficulty } from './difficulty.ts'
import { tune } from './rules.ts'

export const campaignDays = [5, 12] as const
export type CampaignDays = (typeof campaignDays)[number]

export function isCampaignDays(value: unknown): value is CampaignDays {
  return campaignDays.some((days) => days === value)
}

export function defaultDays(difficulty: Difficulty): CampaignDays {
  return difficulty === 'easy' ? 5 : 12
}

export function canRequireExtraWood(s: { days: CampaignDays; difficulty: Difficulty }) {
  return s.days === 12 && s.difficulty === 'hard'
}

export function shiftDuration(days: CampaignDays) {
  return days === 12 ? 240_000 : tune.duration
}

export function duskDuration(days: CampaignDays) {
  return days === 12 ? 30_000 : tune.duskStart
}

// Both calendars end on December 24. Order lines keep their original shift number.
export function december(s: { days: CampaignDays; day: number }, day = s.day) {
  return 24 - s.days + day
}
