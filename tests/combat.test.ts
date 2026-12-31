import { melee, swings } from '../src/game/duel.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { exposed } from '../src/client/aim.ts'
import { Trial } from './simulation.ts'
import { fight } from './scripted-fight.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { hitSize } from '../src/client/santa-hits.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import { strike, weaponStats, bodyRadius, clearShot } from '../src/game/damage.ts'
import { bearing, dist } from '../src/game/geometry.ts'
import { clear } from '../src/game/movement.ts'
import { target, placement } from '../src/game/interaction.ts'
import { hasBench } from '../src/game/designs.ts'
import { tune } from '../src/game/rules.ts'
import { bench, bridge, mill, patches, tree } from '../src/game/yard.ts'
import { weapons } from '../src/game/items.ts'
import type { Phase } from '../src/game/world.ts'

test('on Easy the siege scales with each elf and a full draw equals one blast', () => {
  for (const [i, blasts] of [78, 92, 106, 120, 134].entries()) {
    for (const kind of ['shotgun', 'bow'] as const) {
      const t = new Trial(i + 2)
      t.siege()
      const { a, s } = t
      const boss = s.enemies.find((e) => e.kind === 'santa')!
      assert.equal(s.retreat, Math.ceil(boss.maxHp * 0.16))
      Object.assign(boss, { x: 0, z: 4 })
      t.by('a', boss, 0, 6)
      a.hand = { kind, id: ++s.serial }
      const shots = blasts
      for (let hit = 1; hit <= shots; hit++) {
        assert.equal(s.phase, 'siege')
        const before = boss.hp
        if (kind === 'bow') t.shoot(0)
        else t.ok('a', 'click', {}, 0, weaponStats[kind].cooldown)
        const hits = s.flashes.filter((f) => f.enemyKind === 'santa' && f.kind !== 'arrowHit')
        assert.deepEqual(
          hits.map((f) => f.damage),
          [before - boss.hp],
        )
      }
      assert.equal(boss.hp, s.retreat)
      assert.equal(s.phase, 'freedom')
    }
  }
})

test('Santa numbers use actual damage, including boosted fractions, defenses and the retreat cap', () => {
  const t = new Trial()
  const { s, a } = t
  const boss = spawnEnemy(s, 'santa', { x: 0, z: 5 })
  s.retreat = boss.hp - 42
  const before = beforeStep(s)
  strike(s, boss, 37.5, a, 0, false, { kind: 'chop', weapon: 'axe' })
  strike(s, boss, 20, a, 0, true)
  strike(s, boss, 20, a, 0, true)
  assert.equal(boss.hp, s.retreat + 1)
  strike(s, boss, 20, a, 0, false, { kind: 'glance' })
  assert.equal(boss.hp, s.retreat)
  const motion = new MotionStream().frame(t.game, 'a', before)!
  const guest = new Trial()
  const incoming = new MotionStream()
  incoming.receive(guest.game, motion, 'b')
  incoming.receive(guest.game, motion, 'b')
  for (const view of [s, guest.s]) {
    const values = view.flashes.filter((f) => f.enemyKind === 'santa' && f.damage)
    assert.deepEqual(
      values.map((f) => f.damage),
      [37.5, 3.5, 1],
    )
  }
  const sizes = [1, 2, 12, 25, 37.5, 54, 81, 170, 1000].map(hitSize)
  assert(sizes.every((size, i) => i === 0 || sizes[i - 1] < size))
})

test('Santa scales on either calendar using the last dawn roster', () => {
  for (const days of [5, 12] as const)
    for (const difficulty of ['easy', 'medium', 'hard'] as const)
      for (const crew of [2, 3, 4, 6, 10]) {
        const t = new Trial(crew, 31, difficulty, days)
        while (t.s.day < days) t.next()
        if (crew < 10) t.game.join('late', t.s.now)
        t.next()
        const boss = t.s.enemies.find((e) => e.kind === 'santa')!
        const [pair, extra] = { easy: [5000, 900], medium: [7600, 1250], hard: [24000, 12000] }[
          difficulty
        ]
        assert.equal(boss.hp, pair + (crew - 2) * extra)
        assert.equal(t.s.retreat, Math.ceil(boss.hp * 0.16))
      }
})

test('Santa keeps the solo health budget if more elves join after dawn', () => {
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    const { s } = new Trial(4, 31, difficulty)
    s.dayCrew = 1
    assert.equal(
      spawnEnemy(s, 'santa', { x: 0, z: 4 }).maxHp,
      { easy: 1000, medium: 1200, hard: 12000 }[difficulty],
    )
  }
})

test('all weapons have cooldown, reach and friendly fire. Thrown weapons are single-use', () => {
  for (const k of weapons) {
    const t = new Trial(),
      { s, a, b } = t
    const cfg = weaponStats[k]
    t.by('a', { x: 0, z: 7 }, 0, 0)
    t.by('b', a, 0, -(k === 'grenade' ? 8 : 1.35))
    a.hand = { kind: k, id: ++s.serial }
    a.yaw = 0
    const before = structuredClone(s)
    assert.deepEqual([...exposed(s, a, k)], [b.id])
    assert.deepEqual(s, before)
    if (k === 'bow') t.shoot(0, 0, 30)
    else t.ok('a', 'click', {}, 0)
    if (k === 'grenade') {
      assert.equal(a.hand, null)
      assert.equal(b.hp, 100)
      t.game.advance(s.grenades[0].explodeAt - 1)
      assert.equal(b.hp, 100)
      t.advance(1)
      assert.equal(b.hp, 38)
      assert.equal(b.knock, null)
    } else if (k === 'snowball') {
      assert.equal(a.hand, null)
      assert.equal(b.hp, 100)
      t.game.advance(s.snowballs[0].landAt)
      assert.equal(b.hp, 99)
    }
    assert(b.hp < 100, k + ' friendly fire')
    const thrown = k === 'grenade' || k === 'snowball'
    assert.equal(a.hand === null, thrown)
    const hp = b.hp
    if (k === 'bow') {
      t.ok('a', 'draw', {}, 0, 0)
      t.ok('a', 'loose', {}, 0, cfg.cooldown - 31)
      assert.equal(Object.keys(s.arrows).length, 0)
    } else t.ok('a', 'click', {}, 0, cfg.cooldown - 1)
    assert.equal(b.hp, hp, k + ' cooldown')
    if (thrown) continue
    t.by('b', tree)
    const e = spawnEnemy(s, 'bear', { x: a.x, z: a.z - 1.5 })
    if (k === 'bow') t.shoot(0)
    else t.ok('a', 'click', {}, 0, cfg.cooldown)
    if (melee(k)) {
      assert.equal(e.hp, e.maxHp)
      t.advance(swings[k].contact)
      assert.equal(e.hp, e.maxHp - swings[k].damage)
      assert.equal(dist(e, a), 1.5, 'a bear holds its ground')
    } else assert.equal(e.hp, e.maxHp - cfg.damage)
  }
})

test('clicking an axe or pickaxe strikes just the nearest exposed foe without costing a harvest', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { a, b, s } = t
    const cfg = weaponStats[tool]
    if (!s.owned.includes(tool)) s.owned.push(tool)
    const item = { id: ++s.serial, kind: tool }
    a.hand = item
    t.by('a', { x: 0, z: 7 }, 0, 0)
    t.by('b', a, 0, -0.85)
    const wolf = spawnEnemy(s, 'wolf', { x: a.x, z: a.z - 1.7 }, 0)
    const minion = spawnEnemy(s, 'minion', { x: a.x + 1.63, z: a.z - 1.47 })
    t.step()
    assert(wolf.attackAt > s.now)
    t.ok('a', 'click', {}, Math.PI, 0)
    assert.equal(wolf.hp, wolf.maxHp, 'behind the elf')
    t.ok('a', 'click', {}, 0, cfg.cooldown - 1)
    assert.equal(wolf.hp, wolf.maxHp, 'one millisecond too early')
    t.ok('a', 'click', {}, 0, 1)
    assert.equal(a.fireAt, s.now)
    assert.equal(wolf.hp, wolf.maxHp)
    t.advance(swings[tool].contact)
    assert.equal(wolf.hp, wolf.maxHp - swings[tool].damage)
    assert(wolf.attackAt && !wolf.stunUntil)
    t.advance(swings[tool].lock)
    assert.equal(minion.hp, minion.maxHp)
    assert.equal(b.hp, 100)
    assert.equal(a.hand, item)
    const site = patches.find((p) => p.tool === tool)!
    t.by('a', site)
    t.ok('a', 'click', { choice: site.id }, a.yaw, 0)
    assert.equal(t.a.hand, item)
    assert.equal(s.dropped.at(-1)?.source, site.id)
    t.ok('a', 'e', {}, a.yaw, tune.flight)
    assert.equal(t.a.hand?.kind, 'bundle')
    assert(a.pack.includes(item))
  }
})

test('a click with a live job ID can defend the mill or help the job, never both', () => {
  const t = new Trial()
  const { a, s } = t
  t.by('a', mill)
  s.owned.push('saw')
  s.stock.wood = 2
  t.ok('a', 'queue', { choice: 'car' })
  const job = s.mill.running!
  const { id, finish } = job
  const wolf = spawnEnemy(s, 'wolf', { x: a.x, z: a.z + 1.6 })
  a.hand = { kind: 'axe', id: ++s.serial }
  a.pack[0] = { kind: 'saw', id: ++s.serial }
  t.ok('a', 'click', { id }, Math.PI)
  assert.equal(job.finish, finish)
  t.advance(swings.axe.lock)
  assert.equal(wolf.hp, wolf.maxHp - swings.axe.damage)
  const fired = a.fireAt
  t.ok('a', 'equip', { qty: 1 })
  t.ok('a', 'click', { id }, 0)
  assert.equal(a.fireAt, fired)
  assert.equal(job.finish, finish - tune.clickGain)
})

test('a barrel downs the whole crew in range once and drops the visible load', () => {
  const t = new Trial(),
    { s, b } = t
  const barrel = s.barrels[0]
  t.by('a', barrel)
  t.by('b', barrel, 1.2, 0)
  b.hand = { kind: 'scissors', id: 52 }
  b.hp = 30
  t.ok('a', 'f')
  t.advance(tune.windup)
  assert.equal(barrel.explodeAt, s.now + tune.barrelFuse)
  assert.equal(b.hp, 30)
  t.advance(tune.barrelFuse)
  assert(!s.barrels.includes(barrel))
  assert.equal(s.flashes.filter((f) => f.kind === 'blast').length, 1)
  assert.deepEqual(
    s.flashes.filter((f) => f.kind === 'down').map((f) => f.victimId),
    [t.a.id, b.id],
  )
  assert.equal(b.hp, 0)
  assert.equal(b.hand, null)
  assert.equal(s.dropped[0].item.kind, 'scissors')
  assert.equal(t.a.hp, 0)
  assert.equal(s.phase, 'defeat')
})

test('a full defense or sled footprint must clear the deck before placement can consume a kit', () => {
  for (const kind of ['barricade', 'trap', 'turret', 'fountain', 'sled'] as const) {
    const t = new Trial(),
      { a, s } = t
    t.by('a', { x: 2, z: -0.74 }, 0, 0)
    const kit = { kind, id: ++s.serial }
    a.hand = kit
    assert.match(placement(a, s)?.blocked ?? '', /workshop/)
    assert.match(t.send('a', 'e', {}, 0)!, /workshop/)
    assert.equal(a.hand, kit)
    assert.equal(s.defenses.length + s.sleds.length, 0)
    t.by('a', { x: 2, z: 1 }, 0, 0)
    assert.equal(placement(a, s)?.blocked, undefined)
    t.ok('a', 'e', {}, 0)
    assert.equal(a.hand, null)
    assert.equal((s.defenses[0] ?? s.sleds[0]).id, kit.id)
  }
})

test('a bridge crest occludes a bow and turret until the shooter gains elevation', () => {
  const t = new Trial(),
    { a, s } = t
  t.by('a', bridge, 5.6, 0)
  const wolf = spawnEnemy(s, 'wolf', { x: bridge.x - 5.6, z: bridge.z }, 10_000)
  const yaw = bearing(a, wolf)
  a.hand = { kind: 'bow', id: ++s.serial }
  s.defenses.push({
    x: a.x,
    z: a.z,
    yaw,
    kind: 'turret',
    id: ++s.serial,
    hp: 85,
    hitAt: 0,
    fireAt: 0,
  })
  assert(clear(a, wolf, undefined, s))
  assert(!clearShot(a, wolf, s))
  t.shoot(yaw)
  t.step()
  assert.equal(wolf.hp, wolf.maxHp)
  assert.equal(s.defenses[0].fireAt, 0)
  t.by('a', bridge, 0, 0)
  s.defenses[0].x = a.x
  assert(clearShot(a, wolf, s))
  t.shoot(yaw, -0.25)
  t.step()
  assert.equal(wolf.hp, wolf.maxHp - weaponStats.bow.damage - tune.turretDamage)
})

test('a crawling elf stays where they fell, can move, and a revive overrides a ready toy', () => {
  const t = new Trial(),
    { s, a, b } = t
  t.by('a', mill)
  t.by('b', mill, 0.83)
  b.hp = 0
  s.mill.output.push({ id: 62, kind: 'car' })
  const x = b.x
  t.game.input('b', { round: s.round, seq: ++t.sequence, yaw: 0, x: 1, z: 0 }, s.now)
  t.step(10)
  assert(b.x > x && b.x < x + 0.5)
  t.ok('b', 'e')
  assert.equal(b.hand, null)
  a.yaw = -Math.PI / 2
  assert.equal(target(a, s)?.kind, 'revive')
  const here = { x: b.x, z: b.z }
  t.holdE('a')
  assert.equal(b.hp, 50)
  assert.deepEqual({ x: b.x, z: b.z }, here)
  assert.equal(s.mill.output.length, 1)
  assert.equal(a.hand, null)
  t.ok('a', 'e', {}, 0)
  assert.equal(t.a.hand?.kind, 'car')
})

test('the starter Workbench builds defenses, paid twice for two kits, X leaves loose gear inert, valid placement survives dawn', () => {
  const t = new Trial(),
    { s, a } = t
  s.made = 4
  t.next('barricade', 'trap')
  assert(hasBench(s))
  s.stock.stick = 4
  s.stock.stone = 2
  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'trap', qty: 2 })
  assert.equal(s.stock.stick + s.stock.stone, 0)
  assert.equal(s.shelf.length, 0)
  assert.equal(s.dropped.length, 1)
  assert.equal(s.dropped[0].item.kind, 'trap')
  assert.deepEqual(s.dropped[0].from, bench)
  const loose = s.dropped[0]
  assert.equal(a.hand?.kind, 'trap')
  assert.equal(s.made, 0)
  assert.equal(s.defenses.length, 0)
  t.by('a', { x: 0, z: 8 }, 0, 0)
  assert(!placement(a, s)?.blocked)
  t.ok('a', 'x')
  assert.equal(s.defenses.length, 0)
  assert.equal(s.dropped[1].item.kind, 'trap')
  t.advance(tune.flight)
  t.ok('a', 'e')
  t.by('b', a, 1, 0)
  t.ok('b', 'f', {}, -Math.PI / 2)
  t.advance(tune.windup)
  assert.equal(a.hand, null)
  t.advance(tune.flight)
  t.ok('a', 'e', {}, bearing(a, s.dropped[1]))
  assert.deepEqual(s.dropped, [loose])
  const trap = t.a.hand!
  t.by('a', tree, 0, 2.4)
  assert(placement(a, s)?.blocked)
  assert.match(t.send('a', 'e', {}, 0, 150)!, /Blocked|clear/)
  assert.equal(s.defenses.length, 0)
  assert.equal(t.a.hand, trap)
  t.by('a', { x: 0, z: 10 }, 0, 0)
  t.ok('a', 'e', {}, 0)
  assert.equal(s.defenses[0].id, trap.id)
  t.next()
  assert.equal(s.day, 3)
  assert.equal(s.defenses[0].id, trap.id)
})

test('a barricade blocks attacks and buys enough time to revive before it breaks', () => {
  const t = new Trial(),
    { a, b, s } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  a.hand = { kind: 'barricade', id: ++s.serial }
  t.ok('a', 'e', {}, 0)
  const wall = s.defenses[0]
  assert(wall)
  t.by('b', a, 0.65, 0)
  b.hp = 0
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: wall.z - 1.25 }, 0)
  assert(!clear(wolf, a, undefined, s))
  t.step()
  assert(wolf.attackAt > s.now)
  t.holdE('a')
  assert.equal(b.hp, 50)
  t.step(35)
  assert(wall.hp < 180 && wall.hp > 0)
  assert.equal(a.hp, 100)
  assert.equal(b.hp, 50)
  assert(wolf.z < wall.z)
})

test('unplaced defenses stay inert; a trap stuns and a turret fires only in its visible field', () => {
  const t = new Trial(),
    { s, a } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  a.hand = { kind: 'turret', id: ++s.serial }
  const forward = spawnEnemy(s, 'bear', { x: 0, z: -3 }, 10_000)
  const back = spawnEnemy(s, 'bear', { x: 0, z: 10 }, 10_000)
  t.step(5)
  assert.equal(forward.hp, forward.maxHp)
  t.ok('a', 'e', {}, 0)
  t.step()
  assert.equal(s.defenses[0].yaw, 0)
  assert.equal(forward.hp, forward.maxHp - tune.turretDamage)
  assert.equal(back.hp, back.maxHp)
  t.by('a', { x: 10, z: 6 }, 0, 0)
  a.hand = { kind: 'trap', id: ++s.serial }
  t.ok('a', 'e', {}, 0)
  const trap = s.defenses[1]
  const bear = spawnEnemy(s, 'bear', trap, 0)
  t.step()
  assert(bear.stunUntil > s.now)
  const hp = bear.hp
  t.step(10)
  assert.equal(bear.hp, hp)
  t.advance(12_000)
  t.step()
  assert.equal(bear.hp, hp - 40)
})

test('a turret drops a fresh guard on its third shot, 900 ms between hits', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  a.hand = { kind: 'turret', id: ++s.serial }
  t.ok('a', 'e', {}, 0)
  const guard = spawnEnemy(s, 'minion', { x: 0, z: -3 }, 10_000)
  const turret = s.defenses[0]
  t.step()
  const first = turret.fireAt
  assert.equal(guard.hp, 28)
  t.game.step(first + 899)
  assert.equal(guard.hp, 28)
  t.game.step(first + 900)
  assert.equal(guard.hp, 8)
  t.game.step(first + 1799)
  assert.equal(guard.hp, 8)
  t.game.step(first + 1800)
  assert.equal(guard.hp, 0)
  assert.equal(turret.fireAt, first + 1800)
  assert.equal(s.stats[a.id].damage, 0)
})

test('a telegraphed wolf strike can be evaded, and a group can repel it with slaps', () => {
  const t = new Trial(),
    { s, a } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 5.58 }, 0)
  t.step()
  assert(wolf.attackAt > s.now)
  t.game.input('a', { round: s.round, seq: ++t.sequence, x: 0, z: 1, yaw: 0 }, s.now)
  t.step(26)
  assert.equal(a.hp, 100)
  for (let pair = 0; pair < 4; pair++) {
    t.by('a', wolf, 0, 1.26)
    t.by('b', wolf, 0, -1.26)
    t.ok('a', 'f', {}, 0, tune.cooldown)
    t.ok('b', 'f', {}, Math.PI, 0)
    t.advance(tune.windup)
    assert(wolf.stunUntil > s.now)
    assert.equal(wolf.hp, Math.max(0, wolf.maxHp - 22 * (pair + 1)))
  }
  assert.equal(wolf.hp, 4)
  t.by('a', wolf, 0, 1.26)
  t.ok('a', 'f', {}, 0, tune.cooldown)
  t.advance(tune.windup)
  assert.equal(wolf.hp, 0)
  t.step()
  assert(!s.enemies.includes(wolf))
})

test('a wolf downs a stationary solo slapper in three bites before nine mittens can finish it', () => {
  const t = new Trial()
  const { a, s } = t
  t.by('a', { x: 0, z: 7 }, 0, 0)
  const wolf = spawnEnemy(s, 'wolf', { x: a.x, z: a.z - 1.4 }, 0)
  const health: number[] = []
  for (let i = 0; i < 4 * tune.hz && a.hp > 0; i++) {
    const hp = a.hp
    if (s.now - a.swingAt >= tune.cooldown) t.ok('a', 'f', {}, 0, 0)
    t.step()
    if (hp !== a.hp) health.push(a.hp)
  }
  assert.deepEqual(health, [64, 28, 0])
  assert.equal(wolf.hp, wolf.maxHp - 3 * 11)
})

test('a full load draws a bite unless upgraded boots outpace the wolf, which survives one full draw', () => {
  const run = (upgraded: boolean) => {
    const t = new Trial()
    const { a, s } = t
    const start = { x: -14, z: 13 }
    t.by('a', start, 3, 0)
    t.by('b', start, 30, 0)
    if (upgraded) {
      s.owned.push('walk')
      a.footwear = { kind: 'shoes', id: ++s.serial }
    }
    a.hand = { kind: 'bundle', items: ['ore', 'ore', 'ore', 'ore'], id: ++s.serial }
    const wolf = spawnEnemy(s, 'wolf', start, 0)
    let threatened = false
    for (let i = 0; i < 2 * tune.hz; i++) {
      t.game.input('a', { round: s.round, seq: ++t.sequence, x: 1, z: 0, yaw: Math.PI / 2 }, s.now)
      t.step()
      threatened ||= !!wolf.attackAt
    }
    assert.equal(threatened, !upgraded)
    assert.equal(a.hp, 100, 'staying in motion can evade the marked bite')
    if (upgraded) assert(dist(wolf, start) > 11 && dist(a, wolf) > 4.5)
    return { t, wolf, a, s }
  }
  run(false)
  const { t, wolf, a, s } = run(true)
  a.hand = { kind: 'bow', id: ++s.serial }
  t.shoot(bearing(a, wolf))
  assert(wolf.hp > 0 && wolf.hp < weaponStats.bow.damage)
  t.shoot(bearing(a, wolf))
  assert.equal(wolf.hp, 0)
  assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, 1)
})

test('only damaging bites emit victim cues, including when the last elf falls', () => {
  for (const kind of ['wolf', 'bear'] as const) {
    const t = new Trial()
    const { a, b, s } = t
    const spot = { x: 0, z: 5.8 }
    const e = spawnEnemy(s, kind, spot, 0)
    for (const p of [a, b]) {
      t.by(p.id, spot, p === a ? -0.4 : 0.4, 1.2)
      p.hp = 10
      p.healAt = s.now
    }
    t.step()
    t.game.step(e.attackAt)
    assert(!s.flashes.some((f) => f.victimId))
    t.game.step(Math.max(e.readyAt, a.healAt + 2000))
    t.game.step(e.attackAt)
    assert.equal(s.phase, 'defeat')
    for (const p of [a, b]) {
      const events = s.flashes.filter((f) => f.victimId === p.id)
      assert.equal(events.filter((f) => f.kind === kind + 'Bite').length, 1)
      assert.equal(events.filter((f) => f.kind === 'down').length, 1)
      for (const f of events) {
        assert.equal(dist(f, p), 0)
        assert.equal(dist(f.from, spot), 0)
      }
    }
    t.advance(700)
    assert.equal(s.flashes.length, 0)
  }
})

test('a full wipe takes priority over pay, upgrades, vacation and the final siege', () => {
  for (const day of [1, 3, 5]) {
    for (const complete of [false, true]) {
      const t = new Trial()
      const { s, a, b } = t
      s.day = day
      if (complete) for (const o of s.orders) o.done = o.qty
      a.hp = b.hp = 0
      s.made = 3
      const { deadline, round } = s
      t.step()
      assert.equal(s.phase, 'defeat')
      assert.equal(s.deadline, deadline)
      assert.equal(s.round, round + 1)
      assert.equal(s.started, s.now)
      assert.equal(s.tally, null)
      assert.equal(s.bank, 0)
      assert.equal(s.score, 0)
      assert.deepEqual(
        s.defeated?.map((p) => [p.id, p.hp, p.y]),
        [
          ['a', 0, 0],
          ['b', 0, 0],
        ],
      )
      t.advance(tune.duration * 2)
      assert.equal(s.phase, 'defeat')
      assert.equal(s.round, round + 1)
      t.unanimous()
      assert.equal(t.s.phase, 'waiting')
      t.unanimous()
      assert.equal(t.s.phase, 'working')
      assert.equal(t.s.day, 1)
      assert.equal(t.s.defeated, undefined)
      assert.equal(t.a.hp + t.b.hp, 200)
    }
  }
})

test('a team-killing fuse beats the bell only if it expired before collection', () => {
  for (const offset of [-1, 0]) {
    const t = new Trial()
    const { s, a, b } = t
    const barrel = s.barrels[0]
    t.by('a', barrel, -0.5, 1)
    t.by('b', barrel, 0.5, 1)
    a.hp = b.hp = 10
    barrel.explodeAt = s.deadline + offset
    s.made = 3
    t.bell()
    if (offset === 0) {
      assert.equal(s.phase, 'tally')
      assert.equal(a.hp + b.hp, 20)
      assert.equal(s.tally?.earned, 4)
      continue
    }
    assert.equal(s.phase, 'defeat')
    assert.equal(a.hp + b.hp, 0)
    assert.equal(s.tally, null)
    const frozen = structuredClone(s.defeated)
    assert(frozen && frozen.length === 2)
    t.game.leave('a', s.now + 100)
    const next = t.game.join('replacement', s.now + 1)
    assert.equal(next.i, a.i)
    assert.equal(next.hp, 100)
    assert.deepEqual(s.defeated, frozen)
    assert.equal(s.phase, 'defeat')
  }
})

test('survival grants no passive win; Santa remains alive at retreat even when finished by the last hit', () => {
  const t = new Trial()
  t.siege()
  const santa = t.s.enemies.find((e) => e.kind === 'santa')!
  t.advance(12 * 60_000)
  assert.equal(t.s.phase, 'siege')
  assert.equal(santa.hp, santa.maxHp)
  t.by('a', santa, 0, bodyRadius('santa') + 1)
  t.a.hand = { kind: 'shotgun', id: 82 }
  santa.hp = t.s.retreat + 2
  t.ok('a', 'click', {}, 0)
  assert.equal(t.s.phase, 'freedom')
  assert.equal(santa.hp, t.s.retreat)
  assert(santa.hp > 0)
})

test('the unprepared two-elf party can drive off Santa manually with movement and timed slaps', () => {
  const t = new Trial()
  t.siege()
  assert.deepEqual(t.s.owned, ['basic', 'wooden', 'axe'])
  const sample = fight(t)
  assert.equal(sample.outcome, 'freedom')
  assert(sample.seconds > 450 && sample.seconds < 650)
  assert(sample.remaining > 0 && sample.remaining === sample.retreat)
  assert(sample.presses > 400)
})

test('even repeated automatic hits leave the last point over retreat for an elf to contest', () => {
  const t = new Trial()
  t.siege()
  const { s } = t
  const boss = s.enemies.find((e) => e.kind === 'santa')!
  boss.hp = s.retreat + 8
  s.defenses.push({
    x: boss.x,
    z: boss.z + 3,
    yaw: 0,
    kind: 'turret',
    id: ++s.serial,
    hitAt: 0,
    fireAt: 0,
    hp: 85,
  })
  t.step()
  assert.equal(boss.hp, s.retreat + 1)
  const first = s.defenses[0].fireAt
  t.step(40)
  assert(s.defenses[0].fireAt > first)
  assert.equal(s.phase, 'siege')
  assert.equal(boss.hp, s.retreat + 1)
  t.by('a', boss)
  t.ok('a', 'f', {}, 0)
  t.advance(tune.windup)
  assert.equal(s.phase, 'freedom')
  assert.equal(boss.hp, s.retreat)
})

test('standing idle in a live assault ends in Defeat when the entire party is down', () => {
  const t = new Trial()
  t.siege()
  for (let i = 0; i < 90 * tune.hz && t.s.phase === 'siege'; i++) t.step()
  assert.equal(t.s.phase, 'defeat')
  assert.equal(t.a.hp + t.b.hp, 0)
})

function assertReplay(phase: Phase) {
  const t = new Trial(),
    old = t.s
  if (phase === 'vacation') {
    for (let day = 1; day <= 5; day++) {
      for (const o of t.s.orders) o.done = o.qty
      t.next()
    }
  } else t.siege()
  if (phase === 'defeat') {
    t.a.hp = t.b.hp = 0
    t.step()
  }
  if (phase === 'freedom') {
    old.enemies.find((e) => e.kind === 'santa')!.hp = old.retreat
    t.step()
  }
  assert.equal(old.phase, phase)
  old.stock.ore = 48
  old.chosen.wand = 'Gold'
  t.a.pack[0] = { kind: 'axe', id: 982 }
  old.shelf.push({ kind: 'car', id: 567, wrap: 'ribbon' })
  t.ok('b', 'ready')
  assert.equal(t.s, old)
  const stale = old.round
  t.ok('a', 'ready')
  const s = t.s
  assert.notEqual(s, old)
  assert(s.round > stale)
  assert.deepEqual(t.game.calendar(), { frozenAt: 0, waveAt: 0 })
  assert.equal(s.phase, 'waiting')
  assert.equal(s.deadline, 0)
  assert(!t.a.ready && !t.b.ready)
  assert.deepEqual(s.orders, [])
  t.game.press('a', { round: stale, key: 'ready', seq: 9999, yaw: 0 }, s.now)
  assert(!t.a.ready)
  assert.equal(s.day, 1)
  assert.equal(s.score + s.bank, 0)
  assert.deepEqual(Object.keys(s.players), ['a', 'b'])
  assert.deepEqual(s.owned, ['basic', 'wooden', 'axe'])
  assert.deepEqual(s.chosen, {})
  assert.equal(s.stock.ore, 0)
  assert.equal(
    s.sleds.length +
      s.enemies.length +
      s.defenses.length +
      s.parked.length +
      s.dropped.length +
      s.shelf.length,
    0,
  )
  assert.deepEqual(t.a.pack, [null, null, null])
  t.unanimous()
  assert.equal(t.s.phase, 'working')
  assert.equal(t.s.orders.length, 3)
  const staleFrame = { round: stale, seq: 9999, yaw: 1 }
  t.game.press('a', { ...staleFrame, key: 'jump' }, t.s.now)
  t.game.input('a', { ...staleFrame, x: 1, z: 1 }, t.s.now)
  t.step(2)
  assert.equal(t.a.vx + t.a.vz + t.a.y, 0)
  assert.equal(t.a.ack, 0)
  t.ok('a', 'jump')
  assert(t.a.vy > 0)
}
for (const phase of ['freedom', 'vacation', 'defeat'] as const)
  test('unanimous replay clears ' + phase + ' and rejects stale actions', () => assertReplay(phase))

test('aim warning respects single hits, spread, barrel chains and nearby cover', () => {
  const t = new Trial(3),
    { a, b, s } = t
  const c = s.players.c
  t.by('a', { x: 5, z: 12 }, 0, 0)
  t.by('b', a, 0, -3)
  t.by('c', a, 2, -6)
  a.yaw = 0
  assert.deepEqual([...exposed(s, a, 'bow')], ['b'])
  assert.deepEqual([...exposed(s, a, 'shotgun')], ['b', 'c'])
  const nearer = spawnEnemy(s, 'wolf', { x: a.x, z: a.z - 1.6 })
  assert.deepEqual([...exposed(s, a, 'bow')], [])
  assert.deepEqual([...exposed(s, a, 'shotgun')], ['b', 'c'])
  a.hand = { kind: 'bow', id: ++s.serial }
  t.shoot(0)
  assert(nearer.hp < nearer.maxHp && b.hp === 100 && c.hp === 100)
  s.enemies = []
  t.by('b', a, 6, -4)
  t.by('c', a, 12, -4)
  s.barrels = [
    { id: ++s.serial, explosive: true, x: 5, z: 8 },
    { id: ++s.serial, explosive: true, x: 9.95, z: 8 },
  ]
  // The gap exceeds grenade reach. Only the second barrel can hurt Blue.
  assert.deepEqual(new Set(exposed(s, a, 'bow')), new Set(['a', 'b']))
  t.shoot(0)
  assert.equal(s.barrels.length, 2)
  t.advance(tune.barrelFuse)
  assert.equal(s.barrels.length, 1)
  assert.equal(b.hp, 100)
  t.advance(tune.barrelFuse)
  assert.equal(s.barrels.length, 0)
  assert.deepEqual([a.hp, b.hp, c.hp], [0, 0, 100])
  t.advance(tune.knockTime)
  t.by('c', a, 1, 0)
  t.holdE('c')
  assert.equal(a.hp, 50)
  t.by('c', b, 1, 0)
  t.holdE('c')
  assert.equal(b.hp, 50)
  t.by('a', { x: -13.4, z: 0.32 }, 0, 0)
  t.by('b', { x: -13.4, z: -13.5 }, 0, 0)
  a.yaw = 0
  assert.deepEqual([...exposed(s, a, 'grenade')], ['a'])
  assert.deepEqual([...exposed(s, a, 'bow')], [])
})

test('a standing seat can reconnect to rescue a downed crew, even during the siege', () => {
  for (const fight of [false, true]) {
    const t = new Trial()
    if (fight) t.siege()
    const { game, a, b, s } = t
    const { phase, deadline, round } = s
    a.hp = 0
    game.disconnect(b.id, s.now + 1)
    t.step(40)
    assert.equal(s.phase, phase)
    assert.equal(s.deadline, deadline)
    assert.equal(s.round, round)
    assert.equal(game.join(b.id, s.now + 80), b)
    t.by(b.id, a, 1, 0)
    t.holdE(b.id)
    assert.equal(a.hp, 50)
    assert.equal(s.phase, phase)
    assert.equal(s.round, round)
    a.hp = 0
    game.disconnect(b.id, s.now + 30)
    t.advance(59_990)
    assert.equal(s.phase, phase)
    game.leave(b.id, s.now + 10)
    assert.equal(s.phase, 'defeat')
    assert.equal(s.round, round + 1)
  }
})

test('a reservation cannot delay the bell and a downed reserved elf cannot rescue the party', () => {
  const t = new Trial()
  const { s, game, a, b } = t
  a.hp = 0
  game.disconnect(b.id, s.deadline - 90)
  assert.equal(s.phase, 'working')
  t.bell()
  assert.equal(s.phase, 'tally')
  game.join(b.id, s.now + 40)
  t.reveal()
  t.unanimous()
  assert.equal(s.day, 2)
  b.hp = 0
  game.disconnect(b.id, s.now + 10)
  a.hp = 0
  t.step()
  assert.equal(s.phase, 'defeat')
})

test('a fence stops attacks and explosions reaching the turret beside it', async () => {
  const { blast } = await import('../src/game/damage.ts')
  const t = new Trial()
  const { a, s } = t
  t.by('a', { x: 19.87, z: 16 }, 0, 0)
  a.hand = { kind: 'turret', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  const turret = s.defenses[0]
  const hp = turret.hp
  const wolf = spawnEnemy(s, 'wolf', { x: 23.55, z: 16 }, 0)
  assert(!clear(wolf, turret, undefined, s))
  t.step()
  assert.equal(wolf.attackAt, 0)
  wolf.attackAt = s.now
  wolf.attackPos = { x: turret.x, z: turret.z }
  t.step()
  assert.equal(turret.hp, hp)
  blast(s, { x: 23.55, z: 16 })
  assert.equal(turret.hp, hp)
  blast(s, { x: 21.35, z: 16 })
  assert.equal(turret.hp, hp - 60)
})
