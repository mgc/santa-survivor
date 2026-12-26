export const difficulties = ['easy', 'medium', 'hard'] as const
export type Difficulty = (typeof difficulties)[number]

export const difficultyRules = {
  easy: { extraEnemies: 0, speedPercent: 0, damagePercent: 0, goalPercent: 0 },
  medium: { extraEnemies: 1, speedPercent: 8, damagePercent: 20, goalPercent: 12.5 },
  hard: { extraEnemies: 2, speedPercent: 16, damagePercent: 40, goalPercent: 25 },
} as const

export function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((d) => d === value)
}

export function enemyDamage(difficulty: Difficulty, damage: number) {
  return Math.round((damage * (100 + difficultyRules[difficulty].damagePercent)) / 100)
}
