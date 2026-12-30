import test from 'node:test'
import assert from 'node:assert/strict'
import { attackSpec, Battle, coalFlight, coalImpact, creature } from '../src/game/combat.ts'
import type { Difficulty } from '../src/game/difficulty.ts'
import { bearing, dist, type Vec } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import type { Enemy } from '../src/game/world.ts'
import { Trial } from './simulation.ts'

type Move = NonNullable<Enemy['attack']>
function arena(center: Vec = { x: 0, z: 8 }, difficulty: Difficulty = 'easy') {
  const t = new Trial(2, undefined, difficulty)
  t.siege()
  const { a, b, s } = t
  const boss = s.enemies.find((e) => e.kind === 'santa')!
  s.enemies = [boss]
  Object.assign(boss, center, { readyAt: s.now })
  t.by('a', boss, 0, -2)
  t.by('b', boss, center.x > 13 ? -8 : 8, 0)
  return { t, a, b, s, boss }
}

// Let Santa choose every move. Sidestep the earlier marks and move back
// into range after each recovery to reach the desired warning.
function warning(kind: Move, center?: Vec, difficulty?: Difficulty) {
  const state = arena(center, difficulty)
  const { t, s, boss } = state
  for (const move of ['swing', 'stomp', 'coal']) {
    t.game.step(boss.readyAt)
    assert.equal(boss.attack, move)
    assert.equal(boss.attackAt, s.now + attackSpec(boss).windup)
    if (move === kind) return state
    t.by('a', boss, -6, 0)
    const cfg = attackSpec(boss)
    t.game.step(boss.attackAt)
    assert.equal(boss.attackAt, 0)
    assert.equal(boss.attack, undefined)
    assert.equal(boss.readyAt, s.now + cfg.recover)
    t.by('a', boss, 0, -2)
    t.game.step(boss.readyAt - 1)
    assert.equal(boss.attackAt, 0)
  }
  throw Error('Unknown move')
}

test('Santa opens with the original sweep, then marks his own boots, then a distant elf', () => {
  const cycle = { swing: [525, 585], stomp: [700, 550], coal: [785, 490] }
  assert.equal(coalFlight, 350)
  for (const kind of ['swing', 'stomp', 'coal'] as const) {
    const { t, s, a, b, boss } = warning(kind)
    const spec = attackSpec(boss)
    const target = kind === 'swing' ? a : kind === 'stomp' ? boss : b
    assert.equal(dist(target, boss.attackPos), 0)
    assert.notEqual(boss.attackPos, target)
    if (kind === 'swing') assert.deepEqual(spec, creature.santa)
    assert.deepEqual([spec.windup, spec.recover], cycle[kind])
    assert.equal(spec.damage, 100)
    const at = boss.attackAt
    t.game.step(at - 1)
    assert.equal(a.hp + b.hp, 200)
    assert.equal(boss.attackAt, at)
    t.game.step(at)
    assert.equal(a.hp + b.hp, 170)
    assert.equal(kind === 'coal' ? b.hp : a.hp, 70)
    assert(!s.flashes.some((f) => f.kind === 'down'))
    assert.equal(boss.readyAt, at + spec.recover)
    assert(!boss.attackAt && !boss.attack)
    t.step()
    const impacts = s.flashes.filter((f) => f.kind === (kind === 'swing' ? 'sweep' : kind))
    assert.equal(impacts.length, 1)
    assert.equal(impacts[0].at, at)
    assert.equal(impacts[0].victimId, kind === 'swing' ? a.id : undefined)
    assert.equal(dist(impacts[0], target), 0)
    assert.equal(dist(impacts[0].from, boss), 0)
  }
})

test('on Easy, a full-health elf survives three clean hits and falls on the fourth', () => {
  const { t, a, b, s } = arena()
  b.hp = 0
  const health = [a.hp]
  for (let i = 0; i < 10 * tune.hz && a.hp; i++) {
    t.step()
    if (a.hp !== health.at(-1)) health.push(a.hp)
  }
  assert.deepEqual(health, [100, 70, 40, 10, 0])
  assert.equal(s.phase, 'defeat')
})

test('solo guards, wave timing and clean hits follow the final dawn on both calendars', () => {
  for (const days of [5, 12] as const)
    for (const [difficulty, guards, interval, hp] of [
      ['easy', 1, 32_000, 70],
      ['medium', 2, 42_000, 48],
      ['hard', 3, 9_000, 0],
    ] as const) {
      const t = new Trial(1, 301, difficulty, days)
      t.ok('a', 'solo')
      t.siege()
      const { s, a } = t
      assert.equal(s.enemies.filter((e) => e.kind === 'minion').length, guards)
      const battle = new Battle()
      battle.update(s)
      assert.equal(battle.waveAt - s.now, interval)
      const boss = s.enemies.find((e) => e.kind === 'santa')!
      s.enemies = [boss]
      Object.assign(boss, { x: 0, z: 8, readyAt: s.now })
      t.by('a', boss, 0, -2)
      t.step()
      assert.equal(boss.attack, 'swing')
      t.game.step(boss.attackAt)
      assert.equal(a.hp, hp)
    }
})

test('each Santa attack downs a healthy co-op elf on Medium and Hard', () => {
  for (const kind of ['swing', 'stomp', 'coal'] as const) {
    for (const difficulty of ['medium', 'hard'] as const) {
      const { t, a, b, s, boss } = warning(kind, undefined, difficulty)
      t.game.step(boss.attackAt)
      assert.equal(kind === 'coal' ? b.hp : a.hp, 0)
      assert.equal(s.blood.at(-1)?.[6], difficulty === 'medium' ? 130 : 160)
    }
  }
})

test('the two-second revival shield still covers all three attacks and expires exactly on time', () => {
  for (const kind of ['swing', 'stomp', 'coal'] as const) {
    for (const age of [1999, 2000]) {
      const { t, s, a, b, boss } = warning(kind)
      const p = kind === 'coal' ? b : a
      p.hp = 50
      p.healAt = boss.attackAt - age
      t.game.step(boss.attackAt)
      assert.equal(p.hp, age < 2000 ? 50 : 20)
      assert(!s.flashes.some((f) => f.kind === 'down'))
      assert.equal(s.blood.length, Number(age >= 2000))
    }
  }
})

test('a parried sweep gives one clean counter. An early block still hurts', () => {
  for (const age of [135, 425]) {
    const { t, boss, a, s } = warning('swing')
    a.hand = { kind: 'axe', id: ++s.serial }
    const yaw = bearing(a, boss)
    t.send('a', 'guard', {}, yaw, boss.attackAt - age - s.now)
    t.game.step(boss.attackAt)
    assert.equal(a.hp, age === 135 ? 100 : 79)
    assert(s.flashes.some((f) => f.kind === (age === 135 ? 'parry' : 'block')))
    if (age === 135) {
      t.send('a', 'click', {}, yaw)
      t.advance(213)
      assert.equal(boss.hp, boss.maxHp - 32)
      assert.equal(boss.opening, 0)
    }
  }
})

test('a guard or a last-instant dodge inside the stomp or coal blast cannot absorb it', () => {
  for (const kind of ['stomp', 'coal'] as const) {
    for (const action of ['guard', 'dodge'] as const) {
      const { t, s, a, b, boss } = warning(kind)
      const victim = kind === 'stomp' ? a : b
      victim.hand = { kind: 'sword', id: ++s.serial }
      const when = boss.attackAt - 45
      t.send(victim.id, action, {}, bearing(victim, boss), when - s.now)
      assert.equal(action === 'guard' ? victim.guardAt : victim.dodgeAt, when)
      t.game.step(boss.attackAt)
      assert.equal(victim.hp, 70)
    }
  }
})

test('an elf without speed upgrades can retreat beyond the claw before a sweep lands', () => {
  const { t, s, a, boss } = arena()
  t.by('a', boss, 0, -2.48)
  t.step()
  assert.equal(boss.attack, 'swing')
  t.step(5)
  const at = boss.attackAt
  while (s.now < at) {
    t.game.input(a.id, { x: 0, z: -1, yaw: Math.PI, seq: ++t.sequence, round: s.round }, s.now)
    t.step()
  }
  assert(dist(a, boss.attackPos) < creature.santa.radius)
  assert(dist(a, boss) > 4.06)
  assert.equal(a.hp, 100)
})

test('a landed sweep cues each hurt elf once, with no cue through a revive shield', () => {
  for (const shield of [false, true]) {
    const { t, s, a, b, boss } = warning('swing')
    t.by('b', a, 1.1, 0)
    if (shield) a.healAt = s.now
    b.hp = 30
    b.hitAt = s.now
    const due = boss.attackAt
    t.game.step(due)
    const sweeps = s.flashes.filter((f) => f.kind === 'sweep')
    assert.deepEqual(
      sweeps.map((f) => f.victimId),
      shield ? [b.id] : [a.id, b.id],
    )
    for (const f of sweeps) {
      assert.equal(f.at, due)
      assert.equal(dist(f, s.players[f.victimId!]), 0)
      assert.equal(dist(f.from, boss), 0)
    }
    assert.deepEqual(
      s.flashes.filter((f) => f.kind === 'down').map((f) => f.victimId),
      [b.id],
    )
    assert.equal(a.hp, shield ? 100 : 70)
    assert.equal(b.hp, 0)
  }
})

test('Space clears the boot shock only while airborne, even when a teammate jumps too early', () => {
  const { t, s, a, b, boss } = warning('stomp')
  t.by('b', boss, 4, 0)
  t.ok('b', 'jump', {}, 0, 0)
  while (boss.attackAt - s.now > 360) t.step()
  assert(b.y > 0.22)
  t.ok('a', 'jump', {}, 0, 0)
  while (s.now < boss.attackAt) t.step()
  assert(a.y > 0.22)
  assert.equal(b.y, 0)
  assert.equal(a.hp, 100)
  assert.equal(b.hp, 70)
})

test('an elf with snowshoes can run clear of a stomp or a fixed coal mark carrying four logs', () => {
  for (const move of ['stomp', 'coal'] as const) {
    const { t, a, b, boss, s } = warning(move)
    const mark = { ...boss.attackPos }
    const p = move === 'stomp' ? a : b
    s.owned.push('walk')
    p.footwear = { kind: 'shoes', id: ++s.serial }
    p.hand = { kind: 'bundle', id: ++s.serial, items: ['wood', 'wood', 'wood', 'wood'] }
    if (move === 'coal') t.by('a', mark, 0, -1.2)
    const at = boss.attackAt
    const radius = attackSpec(boss).radius
    // Spend five ticks reacting, then run in one direction.
    t.step(5)
    while (s.now < at) {
      t.game.input(
        p.id,
        {
          seq: ++t.sequence,
          round: s.round,
          x: 0,
          z: move === 'stomp' ? -1 : 1,
          yaw: 0,
        },
        s.now,
      )
      t.step()
      assert.deepEqual(boss.attackPos, mark)
    }
    assert(dist(p, mark) > radius)
    assert.equal(p.hp, 100)
    if (move === 'coal') assert.equal(a.hp, 70, 'the elf who moved into the mark takes the hit')
  }
})

test('a ranged party gets an opening approach, then visible targets can draw repeated throws', () => {
  const { t, s, a, b, boss } = arena()
  t.by('a', boss, -10, 0)
  t.by('b', boss, 15, 0)
  t.game.step(s.started + 19_999)
  assert(!boss.attackAt)
  t.game.step(s.started + 20_000)
  assert.equal(boss.attack, 'coal')
  assert.equal(dist(boss.attackPos, b), 0)
  t.game.step(boss.attackAt)
  t.game.step(boss.readyAt)
  assert(!boss.attackAt)
  t.game.step(s.started + 23_199)
  assert(!boss.attackAt)
  t.game.step(s.started + 23_200)
  assert.equal(boss.attack, 'coal')
  assert.equal(a.hp, 100)
  assert.equal(b.hp, 70)
})

test('the ordinary walk to spawn opens with a sweep, but circling just beyond it draws coal', () => {
  const idle = new Trial()
  idle.siege()
  const visitor = idle.s.enemies[0]
  for (let i = 0; !visitor.attackAt && i < 30 * tune.hz; i++) idle.step()
  assert.equal(visitor.attack, 'swing')
  const { t, s, boss } = arena()
  t.by('a', boss, 5.6, 0)
  t.by('b', boss, -5.6, 0)
  t.game.step(s.started + 20_000)
  assert(!boss.attackAt)
  t.game.step(s.started + 21_199)
  assert(!boss.attackAt)
  t.game.step(s.started + 21_200)
  assert.equal(boss.attack, 'coal')
})

test('a blocked archer is never marked; a wall deployed during flight catches the coal', () => {
  const hidden = warning('stomp')
  hidden.t.by('a', hidden.boss, -6, 0)
  hidden.t.game.step(hidden.boss.attackAt)
  hidden.t.by('a', hidden.boss, 3, 0)
  hidden.a.hand = { kind: 'barricade', id: ++hidden.s.serial }
  hidden.t.ok('a', 'e', {}, Math.PI / 2)
  hidden.t.game.step(hidden.boss.readyAt)
  assert.equal(hidden.boss.attack, 'coal')
  assert.equal(dist(hidden.a, hidden.boss.attackPos), 0)

  const { t, a, b, s, boss } = warning('coal')
  const at = boss.attackAt,
    mark = { ...boss.attackPos }
  t.game.step(at - coalFlight + 90)
  t.by('a', boss, 3, 0)
  a.hand = { kind: 'barricade', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  const wall = s.defenses[0]
  assert(wall)
  t.by('a', wall, 1, 0)
  const predicted = coalImpact(s, boss)
  t.game.step(at)
  const impact = s.flashes.find((f) => f.kind === 'coal')!
  assert.equal(dist(predicted, impact), 0)
  assert(impact.x < wall.x && dist(impact, wall) < 0.5)
  assert.deepEqual(boss.attackPos, mark)
  assert.equal(wall.hitAt, at)
  assert.equal(wall.hp, tune.defenseHP.barricade - 80)
  assert.equal(a.hp + b.hp, 200)
})

test('a breaking barricade still shields elves and powder from the same boot shock', () => {
  for (const shield of [true, false]) {
    const { t, s, a, b, boss } = warning('stomp', { x: 16, z: 7.5 })
    const powder = s.barrels[1]
    t.by('b', boss, 3.7, 0)
    t.by('a', boss, -1.6, 0)
    if (shield)
      s.defenses.push({
        x: boss.x + 2,
        z: boss.z,
        yaw: Math.PI / 2,
        id: ++s.serial,
        kind: 'barricade',
        hp: 20,
        hitAt: 0,
        fireAt: 0,
      })
    t.game.step(boss.attackAt)
    if (shield) assert.equal(s.defenses[0].hp, 0)
    assert.equal(b.hp, shield ? 100 : 70)
    assert.equal(powder.explodeAt, shield ? undefined : s.now + tune.barrelFuse)
    assert.equal(a.hp, 70)
  }
})

test('coal damages a turret and lights a full fuse without an instant second blast', () => {
  const { t, s, a, b, boss } = warning('coal', { x: 11.5, z: 7.5 })
  const powder = s.barrels[1]
  b.hp = 30
  b.hitAt = s.now
  t.by('a', boss.attackPos, -2.7, -2)
  a.hand = { kind: 'turret', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  const turret = s.defenses[0]
  assert(turret)
  t.by('a', powder, 0, 4) // Outside the coal ring but inside the later blast.
  t.game.step(boss.attackAt)
  assert.equal(turret.hp, tune.defenseHP.turret - 80)
  assert.equal(b.hp, 0)
  assert.equal(a.hp, 100)
  assert.equal(powder.explodeAt, s.now + tune.barrelFuse)
  t.advance(tune.barrelFuse)
  assert.equal(a.hp, 0)
  assert.equal(s.phase, 'defeat')
  assert.equal(turret.hp, 0)
})

test('a trap interrupts the current warning without a delayed hit or a stale projectile', () => {
  for (const kind of ['stomp', 'coal'] as const) {
    const { t, s, boss, a, b } = warning(kind)
    const at = boss.attackAt
    t.game.step(at - 500)
    t.by('a', boss, 3.83, 0)
    a.hand = { kind: 'trap', id: ++s.serial }
    t.ok('a', 'e', {}, bearing(a, boss))
    t.step()
    assert(s.defenses[0].fireAt && boss.stunUntil > at)
    assert(!boss.attackAt && !boss.attack)
    t.game.step(at + 1)
    assert(!s.flashes.some((f) => f.kind === kind))
    assert.equal(a.hp + b.hp, 200)
  }
})

test('retreat and defeat both cancel an airborne coal before it lands', () => {
  for (const win of [false, true]) {
    const { t, s, a, b, boss } = warning('coal')
    const at = boss.attackAt
    t.game.step(at - coalFlight / 2)
    if (win) {
      boss.hp = s.retreat + 1
      a.hand = { kind: 'bow', id: ++s.serial }
      t.ok('a', 'draw', {}, bearing(a, boss), 0)
      t.ok('a', 'loose', {}, bearing(a, boss), 20)
      t.advance(100)
    } else {
      a.hp = b.hp = 0
      t.step()
    }
    assert.equal(s.phase, win ? 'freedom' : 'defeat')
    assert(!boss.attackAt && !boss.attack)
    t.game.step(at + 1)
    assert(!s.flashes.some((f) => f.kind === 'coal'))
    assert.equal(b.hp, win ? 100 : 0)
  }
})

test('late arrivals never inflate dusk wildlife, siege health or minion reinforcements', () => {
  function addHelpers(t: Trial) {
    for (const id of 'cdef') {
      t.game.join(id)
      t.ids.push(id)
    }
  }
  const t = new Trial()
  addHelpers(t)
  t.game.advance(t.s.deadline - tune.duskStart)
  assert.equal(t.s.enemies.length, 2)
  t.next()
  t.game.advance(t.s.deadline - tune.duskStart)
  assert.equal(t.s.enemies.length, 5)
  const late = new Trial(),
    pair = new Trial()
  for (let i = 1; i < 5; i++) late.next()
  addHelpers(late)
  late.next()
  pair.siege()
  assert.equal(late.s.enemies[0].maxHp, pair.s.enemies[0].maxHp)
  const battle = new Battle()
  for (let i = 0; i < 6; i++) {
    battle.update(late.s)
    assert.equal(battle.waveAt - late.s.now, Math.round(14_000 / 2 ** 0.91))
    late.game.advance(battle.waveAt)
  }
  assert.equal(late.s.enemies.filter((e) => e.kind === 'minion').length, 4)
  for (const p of Object.values(late.s.players)) if (p.id !== 'a') p.hp = 0
  battle.update(late.s)
  assert.equal(battle.waveAt - late.s.now, 14_000, 'one remaining rescuer has more time')
})
