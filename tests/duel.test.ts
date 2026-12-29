import test from 'node:test'
import assert from 'node:assert/strict'
import { Trial } from './simulation.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { guardTime, swings, windup, type Melee } from '../src/game/duel.ts'
import { dist } from '../src/game/geometry.ts'
import { blockThreat } from '../src/client/guard.ts'

function fight(k: Melee | 'mittens' = 'axe') {
  const t = new Trial()
  const { a, s } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  t.by('b', { x: 12, z: 12 }, 0, 0)
  if (k !== 'mittens') a.hand = { kind: k, id: ++s.serial }
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 5.3 }, 0)
  t.step()
  return { t, a, s, wolf }
}
test('mitten damage is permanent, nine hits can kill, solo blows never cancel a bite', () => {
  const { t, wolf, s } = fight('mittens')
  for (let n = 1; n <= 9; n++) {
    t.send('a', 'f', {}, 0, 1200)
    t.advance(167)
    assert.equal(wolf.hp, Math.max(0, 92 - n * 11))
    if (n < 9) assert(wolf.attackAt && !wolf.stunUntil)
  }
  assert.equal(s.corpses.length, 1)
})
test('a lone elf trading slaps for bites dies well before the ninth hit', () => {
  const { t, a, wolf } = fight('mittens')
  for (let i = 0; i < 300 && a.hp && wolf.hp; i++) {
    if (i % 3 === 0) t.send('a', 'f', {}, 0)
    t.step()
  }
  assert.equal(a.hp, 0)
  assert.equal(wolf.hp, 92 - 5 * 11)
})
test('rapid slaps wait 540 ms, buffer one hit, and never retarget a friend', () => {
  const { t, a, s, wolf } = fight('mittens')
  t.send('a', 'f', {}, 0)
  const start = s.now
  t.advance(400)
  for (let i = 0; i < 5; i++) t.send('a', 'f', {}, 0)
  t.advance(139)
  assert.equal(a.swingAt, start)
  t.advance(1)
  assert.equal(a.swingAt, start + 540)
  t.advance(167)
  assert.equal(wolf.hp, 70)
  t.advance(233)
  t.send('a', 'f', {}, 0)
  t.by('b', a, 0, -1.2)
  wolf.x += 4
  t.advance(900)
  assert.equal(a.swingAt, start + 540)
  assert.equal(t.b.hitAt, 0)
})
test('two elves can repeatedly rescue each other with paired slaps', () => {
  const { t, wolf, a, s } = fight('mittens')
  t.by('b', wolf, 0, -1.62)
  for (let i = 0; i < 5 && wolf.hp; i++) {
    t.by('a', wolf, 0, 1.6)
    t.by('b', wolf, 0, -1.62)
    t.send('a', 'f', {}, 0)
    t.step(3)
    t.send('b', 'f', {}, Math.PI)
    t.step(7)
    if (wolf.hp) assert(wolf.stunUntil > s.now && !wolf.attackAt)
    t.step(30)
  }
  assert.equal(wolf.hp, 0)
  assert.equal(a.hp, 100)
})
test('a single buffered attack waits for recovery and checks weapon and range again at contact', () => {
  const { t, wolf, a, s } = fight()
  t.send('a', 'click', {}, 0)
  const start = s.now
  t.advance(213)
  assert.equal(wolf.hp, 76)
  t.advance(500)
  for (let n = 0; n < 6; n++) t.send('a', 'click', {}, 0)
  t.advance(147)
  assert.equal(a.fireAt, start + 860)
  wolf.x += 5
  t.advance(214)
  assert.equal(wolf.hp, 76)
  t.advance(800)
  assert.equal(a.fireAt, start + 860)
  wolf.x -= 5
  t.send('a', 'click', {}, 0)
  a.hand = { kind: 'axe', id: ++s.serial }
  t.advance(300)
  assert.equal(wolf.hp, 76)
})
test('changing intent cancels buffered attacks', () => {
  const { t, a } = fight()
  t.send('a', 'click', {}, 0)
  const first = a.fireAt
  t.send('a', 'click', {}, 0, 730)
  t.send('a', 'unqueue')
  t.advance(500)
  assert.equal(a.fireAt, first)
})
test('standing axe spam loses. A chain of four parries and counters wins', () => {
  for (const defend of [false, true]) {
    const { t, a, wolf, s } = fight()
    let parries = 0
    for (let i = 0; i < 300 && a.hp && wolf.hp; i++) {
      if (!defend) t.send('a', 'click', {}, 0)
      else if (wolf.attackAt && wolf.attackAt - s.now < 100 && !a.guardItem)
        t.send('a', 'guard', {}, 0)
      else if ((wolf.opening ?? 0) > s.now && s.now - wolf.hitAt >= 133 && a.fireAt < wolf.hitAt) {
        t.send('a', 'click', {}, 0)
        parries++
      }
      t.step()
    }
    if (defend) {
      assert.equal(wolf.hp, 0)
      assert.equal(parries, 4)
      assert.equal(a.hp, 100)
      assert(s.flashes.some((f) => f.kind === 'wolfDeath' && f.weapon === 'axe'))
    } else {
      assert.equal(a.hp, 0)
      assert(wolf.hp > 0)
    }
  }
})
test('the block lesson needs a weapon and a blockable attack in reach', () => {
  const { a, s, wolf } = fight()
  for (const kind of ['axe', 'pickaxe', 'sword', 'cane', 'saw', 'bow', 'shotgun'] as const) {
    a.hand = { id: ++s.serial, kind }
    assert.equal(blockThreat(s, a), kind in swings ? 'ground' : undefined)
  }
  a.hand = null
  assert.equal(blockThreat(s, a), undefined)
  a.hand = { id: ++s.serial, kind: 'cane' }
  for (const attack of ['stomp', 'coal', 'swing'] as const) {
    wolf.kind = 'santa'
    wolf.attack = attack
    assert.equal(blockThreat(s, a), attack === 'swing' ? 'ground' : undefined)
  }
  wolf.attackPos = { x: 6, z: 5 }
  assert.equal(blockThreat(s, a), undefined)
  wolf.attackPos = { x: a.x, z: a.z }
  wolf.attackAt = s.now + guardTime + 1
  assert.equal(blockThreat(s, a), undefined)
  wolf.attackAt = 0
  assert.equal(blockThreat(s, a), undefined)
  s.crows = [
    {
      id: 1,
      mode: 'dive',
      epoch: s.now,
      start: s.now,
      end: s.now + 1200,
      orbit: { x: a.x, z: a.z, player: a.id },
      mark: { x: a.x, z: a.z },
      hitAt: s.now + 220,
      targetId: a.id,
    },
  ]
  assert.equal(blockThreat(s, a), 'crow')
  a.guardAt = s.now
  assert.equal(blockThreat(s, a), undefined)
})

test('the one-time block lesson waits until the elf can act', () => {
  const { a, s } = fight()
  a.melee = windup(a, 'axe', s.now, 0)
  assert.equal(blockThreat(s, a), undefined)
  a.melee = null
  a.dodgeAt = s.now
  assert.equal(blockThreat(s, a), undefined)
  a.dodgeAt = 0
  a.knock = { id: 1, at: s.now, from: { x: 0, y: 0, z: 6 }, to: { x: 0, z: 7 } }
  assert.equal(blockThreat(s, a), undefined)
  a.knock = null
  assert.equal(blockThreat(s, a), 'ground')
})

test('early guards take chip damage and a guard facing away fails', () => {
  for (const [delay, yaw, hp] of [
    [185, 0, 75],
    [355, Math.PI, 64],
  ]) {
    const { t, a } = fight()
    t.send('a', 'guard', {}, yaw, delay)
    t.step(10)
    assert.equal(a.hp, hp)
  }
})
test('block and parry are judged at bite contact even when the room resolves it a tick later', () => {
  for (const [kit, age, cue, hp] of [
    ['axe', 175, 'parry', 100],
    ['axe', 176, 'block', 75],
    ['sword', 230, 'parry', 100],
    ['sword', 231, 'block', 86],
    ['axe', 534, 'block', 75],
    ['axe', 599, 'block', 75],
    ['axe', 600, 'block', 75],
    ['axe', 850, 'block', 75],
    ['axe', guardTime - 1, 'block', 75],
    ['axe', guardTime, 'wolfBite', 64],
  ] as const) {
    const { t, s, a, wolf } = fight(kit)
    t.send('a', 'guard', {}, 0)
    wolf.attackAt = a.guardAt + age
    t.game.step(wolf.attackAt + 26)
    assert.equal(a.hp, hp)
    const events = s.flashes.filter((f) => f.victimId === a.id)
    assert.deepEqual(
      events.map((f) => f.kind),
      [cue],
    )
  }
})
test('tapping dodge bursts in the chosen direction and settles quickly on release', () => {
  for (const [x, z] of [
    [0, 0],
    [1, 0],
    [-1, 1],
  ]) {
    const { t, s, a } = fight()
    const start = { x: a.x, z: a.z }
    const steer = (x: number, z: number) =>
      t.game.input(a.id, { round: s.round, seq: ++t.sequence, x, z, yaw: 0 }, s.now)
    steer(x, z)
    t.send('a', 'dodge', {}, 0)
    steer(0, 0)
    t.step(3)
    assert(dist(a, start) > 1.2)
    t.step(10)
    const distance = dist(a, start)
    assert(distance > 2.4 && distance < 2.8)
    assert.equal(Math.hypot(a.vx, a.vz), 0)
    const expectedX = (distance * x) / (Math.hypot(x, z) || 1)
    assert(Math.abs(a.x - start.x - expectedX) < 0.001)
    assert(a.z >= start.z)
  }
})
test('a faster backstep still stops at a barricade', () => {
  const { t, s, a } = fight()
  s.defenses.push({
    kind: 'barricade',
    x: a.x,
    z: a.z + 1.7,
    yaw: 0,
    id: ++s.serial,
    hp: 180,
    fireAt: 0,
    hitAt: 0,
  })
  const start = a.z
  t.send('a', 'dodge', {}, 0)
  t.step(12)
  assert(a.z > start + 0.7 && a.z < start + 0.9)
})
test('dodge moves in the held direction, avoids a bite and cannot repeat immediately', () => {
  const { t, s, a } = fight()
  t.step(10)
  t.game.input(a.id, { round: s.round, seq: ++t.sequence, x: 1, z: 0, yaw: 0 }, s.now)
  t.send('a', 'dodge', {}, 0)
  const at = a.dodgeAt
  t.step(10)
  assert(a.x > 1.4)
  assert.equal(a.hp, 100)
  assert(s.flashes.some((f) => f.kind === 'wolfMiss'))
  assert(!s.flashes.some((f) => f.kind === 'hit'))
  t.send('a', 'dodge', {}, 0)
  assert.equal(a.dodgeAt, at)
})
test('sword chain cleaves once per target and the finisher interrupts', () => {
  const { t, a, s, wolf } = fight('sword')
  const other = spawnEnemy(s, 'wolf', { x: 1.55, z: 5.6 }, 0)
  assert(dist(a, other) < 2.65)
  for (let i = 1; i <= 3; i++) {
    t.send('a', 'click', {}, 0)
    assert.equal(a.melee?.combo, i)
    t.advance(swings.sword.contact)
    assert.equal(wolf.hp, 92 - 18 * i - (i === 3 ? 12 : 0))
    assert.equal(wolf.hp, other.hp)
    if (i === 3) assert(wolf.stunUntil > s.now)
    t.advance(520 - swings.sword.contact)
  }
})

for (const kind of ['cane', 'boneKnife'] as const) {
  test(kind + ' follow-ups land every 420 ms without repeatedly interrupting the wolf', () => {
    const { t, a, s, wolf } = fight(kind)
    t.send('a', 'click', {}, 0)
    const start = a.fireAt
    t.advance(120)
    assert.equal(wolf.hp, 84)
    assert.equal(wolf.attackAt, 0)
    assert(dist(a, wolf) > 2.9)
    const resistance = wolf.resistedUntil

    // Close the gap after the shove, then queue the next cut early.
    t.by('a', wolf, 0, 1.7)
    t.send('a', 'click', {}, 0, 180)
    t.advance(119)
    assert.equal(a.fireAt, start)
    t.advance(1)
    assert.equal(a.fireAt, start + 420)
    t.advance(120)
    assert.equal(wolf.hp, 76)
    assert.equal(wolf.resistedUntil, resistance)
    assert(dist(a, wolf) < 1.8)
    t.step(7)
    const bite = wolf.attackAt
    assert(bite > s.now)
    t.send('a', 'click', {}, 0, start + 840 - s.now)
    t.advance(120)
    assert.equal(wolf.hp, 68)
    assert.equal(wolf.attackAt, bite)
  })

  test(kind + ' counter deals 11 damage after a parry', () => {
    const { t, s, a, wolf } = fight(kind)
    t.send('a', 'guard', {}, 0, wolf.attackAt - s.now - 150)
    t.step(5)
    assert.equal(a.hp, 100)
    t.send('a', 'click', {}, 0)
    t.advance(120)
    assert.equal(wolf.hp, 81)
    assert(s.flashes.some((event) => event.kind === 'counter' && event.weapon === kind))
  })

  test(
    'a solo ' + kind + ' rush wins just before the third bite, but one missed finish loses',
    () => {
      for (const miss of [false, true]) {
        const t = new Trial()
        const { s, a } = t
        t.game.leave('b', s.now)
        t.by('a', { x: 0, z: 8 }, 0, 0)
        a.hand = { kind, id: ++s.serial }
        const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 0 }, 800)
        // Start the windup as the wolf runs into reach. Tap every 100 ms,
        // without moving or defending. In the second run aim the last swing away.
        for (let i = 0; i < 90 && dist(a, wolf) >= 2.82; i++) t.step()
        let hits = 0
        let deadline = 0
        for (let i = 0; i < 240 && a.hp && wolf.hp; i++) {
          if (i % 3 === 0) t.send('a', 'click', {}, miss && hits === 11 ? Math.PI : 0)
          deadline = wolf.attackAt
          const hp = wolf.hp
          t.step()
          if (wolf.hp < hp) hits++
        }
        if (miss) {
          assert.equal(a.hp, 0)
          assert.equal(wolf.hp, 4)
        } else {
          assert.equal(hits, 12)
          assert.equal(wolf.hp, 0)
          assert.equal(a.hp, 28)
          assert(deadline > s.now && deadline - s.now < swings[kind].recover)
        }
      }
    },
  )
}
