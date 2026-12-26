import test from 'node:test'
import assert from 'node:assert/strict'
import { Trial } from './simulation.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { swings, type Melee } from '../src/game/duel.ts'
import { dist } from '../src/game/geometry.ts'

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
  assert(wolf.hp > 46 && wolf.hp < 92)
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
    } else {
      assert.equal(a.hp, 0)
      assert(wolf.hp > 0)
    }
  }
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
