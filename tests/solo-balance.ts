import assert from 'node:assert/strict'
import { buyBlock, type Design } from '../src/game/designs.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { target } from '../src/game/interaction.ts'
import { bed, doorstep, indoors, porchDoor } from '../src/game/interior.ts'
import { isToy } from '../src/game/items.ts'
import { demand, unmade } from '../src/game/orders.ts'
import { budget } from '../src/game/planner.ts'
import { tune } from '../src/game/rules.ts'
import { mill, wrap, tree } from '../src/game/yard.ts'
import { Expedition, plans, seconds } from './expedition.ts'

const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, b) => a + b, 0)

// No helper to run the chute. Queue the order, gather one load
// while it runs, then wrap and stage any completed toys before leaving.
export function* soloWork(e: Expedition) {
  const { s, a } = e.t
  yield* e.tool('a', 'axe')
  yield* e.snowshoes()
  const jobs = unmade(s)
  // Unpaid jobs stay in the queue if we leave the mill to explore.
  for (const job of s.mill.queue) jobs[job.kind] = Math.max(0, jobs[job.kind] - job.qty)
  assert.equal(jobs.bird, 0)
  if (jobs.robot || jobs.console || jobs.walkieTalkie) yield* e.tool('a', 'pickaxe')
  const { materials } = budget(s, [])
  assert(s.stock.wisp >= materials.wisp)
  const need = {
    wood: Math.max(0, materials.wood - s.stock.wood),
    berry: Math.max(0, materials.berry - s.stock.berry),
    ore: Math.max(0, materials.ore - s.stock.ore),
    stick: Math.max(0, materials.stick - s.stock.stick),
  }
  yield* e.station('a', mill)
  while (total(demand(s.orders))) {
    if (total(jobs) && !s.mill.queue.length) {
      yield* e.station('a', mill)
      let room: number = tune.queue
      for (const k of ['console', 'robot', 'walkieTalkie', 'car', 'train'] as const) {
        const qty = Math.min(room, jobs[k])
        if (!qty) continue
        yield* e.press('a', 'queue', { choice: k, qty }, mill)
        jobs[k] -= qty
        room -= qty
      }
    }
    if (!s.mill.output.length && total(need)) {
      // Bring at least one load of wood before collecting train berries.
      const berry =
        need.berry &&
        (!need.wood || s.stock.wood >= 2 || (need.wood < materials.wood && !s.stock.berry))
      const k = berry ? 'berry' : need.wood ? 'wood' : need.ore ? 'ore' : 'stick'
      // Do not start a new logging run into the dusk pack with no
      // partner to rescue us. Get clear of the chest and guard the yard.
      if (s.day === 1 && s.dusk && s.difficulty !== 'easy' && k === 'wood') {
        yield* e.go('a', { x: 5, z: 1 })
        return
      }
      const n = Math.min(tune.capacity, need[k])
      yield* e.gather('a', k, n, k === 'wood' && s.day > 1)
      need[k] -= n
      continue
    }
    yield* e.station('a', mill)
    while (!s.mill.output.length) yield
    yield* e.press('a', 'e', {}, mill)
    const toy = a.hand
    assert(isToy(toy))
    yield* e.station('a', wrap)
    if (s.owned.includes('bag')) yield* e.press('a', 'wrap', { choice: 'bag' }, wrap)
    else yield* e.press('a', 'e', {}, wrap)
    while (!toy.wrap) yield
    if (s.fold) {
      yield* e.station('a', wrap)
      yield* e.press('a', 'e', {}, wrap)
    }
    yield* e.station('a', tree)
    yield* e.press('a', 'e', {}, tree)
  }
}

export function soloRun(seed: number, difficulty: Difficulty, earlyBed: boolean) {
  const e = new Expedition(1, seed, 'wooden', difficulty, 12)
  const { t } = e
  t.ok('a', 'solo')
  const { s } = e
  const days = []
  for (let day = 1; day <= 12; day++) {
    assert.equal(s.phase, 'working')
    const due = total(demand(s.orders))
    e.run(soloWork(e))
    assert.equal(total(demand(s.orders)), 0)
    const finalParcel = seconds(s.now - s.started)
    if (day >= 8 && day < s.days && !s.stock.wisp) {
      // A solo elf can no longer sleep through every dusk. Bank a full
      // pond's minimum spawn to limit the number of trips past the wolves.
      e.run(e.wisps('a', 3))
      // Reach the open patrol lane before fighting the pack alone.
      // Against the chest there is no room to dodge a second wolf.
      if (difficulty === 'hard') e.run(e.go('a', { x: 5, z: 1 }))
    } else if (earlyBed && day < s.days && s.deadline - s.now > 13_000) {
      e.run(e.go('a', doorstep, porchDoor))
      e.run(e.press('a', 'e', {}, porchDoor))
      assert(indoors(t.a))
      e.run(e.go('a', { x: bed.x, z: bed.z + 0.7 }, bed))
      assert.equal(target(t.a, s)?.kind, 'bed')
      t.ok('a', 'e')
      assert(s.bedtime)
    }
    days.push({ day, due, finalParcel, slept: s.bedtime })
    e.waitForBell()
    if (e.s.phase === 'defeat') break
    t.reveal()
    if (e.s.phase === 'snowflake') {
      const upgrades: Design[] = []
      if (day >= 5) upgrades.push('pickaxe', 'mechanical')
      if (day >= 8) upgrades.push('electronic')
      for (const d of [...upgrades, ...plans.wooden]) {
        if (s.owned.includes(d)) continue
        if (buyBlock(s, d)) break
        t.ok('a', 'buy', { choice: d })
      }
      t.advance(90_000)
      t.unanimous()
    }
  }
  assert.deepEqual(e.errors, [])
  if (s.phase === 'defeat') assert.equal(t.a.hp, 0)
  else assert.equal(s.phase, 'vacation')
  return { seed, difficulty, earlyBed, days, outcome: s.phase }
}
