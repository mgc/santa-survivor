import assert from 'node:assert/strict'
import { buyBlock, type Design } from '../src/game/designs.ts'
import { bearing, type Vec } from '../src/game/geometry.ts'
import type { DefenseKind } from '../src/game/items.ts'
import { unmade } from '../src/game/orders.ts'
import { tune } from '../src/game/rules.ts'
import { Farming } from './farming.ts'
import { fight } from './scripted-fight.ts'
import { seconds } from './expedition.ts'

const purchases: Design[] = ['pickaxe', 'ribbon', 'barricade', 'trap', 'turret']
class Outpost extends Farming {
  *supplies(jobs: ReturnType<typeof unmade>) {
    yield* super.supplies(jobs)
    // Reserve parts for the gate while there is still daylight. The
    // active and loose rehearsals pay exactly the same gathering costs.
    if (this.s.day === 2) {
      yield* this.tool('a', 'pickaxe')
      yield* this.gather('a', 'ore', 2)
    }
    if (this.s.day === 3) {
      yield* this.gather('a', 'stick', 5)
      yield* this.gather('a', 'stone', 2)
    }
    // Use the first afternoon to cut a nearby oak. Bring full loads
    // back before dusk while the trees are close, then ease off as the
    // trips get longer. Both crews still start the last day with 12 wood.
    if (this.s.day === 1) yield* this.tool('a', 'axe')
    const reserve = [16, 28, 20, 12][this.s.day - 1]
    if (reserve) yield* this.gather('a', 'wood', reserve, true)
  }
  purchase() {
    const chosen: Design[] = []
    for (const choice of purchases) {
      if (this.s.owned.includes(choice)) continue
      if (buyBlock(this.s, choice)) break
      this.t.ok('a', 'buy', { choice })
      chosen.push(choice)
    }
    this.t.advance(90_000)
    this.t.unanimous()
    return chosen
  }
  *deploy(kind: DefenseKind, spot: Vec, active: boolean) {
    yield* this.build('a', kind)
    const id = this.t.a.hand!.id
    yield* this.go('a', { x: spot.x, z: spot.z + 2.28 }, spot)
    yield* this.press('a', active ? 'e' : 'x', {}, spot)
    assert.equal(this.t.a.hand, null)
    assert.equal(
      this.s.defenses.some((d) => d.id === id),
      active,
    )
    assert.equal(
      this.s.dropped.some((d) => d.item.id === id),
      !active,
    )
  }
}

// Identical bills and manufacturing in both cases. Only E versus X differs
// at the placement spots. One paid spare crosses into the siege in hand.
export function prepared(active: boolean, seed = 301, hold = 9) {
  const e = new Outpost(2, seed, 'balanced')
  const { s, t } = e
  // Keep the pair's eight day-two toys and reserve the same timber for defenses.
  const days = [4, 2, 4, 4].map((extra) => e.produce('ribbon', extra))
  assert(purchases.every((k) => s.owned.includes(k)))
  const stockBefore = { ...s.stock }
  e.run(e.deploy('trap', { x: -6.5, z: -7.5 }, active))
  // Keep the turret behind the front line. Santa can smash it with a
  // single stomp if the crew arrives late and fights on the threshold.
  e.run(e.deploy('turret', { x: -6.5, z: 5.6 }, active))
  const jobs = unmade(s)
  jobs.car--
  assert(jobs.car >= 0)
  e.run(e.supplies(jobs), e.serve(jobs, false))
  // Keep the direct trip up the lane clear until the last forest run.
  e.run(e.deploy('barricade', { x: -6.5, z: -3.5 }, active))
  e.run(e.build('a', 'trap'))
  const spare = t.a.hand!
  const workDone = seconds(s.now - s.started)
  while (s.now + 1000 / tune.hz < s.deadline) e.tick()
  t.next()
  assert.equal(s.phase, 'siege')
  const missing = s.tally!.missing
  assert.equal(missing.length, 1)
  assert.equal(missing[0].qty - missing[0].done, 1)
  assert.equal(t.a.hand, spare)
  const santa = s.enemies.find((e) => e.kind === 'santa')!
  t.ok('a', active ? 'e' : 'x', {}, bearing(t.a, santa), 0)
  assert.equal(
    s.defenses.some((d) => d.id === spare.id),
    active,
  )
  assert.equal(t.a.hand, null)
  const positions = structuredClone(s.defenses)
  const result = fight(t, 750, hold)
  assert.deepEqual(e.errors, [])
  return {
    active,
    seed,
    hold,
    days,
    stockBefore,
    stockAfter: { ...s.stock },
    score: s.score,
    workDone,
    missing,
    positions,
    loose: s.dropped.map((d) => d.item.kind),
    broken: s.defenses.filter((d) => !d.hp).length,
    result,
  }
}
