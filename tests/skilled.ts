import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays } from '../src/game/campaign.ts'
import { difficulties } from '../src/game/difficulty.ts'
import { PreparedCrew } from './expedition.ts'

// Replay a coordinated route through the last bell, preserving each gift,
// queue, dropped tool, wound and nightly purchase in the actual room.
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
const rows = []
for (const difficulty of difficulties)
  for (const days of campaignDays)
    for (const crew of [4, 6, 10]) {
      const e = new PreparedCrew(crew, 301, 'bankWisps', difficulty, days)
      const run = e.campaign()
      assert(['vacation', 'siege', 'defeat'].includes(run.outcome))
      assert(run.errors.every((v) => v.startsWith('Bell interrupted work on day ')))
      console.log(difficulty, days, crew, run.outcome, run.days.map((d) => d.outstanding).join('/'))
      rows.push(run)
    }
await writeFile(join(directory, 'skilled.json'), JSON.stringify(rows, null, 2) + '\n')
