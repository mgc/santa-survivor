import assert from 'node:assert/strict'
import test from 'node:test'
import { LobbyPreview } from '../src/client/lobby.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import { december, duskDuration, shiftDuration } from '../src/game/campaign.ts'
import { newSaw } from '../src/game/cannon-body.ts'
import { difficulties } from '../src/game/difficulty.ts'
import { target } from '../src/game/interaction.ts'
import { bedStep } from '../src/game/interior.ts'
import { demand, progress, stage, starLit } from '../src/game/orders.ts'
import { budget, offer, openingSize, orderGoal, workForToday } from '../src/game/planner.ts'
import { queue } from '../src/game/machine.ts'
import { crafts } from '../src/game/recipes.ts'
import { builtIn, type Rules } from '../src/game/tuning.ts'
import { Shift } from '../src/game/shift.ts'
import { patches, redwoods, smallTrees } from '../src/game/yard.ts'
import { scoreAt, upcoming } from '../src/score.ts'
import { replica } from './replica.ts'
import { Trial } from './simulation.ts'

test('the loading lobby retains a manual length until an existing campaign takes over', () => {
  const preview = new LobbyPreview()
  assert.equal(preview.world.days, 5)
  preview.choose('hard')
  assert.equal(preview.world.days, 12)
  preview.chooseDays(5)
  preview.update({ mode: 'lobby', seconds: 3, difficulty: 'easy', day: 1, days: 12 })
  assert.equal(preview.world.days, 5)
  preview.update({ mode: 'resume', seconds: 3, difficulty: 'medium', day: 8, days: 12 })
  preview.chooseDays(5)
  assert.equal(preview.world.days, 12)
  assert.equal(preview.days, undefined)
  assert.equal(preview.choice, undefined)
})

test('shared length follows difficulty, permits either override and locks at dawn', () => {
  const game = new Shift(43, 1)
  game.join('a')
  game.join('b')
  const peers = replica(game)
  let seq = 0
  const send = (key: 'difficulty' | 'campaign' | 'ready', choice?: string, qty?: number) =>
    game.press('b', { key, choice, qty, yaw: 0, seq: ++seq, round: game.s.round }, game.s.now)
  game.press('a', { key: 'ready', yaw: 0, seq: 1, round: 0 }, 0)
  assert.equal(game.s.days, 5)
  send('campaign', undefined, 12)
  assert.equal(peers.sync().days, 12)
  send('campaign', undefined, 0)
  send('campaign', undefined, 6)
  send('campaign', undefined, 5.5)
  send('campaign', '5')
  assert.equal(game.s.days, 12)
  send('difficulty', 'medium')
  assert.equal(game.s.days, 12)
  send('difficulty', 'easy')
  assert.equal(peers.sync().days, 5)
  send('difficulty', 'hard')
  assert.equal(peers.sync().days, 12)
  send('campaign', undefined, 5)
  assert(peers.sync().players.a.ready)
  send('ready')
  send('campaign', undefined, 12)
  assert.equal(peers.sync().phase, 'working')
  const late = peers.join()
  assert.equal(late.days, 5)
  assert.equal(late.difficulty, 'hard')
  assert.equal(late.deadline - late.started, 300_000)
})

test('old Hard saves without a calendar remain Quick Games on a fresh read', () => {
  const t = new Trial(2, 53, 'hard', 5)
  const doc = createDoc(t.game, 'a')
  Reflect.deleteProperty(doc.world, 'days')
  const reader = new Shift(undefined, 1)
  reader.s.days = 12
  new Projection().read(reader, doc, t.s.now, true)
  assert.equal(reader.s.days, 5)
  assert.equal(december(reader.s), 20)
})

for (const days of [5, 12] as const) {
  test(days + ' shifts reach Vacation on December 24 with the correct clock and dusk', () => {
    const t = new Trial(2, 628, 'easy', days)
    const { s } = t
    const peers = replica(t.game)
    for (let day = 1; day <= days; day++) {
      assert.equal(s.day, day)
      assert.equal(december(s), 24 - days + day)
      assert.equal(s.phase, 'working')
      assert.equal(s.deadline - s.started, days === 12 ? 240_000 : 300_000)
      assert.equal(s.dusk, false)
      assert(s.orders.some((o) => o.day === day))
      assert(budget(s, []).ok)
      const dusk = s.started + (days === 12 ? 210_000 : 240_000)
      t.game.advance(dusk - 1)
      assert(!s.dusk && !s.enemies.length)
      assert.equal(upcoming(s), 'blue-hour')
      t.game.advance(dusk)
      assert(s.dusk && s.enemies.length > 0)
      assert.equal(scoreAt(s, s.now)?.name, 'blue-hour')
      assert.equal(s.deadline - s.now, duskDuration(days))
      assert(patches.some((p) => p.item === 'wisp' && s.patches[p.id]))
      for (const o of s.orders)
        while (o.done < o.qty) {
          s.made++
          if (o.kind === 'console' || o.kind === 'walkieTalkie') s.stock.wisp--
          assert(stage(s, { id: ++s.serial, kind: o.kind, wrap: 'basic' }))
        }
      if (days === 12 && day >= 8) s.stock.wisp++
      assert(starLit(s))
      t.bell()
      assert.equal(s.deadline - s.started, day === days ? 6_500 : 5_000)
      assert.equal(upcoming(s), day === days ? 'victory' : 'dreams')
      assert.equal(peers.sync().days, days)
      if (day === 6) assert.equal(peers.join().day, 6)
      t.reveal()
      if (day < days) {
        assert.equal(s.phase, 'snowflake')
        if (days === 12 && day === 5) {
          t.ok('a', 'buy', { choice: 'pickaxe' })
          t.ok('a', 'buy', { choice: 'mechanical' })
        }
        if (days === 12 && day === 8) t.ok('a', 'buy', { choice: 'electronic' })
        t.unanimous()
      }
    }
    assert.equal(s.phase, 'vacation')
    assert.equal(december(s), 24)
    t.unanimous()
    assert.equal(t.s.phase, 'waiting')
    assert.equal(t.s.days, 5)
    assert.equal(t.s.difficulty, 'easy')
  })
}

test('a full ledger can get a catch-up shift without new debt and still light the star', () => {
  const { s } = new Trial(2, 43, 'easy', 12)
  s.day = 5
  s.orders = [{ day: 1, kind: 'car', qty: 40, done: 0 }]
  assert.deepEqual(
    offer(s, () => 0.5),
    [],
  )
  assert.equal(december(s, 1), 13)
  assert.equal(progress(s), 0)
  for (let i = 0; i < 40; i++) assert(stage(s, { kind: 'car', id: ++s.serial, wrap: 'basic' }))
  assert.equal(progress(s), 1)
})

test('a full ledger still gets the daily minimum on a late catch-up shift', () => {
  const { s } = new Trial(2, 43, 'easy', 12)
  s.orders = [{ day: 1, kind: 'car', qty: 40, done: 0 }]
  s.day = 6
  assert.deepEqual(
    offer(s, () => 0.5),
    [{ day: 6, kind: 'robot', qty: 1, done: 0 }],
  )
  s.day = 9
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  assert.deepEqual(
    offer(s, () => 0.5),
    [
      { day: 9, kind: 'robot', qty: 1, done: 0 },
      { day: 9, kind: 'console', qty: 1, done: 0 },
    ],
  )
})

test('the bed works on day five, but the last bell counts all debt and starts a siege', () => {
  const t = new Trial(2, 43, 'medium', 12)
  const { s } = t
  for (let i = 1; i < 5; i++) t.next()
  t.by('a', bedStep(0), 0, 0)
  assert.equal(target(t.a, s)?.kind, 'bed')
  t.ok('a', 'e')
  assert(!s.bedtime)
  t.by('b', bedStep(1), 0, 0)
  t.ok('b', 'e')
  assert(s.bedtime)
  t.advance(1)
  t.reveal()
  t.unanimous()
  while (s.day < 12) t.next()
  t.by('a', bedStep(0), 0, 0)
  assert.notEqual(target(t.a, s)?.kind, 'bed')
  for (const o of s.orders) if (o.day === 12) o.done = o.qty
  assert(!starLit(s))
  t.bell()
  assert.equal(upcoming(s), 'last-stand')
  t.reveal()
  assert.equal(s.phase, 'siege')
  assert(s.enemies.some((e) => e.kind === 'santa'))
})

test('12 Days opens with the lobby count and still checks wisp stock on day eight', () => {
  for (const difficulty of difficulties)
    for (let n = 1; n <= 10; n++) {
      const t = new Trial(n, 555, difficulty, 12)
      if (n === 1) t.ok('a', 'solo')
      const { s } = t
      assert.equal(
        s.orders.reduce((a, o) => a + o.qty, 0),
        openingSize(n, difficulty, 12),
      )
      assert(budget(s, []).ok)
      s.orders = []
      s.owned.push('pickaxe', 'mechanical', 'electronic')
      s.day = 8
      s.patches.wood = s.patches.berry = 0
      assert.equal(demand(offer(s, () => 0.45)).console, 0)
      s.stock.wisp = 1
      const order = offer(s, () => 0.45)
      assert.equal(demand(order).console, 1)
      assert(budget(s, order).ok)
      assert.equal(s.deadline - s.started, shiftDuration(s.days))
    }
})

test('12 Days requires robots from day six and consoles from day nine even without upgrades', () => {
  for (const difficulty of difficulties)
    for (let crew = 1; crew <= 10; crew++) {
      const t = new Trial(crew, 555, difficulty, 12)
      if (crew === 1) t.ok('a', 'solo')
      const { s } = t
      s.orders = []
      s.patches.wood = s.patches.berry = 0
      for (let day = 5; day <= 12; day++) {
        s.day = day
        const orders = offer(s, () => 0.75)
        const due = demand(orders)
        assert.equal(due.robot, Number(day >= 6))
        assert.equal(due.console, Number(day >= 9))
        assert(due.car + due.train + due.bird > 0)
        assert(orders.every((o) => o.day === day && !o.done))
        const total = Object.values(due).reduce((a, b) => a + b)
        assert(total <= orderGoal(day, crew, false, false, difficulty, 12, undefined, 1))
      }
      assert.deepEqual(s.owned, ['basic', 'wooden', 'axe'])
      assert.equal(s.stock.ore + s.stock.wisp, 0)
    }
})

test('late purchases let the crew make up missed robots and consoles after filling today’s line', () => {
  const t = new Trial(2, 43, 'easy', 12)
  const { s } = t
  const peers = replica(t.game)
  const deliver = (kind: 'robot' | 'console') => {
    t.game.advance(s.mill.running!.finish)
    const toy = s.mill.output.shift()!
    assert.equal(toy.kind, kind)
    assert(stage(s, { ...toy, wrap: 'basic' }))
  }
  for (const kind of ['robot', 'console'] as const) {
    const day = kind === 'robot' ? 6 : 9
    while (s.day < day) {
      for (const o of s.orders) o.done = o.qty
      t.next()
    }
    const missed = s.orders.find((o) => o.day === day && o.kind === kind)!
    assert.equal(missed.qty, 1)
    assert.match(queue(s, kind)!, /not learned/)
    for (const o of s.orders)
      if (o !== missed) {
        s.made += o.qty - o.done
        o.done = o.qty
      }
    assert(!starLit(s))
    if (kind === 'console') s.stock.wisp = 2
    if (kind === 'robot') t.next('pickaxe', 'mechanical')
    else t.next('electronic')
    const today = s.orders.find((o) => o.day === day + 1 && o.kind === kind)!
    assert(today.qty >= 1)
    assert.equal(demand(peers.sync().orders)[kind], today.qty + 1)
    assert.equal(demand(peers.join().orders)[kind], today.qty + 1)
    assert(budget(s, []).ok)
    s.stock.wood = s.stock.ore = 2 * (today.qty + 1)
    assert.equal(queue(s, kind, today.qty + 1), undefined)
    for (let i = 0; i < today.qty; i++) deliver(kind)
    assert.equal(missed.done, 0)
    deliver(kind)
    assert.equal(missed.done, 1)
    assert.equal(s.parked.at(-1)?.forDay, day)
    assert.equal(demand(peers.sync().orders)[kind], 0)
  }
})

test('a required console needs no saved wisp to appear, but more consoles need supplies', () => {
  const { s } = new Trial(5, 43, 'easy', 12)
  s.day = 9
  s.orders = []
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  const empty = offer(s, () => 0.75)
  assert.equal(demand(empty).console, 1)
  assert.equal(demand(workForToday(s, empty)).console, 0)
  assert.equal(s.stock.wisp, 0)
  s.stock.wisp = 2
  const stocked = offer(s, () => 0.75)
  assert.equal(demand(stocked).console, 2)
  assert(budget(s, stocked).ok)
})

test('partial catch-up counts a paid console and a saved wisp once each without writing off debt', () => {
  const { s } = new Trial(2, 43, 'easy', 12)
  s.day = 11
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  s.orders = [9, 10, 11].map((day) => ({ day, kind: 'console', qty: 1, done: 0 }))
  s.stock.ore = 4
  s.stock.wisp = 2
  assert.equal(queue(s, 'console'), undefined)
  assert.equal(s.stock.wisp, 1)
  const work = workForToday(s)
  assert.deepEqual(
    work.map((o) => o.day),
    [11, 9],
  )
  assert.equal(budget({ ...s, orders: work }, []).jobs.console, 1)
  assert.equal(demand(s.orders).console, 3)
  assert.equal(s.stock.wisp, 1)
})

test('required toys use existing slots, including with zero shares and tiny custom targets', () => {
  const { s } = new Trial(2, 43, 'easy', 12)
  s.orders = []
  s.owned.push('pickaxe', 'mechanical', 'electronic')
  Object.assign(s.stock, { ore: 24, wood: 24, berry: 12, stick: 12, cone: 6 })
  const rules: Rules = {
    ...builtIn['easy-12'],
    target12: 10,
    robotLow: 0,
    robotHigh: 0,
    consoleLow: 0,
    consoleHigh: 0,
  }
  s.tuning = { active: { 'easy-12': rules }, proposed: {} }
  for (const day of [5, 6, 8, 9, 12]) {
    s.day = day
    const due = demand(offer(s, () => 0))
    assert.equal(due.robot, Number(day >= 6))
    assert.equal(due.console, Number(day >= 9))
    assert.equal(
      Object.values(due).reduce((a, b) => a + b),
      rules[`target${day}`] - 1,
    )
  }
  const tiny = { ...rules, target12: 1 }
  s.tuning.active['easy-12'] = tiny
  assert.equal(orderGoal(12, 2, true, true, 'easy', 12, tiny), 2)
  assert.deepEqual(demand(offer(s, () => 0)), {
    car: 0,
    train: 0,
    bird: 0,
    robot: 1,
    console: 1,
    walkieTalkie: 0,
  })
})

test('12 Days on Hard sends the two gate packs at 30 and 15 seconds left', () => {
  const t = new Trial(7, 17, 'hard', 12)
  const { s } = t
  const peers = replica(t.game)
  const raiders = () => s.enemies.filter((e) => e.raider).length
  t.game.advance(s.deadline - 30_001)
  assert.equal(raiders(), 0)
  t.game.advance(s.deadline - 30_000)
  assert.equal(raiders(), 3)
  t.game.advance(s.deadline - 15_001)
  assert.equal(s.northWolfAt, 0)
  t.game.advance(s.deadline - 15_000)
  assert.equal(raiders(), 6)
  assert.equal(peers.sync().northWolfAt, s.now)
  t.game.advance(s.deadline - 1)
  assert.equal(raiders(), 6)
})

function outOfWood() {
  const { s } = new Trial(4, 19, 'hard', 12, 2)
  s.day = 12
  s.orders = []
  for (const p of patches) if (p.item === 'wood' && p.tool !== 'saw') s.patches[p.id] = 0
  return s
}

test('only long Hard can require crafted wood, and sticks for birds are separate', () => {
  const s = outOfWood()
  // Leave enough loose sticks to make the axe, but not all the wood.
  for (const p of patches)
    if (p.item === 'stick' && !p.tool) s.patches[p.id] = Math.min(4, s.patches[p.id])
  const order = offer(s, () => 0.7)
  const plan = budget(s, workForToday(s, order))
  assert(plan.ok)
  assert.equal(plan.craftWood, 6)
  // This order exhausts loose sticks. Saplings require a separate axe.
  assert.equal(plan.materials.stone, crafts.axe.stone)
  assert.equal(plan.materials.stick, demand(order).bird * 2 + 4 * plan.craftWood + crafts.axe.stick!)
  assert.equal(plan.redwoodWood, 0)
  assert.equal(s.dropped.length, 0)
  assert.equal(s.stock.wood, 0)
  s.stock.wood = 1
  assert(
    budget(
      s,
      workForToday(
        s,
        offer(s, () => 0.7),
      ),
    ).craftWood <= 6,
  )
  s.stock.wood = 0
  for (const difficulty of difficulties) {
    const days = difficulty === 'hard' ? 5 : 12
    const other: typeof s = { ...s, days, day: days, difficulty }
    const safe = budget(
      other,
      workForToday(
        other,
        offer(other, () => 0.7),
      ),
    )
    assert(safe.ok)
    assert.equal(safe.craftWood + safe.redwoodWood + safe.materials.wood, 0)
  }
})

test('stocked sticks need no axe, but a sapling cannot supply its own axe', () => {
  const s = outOfWood()
  const car = [{ kind: 'car' as const, day: 12, qty: 1, done: 0 }]
  for (const p of patches) if (p.item === 'stick' || p.item === 'stone') s.patches[p.id] = 0
  s.stock.stick = 8
  const stocked = budget(s, car)
  assert(stocked.ok)
  assert.equal(stocked.materials.stone, 0)
  assert.equal(stocked.materials.stick, 8)
  s.stock.stick = 0
  s.stock.stone = 1
  assert(!budget(s, car).ok)
  s.stock.stick = 2
  const saplings = budget(s, car)
  assert(saplings.ok)
  assert.equal(saplings.materials.stick, 10)
  assert.equal(saplings.materials.stone, 1)
  for (const p of smallTrees.values()) s.patches[p.id] = 0
  assert(!budget(s, car).ok)
})

test('a learned saw alone or a lone elf cannot claim standing redwoods', () => {
  const s = outOfWood()
  const before = offer(s, () => 0.7)
  s.owned.push('saw')
  const car = [{ kind: 'car' as const, day: 12, qty: 1, done: 0 }]
  assert.equal(budget(s, car).redwoodWood, 0)
  const withoutSaw = offer(s, () => 0.7)
  assert.deepEqual(withoutSaw, before)
  assert.equal(budget(s, workForToday(s, withoutSaw)).craftWood, 6)
  s.saws[1] = newSaw(1, { x: 0, z: 1, yaw: 0 })
  assert.equal(budget(s, car, 1).redwoodWood, 0)
  // Compare the same jobs. A crafted saw also leaves time for one more toy.
  assert.equal(budget(s, workForToday(s, withoutSaw)).redwoodWood, 6)
  const withSaw = offer(s, () => 0.7)
  const toys = (orders: typeof withSaw) => orders.reduce((n, o) => n + o.qty, 0)
  assert.equal(toys(withSaw), toys(withoutSaw) + 1)
  const plan = budget(s, workForToday(s, withSaw))
  assert(plan.ok && plan.craftWood === 0)
  assert.equal(plan.redwoodWood, plan.materials.wood)
  const cut = budget(s, car, 2)
  assert(cut.ok)
  assert.equal(cut.redwoodWood, 2)
  assert.equal(cut.craftWood, 0)
  for (const p of redwoods) s.patches[p.id] = 0
  assert.equal(budget(s, car, 2).craftWood, 2)
})
