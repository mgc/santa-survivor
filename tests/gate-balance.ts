import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays, type CampaignDays } from '../src/game/campaign.ts'
import { Expedition } from './expedition.ts'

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

// Hold the opening orders, starting gear and route fixed across patrols.
// A comparison after upgrades would also measure different unlock paths.
function compare(days: CampaignDays, late: boolean) {
  const Driver = late ? LateDefense : Expedition
  const runs = Array.from({ length: 9 }, (_, i) => i + 2).flatMap((crew) =>
    [43, 301, 72566].map((seed) => {
      const e = new Driver(crew, seed, 'balanced', 'hard', days)
      const { outcome, errors, days: shifts } = e.campaign(1)
      assert(outcome === 'working' || outcome === 'defeat')
      if (outcome === 'defeat') assert(Object.values(e.s.players).every((p) => !p.hp))
      else assert.equal(e.s.day, 2)
      assert(errors.every((message) => message === 'Bell interrupted work on day 1'))
      return { crew, seed, outcome, slaps: e.slaps, missed: shifts[0]?.outstanding }
    }),
  )
  const survived = runs.filter((r) => r.outcome === 'working').length
  console.log(
    days,
    late ? 'After work' : 'During work',
    survived,
    'of',
    runs.length,
    'survived the opening raids',
  )
  return { days, late, survived, runs }
}

const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
const report = campaignDays.flatMap((days) => [compare(days, true), compare(days, false)])
await writeFile(join(directory, 'balance-gates.json'), JSON.stringify(report, null, 2) + '\n')
