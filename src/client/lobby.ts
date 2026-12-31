import { defaultDays, isCampaignDays, type CampaignDays } from '../game/campaign.ts'
import type { RoomCheck } from '../coop/reopen.ts'
import { isDifficulty, type Difficulty } from '../game/difficulty.ts'
import { stockYard } from '../game/planner.ts'
import { savedElf } from './wardrobe.ts'
import type { Profile } from '../game/profile.ts'
import { newElf } from '../game/player.ts'
import { newWorld } from '../game/world.ts'

// A local portrait, never a seat or a worker snapshot. A negative round
// ensures the first real world always initializes prediction and input.
export class LobbyPreview {
  readonly world = newWorld(-1)
  readonly player = newElf(0, 'preview')
  check?: RoomCheck
  choice?: Difficulty
  days?: CampaignDays
  edited?: Profile

  constructor() {
    const profile = savedElf()
    if (profile) Object.assign(this.player, { profile, name: profile.name })
    this.world.now = Date.now()
    this.world.players[this.player.id] = this.player
    stockYard(this.world, 2)
  }

  edit(profile: Profile) {
    this.edited = profile
    Object.assign(this.player, { profile, name: profile.name })
  }

  get canChoose() {
    return !this.check || this.check.mode === 'lobby'
  }

  update(check: RoomCheck) {
    this.check = check
    if (!this.canChoose) {
      this.choice = undefined
      this.days = undefined
    }
    this.world.difficulty = this.choice ?? check.difficulty
    this.world.days = this.days ?? check.days
  }

  choose(choice?: string) {
    if (!this.canChoose || !isDifficulty(choice)) return
    this.world.difficulty = this.choice = choice
    this.chooseDays(defaultDays(choice))
  }

  chooseDays(days?: number) {
    if (this.canChoose && isCampaignDays(days)) this.world.days = this.days = days
  }
}
