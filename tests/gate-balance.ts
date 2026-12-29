import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays, type CampaignDays } from '../src/game/campaign.ts'
import { Expedition, plans, type Strategy } from './expedition.ts'

// Keep dodging, jumping and slapping all day. Change only when idle
// elves start actively intercepting enemies and reviving teammates.
class LateDefense extends Expedition {
  private defending = false

  protected patrolYard() {
    if (this.defending) super.patrolYard()
  }

  waitForBell() {
    this.defending = true
    super.waitForBell()
    this.defending = false
  }
}

const strategies = Object.keys(plans) as Strategy[]
function compare(days: CampaignDays, late: boolean) {
  const Driver = late ? LateDefense : Expedition
  const runs = [2, 3, 4, 5, 6].flatMap((crew) =>
    strategies.map((strategy, index) => {
      const seed = 43 + (crew - 2) * 127 + index
      const e = new Driver(crew, seed, strategy, 'hard', days)
      const { outcome, errors } = e.campaign()
      assert(['vacation', 'siege', 'defeat'].includes(outcome))
      if (outcome === 'defeat') assert(Object.values(e.s.players).every((p) => !p.hp))
      // Running out of shift time can leave orders for the next day.
      // An interrupted navigation or handoff should fail the whole check.
      assert(errors.every((message) => message.startsWith('Bell interrupted work on day ')))
      return { crew, strategy, seed, outcome, day: e.s.day, errors }
    }),
  )
  const totals = Object.fromEntries(
    ['vacation', 'siege', 'defeat'].map((result) => [
      result,
      runs.filter((r) => r.outcome === result).length,
    ]),
  )
  console.log(days, late ? 'After work' : 'During work', totals)
  return { days, late, totals, runs }
}

const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
const report = campaignDays.flatMap((days) => [compare(days, true), compare(days, false)])
await writeFile(join(directory, 'balance-gates.json'), JSON.stringify(report, null, 2) + '\n')
