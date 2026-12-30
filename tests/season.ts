import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { campaignDays, type CampaignDays } from '../src/game/campaign.ts'
import { difficulties, type Difficulty } from '../src/game/difficulty.ts'
import { forecast, upgradePlan, type Scenario } from '../src/game/forecast.ts'
import { productIds } from '../src/game/items.ts'
import { fight } from '../src/game/scripted-fight.ts'
import { builtIn, preset } from '../src/game/tuning.ts'
import { Trial } from './simulation.ts'

const samples = Number(process.env.SAMPLES ?? 108)
const offset = Number(process.env.OFFSET ?? 0)
assert(Number.isSafeInteger(samples) && samples > 0)
assert(Number.isSafeInteger(offset) && offset >= 0)
const report = process.argv[2] === 'report'
const calendars = campaignDays.filter(
  (d) => report || !process.argv[2] || String(d) === process.argv[2],
)
assert(calendars.length, 'Pass 5, 12 or no calendar to run both')
const modes = difficulties.filter((d) => !process.env.DIFFICULTY || d === process.env.DIFFICULTY)
assert(modes.length, 'Unknown difficulty')
const directory = process.env.EVIDENCE_DIR ?? '.work/evidence'
function season(crew: number, difficulty: Difficulty, days: CampaignDays, i: number) {
  const seed = Math.imul(i + 1, 0x9e3779b9) >>> 0
  const scenario: Scenario = {
    crew,
    difficulty,
    days,
    pace: (['learning', 'steady', 'fast'] as const)[i % 3],
    strategy: (['advanced', 'advanced', 'advanced', 'advanced', 'mechanical', 'wooden'] as const)[
      Math.floor(i / 3) % 6
    ],
    timber: i % 2 ? 'sticks' : 'saw',
  }
  const f = forecast(scenario, builtIn[preset(difficulty, days)], seed, true)
  const last = f.shifts.at(-1)!
  const upgrades = f.shifts.flatMap((d) => d.upgrades)
  const production = {
    seed,
    ...scenario,
    opening: f.shifts[0].outstanding,
    outstanding: last.outstanding,
    upgrades,
    score: f.score,
  }
  if (!last.outstanding) return { ...production, outcome: 'vacation' as const }
  // Stage a separate final bell with the earned mobility upgrades.
  // Production pilots spend on the mill, not weapons or defenses.
  const t = new Trial(crew, seed, difficulty, days)
  if (crew === 1) t.ok('a', 'solo')
  t.siege()
  const s = t.s
  s.owned.push(...upgrades)
  for (const p of Object.values(s.players).slice(0, last.footwear))
    p.footwear = { kind: 'shoes', id: ++s.serial }
  let state = seed ^ 0xa37b4159
  const roll = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const cadence = 5 + Math.floor(8 * roll())
  const result = fight(t, 2700, 0, () => cadence + Math.floor(3 * roll()) - 1)
  return { ...production, cadence, ...result }
}
type Season = ReturnType<typeof season>

// Reprice the final vote with the same history and random draws. Set aside
// points from the first mill or bag choice onward. A pilot could put them
// into defenses instead. Only compare deliveries here, never award a fight.
function compareVotes(rows: Season[]) {
  let compared = 0,
    changedMix = 0,
    onlyWith = 0,
    onlyWithout = 0
  for (const row of rows) {
    const rules = builtIn[preset(row.difficulty, row.days)]
    const run = forecast(row, rules, row.seed, true)
    const last = run.shifts.at(-1)!
    assert.equal(run.shifts[0].outstanding, row.opening)
    assert.equal(last.outstanding, row.outstanding)
    assert.equal(row.outcome === 'vacation', !last.outstanding)
    assert.equal(run.score, row.score)
    assert.deepEqual(
      run.shifts.flatMap((d) => d.upgrades),
      row.upgrades,
    )
    const choice = run.shifts.at(-2)!.upgrades.find((k) => k === 'swiftMill' || k === 'bag')
    if (!choice) continue
    const plan = upgradePlan(row, rules)
    const other = forecast(row, rules, row.seed, true, plan.slice(0, plan.indexOf(choice)))
    assert.deepEqual(other.shifts.slice(0, -2), run.shifts.slice(0, -2))
    const alt = other.shifts.at(-1)!
    assert.deepEqual(alt.carry, last.carry)
    compared++
    if (productIds.some((k) => alt.toys[k] !== last.toys[k])) changedMix++
    if (!last.outstanding && alt.outstanding) onlyWith++
    if (last.outstanding && !alt.outstanding) onlyWithout++
  }
  return { compared, changedMix, onlyWith, onlyWithout }
}

function summarize(key: string, crew: number, rows: Season[]) {
  const count = (outcome: string) => rows.filter((row) => row.outcome === outcome).length
  const vacation = count('vacation'),
    freedom = count('freedom'),
    defeat = count('defeat'),
    unresolved = count('siege')
  assert.equal(vacation + freedom + defeat + unresolved, rows.length)
  return {
    key,
    crew,
    samples: rows.length,
    dayOne: rows.filter((row) => !row.opening).length,
    vacation,
    freedom,
    defeat,
    unresolved,
    ...(report && compareVotes(rows)),
  }
}

if (isMainThread) {
  await mkdir(directory, { recursive: true })
  const summary: ReturnType<typeof summarize>[] = []
  await Promise.all(
    Array.from(
      { length: 10 },
      (_, i) =>
        new Promise<void>((resolve, reject) => {
          const thread = new Worker(new URL(import.meta.url), {
            workerData: i + 1,
            argv: process.argv.slice(2),
          })
          thread.on('message', (row) => summary.push(row))
          thread.on('error', reject)
          thread.on('exit', (code) =>
            code ? reject(new Error('Worker exited ' + code)) : resolve(),
          )
        }),
    ),
  )
  assert.equal(summary.length, modes.length * calendars.length * 10)
  summary.sort((a, b) => a.key.localeCompare(b.key) || a.crew - b.crew)
  console.table(summary)
  if (report) {
    const csv = [
      'Difficulty,Days,Players,Seasons,Day one clear,Vacation,Beat Santa,Defeat,Still fighting at 45 min,Final votes compared,Mix changed,Vacation only with purchase,Vacation only without purchase',
      ...summary.map((r) =>
        [
          ...r.key.split('-'),
          r.crew,
          r.samples,
          r.dayOne,
          r.vacation,
          r.freedom,
          r.defeat,
          r.unresolved,
          r.compared,
          r.changedMix,
          r.onlyWith,
          r.onlyWithout,
        ].join(','),
      ),
    ]
    await writeFile(join(directory, 'outcomes.csv'), csv.join('\r\n') + '\r\n')
  }
  const filename = ['summary', ...modes, ...calendars].join('-') + '.json'
  await writeFile(join(directory, filename), JSON.stringify(summary, null, 2) + '\n')
} else {
  const crew = Number(workerData)
  for (const difficulty of modes)
    for (const days of calendars) {
      const key = preset(difficulty, days)
      const file = join(directory, key + '-' + crew + '.json')
      const rows: Season[] = report
        ? JSON.parse(await readFile(file, 'utf8'))
        : Array.from({ length: samples }, (_, i) => season(crew, difficulty, days, offset + i))
      assert(
        rows.length &&
          rows.every((r) => r.crew === crew && r.days === days && r.difficulty === difficulty),
      )
      assert.equal(new Set(rows.map((r) => r.seed)).size, rows.length)
      if (!report) await writeFile(file, JSON.stringify(rows) + '\n')
      parentPort!.postMessage(summarize(key, crew, rows))
    }
}
