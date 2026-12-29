import type { RoomCheck } from '../coop/reopen.ts'
import { isDifficulty, type Difficulty } from '../game/difficulty.ts'
import { stockYard } from '../game/planner.ts'
import { newElf } from '../game/player.ts'
import { newWorld } from '../game/world.ts'

// A local portrait, never a seat or a worker snapshot. A negative round
// ensures the first real world always initializes its own camera and input.
export class LobbyPreview {
  readonly world = newWorld(-1)
  readonly player = newElf(0, 'preview')
  check?: RoomCheck
  choice?: Difficulty
  solo = false

  constructor() {
    this.world.now = Date.now()
    this.world.players[this.player.id] = this.player
    stockYard(this.world, 2)
  }

  get canStart() {
    return !this.check || this.check.mode === 'lobby'
  }

  update(check: RoomCheck) {
    this.check = check
    if (!this.canStart) {
      this.choice = undefined
      this.solo = false
    }
    this.world.difficulty = this.choice ?? check.difficulty
  }

  choose(choice?: string) {
    if (this.canStart && isDifficulty(choice)) this.world.difficulty = this.choice = choice
  }
}
