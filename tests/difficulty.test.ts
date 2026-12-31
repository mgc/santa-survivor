import { replica } from './replica.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  attackSpec,
  Battle,
  creature,
  spawnEnemy,
  squareThreats,
  wildlife,
} from '../src/game/combat.ts'
import { crowDiveMs, crowPose } from '../src/game/crows.ts'
import { bodyRadius } from '../src/game/damage.ts'
import { hasBench, designs } from '../src/game/designs.ts'
import { difficulties, difficultyRules } from '../src/game/difficulty.ts'
import { dist } from '../src/game/geometry.ts'
import { free } from '../src/game/movement.ts'
import { demand } from '../src/game/orders.ts'
import { budget, goalSize, offer, openingSize, orderGoal, stockYard } from '../src/game/planner.ts'
import { crafts, recipes } from '../src/game/recipes.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { newWorld } from '../src/game/world.ts'
import { bench, inSquare, mill, patches, timber } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

test('changing difficulty preserves every ready mark in the shared waiting room', () => {
  const game = new Shift(628, 1)
  const { s } = game
  const a = game.join('a')
  const b = game.join('b')
  game.join('c')
  const set = (id: string, seq: number, choice: string, round = s.round) =>
    game.press(id, { round, key: 'difficulty', choice, seq, yaw: 0 }, s.now)
  assert.equal(s.difficulty, 'easy')
  game.press('a', { key: 'ready', round: s.round, seq: 1, yaw: 0 }, s.now)
  game.press('c', { key: 'ready', round: s.round, seq: 1, yaw: 0 }, s.now)
  set('b', 1, 'easy')
  set('b', 2, 'Medium')
  set('b', 3, '__proto__')
  set('b', 4, 'toString')
  set('b', 5, ['hard'] as unknown as string)
  set('b', 6, 'hard', s.round + 1)
  set('b', 1, 'hard')
  assert(a.ready && s.players.c.ready && !b.ready)
  const { sync } = replica(game)
  set('b', 7, 'medium')
  assert.equal(s.difficulty, 'medium')
  assert(a.ready && s.players.c.ready && !b.ready)
  const client = sync()
  assert.equal(client.difficulty, 'medium')
  assert(client.players.a.ready && client.players.c.ready && !client.players.b.ready)
  // Keep one undecided elf in the lobby while b is disconnected.
  const d = game.join('d')
  game.disconnect('b', s.now)
  set('b', 8, 'hard')
  assert.equal(s.difficulty, 'medium')
  set('c', 8, 'hard')
  assert.equal(s.difficulty, 'hard')
  assert(a.ready && s.players.c.ready && !d.ready)
  game.press('d', { key: 'ready', round: s.round, seq: 1, yaw: 0 }, s.now)
  assert.equal(game.s.phase, 'working')
  assert.equal(game.s.difficulty, 'hard')
})

test('difficulty stays fixed until the crew votes to return to the lobby', () => {
  const t = new Trial(2, 17, 'hard')
  const { s } = t
  const before = structuredClone(s.orders)
  t.game.disconnect('b', s.now)
  t.game.join('b')
  t.game.join('c')
  t.ok('c', 'difficulty', { choice: 'easy' })
  assert.equal(s.difficulty, 'hard')
  assert.equal(s.dayCrew, 2)
  assert.deepEqual(s.orders, before)
  t.game.leave('c', s.now)
  t.bell()
  t.reveal()
  t.ok('a', 'difficulty', { choice: 'easy' })
  assert.equal(s.difficulty, 'hard')
  t.unanimous()
  for (let i = 2; i <= 5; i++) t.next()
  assert.equal(s.phase, 'siege')
  t.a.hp = t.b.hp = 0
  t.step()
  assert.equal(s.phase, 'defeat')
  t.ok('b', 'difficulty', { choice: 'easy' })
  assert.equal(s.difficulty, 'hard')
  t.unanimous()
  assert.equal(t.s.phase, 'waiting')
  assert.equal(t.s.difficulty, 'easy')
  assert.deepEqual(t.s.orders, [])
  t.ok('b', 'difficulty', { choice: 'medium' })
  t.unanimous()
  assert.equal(t.s.phase, 'working')
  assert.equal(t.s.difficulty, 'medium')
  assert.equal(t.s.day, 1)
  assert.deepEqual(t.s.orders, new Trial(2, 17, 'medium', 12).s.orders)
  assert.deepEqual(t.s.owned, ['basic', 'wooden', 'axe'])
})

test('the shared workbench is solid on day one and teaches the axe for free, without granting a tool', () => {
  const t = new Trial()
  const { s, a } = t
  assert(hasBench(s))
  assert(!free(bench, 0.34, s))
  assert.equal(designs.axe.price, 0)
  assert.equal(a.hand, null)
  assert(a.pack.every((item) => !item))
  t.by('a', bench)
  assert.match(t.send('a', 'craft', { choice: 'axe' })!, /Need/)
  Object.assign(s.stock, { stick: 2, stone: 1 })
  t.ok('a', 'craft', { choice: 'axe' })
  assert.equal(t.a.hand?.kind, 'axe')
  assert.equal(s.stock.stick + s.stock.stone + s.bank, 0)
})

test('difficulty scales the opening order by the minimum, then applies the percentage', () => {
  for (let crew = 2; crew <= 10; crew++) {
    for (let day = 1; day <= 5; day++) {
      const [easy, medium, hard] = difficulties.map((d) => goalSize(day, crew, d))
      assert(easy < medium && medium < hard)
      const fixed = day === 2 ? Math.min(crew, 3) : 0
      const base = easy - fixed
      assert.equal(medium, easy + (day === 1 ? 2 : Math.max(2, Math.ceil(base / 4))))
      assert.equal(hard, easy + (day === 1 ? 3 : Math.max(3, Math.ceil(base / 2))))
      for (const d of difficulties)
        assert.equal(
          orderGoal(day, crew, false, false, d),
          goalSize(day, crew, d) + (day < 3 ? 0 : 4),
        )
    }
  }
})

test('all sixty openings need an axe, real timber and a berry trip, even with every loose stick', () => {
  for (const days of [5, 12] as const)
    for (const difficulty of difficulties)
      for (let crew = 1; crew <= 10; crew++) {
        const t = new Trial(crew, 123, difficulty, days)
        if (crew === 1) t.ok('a', 'solo')
        const { s } = t
        const { car, train, bird } = demand(s.orders)
        assert.equal(car + train + bird, openingSize(crew, difficulty, days))
        assert.equal(bird, crew === 1 ? 0 : Math.min(crew, tune.capacity))
        assert(car >= train && car - train <= 1)
        assert.equal(s.patches.wood, crew === 1 ? 2 : 4)
        assert.equal(s.patches.berry, 1)
        const plan = budget(s, [])
        assert(plan.ok)
        assert.equal(
          plan.materials.wood,
          car * recipes.car.inputs.wood! + train * recipes.train.inputs.wood!,
        )
        assert(plan.materials.berry > s.patches.berry)
        assert.equal(plan.materials.stick, crafts.axe.stick! + bird * recipes.bird.inputs.stick!)
        assert.equal(plan.materials.stone, crafts.axe.stone)
        assert.equal(plan.lifts, Number(crew > 1))
        const loose = (k: 'wood' | 'stick') =>
          patches.filter((p) => p.item === k && !p.tool).reduce((n, p) => n + s.patches[p.id], 0)
        const byHand = loose('wood') + Math.floor(loose('stick') / crafts.wood.stick!)
        assert(plan.materials.wood > byHand, [difficulty, days, crew].join('/'))
      }
})

test('solo opens with a mix of cars and trains, independent of the seed', () => {
  for (const days of [5, 12] as const)
    for (const difficulty of difficulties) {
      for (const seed of [17, 301, 72566]) {
        const t = new Trial(1, seed, difficulty, days)
        t.ok('a', 'solo')
        const { s } = t
        const { car, train, bird } = demand(s.orders)
        assert.equal(s.dayCrew, 1)
        assert.equal(car + train, goalSize(1, 1, difficulty, days))
        if (difficulty === 'easy') assert.deepEqual([car, train], days === 5 ? [7, 6] : [6, 5])
        assert.equal(bird, 0)
        assert(budget(s, []).ok)
      }
    }
})

test('day two previews and orders add two toys for pairs and three for larger crews', () => {
  const targets = [
    [4, 6, 7],
    [6, 8, 9],
    [8, 10, 11],
    [9, 11, 12],
    [10, 12, 14],
    [11, 13, 15],
  ]
  for (const [index, levels] of targets.entries()) {
    const crew = index + 1
    for (const [i, difficulty] of difficulties.entries()) {
      const expected = levels[i]
      assert.equal(goalSize(2, crew, difficulty), expected)
      assert.equal(orderGoal(2, crew, false, false, difficulty), expected)
      const s = newWorld(0, difficulty, 5)
      stockYard(s, crew)
      s.day = 2
      // Leave enough material to measure the order target independently
      // of how long this valley's gathering trips would take.
      s.stock.wood = s.stock.berry = expected
      s.patches.wood = s.patches.berry = 0
      const orders = offer(s, () => 0.5, crew)
      const { car, train } = demand(orders)
      assert.equal(car + train, expected)
      assert(car && train)
      assert(budget(s, orders, crew).ok)
    }
  }
})

test('a full day-three list always includes one lift and retains both advanced lines when learned', () => {
  for (const d of difficulties)
    for (let crew = 2; crew <= 6; crew++)
      for (const unlocks of [
        [],
        ['mechanical'],
        ['electronic'],
        ['mechanical', 'electronic'],
      ] as const) {
        const t = new Trial(crew, 628, d)
        for (let day = 1; day <= 2; day++) {
          for (const o of t.s.orders) o.done = o.qty
          t.next()
          if (day === 1) t.s.owned.push('pickaxe', ...unlocks)
        }
        const { s } = t
        const pending = demand(s.orders)
        assert.equal(pending.bird, 1)
        assert.equal(!!pending.robot, s.owned.includes('mechanical'))
        assert.equal(!!pending.console, s.owned.includes('electronic'))
        const plan = budget(s, [])
        assert(plan.ok)
        assert.equal(plan.lifts, 1)
        assert.equal(plan.materials.cone, 1)
      }
})

test('the forecast models a queued job consuming hand supplies without debiting the live carrier', () => {
  const t = new Trial()
  const { s, a } = t
  s.orders = [{ day: 1, kind: 'car', qty: 2, done: 0 }]
  t.by('a', mill)
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'car', qty: 2 })
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['wood', 'wood', 'stone'] }
  t.advance(2_000)
  const before = structuredClone(s)
  const plan = budget(s, [])
  assert.equal(plan.jobs.car, 0)
  assert.deepEqual(s, before)
  t.advance(s.mill.running!.finish - s.now)
  assert.equal(s.mill.running?.kind, 'car')
  assert.deepEqual(a.hand.items, ['stone'])
})

test('late bears are twice as likely, extra hunters and siege guards scale per mode without rerolls', () => {
  for (const [index, d] of difficulties.entries()) {
    for (let day = 1; day <= 5; day++) {
      let bears = 0
      for (let n = 0; n < 20; n++) {
        const s = newWorld(0, d)
        s.day = day
        s.dayCrew = 2
        let rolls = 0
        wildlife(s, () => (++rolls, (n + 0.5) / 20), () => 0)
        if (s.enemies[1].kind === 'bear') bears++
        assert.equal(rolls, day < 3 ? 3 : 4)
        const baseline = day === 1 ? 2 : day === 2 ? 3 : 6
        assert.equal(s.enemies.length, baseline + [0, 2, 3][index])
        for (const e of s.enemies) assert(free(e, bodyRadius(e.kind), s))
      }
      assert.equal(bears, day < 4 ? 8 : 16)
    }
    const t = new Trial(2, 123, d)
    t.siege()
    const minions = t.s.enemies.filter((e) => e.kind === 'minion')
    assert.equal(minions.length, 2 + 2 * index)
    for (const e of minions) assert(free(e, bodyRadius(e.kind), t.s))
  }
})

test('dusk leaves Easy quiet but sends staggered wolves through the gates to a working pair', () => {
  for (const [index, difficulty] of difficulties.entries()) {
    const t = new Trial(2, 17, difficulty)
    const { s } = t
    t.by('a', mill, -0.7)
    t.by('b', mill, 0.7)
    t.advance(tune.duration - tune.duskStart)
    assert(s.dusk)
    assert.deepEqual(squareThreats(s), [])
    t.step(2 * tune.hz)
    assert.deepEqual(squareThreats(s), [])
    for (let i = 0; i < index; i++) {
      if (i === 1) {
        assert(!s.northWolfAt)
        t.advance(s.deadline - s.now - tune.duskStart / 2)
        assert.equal(s.northWolfAt, s.now)
        assert.equal(s.enemies.length, 5) // We already killed the first hunter.
        assert.deepEqual(squareThreats(s), [])
      }
      // Let each hunter navigate from outside the fence to the chute.
      for (let n = 0; n < 15 * tune.hz && !s.enemies.some((e) => e.attackAt); n++) t.step()
      const wolf = s.enemies.find((e) => e.attackAt)!
      assert.equal(wolf?.kind, 'wolf')
      assert.deepEqual(squareThreats(s), [wolf])
      assert(dist(mill, wolf) < 4)
      assert(wolf.attackAt > s.now)
      wolf.hp = 0
      t.step()
    }
    while (s.now + 100 < s.deadline) t.step()
    assert.deepEqual(squareThreats(s), [])
    assert.equal(s.enemies.length, 2 + index)
    assert.equal(t.a.hp + t.b.hp, 200)
    t.next()
    assert.equal(s.northWolfAt, 0)
  }
})

test('Hard sends one hunter per three dawn seats through each gate, in staggered waves', () => {
  for (let crew = 1; crew <= 10; crew++) {
    const t = new Trial(crew, 17, 'hard')
    if (crew === 1) t.ok('a', 'solo')
    const { s } = t
    const count = Math.ceil(crew / 3)
    if (crew < 10) t.game.join('late', s.now)
    if (crew > 2) t.game.disconnect('a', s.now)
    assert.equal(s.dayCrew, crew)
    for (const [elapsed, delay] of [
      [0, 3000],
      [30_000, 2000],
    ]) {
      t.advance(s.deadline - tune.duskStart + elapsed - s.now)
      const wave = s.enemies.filter((e) => e.raider && e.readyAt > s.now)
      assert.equal(wave.length, count)
      for (const [index, foe] of wave.entries()) {
        assert.equal(foe.kind, 'wolf')
        assert(!inSquare(foe))
        assert(free(foe, bodyRadius(foe.kind), s))
        assert.equal(foe.readyAt, s.now + delay + index * 1000)
      }
      assert.equal(s.flashes.filter((f) => f.kind === 'wolfHowl').length, 1)
    }
  }
})

test('the gate pack pursues elves at the far end of the square without rousing distant wildlife', () => {
  const t = new Trial(6, 17, 'hard')
  const { s } = t
  t.advance(tune.duration - tune.duskStart)
  const wolves = s.enemies.filter((e) => e.raider)
  assert.equal(wolves.length, 2)
  const remote = s.enemies.find((e) => e.z < -60)!
  const start = { ...remote }
  for (const id of t.ids) t.by(id, { x: -3, z: 16 }, 0, 0)
  assert(wolves.every((e) => dist(e, t.a) > 25))
  t.step(6 * tune.hz)
  assert(wolves.every(inSquare))
  assert.equal(dist(start, remote), 0)
})

test('a fresh Hard coordinator cannot repeat the north gate attack', () => {
  const t = new Trial(6, 17, 'hard')
  t.advance(tune.duration - 31_000)
  const peers = replica(t.game)
  assert.equal(t.s.enemies.filter((e) => e.raider).length, 2)
  t.advance(1000)
  assert.equal(peers.sync().northWolfAt, t.s.now)
  const next = new Shift(83, 1)
  next.s = peers.join()
  next.advance(t.s.now + 10)
  assert.equal(next.s.northWolfAt, t.s.now)
  assert.equal(next.s.enemies.filter((e) => e.raider).length, 4)
  assert.deepEqual(squareThreats(next.s), [])
  assert.deepEqual(
    next.s.enemies.map((e) => e.readyAt),
    t.s.enemies.map((e) => e.readyAt),
  )
})

test('quiet evenings skip both gates, including after a coordinator change', () => {
  for (const difficulty of ['medium', 'hard'] as const) {
    for (const days of [5, 12] as const) {
      const t = new Trial(5, 17, difficulty, days)
      const { s } = t
      const pack = difficulty === 'hard' ? 2 : 1
      t.advance(s.deadline - s.now - s.shiftDuskMs!)
      assert.equal(s.gateWolves, pack)
      assert.equal(s.enemies.filter((e) => e.raider).length, pack)
      t.next()
      assert.equal(s.gateWolves, 0)
      const view = replica(t.game)
      t.advance(s.deadline - s.now - s.shiftDuskMs!)
      assert(s.dusk && s.enemies.length)
      assert.equal(view.sync().gateWolves, 0)
      const replacement = new Shift(17, 1)
      replacement.s = view.join()
      for (const game of [t.game, replacement]) {
        game.advance(s.deadline - 1)
        assert.equal(game.s.northWolfAt, 0)
        assert(!game.s.enemies.some((e) => e.raider))
        assert(!game.s.flashes.some((f) => f.kind === 'wolfHowl'))
      }
    }
  }
})

test('one roll gives gate raids a 60% chance on Medium and 80% on Hard', () => {
  for (const [index, difficulty] of difficulties.entries()) {
    let attacks = 0
    for (let n = 0; n < 100; n++) {
      const s = newWorld(0, difficulty)
      s.day = 4
      s.dayCrew = 4
      let rolls = 0
      wildlife(s, () => 0.25, () => (++rolls, n / 100))
      assert.equal(rolls, Number(index > 0))
      const pack = s.enemies.filter((e) => e.raider)
      assert.equal(pack.length, s.gateWolves)
      if (pack.length) {
        attacks++
        assert.equal(pack.length, index)
      }
      assert.equal(s.enemies.filter((e) => !e.raider).length, 6 + index)
    }
    assert.equal(attacks, [0, 60, 80][index])
  }
})

test('each enemy gains speed and damage, including the shorter wolf bite', () => {
  const here = { x: 0, z: 6 }
  for (const [index, d] of difficulties.entries()) {
    const { speedPercent, damagePercent } = difficultyRules[d]
    assert.equal(speedPercent, 14 * index)
    assert.equal(damagePercent, 30 * index)
    for (const kind of ['wolf', 'bear', 'minion', 'santa'] as const) {
      const t = new Trial(2, 123, d)
      const { s, a } = t
      const battle = new Battle()
      const foe = spawnEnemy(s, kind, here, 0)
      t.by('a', here, 0, 6)
      battle.update(s)
      const speed = dist(here, foe) * tune.hz
      assert(Math.abs(speed - creature[kind].speed * (1 + speedPercent / 100)) < 1e-6)
      t.by('a', foe, 0, 1.1)
      battle.update(s)
      const cfg = attackSpec(foe)
      if (kind === 'wolf') {
        assert.equal(foe.attackAt, s.now + 440)
        assert.equal(cfg.recover, 760)
      }
      s.now = foe.attackAt
      battle.update(s)
      const damage =
        kind === 'santa' && d === 'easy' ? 30 : Math.round(cfg.damage * (1 + damagePercent / 100))
      assert.equal(a.hp, Math.max(0, 100 - damage))
      assert.equal(s.blood.at(-1)?.[6], damage)
    }
  }
})

test('a changed roster still owes a pine bird after inheriting two unfilled first shifts', () => {
  for (const difficulty of difficulties)
    for (let opening = 2; opening <= 6; opening++)
      for (let second = 2; second <= 6; second++)
        for (let remaining = 2; remaining <= 6; remaining++)
          for (const roll of [0.02, 0.5, 0.83]) {
            const s = newWorld(0, difficulty, 5)
            stockYard(s, opening)
            s.day = 1
            s.orders.push(...offer(s, () => roll, opening))
            s.patches.wood = s.patches.berry = 0
            s.day = 2
            s.orders.push(...offer(s, () => roll, second))
            const debt = structuredClone(s.orders)
            s.day = 3
            const today = offer(s, () => roll, remaining)
            assert(demand(today).bird >= 1)
            assert.deepEqual(s.orders, debt)
            assert.equal(s.dropped.length, 0)
            assert(budget({ ...s, orders: [] }, today, remaining).ok)
            const combined = budget(s, today, remaining)
            if (!combined.ok) {
              assert.deepEqual(combined.problems, ['Shift window'])
              assert.equal(today.length, 1)
              assert.equal(today[0].qty, 1)
            }
          }
})

test('a sole elf must already have a cone or bird, and empty boughs never create free cones', () => {
  const t = new Trial(2, 301, 'hard')
  const { s } = t
  s.day = 3
  s.orders = []
  s.patches.wood = s.patches.berry = 0
  t.game.disconnect('b', s.now)
  const ask = () => demand(offer(s, () => 0.4)).bird
  assert.equal(ask(), 0)
  t.a.hand = { kind: 'bundle', id: ++s.serial, items: ['cone'] }
  assert.equal(ask(), 1)
  t.a.hand = null
  s.shelf.push({ kind: 'bird', id: ++s.serial })
  assert.equal(ask(), 1)
  s.shelf.length = 0
  t.game.join('b')
  assert.equal(ask(), 1)
  for (const q of patches) if (q.item === 'cone') s.patches[q.id] = 0
  assert.equal(ask(), 0)
  for (const id of Object.keys(s.patches)) s.patches[id] = 0
  assert.equal(ask(), 0)
  assert(!s.dropped.some((d) => d.item.kind === 'bundle' && d.item.items.includes('cone')))
  assert.equal(s.stock.cone, 0)
})

test('Hard wolves close on a runner, punish standing still in two bites, and can still miss', () => {
  for (const dodge of [false, true]) {
    const t = new Trial(2, 17, 'hard')
    const { s, a } = t
    const here = { x: 0, z: 6 }
    t.by('a', here, 0, 0)
    const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 0 }, 0)
    const bites = []
    for (let i = 0; i < 4 * tune.hz && a.hp; i++) {
      const prior = a.hp
      const tell = wolf.attackAt
      if (dodge && tell)
        t.game.input('a', { seq: ++t.sequence, round: s.round, yaw: 0, x: 1, z: 0 }, s.now)
      t.step()
      if (a.hp < prior) bites.push(a.hp)
      if (dodge && tell && !wolf.attackAt) break
    }
    if (dodge) {
      assert(wolf.readyAt > s.now && dist(wolf.attackPos, a) > creature.wolf.radius)
      assert.equal(a.hp, 100)
    } else assert.deepEqual(bites, [42, 0])
  }
})

test('faster crows share the same interpolated impact and give a final dodge window in every mode', () => {
  for (const difficulty of difficulties)
    for (const jump of [false, true]) {
      const t = new Trial(2, 628, difficulty)
      t.next()
      const { s, a } = t
      const speed = 1 + difficultyRules[difficulty].speedPercent / 100
      t.by('a', timber, 1, 0)
      t.step()
      const launch = s.crows[0]
      assert.equal(launch.mode, 'rise')
      assert(Math.abs((launch.end - launch.start) * speed - 1520) < 0.01)
      let previous = 0
      for (let pass = 0; pass < 2; pass++) {
        const attack = () => s.crows.find((c) => c.mode === 'dive' && c.hitAt! > s.now)
        for (let i = 0; i < 4 * tune.hz && !attack()?.lockedAt; i++) t.step()
        const leg = attack()!
        assert(leg?.hitAt && leg.lockedAt)
        assert.equal(leg.speed ?? 1, speed)
        const remaining = leg.hitAt - leg.lockedAt
        assert(remaining > 400 && remaining <= 460)
        assert(Math.abs((leg.hitAt - leg.start) * speed - crowDiveMs) < 0.01)
        assert(Math.abs((leg.end - leg.hitAt) * speed - 1010) < 0.01)
        assert(dist(crowPose(leg, leg.hitAt), a) < 0.05)
        if (previous) {
          const gap = leg.hitAt - previous
          assert(gap >= 2310 / speed && gap < 2310 / speed + 40)
        }
        previous = leg.hitAt
        while (s.now < leg.hitAt) {
          if (jump && leg.hitAt - s.now < 390 && !a.y && !a.vy) t.ok('a', 'jump', {}, 0, 0)
          t.step()
        }
        const loss = jump
          ? 0
          : Math.round(15 * (1 + difficultyRules[difficulty].damagePercent / 100))
        assert.equal(a.hp, 100 - (pass + 1) * loss)
      }
    }
})
