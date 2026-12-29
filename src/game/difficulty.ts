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

export function enemyDamage(difficulty: Difficulty, damage: number) {
  return Math.round((damage * (100 + difficultyRules[difficulty].damagePercent)) / 100)
}

// A full workshop can surround a lone wolf. Scale both Hard attacks
// with the same dawn roster used to size the day's order.
export function gatePackSize(difficulty: Difficulty, crew: number) {
  if (difficulty === 'easy') return 0
  return difficulty === 'hard' ? Math.max(1, Math.ceil(crew / 3)) : 1
}
