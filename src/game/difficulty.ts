export const difficulties = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof difficulties)[number]

export const difficultyRules = {
  easy: { extraEnemies: 0, speedPercent: 0, damagePercent: 0, goalPercent: 0, minExtraToys: 0 },
  medium: {
    extraEnemies: 2,
    speedPercent: 14,
    damagePercent: 30,
    goalPercent: 25,
    minExtraToys: 2,
  },
  hard: { extraEnemies: 4, speedPercent: 28, damagePercent: 60, goalPercent: 50, minExtraToys: 3 },
} as const

export function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((d) => d === value)
}

export function enemyDamage(
  difficulty: Difficulty,
  damage: number,
  rule: { damagePercent: number } = difficultyRules[difficulty],
) {
  return Math.round((damage * (100 + rule.damagePercent)) / 100)
}

export const gateRules = {
  easy: { gateWaves: 0, crewPerWolf: 0, gateChance: 100 },
  medium: { gateWaves: 1, crewPerWolf: 0, gateChance: 60 },
  hard: { gateWaves: 2, crewPerWolf: 3, gateChance: 80 },
} as const

// A full workshop can surround a lone wolf. Scale attacks with the
// same dawn roster used to size the day's order.
export function gatePackSize(
  difficulty: Difficulty,
  crew: number,
  rule: { gateWaves: number; crewPerWolf: number; gateChance: number } = gateRules[difficulty],
) {
  if (!rule.gateWaves || !rule.gateChance) return 0
  return rule.crewPerWolf ? Math.max(1, Math.ceil(crew / rule.crewPerWolf)) : 1
}
