import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { campaignDays } from '../src/game/campaign.ts'
import { buyBlock } from '../src/game/designs.ts'
import { difficulties } from '../src/game/difficulty.ts'
import { demand } from '../src/game/orders.ts'
import { patches } from '../src/game/yard.ts'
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
      const cut = patches
        .filter((p) => p.item === 'wood' && p.tool === 'axe')
        .reduce((n, p) => n + p.capacity - e.s.patches[p.id], 0)
      assert(cut > 0 && missed < requested)
      rows.push({ difficulty, days, crew, seed, requested, missed, cut, defeated })
    }
// A skilled route can squeeze through without making clears routine.
const clears = rows.filter((r) => r.missed === 0)
assert(clears.every((r) => r.difficulty === 'easy'))
assert(clears.length <= 1)
// Explore beyond the north gate after just a few parcels. A player
// returning to the mill tomorrow should have a chance to recover.
for (const days of campaignDays)
  for (const limit of [2, 4, 6, 8]) {
    const e = new Expedition(1, 301, 'balanced', 'easy', days)
    const { t } = e
    t.ok('a', 'solo')
    const { s } = t
    e.run(
      (function* () {
        const work = soloWork(e)
        while (s.delivered < limit && !work.next().done) yield
      })(),
    )
    assert.equal(s.delivered, limit)
    for (const point of [
      { x: -5.95, z: -22 },
      { x: -5.95, z: -28 },
      { x: 2, z: 3 },
    ])
      e.run(e.go('a', point))
    e.waitForBell()
    t.reveal()
    if (s.phase === 'snowflake') {
      for (const choice of ['walk', 'bag', 'pickaxe', 'mechanical', 'electronic'] as const) {
        if (buyBlock(s, choice)) break
        t.ok('a', 'buy', { choice })
      }
      t.unanimous()
    }
    assert.equal(s.day, 2)
    e.run(soloWork(e))
    assert(s.now < s.deadline)
    assert(s.orders.every((o) => o.done === o.qty))
    assert.deepEqual(e.errors, [])
  }
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
await writeFile(join(directory, 'opening.json'), JSON.stringify(rows, null, 2) + '\n')
console.table(rows)
