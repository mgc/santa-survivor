import assert from 'node:assert/strict'
import { ingredientIds, productIds, type Product } from '../src/game/items.ts'
import { free } from '../src/game/movement.ts'
import { recipes } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { mill } from '../src/game/yard.ts'
import { Expedition, seconds } from './expedition.ts'

// Controlled workshop comparison. Keep the walk from the chute to the table
// and tree, and vary only the order size, tool use and number of helpers.
const paired = { car: 3, train: 3, robot: 3, console: 2, bird: 0, walkieTalkie: 0 }
const full = { car: 5, train: 5, robot: 6, console: 4, bird: 0, walkieTalkie: 0 }
type Pace = 'automatic' | 'four' | 'consoles' | 'steady' | 'rotate' | 'together'
function batch(crew: 2 | 6, jobs: Record<Product, number>, pace: Pace) {
  const e = new Expedition(crew, 221, 'balanced')
  const { t, s } = e
  const units = Object.values(jobs).reduce((n, v) => n + v, 0)
  s.day = 5
  s.owned.push('pickaxe', 'mechanical', 'electronic', 'saw', 'wand')
  s.orders = productIds
    .filter((k) => jobs[k])
    .map((kind) => ({ day: s.day, kind, qty: jobs[kind], done: 0 }))
  for (const k of productIds)
    for (const a of ingredientIds) s.stock[a] += jobs[k] * (recipes[k].inputs[a] || 0)

  // Leave the route to the table open. A courier squeezing past on
  // the right can otherwise push a stationary helper out of range.
  // Blue queues and carries every gift. Red and the other seats have
  // already picked up one of each matching tool in their three slots.
  const helpers = t.ids
    .filter((id) => id !== 'b')
    .map((id, i) => {
      const [dx, dz] = [
        [-0.78, 1.8],
        [-0.78, 1.02],
        [-1.57, 1.62],
        [0.84, 1.0],
        [0, 0.99],
      ][i]
      const p = t.by(id, mill, dx, dz)
      e.input(id, 0, 0, p.yaw)
      assert(free(p, tune.radius, s), 'standing room for ' + id)
      p.pack = [{ id: ++s.serial, kind: 'saw' }, { id: ++s.serial, kind: 'wand' }, null]
      return { p, clicks: 0, accepted: 0 }
    })
  t.by('b', mill, 0, 1.8)
  let last = 0
  function* assist() {
    let current = 0,
      age = 0
    while (s.made !== units) {
      const j = s.mill.running
      if (j && pace !== 'automatic' && (pace !== 'consoles' || j.kind === 'console')) {
        if (j.id !== current) {
          age = 0
          current = j.id
        }
        const group =
          pace === 'together' ? helpers : [helpers[pace === 'rotate' ? s.made % helpers.length : 0]]
        for (const h of group) {
          const { p } = h
          const tool = recipes[j.kind].tool
          if (age === 0 && p.hand?.kind !== tool) {
            const qty = p.pack.findIndex((g) => g?.kind === tool) + 1
            assert(qty)
            t.ok(p.id, 'equip', { qty }, p.yaw, 0)
          }
          if (age % 8 || !age || (pace === 'four' && age > 32)) continue
          // Send the observed id even if another helper finishes the job.
          const before = p.boostAt
          t.ok(p.id, 'click', { id: j.id }, p.yaw, 0)
          h.clicks++
          if (p.boostAt !== before) h.accepted++
        }
        age++
      }
      yield
    }
    last = seconds(s.now - s.started)
  }

  e.run(e.production(jobs), assist())
  assert.deepEqual(e.errors, [])
  assert.equal(s.parked.length, units)
  assert(s.parked.every((q) => q.forDay === 5 && q.wrap === 'basic'))
  assert(ingredientIds.every((a) => s.stock[a] === 0))
  return {
    crew,
    units,
    pace,
    firstDelivery: e.first,
    lastProduced: last,
    lastDelivery: e.dueAt,
    hopperWait: seconds(e.millWait),
    attempts: helpers.reduce((n, h) => n + h.clicks, 0),
    strokes: helpers.reduce((n, h) => n + h.accepted, 0),
    byPlayer: Object.fromEntries(helpers.map((h) => [h.p.name, h.accepted])),
  }
}

export function workshopPace() {
  const rows = []
  for (const [crew, jobs] of [
    [2, paired],
    [6, paired],
    [6, full],
  ] as const) {
    const automatic = batch(crew, jobs, 'automatic')
    const four = batch(crew, jobs, 'four')
    const consoles = batch(crew, jobs, 'consoles')
    const steady = batch(crew, jobs, 'steady')
    assert.equal(four.strokes, four.units * 4)
    assert(steady.lastDelivery < four.lastDelivery && four.lastDelivery < automatic.lastDelivery)
    assert(consoles.strokes < steady.strokes && consoles.lastDelivery < automatic.lastDelivery)
    rows.push(automatic, four, consoles, steady)
    if (crew === 2) continue
    const rotate = batch(crew, jobs, 'rotate')
    const together = batch(crew, jobs, 'together')
    assert.equal(together.attempts, 5 * steady.attempts)
    assert(Object.values(rotate.byPlayer).every((n) => n > 0))
    assert.equal(rotate.strokes, steady.strokes)
    // Several wands wave together, but they still grant just one speed bonus.
    assert(together.strokes > steady.strokes)
    for (const combined of [rotate, together]) {
      assert.equal(combined.lastDelivery, steady.lastDelivery)
      assert.equal(combined.lastProduced, steady.lastProduced)
    }
    rows.push(rotate, together)
  }
  for (let i = 0; i < 4; i++) assert.equal(rows[i].lastDelivery, rows[i + 4].lastDelivery)
  return { paired, full, rows }
}
