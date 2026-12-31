import assert from 'node:assert/strict'
import test from 'node:test'
import { attackSpec, spawnEnemy } from '../src/game/combat.ts'
import { crowRoosts, perched } from '../src/game/crows.ts'
import { santaPracticeGoal, weaponStats } from '../src/game/damage.ts'
import { swings, type Melee } from '../src/game/duel.ts'
import { dist } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { bowOffset, drawTime } from '../src/game/bow.ts'
import { elevation, timber } from '../src/game/terrain.ts'
import { live } from '../src/game/world.ts'
import { Trial } from './simulation.ts'
import { Practice, Sparring } from '../src/game/practice.ts'

function face(kind: 'bear' | 'minion', kit: Melee | 'mittens' = 'axe') {
  const t = new Trial()
  const { a, s } = t
  const foe = spawnEnemy(s, kind, { x: 0, z: 5 }, 0)
  t.by('a', foe, 0, 1.65)
  t.by('b', foe, 14, 4)
  if (kit !== 'mittens') a.hand = { kind: kit, id: ++s.serial }
  t.step()
  assert(foe.attackAt > s.now)
  return { t, s, a, foe }
}

test('two bear bites drop a healthy elf. Crossing half health speeds up only the next tell', () => {
  const { t, s, a, foe } = face('bear')
  assert.equal(foe.attackAt - s.now, 1150)
  foe.hp = foe.maxHp / 2
  assert.equal(attackSpec(foe).windup, 1150)
  t.game.step(foe.attackAt)
  assert.equal(a.hp, 48)
  t.game.step(foe.readyAt)
  assert.equal(foe.attackAt - s.now, 865)
  t.game.step(foe.attackAt)
  assert.equal(a.hp, 0)
  assert.equal(foe.hp, 72)
})

for (const kind of ['bear', 'minion'] as const) {
  test(kind + ' can be blocked, parried into a counter, or dodged', () => {
    for (const key of ['block', 'parry', 'dodge'] as const) {
      const { t, s, a, foe } = face(kind)
      const at = foe.attackAt
      t.send(
        'a',
        key === 'dodge' ? 'dodge' : 'guard',
        {},
        0,
        at - s.now - (key === 'block' ? 470 : 115),
      )
      t.game.step(at + 24)
      assert.equal(a.hp, key === 'block' ? (kind === 'bear' ? 64 : 83) : 100)
      assert(s.flashes.some((f) => f.kind === (key === 'dodge' ? 'miss' : key)))
      if (key !== 'parry') continue
      t.send('a', 'click', {}, 0)
      t.advance(swings.axe.contact - 1)
      assert.equal(foe.hp, foe.maxHp)
      t.advance(1)
      assert.equal(foe.hp, foe.maxHp - 23)
      assert(
        s.flashes.some((f) => f.kind === 'counter' && f.enemyKind === kind && f.weapon === 'axe'),
      )
      t.advance(swings.axe.recover - swings.axe.contact)
      t.send('a', 'click', {}, 0)
      t.advance(swings.axe.contact)
      assert.equal(foe.hp, foe.maxHp - 23 - 16)
    }
  })
}

test('a hit identifies the striking weapon at contact for every listener', () => {
  for (const kit of ['sword', 'axe', 'cane', 'pickaxe'] as const) {
    const { t, s } = face('bear', kit)
    t.send('a', 'click')
    t.advance(swings[kit].contact - 1)
    assert(!s.flashes.some((f) => f.weapon))
    t.advance(1)
    const hit = s.flashes.at(-1)
    assert.equal(hit?.weapon, kit)
    assert.equal(hit?.kind, kit === 'axe' || kit === 'pickaxe' ? 'chop' : 'cut')
  }
})

test('a cane can interrupt a guard once per exchange, but cannot move the bear', () => {
  for (const kind of ['minion', 'bear'] as const) {
    const { t, a, s, foe } = face(kind, 'cane')
    const at = foe.attackAt
    t.send('a', 'click')
    t.advance(120)
    assert.equal(foe.hp, foe.maxHp - 8)
    if (kind === 'bear') {
      assert.equal(foe.attackAt, at)
      assert(dist(a, foe) < 1.7)
      continue
    }
    assert.equal(foe.attackAt, 0)
    assert(dist(a, foe) > 2.9)
    t.by('a', foe)
    t.game.step(foe.readyAt)
    const next = foe.attackAt
    assert(next > s.now)
    t.send('a', 'click')
    t.advance(120)
    assert.equal(foe.attackAt, next)
    assert.equal(foe.hp, 32)
  }
})

test('bear fur reduces each slap to two damage, including a finishing blow', () => {
  const { t, s, foe } = face('bear', 'mittens')
  for (let hit = 1; hit <= 72; hit++) {
    t.send('a', 'f')
    t.advance(tune.windup)
    assert.equal(foe.hp, 144 - 2 * hit)
    t.advance(540 - tune.windup)
  }
  assert.equal(s.corpses[0]?.kind, 'bear')
})

test('a minion winds up in 480 ms and starts its next swing after 700 ms', () => {
  const { t, a, s, foe } = face('minion')
  const start = s.now
  assert.equal(foe.attackAt, start + 480)
  t.game.step(foe.attackAt - 1)
  assert.equal(a.hp, 100)
  t.game.step(foe.attackAt)
  assert.equal(a.hp, 76)
  t.game.step(start + 1179)
  assert.equal(foe.attackAt, 0)
  t.game.step(start + 1180)
  assert.equal(foe.attackAt, start + 1660)
  t.game.step(foe.attackAt)
  assert.equal(a.hp, 52)
})

test('two different slappers can interrupt a guard but cannot stun a bear', () => {
  for (const kind of ['minion', 'bear'] as const) {
    const { t, s, foe } = face(kind, 'mittens')
    t.by('b', foe, 0, -1.6)
    t.send('a', 'f')
    t.advance(167)
    assert(foe.attackAt > s.now)
    t.send('b', 'f')
    t.advance(167)
    assert.equal(foe.hp, foe.maxHp - (kind === 'bear' ? 4 : 22))
    assert.equal(foe.attackAt === 0, kind === 'minion')
    assert.equal(s.flashes.at(-1)?.kind, kind === 'minion' ? 'teamSlap' : 'glance')
  }
})

test('Santa practice takes 20 shotgun hits, 20 fully drawn arrows or a mix of both', () => {
  for (const blasts of [0, 10, 20]) {
    const room = new Sparring()
    const p = room.join('a', 10000)
    const s = room.s
    s.phase = 'siege'
    s.drill = 'live'
    s.trial = { kind: 'santa', goal: santaPracticeGoal, score: 0, kits: {} }
    const boss = spawnEnemy(s, 'santa', { x: 0, z: 4 }, 0)
    s.retreat = boss.maxHp - santaPracticeGoal
    Object.assign(p, { x: 0, z: 10 })
    const shots = 20
    for (let seq = 1; seq <= shots; seq++) {
      assert.equal(s.drill, 'live')
      const kind = seq <= blasts ? 'shotgun' : 'bow'
      if (p.hand?.kind !== kind) p.hand = { kind, id: ++s.serial }
      const message = { round: s.round, seq: seq * 2, yaw: 0 }
      if (kind === 'bow') {
        room.press('a', { ...message, key: 'draw' }, s.now + weaponStats.bow.cooldown)
        room.press('a', { ...message, seq: message.seq + 1, key: 'loose' }, s.now + drawTime)
        room.advance(s.now + 250)
      } else room.press('a', { ...message, key: 'click' }, s.now + weaponStats[kind].cooldown)
    }
    assert.equal(s.drill, 'won')
    assert.equal(s.trial.score, 1080)
  }
})

test('a winning practice hit between ticks finishes the score and freezes the fight', () => {
  const room = new Sparring()
  const p = room.join('a', 10000)
  const s = room.s
  Object.assign(s, {
    phase: 'siege',
    drill: 'live',
    trial: { kind: 'santa', goal: santaPracticeGoal, score: santaPracticeGoal - 20, kits: {} },
  })
  const boss = spawnEnemy(s, 'santa', { x: 0, z: 4 }, 0)
  boss.hp -= santaPracticeGoal - 20
  s.retreat = boss.maxHp - santaPracticeGoal
  Object.assign(p, { x: 0, z: 6, hand: { kind: 'axe', id: ++s.serial } })
  const action = { round: s.round, yaw: 0, key: 'click' } as const
  room.press('a', { ...action, seq: 1 }, s.now)
  room.press('a', { ...action, seq: 2 }, s.now + swings.axe.contact)
  assert.equal(s.drill, 'won')
  assert.equal(s.trial?.score, santaPracticeGoal)
  assert.equal(live(s), false)
  room.step(s.now + 4000)
  assert.equal(s.enemies.length, 1)
  assert.equal(boss.attackAt, 0)
})

test('shooting the whole flock completes practice without waiting for another dive', () => {
  const room = new Sparring(628, 0)
  const p = room.join('a', 10000)
  const s = room.s
  s.phase = 'working'
  s.drill = 'live'
  s.trial = { kind: 'crows', goal: 3, score: 0, kits: {} }
  s.crows = crowRoosts.map((_, i) => perched(i))
  p.hand = { kind: 'bow', id: ++s.serial }
  s.deadline = s.now + 141000
  for (const [i, perch] of crowRoosts.entries()) {
    // Stand on the approach trail on every seed. Aim from the bow
    // shoulder, accounting for the difference in ground elevation.
    p.x = crowRoosts[1].x
    p.z = crowRoosts[1].z + 7
    const d = dist(p, perch)
    const shot = {
      round: s.round,
      yaw: Math.atan2(perch.x - p.x, p.z - perch.z) - Math.asin(bowOffset / d),
      angle:
        Math.atan2(perch.y - 1.1 + elevation(perch.x, perch.z) - elevation(p.x, p.z), d) + 0.025,
    }
    room.press('a', { ...shot, seq: i * 2 + 1, key: 'draw' }, s.now + 500)
    room.press('a', { ...shot, seq: i * 2 + 2, key: 'loose' }, s.now + drawTime)
    room.advance(s.now + 420)
    assert.equal(s.trial.score, i + 1)
  }
  assert.deepEqual(s.crows, [])
  assert.equal(s.drill, 'won')
})

test('crow practice counts each escaped dive once and gives no credit for a hit', () => {
  const room = new Sparring(628, 0)
  const p = room.join('a', 10000)
  const s = room.s
  s.phase = 'working'
  s.drill = 'live'
  s.trial = { kind: 'crows', goal: 3, score: 0, kits: {} }
  s.crows = crowRoosts.map((_, i) => perched(i))
  p.x = timber.x + 1
  p.z = timber.z
  p.hand = { kind: 'axe', id: ++s.serial }
  let passes = 0
  let last = 0
  for (let i = 0; i < tune.hz * 16 && live(s); i++) {
    const dive = s.crows.find((c) => c.mark && c.hitAt && c.hitAt > last)
    if (dive?.hitAt && dive.hitAt - s.now < 160) {
      last = dive.hitAt
      passes++
      if (passes > 1) room.press('a', { round: s.round, seq: passes, key: 'guard', yaw: 0 }, s.now)
    }
    room.step(s.now + 1000 / tune.hz)
  }
  assert.equal(passes, 4)
  assert.equal(p.hp, 85)
  assert.equal(s.trial.score, 3)
  assert.equal(s.drill, 'won')
})

test('yard raid practice waits for returning elves and resets after three defended dives', () => {
  const practice = new Practice()
  practice.shift.join('a', 10000)
  practice.reset(false)
  practice.command('a', { round: practice.shift.s.round, foe: 'yardCrows' })
  assert.equal(practice.shift.s.trial?.kind, 'yardCrows')
  practice.command('a', { round: practice.shift.s.round, start: true })
  const room = practice.shift
  const s = room.s
  const a = s.players.a
  const step = () => room.step(s.now + 1000 / tune.hz)
  assert.equal(s.crows.length, 3)
  assert.equal(s.enemies.length, 0)
  Object.assign(a, { x: 0, z: -5 })
  for (let i = 0; i < tune.hz * 6; i++) step()
  assert.equal(a.hp, 100)
  assert(!s.crows.some((c) => c.mode === 'dive'))
  Object.assign(a, { x: -26, z: 0 })
  for (let i = 0; i < tune.hz * 4; i++) step()
  assert.equal(s.trial?.score, 0)
  assert.equal(s.crows.length, 3)
  Object.assign(a, { x: 0, z: 8 })
  let seq = 0
  let last = 0
  for (let i = 0; i < tune.hz * 12 && live(s); i++) {
    const dive = s.crows.find((c) => c.mark && c.hitAt && c.hitAt > last)
    if (dive?.hitAt && dive.hitAt - s.now < 160) {
      last = dive.hitAt
      room.press('a', { round: s.round, seq: ++seq, key: 'guard', yaw: 0 }, s.now)
    }
    step()
  }
  assert.equal(s.trial?.score, 3)
  assert.equal(s.drill, 'won')
  assert.equal(a.hp, 100)
  practice.command('a', { round: s.round, reset: true })
  assert.equal(practice.shift.s.trial?.score, 0)
  assert.equal(practice.shift.s.crows.length, 3)
})
