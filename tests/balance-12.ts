// Historical scenarios for docs/campaign-balance.md. Their fixed order
// and victory assertions describe ab9e992. Run pnpm test:balance:all
// for the current presets and test:balance:skilled for full input runs.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { duskDuration, requiredToys, shiftDuration } from '../src/game/campaign.ts'
import { difficulties, type Difficulty } from '../src/game/difficulty.ts'
import { orderGoal } from '../src/game/planner.ts'
import { tune } from '../src/game/rules.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { patches, redwoods, smallTrees } from '../src/game/yard.ts'
import { Expedition, plans, seconds, type Strategy } from './expedition.ts'
import { stressOrders } from './forecast.ts'
import { fight } from './scripted-fight.ts'
import { RedwoodExpedition } from './redwood-route.ts'
import { soloRun } from './solo-balance.ts'
import { Trial } from './simulation.ts'

const crews = Array.from({ length: 9 }, (_, i) => i + 2)
const strategies = Object.keys(plans) as Strategy[]
const daySeconds = seconds(shiftDuration(12))
const duskSeconds = seconds(duskDuration(12))
const timber = patches.filter((p) => !p.starter && p.item === 'wood' && p.tool !== 'saw')
const baseWood = timber.reduce((sum, p) => sum + p.capacity, 0)
const smallTreeSticks = [...smallTrees.values()].reduce((sum, p) => sum + p.capacity, 0)
const sticksPerWood = crafts.wood.stick!
const redwoodYield = redwoods[0].capacity

// Capacity sensitivity only. No sticks, redwoods or free stock are injected
// into the input-driven campaigns. Day one's opening piles are separate.
function woodPressure(difficulty: Difficulty, crew: number) {
  let wanted = 0
  for (let day = 2; day <= 12; day++) {
    const wooden = orderGoal(day, crew, false, false, difficulty, 12) - requiredToys(day, 12).length
    // Assume every wooden slot except the recurring pine bird costs two wood.
    wanted += (wooden - Number(day % 3 === 0)) * recipes.car.inputs.wood!
  }
  const gap = Math.max(0, wanted - baseWood)
  const scenarios = [0, 1, 2, 3, 4].map((redwoods) => {
    const logs = baseWood + redwoods * redwoodYield - (redwoods ? crafts.saw.wood! : 0)
    const sticksNeeded = Math.max(0, wanted - logs) * sticksPerWood
    return { redwoods, logs, sticksNeeded, surplus: Math.max(0, logs - wanted) }
  })
  assert(scenarios[0].sticksNeeded <= smallTreeSticks)
  return { crew, wanted, gap, scenarios }
}

function run(difficulty: Difficulty, crew: number, strategy: Strategy, saw = false) {
  const seed = 43 + (crew - 2) * 127 + strategies.indexOf(strategy)
  const Driver = saw ? RedwoodExpedition : Expedition
  const e = new Driver(crew, seed, strategy, difficulty, 12)
  const campaign = e.campaign()
  const { s } = e
  const atSiege = s.phase === 'siege'
  const skipped = (day: number) =>
    (strategy === 'wooden' ? Math.max(0, day - 5) : 0) +
    (strategy === 'wooden' || strategy === 'mechanical' ? Math.max(0, day - 8) : 0)
  assert.deepEqual(e.errors, atSiege && !skipped(12) ? ['Bell interrupted work on day 12'] : [])
  assert(s.phase === 'vacation' || atSiege || s.phase === 'defeat')
  assert.equal(campaign.days.length, s.phase === 'defeat' ? s.day - 1 : 12)
  if (s.phase === 'defeat') assert(Object.values(s.players).every((p) => !p.hp))
  for (const d of campaign.days) {
    assert(d.finalParcel <= daySeconds)
    assert(d.wispsRequired <= d.startStock.wisp)
    if (atSiege && d.day === s.days && !skipped(d.day)) assert(d.outstanding > 0)
    else assert.equal(d.outstanding, skipped(d.day) + Number(strategy === 'debt' && d.day === 1))
  }
  const harvested = timber.reduce((sum, p) => sum + p.capacity - s.patches[p.id], 0)
  const birds = s.orders.filter((o) => o.kind === 'bird').map((o) => o.qty)
  const smallSticks = [...smallTrees.values()].reduce(
    (n, p) => n + p.capacity - (s.patches[p.id] ?? p.capacity),
    0,
  )
  const crafted = campaign.days.reduce((n, d) => n + d.craftedWood, 0)
  const stillOwed = s.orders.reduce((sum, o) => sum + o.qty - o.done, 0)
  const siege = atSiege ? fight(e.t) : undefined
  if (siege) assert(['freedom', 'defeat'].includes(siege.outcome))
  const redwood =
    e instanceof RedwoodExpedition
      ? {
          madeSaw: e.madeSaw,
          lifted: e.lifted,
          felled: e.felled,
          trips: e.trips,
          units: e.trips.reduce((n, t) => n + t.units, 0),
        }
      : undefined
  if (redwood) {
    assert.equal(redwood.units, redwoodYield)
    assert.equal(campaign.outcome, skipped(12) ? 'siege' : 'vacation')
  }
  return {
    ...campaign,
    redwood,
    harvested,
    smallSticks,
    crafted,
    mostBirds: Math.max(0, ...birds),
    lostDay: campaign.outcome === 'defeat' ? s.day : undefined,
    stillOwed,
    siege,
  }
}

// Lose the same amount of daylight every morning after the starter
// supplies expire. Keep the seeds matched to the main balanced runs.
function delayed(crew: number, secondsLost: number) {
  class SlowStart extends Expedition {
    prepare(jobs: Parameters<Expedition['prepare']>[0]) {
      if (this.s.day > 1) this.run(this.wait(secondsLost * tune.hz))
      super.prepare(jobs)
    }
  }
  const seed = 43 + (crew - 2) * 127 + strategies.indexOf('balanced')
  const e = new SlowStart(crew, seed, 'balanced', 'hard', 12)
  const { days, outcome } = e.campaign()
  const missed = days.filter((d) => d.outstanding)
  assert.equal(outcome, 'vacation')
  assert.deepEqual(
    e.errors,
    missed.map((d) => 'Bell interrupted work on day ' + d.day),
  )
  return {
    crew,
    seed,
    secondsLost,
    outcome,
    atDusk: days
      .filter((d) => !d.outstanding && d.finalParcel >= daySeconds - duskSeconds)
      .map((d) => d.day),
    missed: missed.map((d) => ({ day: d.day, outstanding: d.outstanding })),
    days,
  }
}

function review(difficulty: Difficulty) {
  const campaigns = crews.flatMap((crew) => strategies.map((plan) => run(difficulty, crew, plan)))
  for (const crew of crews)
    assert(
      campaigns.some((c) => c.crew === crew && c.outcome === 'vacation'),
      'No working route for ' + crew,
    )
  const completed = campaigns.flatMap((c) => c.days)
  const delivery = completed
    .filter((d) => !d.outstanding)
    .map((d) => d.finalParcel)
    .sort((a, b) => a - b)
  const summary = {
    difficulty,
    campaigns: campaigns.length,
    vacations: campaigns.filter((c) => c.outcome === 'vacation').length,
    sieges: campaigns.filter((c) => c.siege).length,
    freedoms: campaigns.filter((c) => c.siege?.outcome === 'freedom').length,
    lostDuringWork: campaigns.filter((c) => c.lostDay).length,
    shifts: completed.length,
    settledLedgers: delivery.length,
    median: delivery[Math.floor(delivery.length / 2)],
    p95: delivery[Math.ceil(delivery.length * 0.95) - 1],
    inDusk: delivery.filter((t) => t >= daySeconds - duskSeconds).length,
    lastTen: delivery.filter((t) => t >= daySeconds - 10).length,
    mostWood: Math.max(...campaigns.map((c) => c.harvested)),
    usedBenchWood: campaigns.filter((c) => c.crafted).length,
    mostCrafted: Math.max(...campaigns.map((c) => c.crafted)),
    mostBirds: Math.max(...campaigns.map((c) => c.mostBirds)),
  }
  console.log(summary)
  const sieges = crews.map((crew) => {
    function unarmed(previous = false) {
      const t = new Trial(crew, 72566, difficulty, 12)
      t.siege()
      // Hold the merged combat rules, minions, seed and inputs constant.
      // For the control only, set the pre-tuning health and retreat point.
      if (previous) {
        const santa = t.s.enemies.find((e) => e.kind === 'santa')!
        santa.hp = santa.maxHp = 3836 + 643 * (crew - 2)
        t.s.retreat = Math.ceil(santa.maxHp * 0.16)
      }
      const result = fight(t)
      assert(['freedom', 'defeat'].includes(result.outcome))
      return result
    }
    const before = difficulty === 'hard' ? unarmed(true) : undefined
    return { crew, ...unarmed(), before }
  })
  const orders = stressOrders(100, difficulty, 12)
  const pressure = crews.map((crew) => woodPressure(difficulty, crew))
  // These matched routes are separate from the six strategies used
  // across all crew sizes. Only the saw runs buy the saw design.
  const sawRuns =
    difficulty === 'hard' ? [run('hard', 8, 'balanced', true), run('hard', 8, 'wooden', true)] : []
  const delayedStarts =
    difficulty === 'hard'
      ? [20, 30, 40].flatMap((secondsLost) =>
          [2, 3, 4, 6, 8, 10].map((crew) => delayed(crew, secondsLost)),
        )
      : []
  const solo = [43, 301, 72566].flatMap((seed) => [
    soloRun(seed, difficulty, false),
    soloRun(seed, difficulty, true),
  ])
  assert(
    solo.some((run) => run.earlyBed && run.outcome === 'vacation'),
    'No working solo route',
  )
  return { summary, campaigns, orders, pressure, sieges, sawRuns, delayedStarts, solo }
}

const report = {
  daySeconds,
  duskSeconds,
  wood: { baseWood, smallTreeSticks, sticksPerWood, redwoodYield, planted: redwoods.length },
  results: difficulties.map(review),
}
const directory = process.env.EVIDENCE_DIR || '.work/evidence'
await mkdir(directory, { recursive: true })
const destination = join(directory, 'balance-12.json')
await writeFile(destination, JSON.stringify(report, null, 2) + '\n')
console.log('Saved', destination)
