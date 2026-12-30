// Historical scenarios for docs/campaign-balance.md. Their fixed order
// and victory assertions describe ab9e992. Run pnpm test:balance:all
// for the current presets and test:balance:skilled for full input runs.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { difficultyRules, type Difficulty } from '../src/game/difficulty.ts'
import { treeCost } from '../src/game/designs.ts'
import { tune } from '../src/game/rules.ts'
import { Expedition, plans, type Strategy } from './expedition.ts'
import { stressOrders, duskTest, finalDesigns } from './forecast.ts'
import { haulTrial } from './hauls.ts'
import { farmingReview, mixedDebt } from './farming.ts'
import { workshopPace } from './workshop-pace.ts'
import { prepared } from './prepared.ts'
import { fight } from './scripted-fight.ts'
import { Trial } from './simulation.ts'

const directory = process.env.EVIDENCE_DIR || '.work/evidence'
const crews = [2, 3, 4, 5, 6]
const variants = Object.keys(plans) as Strategy[]
const totalCost = treeCost()

const runCampaigns = (difficulty: Difficulty, sizes = crews) =>
  sizes.flatMap((crew) =>
    variants.map((strategy, index) => {
      const seed = 43 + (crew - 2) * 127 + index
      const run = new Expedition(crew, seed, strategy, difficulty).campaign()
      assert.equal(run.outcome, 'vacation', JSON.stringify(run))
      assert.deepEqual(run.errors, [])
      assert(run.days[3].remainingDesigns > 0)
      assert(run.days[2].offer.includes('1 bird'))
      if (strategy === 'debt') {
        assert.equal(run.days[0].outstanding, 1)
        assert.equal(run.days[1].debt, 1)
        assert.equal(run.days[1].outstanding, 0)
      }
      if (strategy === 'wooden') assert(!run.days.some((x) => x.unlocks.includes('pickaxe')))
      if (strategy === 'bankWisps') assert(run.days.some((x) => x.startStock.wisp > 0))
      return run
    }),
  )

const testSieges = (difficulty: Difficulty) =>
  crews.map((crew) => {
    const t = new Trial(crew, 72566, difficulty)
    t.siege()
    const minions = t.s.enemies.filter((e) => e.kind === 'minion').length
    assert.equal(minions, 2 + difficultyRules[difficulty].extraEnemies)
    const result = fight(t)
    assert.equal(result.outcome, 'freedom')
    assert(result.jumps > 0 && Object.values(result.tells).every((count) => count > 0))
    return { crew, minions, ...result }
  })
const campaigns = runCampaigns('easy')
const unprepared = testSieges('easy')
const challenges = (['medium', 'hard'] as const).map((difficulty) => ({
  difficulty,
  rules: difficultyRules[difficulty],
  campaigns: runCampaigns(difficulty),
  unprepared: testSieges(difficulty),
  orders: stressOrders(100, difficulty),
}))
// The matched comparison stops at six. The larger Hard crews must
// survive three or four wolves per gate and still fill their orders.
const largeCrews = runCampaigns('hard', [7, 8, 9, 10])
const recovery = crews.flatMap((crew) =>
  [false, true].map((axe) => {
    const e = new Expedition(crew, 3, 'balanced')
    for (let i = 0; i < 4; i++) {
      if (!i && axe) e.run(e.tool('a', 'axe'))
      e.t.next()
    }
    const d = e.day()
    assert.equal(e.s.phase, 'vacation', JSON.stringify(d))
    return {
      crew,
      axe,
      old: d.debt,
      today: d.offer,
      recovered: d.made,
      seconds: d.finalParcel,
      millWait: d.millWaiting,
    }
  }),
)

const orders = stressOrders()
const finalVotes = crews.flatMap(finalDesigns)
const dusk = [0, 3, 4].flatMap((stored) =>
  Array.from({ length: 64 }, (_, i) => duskTest(i + 1, stored)),
)
const hauls = [haulTrial(false), haulTrial(true)]
const farming = farmingReview()
assert.equal(farming.former.cost, 99)
assert.equal(farming.current.cost, 225)
assert.equal(farming.current.cost, totalCost)
assert(farming.current.stress.every((run) => !run.locked))
assert(farming.former.runs.some((run) => run.surplus === 4 && !run.locked))
// The old high-output route still earns the pre-barrel budget of 184 points.
// That score stays fixed even when a design changes price.
assert(
  farming.current.runs.some(
    (run) =>
      Array.isArray(run.surplus) && run.surplus[1] === 11 && run.score === 184 && run.locked === 2,
  ),
)
assert(
  farming.current.runs.some(
    (run) => run.alreadyMade === run.dueAtFifthDawn && run.fifthDay.made === 0,
  ),
)
const advancedRecovery = [43, 301].flatMap((seed) =>
  [false, true].flatMap((saved) => [
    mixedDebt(2, saved, seed),
    mixedDebt(4, saved, seed),
    mixedDebt(6, saved, seed),
    mixedDebt(6, saved, seed, true),
  ]),
)
for (const run of advancedRecovery) {
  assert.equal(run.outcome, 'vacation')
  assert(run.old.console > 0 && run.old.robot > 0)
  assert.equal(run.originalCrew.ok, true)
  if (run.reduceToPair) {
    // The ledger was issued for six. Its safety allowance can exceed
    // the time budget with only two left. Keep all obligations and test
    // the real trip, production and deliveries with those two elves.
    if (!run.before.ok) assert.deepEqual(run.before.problems, ['Shift window'])
    assert(run.timeLeft >= 15 && run.finale.remaining === 0)
  } else assert.equal(run.before.ok, true)
  assert.equal(run.stock.wisp, run.saved ? 3 : 0)
  assert.deepEqual(run.errors, [])
}
const defenses = [0, 9].map((hold) => {
  const loose = prepared(false, 301, hold)
  const placed = prepared(true, 301, hold)
  assert.equal(placed.result.outcome, 'freedom')
  assert.equal(loose.result.outcome, 'freedom')
  assert.equal(loose.loose.length, 4)
  assert.equal(placed.positions.length, 4)
  assert.deepEqual(placed.stockAfter, loose.stockAfter)
  assert.equal(placed.score, loose.score)
  assert.equal(placed.workDone, loose.workDone)
  assert.equal(loose.result.turretShots + loose.result.trapsSprung, 0)
  assert(placed.result.turretShots > 0)
  assert(placed.result.seconds < loose.result.seconds)
  if (hold) {
    assert(placed.result.trapsSprung > 0)
    assert.equal(placed.broken, 1)
  }
  return { hold, loose, placed }
})
const summary = crews.map((crew) => {
  const rows = campaigns.filter((c) => c.crew === crew)
  const base = rows.find((c) => c.strategy === 'balanced')!
  const debt = rows.find((c) => c.strategy === 'debt')!
  const days = rows.flatMap((c) => c.days)
  return {
    crew,
    runs: rows.length,
    dayOneFirst: base.days[0].firstParcel,
    dayOneOrder: base.days[0].finalParcel,
    hardestGoal: Math.max(...days.filter((d) => d.day === 5).map((d) => d.made)),
    latestDelivery: Math.max(...days.map((d) => d.finalParcel)),
    latestDuskDelivery: Math.max(...days.map((d) => d.duskToTree)),
    repaidBy: debt.days[1].finalParcel,
    nightFourBank: base.days[3].bank,
    nightFourLocked: base.days[3].remainingDesigns,
    runScore: base.score,
    unarmedFight: unprepared.find((f) => f.crew === crew)!.seconds,
  }
})

const report = {
  method: {
    model:
      'Controlled-clock TypeScript simulation. Scripted input, not human or browser observations.',
    units: 'Times in seconds. Zero indicates that an optional step was not needed.',
    stepHz: tune.hz,
    daySeconds: tune.duration / 1000,
    duskSeconds: tune.duskStart / 1000,
    campaigns:
      'A hauler and a toy maker use ordinary game inputs from spawn. A third elf joins for branches, fruit and wisps. An available third or fourth elf can split large logging orders. The crew votes together. No sled, direct item grants or tool boosts. Time runs to the bell and the crew clears any remaining enemies. A vote takes 90 simulated seconds after the tally.',
    challenges:
      'Medium and Hard repeat all five crew sizes and six strategies from Easy. The courier sets out 24 seconds before dusk and waits for first glow at the Fen. The crew regroups after work to defend the yard. On Hard idle elves also guard the courier between jobs, dodge bites, revive teammates and recover dropped parcels. The siege starts with empty hands.',
    waiting:
      'Mill waiting records seconds with pending work and no running job, including waits for dusk and a full chute.',
    recovery:
      'Additional controlled cases start after four empty days with and without an axe crafted on day one. Seed 3.',
    orders:
      'Every earlier line is owed. Committed knowledge varies across six synthetic sets. Does not award points or buy designs.',
    finalVotes:
      'Three full campaigns per crew size using seed 301. Buy Pickaxe and Walk as points allow. Identical deliveries, weather, supplies, score and depletion through the fourth bell. Only the final vote changes. Mill seconds exclude waiting for materials. An electronic order still requires a trip at dusk.',
    dusk: 'Day four storms with ore in the chest. One console with no saved wisps, then three owed and one new with three or four saved. No help clicks or speed designs. The courier leaves the workshop at first glow. Deposit, delivery and time left at the bell are in seconds.',
    hauls:
      'Isolated fixture with prebuilt equipment at the lane. Same tree and ledger. The loaded return has two riders. Totals include harvesting and chest unloading.',
    unprepared:
      'Four zero-output nights and a final shortfall. No purchases or defenses. Every three ticks the crew can move, slap, dodge, jump or revive. Tells count warnings for each of Santa’s attacks, including any interrupted before impact.',
    farming:
      'Identical scripts at the original and current fixed prices. Days 1–4 add 4 or 6 cars per day. Store and StoreBoth shelve extras, Basic and Ribbon deliver them, and Mixed prioritizes both advanced families. All crews bank spare first-night points for Snowshoes and Swift mill. Larger crews gather sticks for four pairs in spare daylight. Ribbon uses quick bags and ties bows while time permits, adding Fancy paper when the mill is waiting for stock. On the last day couriers leave an extra 15 seconds in reserve when deciding whether to tie another bow. StoreBoth shelves equal batches of cars and trains, 6/10/10/12 toys or 6/10/12/14 in the larger paired run. High-output Ribbon adds 7/11/7/7 extra cars. Stress uses 17/15/13/10 for two on seed 300 (including one extra pine bird on day three), 13/13/14/13 for four and 12/10/14/12 for six. Day five uses shelf stock before making any more toys. Spending stops at the fourth vote. Fen departures can begin 24 seconds before dusk.',
    advancedRecovery:
      'Earn both advanced toy families through ordinary inputs, with or without 3 wisps stored at dusk on day two. Skip days three and four. In reduceToPair runs, four seats leave a six-player crew before the fourth bell. Compare the same ledger at its original crew size and its actual size at dawn. The smaller team can lose the planner’s safety margin. It must still finish at least 15 seconds early. Planner times use milliseconds. Time left uses seconds. Fen departures can begin 24 seconds before dusk.',
    pace: 'Isolated fifth shift with the exact materials already stocked. One courier queues, walks, folds basic paper, stages at the tree and returns. Five possible assist patterns. Four strokes per job, steady strokes on consoles, steady on every job, a different helper each job and every helper simultaneously, all compared against no strokes. One click per eight ticks per active helper. Times from start in seconds.',
    defenses:
      'Two elves earn Pickaxe, Ribbon and three defenses. Leave one car short after building a trap, a turret, a barricade and a spare trap. Same stock and spend, deliberately placing with E versus leaving loose with X. The spare crosses into the siege. Hold gives the number of seconds before the pair start fighting, included in elapsed time. No weapon designs.',
  },
  totalCost,
  challenges,
  largeCrews,
  summary,
  orders,
  finalVotes,
  hauls,
  recovery,
  dusk,
  unprepared,
  farming,
  advancedRecovery,
  defenses,
  pace: workshopPace(),
  campaigns,
}
await mkdir(directory, { recursive: true })
const destination = join(directory, 'balance.json')
await writeFile(destination, JSON.stringify(report, null, 2) + '\n')
console.table(summary)
console.log(orders)
console.log(hauls)
console.log('Saved', destination)
