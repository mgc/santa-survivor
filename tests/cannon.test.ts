import { iceSeeds } from './ice-seeds.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Shift } from '../src/game/shift.ts'
import { pond, routes, valley } from '../src/game/terrain.ts'
import { flags, selectValley } from '../src/game/yard.ts'
import { ice, onIce } from '../src/game/ice.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { bearing, dist, forward, type Vec } from '../src/game/geometry.ts'
import {
  breech,
  cannonSite,
  liftAmount,
  newCannon,
  offset,
  station,
  type Mount,
} from '../src/game/cannon-body.ts'
import { ballAt } from '../src/game/cannon-fire.ts'
import { cannonTarget } from '../src/game/cannon.ts'
import type { Action } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { replica } from './replica.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { createDoc, Projection } from '../src/coop/state.ts'
import * as A from '@automerge/automerge'

selectValley(1)
const range = { x: -6.5, z: 15, yaw: 0 }
const slots = [1, 4, 0, 3, 2, 5]
function scene(size = 2, start?: Mount) {
  const g = new Shift(42, 1)
  start ??= cannonSite
  let seq = 1
  const crew = slots.slice(0, size).map((_, i) => String(i))
  function press(i: number, key: Action['key'] = 'e', ms = 0) {
    return g.press(
      crew[i],
      { round: g.s.round, seq: ++seq, key, yaw: g.s.players[crew[i]].yaw },
      g.s.now + ms,
    )
  }
  for (const id of crew) g.join(id, 100)
  for (let i = 0; i < size; i++) press(i, size === 1 ? 'solo' : 'ready')
  const s = g.s
  s.enemies = []
  s.crows = []
  if (start !== cannonSite) s.cannon = newCannon(start)
  const c = s.cannon!
  const p = crew.map((id) => s.players[id])
  for (let i = 0; i < size; i++) Object.assign(p[i], station(start, slots[i]), { yaw: start.yaw })
  function walk(ticks: number, ...angles: (number | null)[]) {
    for (let j = 0; j < ticks; j++) {
      const t = s.now + 1000 / tune.hz
      for (let i = 0; i < size; i++) {
        const yaw = angles[i % angles.length]
        const v = yaw === null ? { x: 0, z: 0 } : forward(yaw)
        g.input(crew[i], { round: s.round, seq: ++seq, ...v, yaw: yaw ?? 0 }, t)
      }
      g.step(t)
    }
  }
  function lift() {
    for (let i = 0; i < size; i++) press(i)
    assert.deepEqual(
      crew.map((id) => c.grips[id]?.slot),
      slots.slice(0, size),
    )
    assert.notEqual(c.liftedAt, null)
  }
  function shoot(i: number, ms = 0) {
    Object.assign(p[i], breech(c.parked))
    return press(i, 'e', ms)
  }
  return { g, s, c, p, press, walk, lift, shoot }
}

test('a lone elf can budge the base but gets a thud and a hint after one second', () => {
  const { s, c, g, press, walk } = scene(1)
  assert.deepEqual(c.parked, cannonSite)
  press(0)
  walk(18, 0)
  assert.equal(c.liftedAt, null)
  assert.ok(liftAmount(c, s.now) > 0 && liftAmount(c, s.now) < 0.12)
  assert.equal(dist(c.motion, cannonSite), 0)
  g.advance(1250)
  assert.deepEqual(c.grips, {})
  assert.equal(c.landing?.cause, 'light')
  assert.deepEqual(c.landing?.crew, ['0'])
  assert.equal(s.flashes.at(-1)?.kind, 'cannonDrop')
  assert.equal(liftAmount(c, 1450), 0)
})

test('the two lift presses must be within a second, including the latency allowance', () => {
  for (const ms of [998, 1000, 1001, 1500]) {
    const { c, press } = scene()
    press(0)
    press(1, 'e', ms)
    assert.equal(c.liftedAt !== null, ms <= 1000)
    assert.equal(Object.keys(c.grips).length, ms <= 1000 ? 2 : 1)
    assert.ok(c.grips['1'])
  }
})

test('a bearrito allows a slow solo lift until its existing buff expires', () => {
  const { s, c, g, p, press, walk } = scene(1)
  p[0].hand = { kind: 'bearrito', id: ++s.serial }
  press(0)
  assert.ok(p[0].strongUntil > s.now)
  press(0, 'e', 200)
  walk(30, cannonSite.yaw)
  assert.ok(Math.abs(c.motion.vx / Math.sin(cannonSite.yaw) - 0.2) < 0.001)
  g.advance(p[0].strongUntil)
  assert.deepEqual(c.grips, {})
  assert.equal(c.landing?.cause, 'heavy')
})

test('one elf can tug a resting partner along and feels the drag', () => {
  const { c, p, walk, lift } = scene(2, range)
  lift()
  walk(50, 0, null)
  assert.ok(c.motion.vz < -0.26 && c.motion.vz > -0.28)
  assert.ok(c.motion.pulls['0'].z < -0.24 && c.motion.pulls['1'].z > 0)
  assert.ok(c.motion.z < range.z - 0.4 && p[1].z < range.z - 0.18)
  assert.equal(c.motion.tension, 0)
  walk(60, null)
  assert.equal(c.motion.vz, 0)
  assert.ok(c.liftedAt !== null)
})

test('perpendicular forces walk the diagonal, continuously faster as directions converge', () => {
  for (const deg of [90, 73, 65, 60, 45, 12, 0]) {
    const { c, walk, lift } = scene(2, range)
    lift()
    const yaw = (deg * Math.PI) / 180
    walk(60, 0, yaw)
    assert.equal(c.motion.tension, 0)
    assert.ok(Math.abs(c.motion.vx - 0.275 * Math.sin(yaw)) < 0.001)
    assert.ok(Math.abs(c.motion.vz + 0.275 * (1 + Math.cos(yaw))) < 0.001)
    assert.ok(Math.abs(c.motion.yaw - yaw / 2) < 0.05)
  }
})

test('equal opposed pulls cancel, a quick reversal recovers, sustained strain drops', () => {
  const { c, walk, lift } = scene(2, range)
  lift()
  walk(15, 0, Math.PI)
  assert.equal(dist(c.motion, range), 0)
  assert.ok(c.motion.tension > 0.2 && c.motion.tension < 0.85)
  assert.ok(c.motion.pulls['0'].z < -0.27 && c.motion.pulls['1'].z > 0.27)
  walk(16, 0)
  assert.equal(c.motion.tension, 0)
  assert.ok(c.motion.vz < -0.5)
  walk(20, 0, Math.PI)
  assert.ok(c.motion.tension > 0.6 && c.liftedAt !== null)
  walk(10, 0, Math.PI)
  assert.deepEqual(c.grips, {})
  assert.equal(c.landing?.cause, 'split')
  assert.equal(dist(c.parked, c.motion), 0)
})

test('unequal opposed pulls keep moving and strain builds from spring extension', () => {
  const { g, s, c, lift } = scene(2, range)
  lift()
  for (let i = 0; i < 60; i++) {
    const t = s.now + 1000 / tune.hz
    for (const [id, z] of [
      ['0', -1],
      ['1', 0.5],
    ] as const)
      g.input(id, { round: s.round, seq: 100 + i, yaw: 0, x: 0, z }, t)
    g.step(t)
  }
  assert.ok(c.motion.z < range.z - 0.24)
  assert.equal(c.motion.tension, 0)
  assert.equal(c.landing, null)
})

test('lost input expires before an abandoned tug can pull the load down', () => {
  const { g, s, c, lift, walk } = scene(2, range)
  lift()
  walk(1, 0, Math.PI)
  for (let i = 0; i < 80; i++) g.step(s.now + 1000 / tune.hz)
  assert.equal(c.motion.tension, 0)
  assert.equal(c.landing, null)
  assert.equal(Object.keys(c.grips).length, 2)
  assert.equal(dist(range, c.motion), 0)
})

test('an oblique split moves while the ropes stretch and takes longer to drop', () => {
  const { c, walk, lift } = scene(2, range)
  lift()
  walk(30, 0, Math.PI * 0.75)
  assert.ok(dist(range, c.motion) > 0.18)
  assert.ok(c.motion.tension > 0.3 && c.motion.tension < 0.95)
  walk(26, 0, Math.PI * 0.75)
  assert.equal(c.landing?.cause, 'split')
})

test('mixed footwear contributes only the equipped carriers’ share of the snow bonus', () => {
  for (const pairs of [0, 1, 2]) {
    const { s, c, p, lift, walk } = scene(2, range)
    s.owned.push('walk', 'shoes', 'skis')
    if (pairs > 0) p[0].footwear = { kind: 'skis', id: ++s.serial }
    if (pairs > 1) p[1].footwear = { kind: 'shoes', id: ++s.serial }
    lift()
    walk(60, 0)
    const speed = Math.hypot(c.motion.vx, c.motion.vz)
    assert(Math.abs(speed - 0.55 * (1.2 + 0.15 * pairs)) < 0.01)
  }
})

test('each new helper increases the pace and a majority can pull against one elf', () => {
  for (let size = 2; size <= 6; size++) {
    const { c, lift, walk } = scene(size, { ...range, x: -5 })
    lift()
    walk(60, 0)
    const expected = size === 2 ? 0.55 : 0.1 + size * 0.7
    assert.ok(Math.abs(Math.hypot(c.motion.vx, c.motion.vz) - expected) < 0.01)
    if (size !== 6) continue
    const z = c.motion.z
    walk(17, 0, 0, 0, 0, 0, Math.PI)
    assert.ok(c.motion.z < z - 1.5 && c.motion.tension > 0.3)
    walk(12, 0, 0, 0, 0, 0, Math.PI)
    assert.equal(c.landing?.cause, 'split')
    assert.equal(c.landing?.crew.length, 6)
  }
})

test('even nearly opposite pulls creep in the direction of the resultant force', () => {
  const { c, lift, walk } = scene(2, range)
  lift()
  walk(15, 0, Math.PI - 0.0008)
  assert.ok(c.motion.x > range.x && c.motion.vx > 0 && c.motion.vx < 0.001)
  assert.ok(c.motion.tension > 0)
})

test('a full crew can back out after pinning a front handle against a trail lamp', () => {
  const [x, z] = flags[4]
  const start = { x: x - 0.05, z: z - 1.79, yaw: 2.454 }
  const { c, lift, walk } = scene(6, start)
  lift()
  walk(20, 1.7)
  assert.ok(c.motion.blocked)
  walk(40, -0.75)
  assert.ok(!c.motion.blocked && dist(start, c.motion) > 3)
  assert.equal(Object.keys(c.grips).length, 6)
})

test('a carrier can detach or disconnect, and cannot keep carrying while down', () => {
  const { c, g, s, p, press, lift } = scene(4)
  lift()
  press(3)
  assert.equal(Object.keys(c.grips).length, 3)
  g.disconnect('2', s.now)
  assert.equal(Object.keys(c.grips).length, 2)
  p[1].hp = 0
  g.step(s.now + 34)
  assert.deepEqual(c.grips, {})
  assert.equal(c.liftedAt, null)
})

test('the bell parks the load off the trail and clears grips for the next day', () => {
  const { c, g, s, walk, lift } = scene()
  lift()
  walk(30, cannonSite.yaw)
  const { x, z, yaw } = c.motion
  g.advance(s.deadline)
  assert.deepEqual(c.parked, { x, z, yaw })
  assert.deepEqual(c.grips, {})
  assert.equal(c.shot, null)
})

for (const [n, upgrades, seconds] of [
  [2, [], 161],
  [2, ['walk'], 134],
  [2, ['shoes'], 124],
  [2, ['walk', 'shoes'], 108],
  [6, [], 21],
  [6, ['walk', 'shoes'], 17],
] as const)
  test(
    n +
      ' elves reach camp in about ' +
      seconds +
      's with ' +
      (upgrades.join(' + ') || 'no upgrades'),
    () => {
      const { s, c, walk, lift } = scene(n)
      s.owned.push(...upgrades)
      if (s.owned.includes('shoes'))
        for (const elf of Object.values(s.players)) elf.footwear = { kind: 'shoes', id: ++s.serial }
      const start = s.now
      lift()
      // The cannon faces the turnout between the meadow and the fen.
      // Follow that trail back to the west gate and into the square.
      const road = valley.links.find((l) => l.from === 'meadow' && l.to === 'fen')!
      const path: Vec[] = [
        ...road.path.slice(26),
        ...routes.west.toReversed(),
        { x: -14, z: 1.5 },
        { x: -4, z: 1 },
        { x: 6, z: 1.1 },
      ]
      for (const to of path) {
        let ticks = 0
        while (dist(c.motion, to) > 0.4 && ++ticks < 900 && c.liftedAt !== null)
          walk(1, bearing(c.motion, to))
        assert.ok(
          ticks < 900 && c.liftedAt !== null,
          JSON.stringify({ to, m: c.motion, drop: c.landing }),
        )
      }
      assert.ok(Math.abs((s.now - start) / 1000 - seconds) < 4)
    },
  )

// Only the left handles pass over the eastern puddle. The base stays dry.
const rim = { x: 15, z: 2.5, yaw: -Math.PI / 2 }
for (const n of [2, 6])
  test(n + ' elves fall together once, recover, and can finish the crossing', () => {
    const { c, s, p, walk, lift } = scene(n, rim)
    lift()
    walk(120, null)
    assert.ok(p.every((elf) => !elf.iceSteps && !elf.slip))
    walk(n === 2 ? 70 : 18, rim.yaw)
    assert.ok(p[0].iceSteps > 1 && p[0].iceSteps < ice.steps)
    assert.equal(p[1].iceSteps, 0)
    assert.ok(c.liftedAt !== null)
    for (let i = 0; i < 60 && c.liftedAt !== null; i++) walk(1, rim.yaw)
    assert.equal(c.landing?.cause, 'ice')
    assert.ok(!onIce(c.parked.x, c.parked.z))
    assert.ok(dist(c.parked, rim) > 1.6 && dist(c.parked, rim) < 2.8)
    assert.deepEqual(c.grips, {})
    assert.ok(p.every((elf) => elf.slip?.at === s.now && !elf.iceSteps))
    assert.equal(s.flashes.filter((f) => f.kind === 'cannonDrop').length, 1)
    const drop = c.revision
    walk(20, null)
    assert.ok(p.every((elf) => elf.slip && !elf.slip.riseAt))
    walk(10, rim.yaw)
    walk(1, null)
    assert.ok(p.every((elf) => !elf.slip && elf.hp))
    lift()
    for (let i = 0; i < 200 && c.slipped; i++) walk(1, rim.yaw)
    assert.ok(!c.slipped && c.liftedAt !== null && c.revision === drop + 1)
    assert.ok(c.motion.x < 11)
    for (let i = 0; i < 160 && c.liftedAt !== null; i++) walk(1, -rim.yaw)
    assert.equal(c.landing?.cause, 'ice')
    assert.equal(c.revision, drop + 2)
  })

const fen = { x: pond.x, z: pond.z, yaw: 0 }
test('a crew on thin ice opens just one hole and can recover the load', () => {
  const { c, s, p, walk, lift, press } = scene(6, fen)
  lift()
  walk(1, null)
  for (const pull of Object.values(c.motion.pulls)) pull.iceSeed = iceSeeds.third
  walk(30, 0)
  assert.equal(c.landing?.cause, 'ice')
  assert.equal(p.filter((q) => q.slip?.water).length, 1)
  walk(15, null)
  assert.ok(s.iceHoles.fen?.victim)
  assert.equal(p.filter((q) => !q.hp).length, 1)
  const rest = p.filter((q) => q.hp)
  walk(12, 0)
  for (const q of rest) press(q.i)
  assert.ok(c.liftedAt !== null)
  walk(35, Math.PI / 2)
  assert.ok(dist(c.motion, c.parked) > 1)
})

test('snowshoes grip solid ice, and either pair helps carriers on thin ice', () => {
  for (const [start, kind] of [[rim, 'shoes'], [fen, 'shoes'], [fen, 'skis']] as const) {
    const { s, c, p, walk, lift } = scene(2, start)
    s.owned.push('walk')
    for (const elf of p) elf.footwear = { kind, id: ++s.serial }
    lift()
    walk(1, null)
    for (const pull of Object.values(c.motion.pulls)) pull.iceSeed = iceSeeds.careful
    walk(155, start.yaw)
    assert.ok(c.liftedAt !== null && dist(c.motion, start) > 3.25)
    assert.equal(c.landing, null)
    assert.deepEqual(s.iceHoles, {})
    assert.ok(p.every((q) => !q.slip && q.hp))
    if (start === fen) {
      assert.ok(Math.abs(c.motion.vz + 0.66) < 0.001)
      assert.ok(p.some((q) => q.iceSteps > ice.steps && q.iceSteps < 6))
      walk(45, start.yaw)
      assert.equal(s.cannon?.landing?.cause, 'ice')
      assert.ok(s.iceHoles.fen?.victim)
    } else assert.ok(p.every((q) => !q.iceSteps))
  }
})

test('E on any side loop grabs, only E behind a grounded cannon fires', () => {
  const { s, c, p, press, lift, shoot } = scene(2, range)
  for (let slot = 0; slot < 6; slot++) {
    Object.assign(p[0], station(range, slot))
    assert.deepEqual(cannonTarget(s, p[0]), { slot, fire: false })
  }
  Object.assign(p[0], station(range, 1))
  lift()
  press(1, 'click')
  assert.equal(c.shot, null)
  press(0, 'x')
  p[1].hand = { kind: 'bearrito', id: ++s.serial }
  shoot(1)
  assert.equal(c.shot, null)
  Object.assign(p[0], breech(range), { yaw: 2.2 })
  assert.equal(cannonTarget(s, p[0])?.fire, true)
  press(0, 'push')
  press(0, 'click')
  assert.equal(c.shot, null)
  assert.equal(c.motion.yaw, range.yaw)
  press(0)
  assert.ok(c.shot)
})

test('carrying turns the barrel and looking away after set-down leaves the shot on course', () => {
  const { c, p, lift, walk, press, shoot } = scene(2, range)
  lift()
  walk(40, 0.65)
  walk(48, null)
  assert.ok(Math.abs(c.motion.yaw - 0.65) < 0.005)
  press(0, 'x')
  p[0].yaw = -1.7
  shoot(0)
  assert.equal(c.shot!.yaw, c.parked.yaw)
  assert.equal(c.motion.yaw, c.parked.yaw)
})

for (const [difficulty, share] of [
  ['easy', 0.2],
  ['medium', 0.12],
  ['hard', 0.04],
] as const)
  test(
    difficulty +
      ' · one swept, arcing round hits a group, spares elves, interrupts and knocks back Santa',
    () => {
      const { c, s, g, p, shoot } = scene(2, range)
      s.difficulty = difficulty
      const santa = spawnEnemy(s, 'santa', { x: -6.5, z: 0 })
      const bear = spawnEnemy(s, 'bear', { x: -3.4, z: 2 })
      const wolf = spawnEnemy(s, 'wolf', { x: -10.2, z: 1 })
      const minion = spawnEnemy(s, 'minion', { x: -5, z: 4 })
      const safe = spawnEnemy(s, 'bear', { x: 3, z: 3 })
      santa.attackAt = s.now + 1000
      Object.assign(p[1], { x: -5, z: 2 })
      const hp = p[1].hp
      shoot(0)
      const shot = c.shot!
      assert.equal(shot.owner, '0')
      assert.equal(c.readyAt, shot.at + 60_000)
      assert.ok(ballAt(shot, 100).y > shot.from.y)
      assert.ok(ballAt(shot, 500).y < shot.from.y)
      g.advance(s.now + 500)
      assert.ok(shot.impact)
      assert.ok(shot.impact.at - shot.at < 250)
      assert.equal(santa.hp, santa.maxHp - Math.ceil(santa.maxHp * share))
      assert.equal(santa.attackAt, 0)
      assert.ok(santa.shove!.vz < 0)
      assert.equal(bear.hp + wolf.hp + minion.hp, 0)
      assert.equal(safe.hp, safe.maxHp)
      assert.equal(p[1].hp, hp)
      assert.equal(s.flashes.filter((f) => f.kind === 'cannonHit').length, 1)
      g.advance(s.now + 50)
      assert.equal(santa.hp, santa.maxHp - Math.ceil(santa.maxHp * share))
    },
  )

test('a cannonball already in flight can clear the square after the bell', () => {
  const { c, s, g, shoot } = scene(2, range)
  s.now = s.deadline - 30
  s.dusk = true
  const bear = spawnEnemy(s, 'bear', { x: -6.5, z: 0 })
  shoot(0)
  const shot = c.shot!
  g.advance(s.deadline)
  assert.equal(s.phase, 'clearing')
  assert.equal(c.shot, shot)
  assert.ok(!shot.impact)
  g.advance(s.now + 500)
  assert.ok(shot.impact)
  assert.equal(bear.hp, 0)
  assert.equal(s.phase, 'tally')
  assert.equal(s.score, 1)
})

test('a low diving crow is caught mid-flight and a bird outside the blast survives', () => {
  const { c, s, g, shoot } = scene(2, range)
  s.crows = [
    {
      id: 0,
      mode: 'dive',
      epoch: 0,
      start: 0,
      end: s.now + 1200,
      aim: offset(range, 0, 15),
      hitAt: s.now + 232,
    },
    { id: 1, mode: 'perch', epoch: 0, start: 0, end: 0 },
  ]
  shoot(0)
  g.advance(s.now + 500)
  assert.ok(c.shot?.impact)
  assert.deepEqual(
    s.crows.map((c) => c.id),
    [1],
  )
  assert.ok(s.corpses.some((b) => b.kind === 'crow' && b.id === 0 && b.by === '0'))
})

test('the coordinator rechecks the location and freshness of a queued fire request', () => {
  const { s, g, p, c } = scene(2, range)
  const order = { id: 1, round: s.round, at: s.now, action: 'fire' as const }
  c.requests['1'] = order
  g.advance(s.now + 50)
  assert.equal(c.shot, null)
  Object.assign(p[1], breech(range))
  c.requests['1'] = { ...order, id: 2 }
  g.advance(s.now + 2000)
  assert.equal(c.shot, null)
  assert.deepEqual(c.requests, {})
})

test('a second shot cannot slip through during reload, including across a carry', () => {
  const { c, s, g, p, press, lift, walk, shoot } = scene()
  shoot(0)
  const first = c.shot!
  assert.match(shoot(1)!, /60s/)
  assert.equal(c.shot, first)
  p.forEach((elf, i) => Object.assign(elf, station(c.motion, slots[i])))
  lift()
  walk(30, cannonSite.yaw)
  press(0, 'x')
  g.advance(first.at + 59_999)
  assert.match(shoot(1)!, /1s/)
  assert.equal(c.shot, first)
  shoot(1, 1)
  assert.equal(c.shot?.owner, '1')
  assert.equal(c.shot?.at, s.now)
  assert.equal(c.readyAt, first.at + 120_000)
})

test('the projectile hits solid cover before a creature beyond the Christmas tree', () => {
  const at = { x: 18, z: 6, yaw: 0 }
  const { s, g, c, shoot } = scene(2, at)
  const bear = spawnEnemy(s, 'bear', offset(at, 0, 16))
  shoot(0)
  g.advance(s.now + 1000)
  const hit = c.shot!.impact!
  assert.ok(hit.z > -2 && hit.z < 2)
  assert.equal(bear.hp, bear.maxHp)
})

test('the ice drop reaches every seat even without motion and never replays on sync or join', () => {
  const { g, s, c, lift, walk } = scene(2, rim)
  const remote = replica(g)
  lift()
  remote.sync()
  const before = remote.commits
  for (let i = 0; i < 90; i++) {
    walk(1, rim.yaw)
    remote.sync()
  }
  assert.equal(remote.commits, before)
  while (c.liftedAt !== null && s.now < 5000) walk(1, rim.yaw)
  assert.equal(c.landing?.cause, 'ice')
  const copy = remote.sync()
  assert.equal(remote.commits, before + 1)
  for (const p of Object.values(copy.players)) {
    assert.deepEqual(p.slip, { at: s.now })
    assert.equal(dist(p, s.players[p.id]), 0)
    p.slip = null
  }
  s.stock.wood++
  for (const world of [remote.sync(), remote.join()]) {
    assert.deepEqual(world.cannon?.parked, c.parked)
    assert.ok(world.cannon?.slipped)
    assert.ok(Object.values(world.players).every((p) => !p.slip))
  }
})

test('motion creates no history, parked transform and cooldown survive a cold read', () => {
  const { g, c, walk, press, lift, shoot } = scene()
  const remote = replica(g)
  lift()
  remote.sync()
  const before = remote.commits
  for (let i = 0; i < 55; i++) {
    walk(1, cannonSite.yaw)
    remote.sync()
  }
  assert.equal(remote.commits, before)
  press(1, 'x')
  shoot(0)
  remote.sync()
  assert.ok(c.shot)
  const saved = remote.join().cannon!
  assert.deepEqual(saved.parked, c.parked)
  assert.equal(dist(saved.motion, c.motion), 0)
  assert.equal(saved.readyAt, c.readyAt)
  assert.deepEqual(saved.shot, c.shot)
})

test('early carry motion is hydrated, survives unrelated edits, and is ignored after landing', () => {
  const { g, s, c, walk, lift, press } = scene()
  const remote = new Shift(undefined, 1)
  remote.coordinator = false
  const rx = new MotionStream(),
    tx = new MotionStream(),
    writer = new Projection(),
    reader = new Projection()
  let doc = A.from(createDoc(g, '0'))
  writer.remember(g)
  reader.read(remote, doc, s.now, true)
  const sync = () => {
    const ops = writer.changes(g)
    doc = A.change(doc, (d) => ops.forEach((edit) => edit(d)))
    reader.read(remote, doc, s.now)
    rx.hydrate(remote.s)
  }
  const before = beforeStep(s)
  lift()
  walk(25, cannonSite.yaw)
  const moving = structuredClone(tx.frame(g, '0', before)!)
  rx.receive(remote, moving, '0')
  assert.equal(dist(remote.s.cannon!.motion, cannonSite), 0)
  sync()
  assert.equal(dist(remote.s.cannon!.motion, c.motion), 0)
  s.stock.wood++
  sync()
  assert.equal(dist(remote.s.cannon!.motion, c.motion), 0)
  walk(25, cannonSite.yaw)
  press(0, 'x')
  sync()
  rx.receive(remote, { ...moving, tick: moving.tick + 1 }, '0')
  assert.equal(dist(remote.s.cannon!.motion, c.parked), 0)
})
