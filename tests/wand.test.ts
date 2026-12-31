import { test } from 'node:test'
import assert from 'node:assert/strict'
import { productIds, type Product } from '../src/game/items.ts'
import { canCast, casting, cycle, hurry, queue } from '../src/game/machine.ts'
import { tune } from '../src/game/rules.ts'
import { benchCost, recipes } from '../src/game/recipes.ts'
import { mill } from '../src/game/yard.ts'
import { dancePeriod, wandDance } from '../src/stride.ts'
import { Trial } from './simulation.ts'

function castingTrial(kind: Product) {
  const t = new Trial()
  const { s, a, b } = t
  s.owned.push('pickaxe', 'mechanical', 'electronic', 'wand')
  Object.assign(s.stock, recipes[kind].inputs)
  t.by('a', mill, -0.72)
  t.by('b', mill, 0.72)
  a.hand = { kind: 'wand', id: ++s.serial }
  b.hand = { kind: 'wand', id: ++s.serial }
  assert.equal(queue(s, kind, 1, a), undefined)
  const job = s.mill.running!
  const cast = (who = 'a') => t.ok(who, 'click', { id: job.id }, t.s.players[who].yaw, 0)
  return { t, a, b, s, job, cast }
}

function close(actual: number, expected: number) {
  assert(Math.abs(actual - expected) < 0.001, actual + ' vs ' + expected)
}

for (const kind of productIds) {
  test('the wand makes a ' + kind + ' at 1.3× speed with no stacking or repeated payment', () => {
    const { t, s, job, cast } = castingTrial(kind)
    const start = s.now
    const finish = start + cycle(s, kind) / 1.3
    cast()
    while (s.now < finish - 300) {
      t.advance(260)
      cast('b')
      cast()
      close(job.finish, finish)
    }
    t.game.advance(finish - 1)
    assert.equal(s.mill.running, job)
    t.game.advance(finish + 1)
    assert.equal(s.mill.running, null)
    assert.equal(s.made, 1)
    assert.deepEqual(s.mill.output, [{ kind, id: job.id }])
  })
}

test('a held wand loops across input refreshes, then a fresh tap starts at the first step', () => {
  const { t, a, s, cast } = castingTrial('robot')
  const start = s.now
  cast()
  for (let i = 0; i < 12; i++) {
    t.advance(260)
    cast()
    assert(a.activity?.kind === 'wand')
    assert.equal(a.activity.started, start)
    assert.equal(a.activity.at, s.now)
  }
  t.advance(tune.wandCastMs + 1)
  assert(!casting(a, s))
  cast()
  assert(a.activity?.kind === 'wand')
  assert.equal(a.activity.started, s.now)
})

test('held casts repeat a pair of high kicks, a side step and a hop on both sides', () => {
  const beat = dancePeriod / 8
  const at = (n: number) => wandDance(n * beat, 1)
  for (const half of [0, 4]) {
    const first = at(half + 0.5)
    const second = at(half + 1.5)
    assert.equal(first.foot, half ? 1 : -1)
    assert.equal(first.foot, -second.foot)
    for (const step of [first, second]) {
      assert.equal(step.kick, 1)
      assert(step.shift * step.foot < 0)
      assert.equal(step.hop, 0)
    }
    const wide = at(half + 2.95)
    assert.equal(wide.step, 1)
    assert.equal(wide.lift, 0)
    assert(wide.shift * first.foot > 0.17)
    const spring = at(half + 3.5)
    assert.equal(spring.reach, 1)
    assert(spring.hop > 0.12 && spring.hop < 0.15)
  }
  const rest = wandDance(0, 0)
  for (let age = 0; age < dancePeriod; age += 5) {
    const step = wandDance(age, 1)
    assert(step.kick <= step.knee && step.open + step.reach <= 1 + 1e-6)
    assert.deepEqual(step, wandDance(age + 3 * dancePeriod, 1))
    assert.deepEqual(rest, wandDance(age, 0))
    const skis = wandDance(age, 1, 0)
    assert.equal(skis.kick + skis.hop + skis.knee + skis.step + skis.lift, 0)
    if (step.step > 0 && step.step < 1) assert(step.lift > 0 || step.hop > 0)
  }
})

test('tapping grants one short cast even across a large clock jump', () => {
  const { t, s, a, job, cast } = castingTrial('robot')
  const finish = job.finish
  t.advance(3000)
  const progress = () => 1 - (job.finish - s.now) / job.duration
  const before = progress()
  cast()
  close(before, progress())
  assert(casting(a, s))
  t.advance(13)
  cast()
  t.advance(12_000 / 1.3)
  assert(!job.wandUntil)
  assert(!casting(a, s))
  close(job.finish, finish - tune.wandCastMs * 0.3)
  assert.equal(s.made, 0)
})

test('leaving the mill, disconnecting or losing the wand ends the cast', () => {
  for (const reason of ['range', 'disconnect', 'drop', 'knockout']) {
    const { t, s, a, job, cast } = castingTrial('car')
    const finish = job.finish
    cast()
    t.advance(120)
    if (reason === 'range') t.by('a', mill, 0, 3)
    else if (reason === 'disconnect') t.game.disconnect('a', s.now)
    else if (reason === 'drop') t.ok('a', 'x', {}, 0, 0)
    else a.hp = 0
    t.advance(0)
    assert(!canCast(a, s))
    assert(!job.wandUntil)
    close(job.finish, finish - 36)
  }
})

test('ice cream, Swift mill and wand rates compose without losing progress at the bell', () => {
  const { t, s, a, job, cast } = castingTrial('car')
  s.owned.push('swiftMill')
  s.mill.running = null
  s.stock.wood = 2
  queue(s, 'car', 1, a)
  const car = s.mill.running!
  assert(car.id !== job.id)
  cast() // a late click from the old job
  assert(!car.wandUntil)
  hurry(s, a)
  const base = 11_000 * 0.75
  close(car.finish - s.now, base / 2)
  t.ok('b', 'click', { id: car.id }, t.b.yaw, 0)
  close(car.finish - s.now, base / 2.6)
  s.deadline = s.now + 300
  t.next()
  close(car.finish - s.now, base - 300 * 2.6)
  assert(!car.wandUntil)
  assert(!car.fastUntil)
})

test('a wand needs Pickaxe, one stick, one ore and one wisp at the workbench', () => {
  const t = new Trial()
  t.settings('a', 'bench')
  const order = { choice: 'wand' }
  assert.equal(t.send('a', 'craft', order), 'Design not learned')
  t.s.made = 8
  t.next('pickaxe', 'wand')
  t.settings('a', 'bench')
  assert.equal(benchCost('wand'), '1 stick + 1 ore + 1 wisp')
  assert.equal(t.send('a', 'craft', order), 'Need 1 stick + 1 ore + 1 wisp · Wisp Fen at dusk')
  const stock = t.s.stock
  Object.assign(stock, { stick: 1, ore: 1, wisp: 1 })
  for (const [ingredient, message] of [
    ['stick', 'Need 1 stick'],
    ['ore', 'Need 1 ore'],
    ['wisp', 'Need 1 wisp · Wisp Fen at dusk'],
  ] as const) {
    stock[ingredient] = 0
    const before = { ...stock }
    assert.equal(t.send('a', 'craft', order), message)
    assert.deepEqual(t.s.stock, before)
    stock[ingredient] = 1
  }
  t.ok('a', 'craft', order)
  assert.equal(t.a.hand?.kind, 'wand')
  assert.equal(t.s.stock.stick, 0)
  assert.equal(t.s.stock.ore, 0)
  assert.equal(t.s.stock.wisp, 0)
})
