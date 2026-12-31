import { replica } from './replica.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { threat } from '../src/client/signs.ts'
import { benchCrow, timberRadius, underWorkshop } from '../src/game/crow-flight.ts'
import {
  Flock,
  crowDamage,
  crowDiveMs,
  crowPose,
  crowRadius,
  crowRoosts,
} from '../src/game/crows.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { shotTargets } from '../src/game/damage.ts'
import { clear, free } from '../src/game/movement.ts'
import { positionForPractice } from '../src/game/practice.ts'
import { tune } from '../src/game/rules.ts'
import { builtIn } from '../src/game/tuning.ts'
import { newWorld } from '../src/game/world.ts'
import { arch, bench, timber } from '../src/game/yard.ts'
import { Trial, trialMap } from './simulation.ts'

// A clear approach trail from the south side of the arch.
trialMap(0)

function ridge() {
  const t = new Trial(2, 628)
  t.next()
  assert.equal(t.s.crows.length, 3)
  t.by('a', timber, 1, 0)
  return t
}

function waitFor(t: Trial, done: () => boolean, seconds = 6) {
  for (let i = 0; i < seconds * tune.hz && !done(); i++) t.step()
  assert(done(), 'expected crow transition')
}

const dive = (t: Trial) => t.s.crows.find((c) => c.mode === 'dive')
const visitors = (t: Trial) => t.s.crows.filter(benchCrow)
const incoming = (t: Trial) => visitors(t).find((c) => c.mark && c.hitAt! > t.s.now)

function lateShift(day = 5) {
  // Seed 15 rolls both encounters on day four. Seed 10 rolls the
  // Workbench on Christmas Eve, when Timber Run is always quiet.
  const t = new Trial(2, day === 4 ? 15 : 10)
  while (t.s.day < day) t.next()
  assert.equal(t.s.benchRaid, 'pending')
  return t
}

test('the Workbench has a separate one-in-four chance on late mornings, including Christmas Eve', () => {
  for (const days of [5, 12] as const) {
    const s = newWorld(0, 'easy', days)
    const first = days === 5 ? 4 : 9
    const visits = Array<number>(days + 1).fill(0)
    for (let seed = 0; seed < 4096; seed++) {
      const flock = new Flock(seed)
      for (let d = 1; d <= days; d++) {
        flock.dawn(d, s)
        if (s.benchRaid === 'pending') visits[d]++
      }
    }
    for (let d = 1; d <= days; d++) {
      if (d < first) assert.equal(visits[d], 0)
      else assert(Math.abs(visits[d] - 1024) < 120, visits.join(', '))
    }
    const id = `easy-${days}` as const
    for (const chance of [0, 100]) {
      const rules = { ...builtIn[id], crowChance: 0, benchCrowChance: chance }
      s.tuning = { active: { [id]: rules }, proposed: {} }
      const f = new Flock(301)
      for (let d = 1; d <= days; d++) {
        assert.deepEqual(f.dawn(d, s), [])
        assert.equal(s.benchRaid === 'pending', d >= first && chance === 100)
      }
    }
  }
})

test('both flocks hunt independently until the last standing elf leaves the yard', () => {
  const t = lateShift(4)
  const { s, a, b } = t
  const view = replica(t.game)
  t.by('a', bench, 0, 3)
  t.step(2 * tune.hz)
  assert.equal(view.sync().benchRaid, 'pending')
  assert.equal(visitors(t).length, 0)
  t.by('a', bench)
  t.by('b', timber, 1, 0)
  t.step()
  assert(!threat(s, a))
  assert.equal(threat(s, b), 'Angry crows')
  assert.equal(s.crows.length, 6)
  assert.equal(view.sync().benchRaid, 'spent')
  t.step(5 * tune.hz)
  assert.equal(a.hp, 100)
  assert(visitors(t).every((c) => c.mode === 'circle'))
  t.by('a', bench, 0, 11)
  waitFor(t, () => !!incoming(t))
  assert.equal(incoming(t)?.targetId, a.id)
  assert.equal(threat(s, a), 'Angry crows')
  assert.deepEqual(view.sync().crows, s.crows)
  assert.deepEqual(view.join().crows, s.crows)
  waitFor(t, () => a.hp === 70 && b.hp <= 70)
  t.by('a', { x: -26, z: 0 }, 0, 0)
  t.step()
  assert(visitors(t).every((c) => c.mode === 'return'))
  // Even an immediate return by the crew cannot start a second raid.
  t.by('a', bench)
  waitFor(t, () => !visitors(t).length)
  t.step(4 * tune.hz)
  assert.equal(a.hp, 70)
  assert.equal(s.crows.length, 3)
  assert.deepEqual(view.sync().crows, s.crows)
  assert.equal(view.join().benchRaid, 'spent')
  t.next()
  t.by('a', bench)
  t.step(6 * tune.hz)
  assert.equal(s.benchRaid, 'spent')
  assert.deepEqual(s.crows, [])
})

test('the roof protects even after lock-on, and a second elf can keep the raid going', () => {
  const t = lateShift()
  const { s, a, b } = t
  t.by('a', bench)
  t.by('b', bench, -1, 1.7)
  t.step()
  t.by('a', { x: 0, z: -1.9 }, 0, 0)
  waitFor(t, () => !!incoming(t))
  const c = incoming(t)!
  assert.equal(c.targetId, a.id)
  for (let at = c.start; at <= c.end; at += 20) assert(!underWorkshop(crowPose(c, at, s)))
  // Still within peck distance of the committed mark.
  t.by('a', { x: 0, z: -2.9 }, 0, 0)
  assert(underWorkshop(a) && dist(a, c.mark!) < crowRadius)
  t.step(5 * tune.hz)
  assert.equal(a.hp, 100)
  assert(visitors(t).every((q) => q.mode === 'circle'))
  t.by('a', timber, 1, 0)
  t.step(3 * tune.hz)
  assert.equal(visitors(t).length, 3)
  t.by('b', { x: -14, z: 20 }, 0, 0)
  waitFor(t, () => b.hp < 100)
  assert.equal(b.hp, 85)
  assert.equal(a.hp, 100)
  t.by('b', timber, 2, 0)
  waitFor(t, () => !visitors(t).length)
})

test('the Workbench flock downs both workers, then leaves the area safe for a rescuer', () => {
  const t = new Trial(3, 10)
  while (t.s.day < 5) t.next()
  const { s, a, b } = t
  t.by('a', bench)
  t.by('c', timber, 1, 0)
  t.step()
  t.by('a', bench, 0, 10)
  t.by('b', bench, 2, 10)
  a.hp = 15
  b.hp = 30
  a.hitAt = b.hitAt = s.now
  waitFor(t, () => !a.hp)
  assert.equal(b.hp, 30)
  waitFor(t, () => !b.hp)
  waitFor(t, () => !s.crows.length)
  assert.equal(s.phase, 'working')
  t.by('c', a, 0, 0.75)
  t.holdE('c')
  assert(a.hp > 0)
  t.step(6 * tune.hz)
  assert.deepEqual(s.crows, [])
})

test('evading a Workbench pass leaves the next bird free to attack until the flock is killed', () => {
  const t = lateShift()
  const { s, a } = t
  t.by('a', bench)
  t.by('b', timber, 1, 0)
  t.step()
  t.by('a', bench, 0, 10)
  a.hand = { kind: 'axe', id: ++s.serial }
  for (const action of ['guard', 'dodge'] as const) {
    waitFor(t, () => !!incoming(t))
    const c = incoming(t)!
    t.ok('a', action, {}, Math.PI, c.hitAt! - s.now - 120)
    t.game.step(c.hitAt! + 1)
    assert.equal(s.flashes.at(-1)?.kind, action === 'guard' ? 'parry' : 'crowMiss')
  }
  a.hand = { kind: 'shotgun', id: ++s.serial }
  const view = replica(t.game)
  while (s.crows.length) {
    waitFor(t, () => !!incoming(t))
    const count = s.crows.length
    t.ok('a', 'click', {}, bearing(a, crowPose(incoming(t)!, s.now, s)), 0)
    assert(s.crows.length < count)
    assert.deepEqual(view.sync().crows, s.crows)
  }
  assert.deepEqual(view.join().crows, [])
  t.step(6 * tune.hz)
  assert.equal(a.hp, 100)
  assert.equal(s.corpses.length, 3)
  assert.deepEqual(s.crows, [])
  const body = s.corpses[0]
  t.by('b', body, 0, 0.5)
  t.ok('b', 'e')
  assert.equal(t.b.hand?.kind, 'crowBody')
})

test('an unused roll can recur, and the bell waits for a hunting flock to leave the square', () => {
  const t = lateShift(4)
  t.next()
  assert.equal(t.s.benchRaid, 'pending')
  t.advance(t.s.deadline - t.s.now - 1700)
  t.s.enemies = []
  t.by('a', bench)
  t.by('b', { x: -26, z: 0 }, 0, 0)
  t.step()
  t.by('a', bench, 0, 10)
  waitFor(t, () => t.s.phase === 'clearing')
  waitFor(t, () => t.a.hp === 70)
  assert.equal(t.s.phase, 'clearing')
  t.by('a', { x: -26, z: 2 }, 0, 0)
  waitFor(t, () => t.s.phase === 'tally')
  assert.deepEqual(t.s.crows, [])
})

test('an arrow hits the first target in range and cannot pass through an elf or cover to a perch', () => {
  const t = ridge()
  const { s, a, b } = t
  const perch = crowRoosts[1]
  a.hand = { id: ++s.serial, kind: 'bow' }
  t.by('a', perch, 0, 28)
  assert.deepEqual(shotTargets(s, a, 'bow'), [])
  t.by('a', perch, 0, 6)
  assert.deepEqual(shotTargets(s, { ...a, yaw: Math.PI }, 'bow'), [])
  t.by('b', perch, 0, 3)
  t.shoot()
  assert(b.hp < 100)
  assert.equal(s.crows.length, 3)
  t.by('b', timber, 8, 9)
  s.defenses.push({
    id: ++s.serial,
    kind: 'barricade',
    hp: 180,
    fireAt: 0,
    hitAt: 0,
    x: a.x,
    z: a.z - 2,
    yaw: 0,
  })
  assert.deepEqual(shotTargets(s, a, 'bow'), [])
  s.defenses = []
  assert.deepEqual(shotTargets(s, a, 'sword'), [])
  const view = replica(t.game)
  t.shoot(a.yaw - 0.045, 0.98, 440)
  assert.deepEqual(
    s.crows.map((c) => c.id),
    [0, 2],
  )
  assert.equal(s.flashes.findLast((f) => f.kind === 'crowDown')?.height, perch.y)
  assert.deepEqual(view.sync().crows, s.crows)
  assert.deepEqual(view.join().crows, s.crows)
  const calls: number[] = []
  for (let i = 0; i < 10 * tune.hz; i++) {
    t.step()
    const c = dive(t)
    if (c && c.start === s.now) calls.push(c.id)
  }
  assert.deepEqual(calls.slice(0, 3), [0, 2, 0])
})

test('a shotgun can hit multiple birds in its spread and a shot cancels a committed dive', () => {
  const t = ridge()
  const { s, a } = t
  const [left, right] = crowRoosts
  const center = { x: (left.x + right.x) / 2, z: (left.z + right.z) / 2 }
  t.by('a', center, 0, 5)
  a.hand = { id: ++s.serial, kind: 'shotgun' }
  t.ok('a', 'click', {}, bearing(a, center))
  assert.deepEqual(
    s.crows.map((c) => c.id),
    [2],
  )
  assert.equal(s.flashes.filter((f) => f.kind === 'crowDown').length, 2)
  t.by('a', timber, 1, 0)
  waitFor(t, () => !!dive(t)?.mark)
  // The locked dive follows the growing snow layer on storm mornings.
  const at = crowPose(dive(t)!, s.now, s)
  assert(dist(at, crowRoosts[2]) > 4)
  assert.deepEqual(shotTargets(s, { ...a, yaw: bearing(a, at) }, 'axe'), [])
  t.ok('a', 'click', {}, bearing(a, at), 0)
  assert.equal(s.flashes.at(-1)?.height, at.y)
  assert.deepEqual(s.crows, [])
  t.step(5 * tune.hz)
  assert.equal(a.hp, 100)
  assert.deepEqual(s.crows, [])
  assert.deepEqual(
    s.corpses.map((v) => v.kind),
    ['crow', 'crow', 'crow'],
  )
  t.next()
  assert.deepEqual(s.corpses, [])
})

test('each eligible dawn independently brings the Timber Run flock 80% of the time', () => {
  const patterns = Array<number>(8).fill(0)
  for (let seed = 0; seed < 16384; seed++) {
    const f = new Flock(seed)
    assert.equal(f.dawn(1).length, 0)
    let bits = 0
    for (const day of [2, 3, 4]) {
      const n = f.dawn(day).length
      assert(n === 0 || n === 3)
      bits = bits * 2 + Number(n === 3)
    }
    assert.equal(f.dawn(5).length, 0)
    patterns[bits]++
  }
  for (const [bits, count] of patterns.entries()) {
    const days = (bits & 1) + ((bits >> 1) & 1) + (bits >> 2)
    const expected = 16384 * 0.8 ** days * 0.2 ** (3 - days)
    assert(Math.abs(count - expected) < 4 * Math.sqrt(expected), patterns.join(', '))
  }
})

test('dawn, not attendance, determines the flock across replays without changing orders or dusk', (t) => {
  // Replay both crews in the same new valley, including the same foraging routes.
  t.mock.method(crypto, 'getRandomValues', (out: Uint32Array) => {
    out[0] = 2
    return out
  })
  const quiet = new Trial(2, 628),
    loud = new Trial(2, 628)
  for (const expected of [
    [0, 3, 3, 0, 0],
    [0, 3, 3, 0, 0],
  ]) {
    for (const count of expected) {
      const q = quiet.s,
        s = loud.s
      assert.equal(s.crows.length, count)
      assert.deepEqual(s.crows, q.crows)
      assert.deepEqual(s.orders, q.orders)
      assert.equal(s.weather, q.weather)
      if (count) {
        loud.game.join('late', s.now)
        loud.by('late', timber, 1, 0)
        loud.step(4 * tune.hz)
        assert.equal(s.players.late.hp, 85)
        loud.game.leave('late', s.now)
      }
      for (const t of [quiet, loud]) t.advance(t.s.deadline - t.s.now - tune.duskStart)
      assert(s.dusk && q.dusk)
      assert.deepEqual(s.patches, q.patches)
      const wildlife = (t: Trial) => t.s.enemies.map(({ kind, x, z }) => ({ kind, x, z }))
      assert.deepEqual(wildlife(quiet), wildlife(loud))
      for (const t of [quiet, loud]) {
        t.next()
        if (t.s.phase === 'siege') {
          assert.equal(t.s.crows.length, 0)
          t.a.hp = t.b.hp = 0
          t.step()
          t.unanimous()
          assert.equal(t.s.phase, 'waiting')
          t.unanimous()
        }
      }
    }
  }
})

test('staggered flights lift off and return smoothly to the same seats on the arch', () => {
  const t = ridge(),
    { s, a } = t
  t.by('a', arch, 0, timberRadius + 1)
  t.step(90)
  for (const c of s.crows) {
    assert.equal(c.mode, 'perch')
    const p = crowPose(c, s.now)
    const home = crowRoosts[c.id]
    assert.equal(dist(p, home), 0)
    assert.equal(p.y, home.y)
    assert.equal(p.yaw, home.yaw)
    assert(!p.airborne)
  }
  t.by('a', timber, 1, 0)
  const calls: number[] = [],
    times: number[] = [],
    hits: number[] = []
  const { sync } = replica(t.game)
  let changes = 0
  for (let i = 0; i < 13 * tune.hz; i++) {
    if (i === 8 * tune.hz) t.by('a', arch, 0, timberRadius + 1)
    const previous = s.crows
    const before = structuredClone(previous)
    t.step()
    assert.deepEqual(previous, before)
    if (previous !== s.crows) changes++
    const view = sync()
    assert.deepEqual(view.crows, s.crows)
    assert(s.crows.filter((c) => c.mode === 'dive').length <= 1)
    for (const c of s.crows) {
      const p = crowPose(c, s.now)
      assert.deepEqual(p, crowPose(view.crows[c.id], s.now))
      assert([p.x, p.y, p.z, p.yaw, p.bank, p.pitch].every(Number.isFinite))
      assert(p.y >= 1.17 && dist(p, arch) <= timberRadius)
      assert(free(p, p.y > 2 ? 0.7 : 0.31, s, 'arch'), 'a wing struck a tree')
      assert(dist(p, crowPose(before[c.id], s.now - 1000 / tune.hz)) < 0.65)
    }
    for (const f of s.flashes.filter((f) => f.at === s.now)) {
      if (f.kind === 'caw') {
        calls.push(f.crowId!)
        assert(dist(f, crowPose(s.crows[f.crowId!], f.at)) < 0.001)
      }
      if (f.kind !== 'crowHit') continue
      assert.equal(f.victimId, a.id)
      const c = s.crows[f.crowId!]
      const low = crowPose(c, c.hitAt!)
      assert(c.mark && dist(c.mark, low) < 0.001)
      assert(dist(low, f) < 0.001)
      assert(c.hitAt! <= f.at && f.at - c.hitAt! < 35)
      for (const dt of [-90, 90]) assert(crowPose(c, c.hitAt! + dt).y > low.y)
      hits.push(c.id)
      times.push(f.at)
    }
  }
  assert.deepEqual(calls, [0, 1, 2, 0, 1, 2])
  assert.deepEqual(hits, [0, 1, 2])
  assert(times.every((t, i) => !i || t - times[i - 1] >= 2300))
  assert.equal(a.hp, 55)
  assert(s.crows.every((c) => c.mode === 'perch'))
  assert(changes < 24, 'no frame-by-frame flight updates')
  t.by('a', timber, 1, 0)
  t.step()
  assert.equal(s.crows[0].mode, 'rise')
})

test('crow practice keeps ten firing positions clear of trees on bends in the trail', () => {
  for (const seed of [0, 1, 26, 45]) {
    const t = new Trial(10, 628, 'easy', 5, seed)
    const crew = Object.values(t.s.players)
    for (const p of crew) {
      positionForPractice(p, 'crows')
      assert(free(p, tune.radius))
      assert(crowRoosts.every((q) => clear(p, q)))
      assert(crew.every((q) => q === p || q.i > p.i || dist(p, q) > tune.radius * 2))
    }
  }
})

test('the arch is defended from underneath and on every side, even behind a tree', () => {
  // On seed 19 an oak blocks the direct approach from the west.
  for (const seed of [0, 1, 19]) {
    for (const [x, z] of [
      [0, 0],
      [0, -10],
      [0, 10],
      [-11.84, 0],
      [10, 0],
    ]) {
      const t = new Trial(2, 628, 'easy', 5, seed)
      t.next()
      const p = t.by('a', arch, x, z)
      assert(free(p, 0.4, t.s))
      t.step()
      assert.equal(threat(t.s, p), 'Angry crows')
      waitFor(t, () => !!dive(t)?.mark)
      const flight = dive(t)!
      for (let at = flight.start; at <= flight.end; at += 16) {
        const q = crowPose(flight, at)
        assert(free(q, 0.2, t.s, 'arch'), 'a low pass intersected a trunk')
      }
      waitFor(t, () => p.hp < 100)
      assert.equal(p.hp, 85)
    }
  }
})

test('a dive follows a moving runner, then commits soon enough for a late dodge or jump', () => {
  assert.equal(crowDamage, 15)
  for (const strategy of ['straight', 'turn', 'jump', 'shoes'] as const) {
    const t = ridge(),
      { s, a } = t
    t.by('a', arch, 0, 7.2)
    if (strategy === 'shoes') {
      s.owned.push('walk')
      a.footwear = { kind: 'shoes', id: ++s.serial }
    }
    waitFor(t, () => !!dive(t))
    const initial = dive(t)!
    assert.equal(initial.hitAt, s.now + crowDiveMs)
    assert(!initial.mark)
    while (s.now < initial.hitAt!) {
      const c = dive(t)!
      const x = strategy === 'jump' ? 0 : strategy === 'turn' && c.mark ? -1 : 1
      if (strategy === 'jump' && c.hitAt! - s.now < 390 && !a.vy && !a.y)
        t.ok('a', 'jump', {}, 0, 0)
      t.game.input('a', { seq: ++t.sequence, round: s.round, yaw: 0, x, z: 0 }, s.now)
      t.step()
    }
    const locked = dive(t)!
    const left = locked.hitAt! - locked.lockedAt!
    assert(left > 400 && left <= 460)
    assert(locked.mark && initial.aim)
    if (strategy !== 'jump') assert(dist(locked.mark, initial.aim) > 4.8)
    if (strategy === 'straight') {
      assert(dist(a, locked.mark) < 0.63)
      const at = crowPose(locked, locked.hitAt!)
      const before = crowPose(locked, locked.hitAt! - 70)
      const after = crowPose(locked, locked.hitAt! + 65)
      assert(before.x < at.x && at.x < after.x, 'fly through the contact')
      assert(Math.sin(at.yaw) > 0.97, 'face the runner')
    }
    if (strategy === 'turn' || strategy === 'shoes') assert(dist(a, locked.mark) > crowRadius)
    assert.equal(a.hp, strategy === 'straight' ? 85 : 100, strategy)
  }
})

test('a committed dive can be intercepted overhead or evaded at contact', () => {
  for (const [key, age, cue] of [
    ['guard', 120, 'parry'],
    ['guard', 350, 'block'],
    ['dodge', 95, 'crowMiss'],
  ] as const) {
    const t = ridge()
    const { a, s } = t
    a.hand = { kind: 'axe', id: ++s.serial }
    waitFor(t, () => !!dive(t)?.mark)
    const crow = dive(t)!
    assert.equal(crow.targetId, a.id)
    t.send('a', key, {}, Math.PI, crow.hitAt! - s.now - age)
    t.game.step(crow.hitAt! + 14)
    assert.equal(a.hp, 100)
    assert.deepEqual(
      s.flashes.filter((f) => f.crowId === crow.id && f.victimId === a.id).map((f) => f.kind),
      [cue],
    )
    assert.equal(s.blood.length, 0)
  }
})

test('one beak cannot wound two elves or hit a protected, down or disconnected elf', () => {
  const t = ridge(),
    { s, a, b } = t
  t.by('b', a, 0.78, 0)
  waitFor(t, () => !!dive(t)?.mark)
  const at = dive(t)!.hitAt!
  t.game.step(at)
  t.game.step(at)
  assert.equal(a.hp + b.hp, 185)
  assert.equal(s.flashes.filter((f) => f.kind === 'crowHit').length, 1)
  for (const state of ['protected', 'down', 'disconnected', 'stale'] as const) {
    const q = ridge()
    waitFor(q, () => !!dive(q)?.mark)
    const hit = dive(q)!.hitAt!
    if (state === 'protected') q.a.healAt = q.s.now
    if (state === 'down') q.a.hp = 0
    if (state === 'disconnected') q.game.disconnect('a', q.s.now)
    q.game.step(hit + (state === 'stale' ? 600 : 0))
    assert.equal(q.a.hp, state === 'down' ? 0 : 100)
    assert(!q.s.flashes.some((f) => f.kind === 'crowHit'))
    if (state === 'down' || state === 'disconnected') {
      q.step(5 * tune.hz)
      assert(q.s.crows.every((c) => c.mode === 'perch'))
    }
  }
})

test('the same three birds take turns across six elves even inside overlapping peck radii', () => {
  const t = new Trial(6, 628)
  t.next()
  const { s } = t
  for (const [i, id] of t.ids.entries()) {
    const angle = (i * Math.PI) / 3
    t.by(id, arch, 1.24 * Math.cos(angle), -7 + 1.24 * Math.sin(angle))
  }
  const hits: [string, number][] = []
  for (let i = 0; i < 16 * tune.hz && hits.length < t.ids.length; i++) {
    t.step()
    assert.equal(s.crows.length, 3)
    for (const f of s.flashes)
      if (f.at === s.now && f.kind === 'crowHit') hits.push([f.victimId!, f.crowId!])
  }
  assert.deepEqual(
    hits,
    t.ids.map((id, i) => [id, i % 3]),
  )
  assert(t.ids.every((id) => s.players[id].hp === 85))
})

test('a fatal peck drops the bundle and a collection bell cancels the entire flock', () => {
  const t = ridge(),
    { s, a } = t
  a.hp = 15
  a.hitAt = s.now
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['wood', 'wood'] }
  const item = a.hand
  waitFor(t, () => !a.hp)
  assert.equal(s.dropped[0].item, item)
  assert.deepEqual(
    s.flashes.filter((f) => f.victimId === a.id).map((f) => f.kind),
    ['down', 'crowHit'],
  )

  const q = ridge()
  q.advance(q.s.deadline - q.s.now - 3000)
  waitFor(q, () => !!dive(q)?.mark)
  const at = dive(q)!.hitAt!
  assert(at > q.s.deadline)
  q.game.step(q.s.deadline)
  assert.equal(q.s.phase, 'tally')
  assert.deepEqual(q.s.crows, [])
  q.game.step(at)
  assert.equal(q.a.hp, 100)
  assert(!q.s.flashes.some((f) => f.kind === 'crowHit'))
})
