import type { Scenario } from './forecast.ts'
import { tune } from './rules.ts'
import { fight, type FightControls } from './scripted-fight.ts'
import { Shift } from './shift.ts'
import { valley } from './terrain.ts'
import { preset, type Rules } from './tuning.ts'

// A separate, reproducible combat benchmark. Arrive through the normal
// final bell so gear, spawn points, AI and the reinforcement clock follow
// exactly the same code path as the multiplayer game.
export function forecastFight({ difficulty, days, crew }: Scenario, rules: Rules) {
  const game = new Shift(72566, valley?.seed)
  game.s.tuning = { active: { [preset(difficulty, days)]: rules }, proposed: {} }
  const ids = [...'abcdefghij'].slice(0, crew)
  for (const id of ids) game.join(id, 1_000_000)
  const driver: FightControls = {
    game,
    get s() {
      return game.s
    },
    sequence: 0,
    send(id, key, args, yaw) {
      game.press(id, { key, seq: ++this.sequence, round: game.s.round, yaw, ...args }, game.s.now)
    },
    step() {
      game.step(game.s.now + 1000 / tune.hz)
    },
  }
  // Match the seed and clock used in the long-form balance report.
  if (difficulty !== 'easy')
    game.press(
      'a',
      { round: 0, key: 'difficulty', choice: difficulty, seq: ++driver.sequence, yaw: 0 },
      game.s.now + 150,
    )
  if (game.s.days !== days)
    game.press(
      'a',
      { round: 0, key: 'campaign', qty: days, seq: ++driver.sequence, yaw: 0 },
      game.s.now + 150,
    )
  function ready() {
    for (const id of ids)
      driver.send(id, crew === 1 && game.s.phase === 'waiting' ? 'solo' : 'ready', {}, 0)
  }
  ready()
  for (let i = 0; i < days; i++) {
    game.advance(game.s.deadline)
    game.advance(game.s.deadline)
    if (game.s.phase === 'snowflake') ready()
  }
  return fight(driver)
}
export type FightResult = ReturnType<typeof forecastFight>
