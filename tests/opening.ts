import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays } from '../src/game/campaign.ts'
import { difficulties } from '../src/game/difficulty.ts'
import { demand } from '../src/game/orders.ts'
import { Expedition } from './expedition.ts'
import { soloWork } from './solo-balance.ts'

// Full 30 Hz inputs from spawn to the opening bell. The solo route
// alternates collection and delivery, with no partner to run the mill.
const rows = []
for (const difficulty of difficulties)
  for (const days of campaignDays)
    for (let crew = 1; crew <= 10; crew++) {
      const seed = 301
      const e = new Expedition(crew, seed, 'balanced', difficulty, days)
      if (crew === 1) e.t.ok('a', 'solo')
      const requested = Object.values(demand(e.s.orders)).reduce((a, b) => a + b, 0)
      if (crew === 1) {
        e.run(soloWork(e))
        e.waitForBell()
      } else e.day()
      assert(
        e.errors.every((error) => error === 'Bell interrupted work on day 1'),
        e.errors.join(', '),
      )
      const missed = e.s.orders.filter((o) => o.day === 1).reduce((n, o) => n + o.qty - o.done, 0)
      const defeated = e.s.phase === 'defeat'
      assert(missed > 0 && missed < requested)
      rows.push({ difficulty, days, crew, seed, requested, missed, defeated })
    }
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
await writeFile(join(directory, 'opening.json'), JSON.stringify(rows, null, 2) + '\n')
console.table(rows)
