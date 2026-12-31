import { replica } from './replica.ts'
import { threat } from '../src/client/signs.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { creature, spawnEnemy } from '../src/game/combat.ts'
import {
  barrelRadius,
  blast,
  detonate,
  hurt,
  ignite,
  inBlast,
  shotTargets,
  strike,
} from '../src/game/damage.ts'
import { dist } from '../src/game/geometry.ts'
import { target, placement } from '../src/game/interaction.ts'
import { craftedWeapons } from '../src/game/items.ts'
import { clear, free } from '../src/game/movement.ts'
import { tune } from '../src/game/rules.ts'
import { slapTarget } from '../src/game/slap.ts'
import { bench, east, oreRadius, oreVeins, quarryBarrels } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

test('unlocking barrels costs 24 points, then two ore and eight sticks per barrel', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', bench)
  s.stock.ore = 2
  s.stock.stick = 8
  assert.match(t.send('a', 'craft', { choice: 'barrel' })!, /not learned/)
  s.bank = 30 // The first night's star covers the last point of the 31-point path.
  t.next('pickaxe', 'barricade', 'trap', 'barrel')
  assert.equal(s.bank, 0)
  t.by('a', bench)
  t.by('b', bench, 1.1)
  b.hand = { kind: 'bundle', items: Array(4).fill('stick'), id: ++s.serial }
  s.stock.stick = 12
  s.stock.ore = 3
  const order = { choice: 'barrel', qty: 2 }
  assert.equal(t.send('a', 'craft', order), 'Need 1 ore')
  assert.equal(b.hand.items.length, 4)
  assert.equal(s.stock.stick, 12)
  assert.equal(s.stock.ore, 3)
  s.stock.ore++
  t.ok('a', 'craft', order)
  assert.equal(s.stock.stick + s.stock.ore, 0)
  assert.equal(b.hand, null)
  const [held, extra] = s.barrels.slice(4)
  assert.deepEqual(a.hand, { kind: 'barrel', id: held.id })
  assert.equal(held.carrier, a.id)
  assert.equal(s.dropped.length, 0)
  assert.equal(s.barrels.length, 6)
  assert.notEqual(extra.id, held.id)
  assert(!extra.carrier && extra.explosive && !extra.explodeAt)
  assert(dist(extra, a) <= tune.reach.drop)
  t.by('b', extra, 0, 0.7)
  t.ok('b', 'e')
  assert.deepEqual(b.hand, { kind: 'barrel', id: extra.id })
  assert.equal(extra.carrier, b.id)
})

test('with full hands even a maximum batch puts distinct barrels on clear ground', () => {
  const t = new Trial()
  const { s, a } = t
  t.by('a', bench)
  s.owned.push('barrel')
  s.stock.stick = tune.queue * 8
  s.stock.ore = tune.queue * 2
  a.hand = { kind: 'axe', id: ++s.serial }
  t.ok('a', 'craft', { choice: 'barrel', qty: tune.queue })
  assert.equal(a.hand.kind, 'axe')
  assert.equal(s.barrels.length, 4 + tune.queue)
  assert.equal(new Set(s.barrels.map((b) => b.id)).size, s.barrels.length)
  for (const b of s.barrels.slice(4)) {
    assert(!b.carrier && !b.explodeAt && free(b, 0.44, s))
    assert(s.barrels.every((other) => other === b || dist(b, other) >= 0.94))
  }
})

test('the bench builds an ordinary barrel that stays unlit until hit, even across a rejoin', () => {
  const t = new Trial(3)
  const { s, a, b } = t
  t.by('a', bench)
  s.owned.push('barrel')
  s.stock.stick = 8
  s.stock.ore = 2
  const { sync, join } = replica(t.game)
  t.ok('a', 'craft', { choice: 'barrel' })
  const barrel = s.barrels.at(-1)!
  assert.equal(sync().barrels.at(-1)?.carrier, a.id)
  assert.deepEqual(join().players.a.hand, { kind: 'barrel', id: barrel.id })
  t.by('a', { x: 0, z: 8 })
  const pos = placement(a, s)!
  assert(!pos.blocked)
  assert.equal(target(a, s)?.label, 'Set down barrel')
  t.ok('a', 'e')
  t.advance(tune.barrelFuse + 1)
  assert.equal(a.hand, null)
  assert.deepEqual(barrel, { id: barrel.id, x: pos.x, z: pos.z, explosive: true })
  assert.deepEqual(sync().barrels.at(-1), barrel)
  assert.deepEqual(join().barrels.at(-1), barrel)
  t.by('b', barrel)
  t.ok('b', 'e')
  assert.equal(b.hand?.id, barrel.id)
  t.ok('b', 'x')
  t.by('a', barrel)
  t.by('b', barrel, 2, 0)
  t.ok('a', 'f')
  t.advance(tune.windup)
  const due = s.now + tune.barrelFuse
  assert.equal(barrel.explodeAt, due)
  assert.equal(barrel.ignitedBy, a.id)
  assert.match(threat(s, b), /Barrel in 2.2 s/)
  assert.deepEqual(sync().barrels.at(-1), barrel)
  const boss = spawnEnemy(s, 'santa', { x: barrel.x, z: barrel.z - 2 })
  t.game.advance(due)
  assert.equal(boss.maxHp - boss.hp, 120)
  assert.equal(b.knock?.id, barrel.id)
  assert.equal(sync().barrels.length, 4)
  assert.deepEqual(join().barrels, s.barrels)
})

test('tool clicks light one fuse at melee distance, never from afar or through a wall', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { s, a } = t
    const b = s.barrels[1]
    a.hand = { kind: tool, id: ++s.serial }
    t.by('a', b, -3.2, 0)
    t.ok('a', 'click')
    assert.equal(b.explodeAt, undefined)
    t.by('a', b, -1.9, 0)
    s.defenses.push({
      kind: 'barricade',
      id: ++s.serial,
      x: b.x - 1,
      z: b.z,
      yaw: Math.PI / 2,
      hp: 60,
      hitAt: 0,
      fireAt: 0,
    })
    t.ok('a', 'click', {}, a.yaw, 950)
    assert.equal(b.explodeAt, undefined)
    s.defenses[0].hp = 0
    t.ok('a', 'click', {}, a.yaw, 950)
    const deadline = s.now + tune.barrelFuse
    assert.equal(b.explodeAt, deadline)
    assert.equal(s.flashes.filter((f) => f.kind === 'fuse').length, 1)
    t.ok('a', 'click', {}, a.yaw, 950)
    assert.equal(b.explodeAt, deadline)
    t.game.step(deadline)
    assert.equal(a.hp, 0)
    assert.equal(a.knock?.id, b.id)
  }
})

test('powder knocks exposed elves away, respects cover and allows rescue after landing', () => {
  const t = new Trial(6)
  const { s, a, b } = t
  const keg = s.barrels[1]
  t.by('a', keg, -barrelRadius + 0.01, 0)
  t.by('b', keg, 0, 0)
  const outside = t.by('c', keg, -barrelRadius - 0.01, 0)
  const sheltered = t.by('d', keg, 0, 3)
  const protectedElf = t.by('e', keg, 0, -2)
  protectedElf.healAt = s.now
  const offline = t.by('f', keg, 1, 0)
  t.game.disconnect(offline.id, s.now)
  s.defenses.push({
    kind: 'barricade',
    id: ++s.serial,
    x: keg.x,
    z: keg.z + 1.5,
    yaw: 0,
    hp: 60,
    hitAt: 0,
    fireAt: 0,
  })
  detonate(s, keg)
  assert.equal(s.defenses[0].hp, 0)
  assert(b.z < s.defenses[0].z, 'the blast cannot push an elf through a breaking wall')
  for (const p of [outside, sheltered, protectedElf, offline]) {
    assert.equal(p.hp, 100)
    assert.equal(p.knock, null)
  }
  for (const p of [a, b]) {
    assert.equal(p.hp, 0)
    assert(p.knock && p.knock.id === keg.id)
    assert(dist(p, keg) > dist(p.knock.from, keg))
    assert(free(p, tune.radius - 0.001, s))
  }
  assert.equal(s.blood.length, 2)
  t.by('c', a, 1, 0)
  assert.notEqual(target(outside, s)?.kind, 'revive')
  t.advance(tune.knockTime)
  t.holdE('c')
  assert.equal(a.hp, 50)
  assert.equal(a.knock, null)
})

test('both elves in a shoulder stack are hit at the edge of the ring', () => {
  const t = new Trial(3)
  const { s, a, b } = t
  const keg = s.barrels[1]
  t.by('a', keg, -barrelRadius + 0.1, 0)
  t.by('b', a, 0, 1)
  t.ok('a', 'lift', {}, Math.PI)
  assert.equal(b.on, a.id)
  detonate(s, keg)
  assert.equal(a.hp + b.hp, 0)
  assert.equal(b.knock?.from.y, tune.liftHeight)
  assert.equal(b.on, '')
})

function ram(x: number) {
  const t = new Trial(3)
  const { s } = t
  const powder = s.barrels[1]
  const kit = { kind: 'axe' as const, id: ++s.serial }
  const v = {
    id: ++s.serial,
    x: powder.x + x,
    z: powder.z,
    yaw: Math.PI / 2,
    vx: 0,
    vz: 0,
    riders: [] as string[],
    pusher: '',
    cargo: [kit],
  }
  s.sleds.push(v)
  t.by('a', v, -1.45, 0)
  t.by('b', v, 0, 1.5)
  function move(x: number) {
    t.game.input('a', { round: s.round, seq: ++t.sequence, yaw: Math.PI / 2, x, z: 0 }, s.now)
    t.step()
  }
  return { t, s, powder, v, kit, move }
}

test('ramming live or unlit powder from the handles or seat hits both elves immediately', () => {
  for (const mode of ['push', 'ride'] as const) {
    const { t, s, powder, v, kit, move } = ram(-5)
    t.ok('a', mode)
    t.ok('b', 'ride')
    t.b.hp = 30
    if (mode === 'ride') powder.explodeAt = s.now + tune.barrelFuse
    const start = s.now
    for (let i = 0; i < 2 * tune.hz && s.barrels.includes(powder); i++) {
      assert(dist(v, powder) > 1.19)
      assert.equal(t.a.hp, 100)
      move(1)
    }
    assert(s.now - start < tune.barrelFuse)
    assert(dist(v, powder) <= 1.19)
    assert(!s.barrels.includes(powder))
    assert.equal(t.a.hp, 0)
    assert.equal(t.a.sled, 0)
    assert.equal(v.pusher, '')
    assert.deepEqual(v.riders, [])
    assert.equal(t.b.hp, 0)
    assert.equal(t.b.sled, 0)
    assert.deepEqual(v.cargo, [kit])
    const blasts = s.flashes.filter((f) => f.kind === 'blast')
    assert.equal(blasts.length, 1)
    assert.equal(blasts[0].barrelId, powder.id)
    assert.equal(blasts[0].at, s.now)
    assert(!s.flashes.some((f) => f.kind === 'fuse'))
    t.advance(tune.barrelFuse)
    assert.equal(s.blood.length, 2)
  }
})

test('skis set off unlit and burning powder on contact, even between high-speed ticks', () => {
  for (const lit of [false, true]) {
    const t = new Trial()
    const { s, a, b } = t
    const barrel = s.barrels[1]
    if (lit) barrel.explodeAt = s.now + tune.barrelFuse
    // Both endpoints of the tick miss the rim. The path between them hits it.
    t.by('a', barrel, -0.39, 0.71)
    t.by('b', barrel, 2, 0)
    const pair = (a.footwear = { kind: 'skis', id: ++s.serial })
    a.vx = tune.skiTopSpeed
    t.step()
    assert(!s.barrels.includes(barrel))
    assert.equal(a.knock?.id, barrel.id)
    assert.equal(a.hp, 0)
    assert.equal(a.skiGlide, false)
    assert.equal(a.footwear, null)
    assert.deepEqual(
      s.dropped.map((d) => d.item),
      [pair],
    )
    assert.equal(b.hp, 0)
    assert.deepEqual(
      s.flashes.filter((f) => f.kind === 'blast').map((f) => f.barrelId),
      [barrel.id],
    )
    assert(!s.flashes.some((f) => f.kind === 'fuse'))
  }
})

test('skiers can approach slowly, back away or carry powder, and walking in shoes stays safe', () => {
  for (const mode of ['slow', 'away', 'carry', 'shoes'] as const) {
    const t = new Trial()
    const { s, a } = t
    const barrel = s.barrels[1]
    t.by('a', barrel, -0.5, 0)
    a.footwear = { kind: mode === 'shoes' ? 'shoes' : 'skis', id: ++s.serial }
    if (mode === 'carry') {
      barrel.carrier = a.id
      a.hand = { kind: 'barrel', id: barrel.id }
    }
    a.vx = mode === 'away' ? -8 : mode === 'slow' ? 1.5 : 8
    t.step()
    assert(s.barrels.includes(barrel) && !barrel.explodeAt, mode)
    assert.equal(a.hp, 100)
  }
})

test('standing at the handles, creeping, and riding out of overlap do not trigger powder', () => {
  const { t, s, powder, v, move } = ram(-1.7)
  t.by('a', v, -0.67, 0)
  t.ok('a', 'push')
  t.step(20)
  assert(dist(v, powder) < 1)
  assert.equal(v.vx, 0)
  for (let i = 0; i < 7; i++) move(0.25)
  assert(v.vx > 0 && v.vx < tune.ramSpeed)
  t.ok('a', 'push')
  t.ok('a', 'ride')
  for (let i = 0; i < tune.hz; i++) move(-1)
  assert(dist(v, powder) > 2)
  assert(s.barrels.includes(powder) && !powder.explodeAt)
  assert.equal(t.a.hp, 100)
})

test('two yard barrels and two at Split Crown leave firing lanes and wall placement clear', () => {
  const t = new Trial()
  const { a, b, s } = t
  assert.deepEqual(
    s.barrels.map(({ x, z }) => [x, z]),
    [[-19, 4], [20, 7.5], ...quarryBarrels.map(({ x, z }) => [x, z])],
  )
  for (const powder of s.barrels) assert(free(powder, 1.1, s))
  t.by('b', east, -6, 4.3)
  assert(!shotTargets(s, b, 'shotgun').some((v) => 'explosive' in v))
  t.by('a', { x: 19.3, z: 1.56 }, 0, 0)
  a.hand = { kind: 'barricade', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  assert.equal(s.defenses.length, 1)
  assert(dist(s.barrels[1], s.defenses[0]) > barrelRadius)
  const ids = s.barrels.map((v) => v.id)
  t.next()
  assert.deepEqual(
    s.barrels.map((v) => v.id),
    ids,
  )
})

test('both Split Crown barrels turn the nearby copper into a single reachable pile each', () => {
  // In this quarry the two kegs sit beside different veins.
  const t = new Trial(2, 72566, 'easy', 5, 4)
  const { s } = t
  const { sync, join } = replica(t.game)
  const barrels = s.barrels.slice(2)
  for (const b of barrels) ignite(s, b, t.a)
  t.advance(tune.barrelFuse - 1)
  assert.equal(s.dropped.length, 0)
  t.advance(1)
  assert.equal(s.stock.ore, 0)
  assert.equal(s.dropped.length, 36)
  assert.equal(new Set(s.dropped.map((d) => d.item.id)).size, 36)
  for (const site of [oreVeins[1], oreVeins[4]]) {
    assert.equal(s.patches[site.id], 0)
    const pile = s.dropped.filter((d) => d.source === site.id)
    assert.equal(pile.length, site.capacity)
    assert.equal(new Set(pile.map((d) => d.x)).size, site.capacity)
    for (const d of pile) {
      assert.deepEqual(d.item, { kind: 'bundle', id: d.item.id, items: ['ore'] })
      assert.equal(d.at, s.now)
      assert(dist(d.from, site) < oreRadius)
      assert(dist(d, site) < 3.5 && free(d, tune.radius, s))
      assert(clear(site, d, site.id, s))
      assert(pile.every((other) => dist(d, other) < 1.7))
    }
  }
  assert.deepEqual(sync().dropped, s.dropped)
  const late = join()
  assert.deepEqual(late.patches, s.patches)
  assert.deepEqual(late.dropped, s.dropped)
  // A teammate with empty hands can collect the pieces after landing.
  t.by('b', s.dropped[0], 0, 0)
  t.advance(tune.flight - 1)
  assert.notEqual(target(t.b, s)?.kind, 'drop')
  t.advance(1)
  assert.equal(target(t.b, s)?.kind, 'drop')
  for (let i = 0; i < tune.capacity; i++) t.ok('b', 'e')
  assert.equal(t.b.hand?.kind, 'bundle')
  assert.deepEqual(t.b.hand.items, Array(tune.capacity).fill('ore'))
  assert.equal(s.dropped.length, 36 - tune.capacity)
  assert.deepEqual(sync().dropped, s.dropped)
  assert.deepEqual(join().players.b.hand, t.b.hand)
})

test('blast timing changes both where a pile lands and how the pieces scatter', () => {
  function land(delay: number) {
    const t = new Trial()
    t.advance(delay)
    detonate(t.s, t.s.barrels[2])
    const [a, b] = t.s.dropped
    return { x: a.x, z: a.z, gap: dist(a, b) }
  }
  const pile = land(100)
  assert.deepEqual(land(100), pile)
  const later = land(800)
  assert(dist(pile, later) > 0.1)
  assert.notEqual(pile.gap, later.gap)
})

test('one blast extracts the remaining pieces of all exposed veins exactly once', () => {
  const t = new Trial(2, 72566, 'easy', 5, 4)
  const { s, a } = t
  const first = oreVeins[0],
    second = oreVeins[5]
  a.hand = { kind: 'pickaxe', id: ++s.serial }
  t.by('a', first)
  t.ok('a', 'click', { choice: first.id })
  t.advance(tune.flight)
  t.ok('a', 'e')
  assert.equal(t.a.hand?.kind, 'bundle')
  assert.deepEqual(t.a.hand.items, ['ore'])
  const midpoint = { x: (first.x + second.x) / 2, z: (first.z + second.z) / 2 }
  const [keg, next] = s.barrels
  Object.assign(keg, midpoint)
  Object.assign(next, midpoint, { x: midpoint.x + 1.5 })
  t.by('a', { x: 0, z: 10 })
  detonate(s, keg)
  assert.equal(s.patches[first.id], 0)
  assert.equal(s.patches[second.id], 0)
  assert.equal(s.dropped.filter((d) => d.source === first.id).length, first.capacity - 1)
  assert.equal(s.dropped.filter((d) => d.source === second.id).length, second.capacity)
  assert.equal(next.explodeAt, s.now + tune.barrelFuse)
  const pieces = structuredClone(s.dropped)
  t.advance(tune.barrelFuse)
  assert(!s.barrels.includes(next))
  assert.deepEqual(s.dropped, pieces)
})

test('only a barrel whose ring reaches exposed ore can break it', () => {
  const { s } = new Trial()
  const [vein] = oreVeins
  const before = { ...s.patches }
  const [outside, covered, exposed] = s.barrels
  const at = (r: number) => ({ x: vein.x + r, z: vein.z })
  blast(s, at(2))
  detonate(s, Object.assign(outside, at(barrelRadius + oreRadius + 0.01)))
  const wall = {
    ...at(2),
    kind: 'barricade' as const,
    id: ++s.serial,
    yaw: Math.PI / 2,
    hp: 60,
    hitAt: 0,
    fireAt: 0,
  }
  s.defenses.push(wall)
  detonate(s, Object.assign(covered, at(3.5)))
  assert.equal(wall.hp, 0)
  assert.deepEqual(s.patches, before)
  assert.equal(s.dropped.length, 0)
  detonate(s, Object.assign(exposed, at(barrelRadius + oreRadius - 0.01)))
  assert.deepEqual(s.patches, { ...before, [vein.id]: 0 })
  assert.equal(s.dropped.length, vein.capacity)
})

test('every crafted weapon lights one fuse and leaves time to run', () => {
  for (const kind of craftedWeapons) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[1]
    const distance = kind === 'grenade' ? 9 : kind === 'bow' || kind === 'shotgun' ? 7 : 1.5
    t.by('a', powder, -distance, 0)
    a.hand = { kind, id: ++s.serial }
    if (kind === 'bow') t.shoot()
    else t.ok('a', 'click')
    if (kind === 'grenade') {
      assert.equal(powder.explodeAt, undefined)
      t.game.advance(s.grenades[0].explodeAt)
    }
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse, kind)
    assert.equal(s.flashes.filter((f) => f.kind === 'fuse' && f.barrelId === powder.id).length, 1)
    assert(!s.flashes.some((f) => f.kind === 'blast' && f.barrelId))
    for (let i = 0; i < tune.hz; i++) {
      t.game.input('a', { round: s.round, seq: ++t.sequence, yaw: a.yaw, x: -1, z: 0 }, s.now)
      t.step()
    }
    assert(!inBlast(s, powder, a, barrelRadius), kind)
    t.game.advance(powder.explodeAt - 1)
    assert(s.barrels.includes(powder))
    t.advance(1)
    assert(!s.barrels.includes(powder))
    assert.equal(a.hp, 100)
    assert.equal(s.flashes.filter((f) => f.kind === 'blast' && f.barrelId === powder.id).length, 1)
    t.next()
    assert.equal(s.barrels.length, 3)
  }
})

test('competing hits never reset a fuse and the shared fuse survives flash expiry and reconnect', () => {
  const t = new Trial()
  const { a, b, s } = t
  const powder = s.barrels[0]
  t.by('a', powder, 7, 0)
  t.by('b', powder, 0, 1.5)
  a.hand = { kind: 'bow', id: ++s.serial }
  const { sync, join } = replica(t.game)
  const stream = new MotionStream()
  t.ok('a', 'draw')
  t.ok('a', 'loose', {}, a.yaw, 1500)
  t.ok('b', 'f', {}, b.yaw, 100)
  t.advance(100)
  const due = s.now + tune.barrelFuse
  assert.equal(sync().barrels[0].explodeAt, due)
  assert.equal(join().barrels[0].explodeAt, due)
  t.advance(tune.windup - 100)
  assert.equal(s.flashes.filter((f) => f.kind === 'fuse').length, 1)
  t.ok('a', 'draw', {}, a.yaw, 200)
  t.ok('a', 'loose', {}, a.yaw, 770)
  t.advance(270)
  assert(!s.flashes.some((f) => f.kind === 'fuse'))
  assert.equal(slapTarget(b, s), undefined)
  t.advance(700)
  assert.equal(sync().barrels[0].explodeAt, due)
  assert.equal(join().flashes.length, 0)
  t.game.disconnect(a.id, s.now + 1)
  t.game.join(a.id, s.now + 30)
  assert.equal(sync().barrels[0].explodeAt, due)
  assert.equal(join().barrels[0].explodeAt, due)
  const before = beforeStep(s)
  t.game.advance(due)
  t.game.advance(due)
  const packet = stream.frame(t.game, a.id, before)
  assert.equal(sync().barrels.length, 3)
  assert.equal(packet?.flashes?.filter((f) => f.kind === 'blast').length, 1)
  assert.equal(b.hp, 0)
  assert.equal(b.knock?.id, powder.id)
  assert.deepEqual(sync().players.b.knock, b.knock)
  assert.deepEqual(join().players.b.knock, b.knock)
})

test('every telegraphed enemy strike can light powder when the elf sidesteps', () => {
  for (const kind of ['wolf', 'bear', 'minion', 'santa'] as const) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[1]
    t.by('a', powder, -0.3, 0)
    const e = spawnEnemy(s, kind, { x: powder.x, z: powder.z + 1.2 }, 0)
    t.step()
    assert(e.attackAt > s.now)
    assert.equal(powder.explodeAt, undefined)
    t.by('a', powder, -7, 0)
    t.game.step(e.attackAt)
    assert.equal(a.hp, 100)
    assert(!s.flashes.some((f) => f.victimId))
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse, kind)
    t.advance(tune.barrelFuse)
    assert.equal(e.hp, Math.max(0, e.maxHp - 120))
    strike(s, e, 1, a)
    assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, Number(kind === 'wolf'))
  }
})

test('a barricade stops a shot, claws and the blast that finally breaks it', () => {
  const t = new Trial()
  const { a, s } = t
  const powder = s.barrels[1]
  const wall = {
    x: powder.x - 1.2,
    z: powder.z,
    id: ++s.serial,
    kind: 'barricade' as const,
    hp: 55,
    hitAt: 0,
    fireAt: 0,
    yaw: Math.PI / 2,
  }
  s.defenses.push(wall)
  t.by('a', powder, -6, 0)
  a.hand = { kind: 'bow', id: ++s.serial }
  t.shoot()
  assert.equal(powder.explodeAt, undefined)
  const wolf = spawnEnemy(s, 'wolf', { x: powder.x - 2.2, z: powder.z }, 0)
  t.step()
  assert(wolf.attackAt > s.now)
  t.game.step(wolf.attackAt)
  assert.equal(wall.hp, 55 - creature.wolf.damage)
  assert.equal(powder.explodeAt, undefined)
  const point = { x: wolf.x, z: wolf.z }
  blast(s, point)
  assert.equal(wall.hp, 0)
  assert.equal(powder.explodeAt, undefined)
  blast(s, point)
  assert.equal(powder.explodeAt, s.now + tune.barrelFuse)
})

test('the bell freezes burning powder through both design votes and the last tally', () => {
  for (const last of [false, true]) {
    const t = new Trial()
    if (last) for (let i = 0; i < 4; i++) t.next()
    const { a, s } = t
    const powder = s.barrels[1]
    t.by('a', powder, -8, 0)
    a.hand = { kind: 'bow', id: ++s.serial }
    s.bank = 1
    t.game.advance(s.deadline - 450 - 2210)
    t.shoot()
    t.game.advance(s.deadline + 30)
    assert(s.barrels.includes(powder))
    t.reveal()
    if (!last) {
      assert.equal(s.phase, 'snowflake')
      t.advance(12_000)
      t.unanimous()
    }
    assert.equal(s.phase, last ? 'siege' : 'working')
    assert.equal(powder.explodeAt, s.now + tune.barrelFuse - 450)
    t.advance(tune.barrelFuse - 451)
    assert(s.barrels.includes(powder))
    t.advance(1)
    assert(!s.barrels.includes(powder))
  }
})

test('a pre-bell explosion clears the square, a fuse due at the bell burns into the fight', () => {
  for (const before of [1, 0]) {
    const t = new Trial()
    const { a, s } = t
    const powder = s.barrels[0]
    t.by('a', powder, 1.5, 0)
    a.hand = { kind: 'cane', id: ++s.serial }
    t.game.advance(s.deadline - tune.barrelFuse - before)
    t.ok('a', 'click', {}, a.yaw, 0)
    spawnEnemy(s, 'wolf', { x: powder.x, z: powder.z + 1.5 })
    t.game.advance(s.deadline + 50)
    assert.equal(s.phase, before ? 'tally' : 'clearing')
    assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, before)
    assert.equal(s.barrels.includes(powder), !before)
    assert.equal(a.hp, before ? 0 : 100)
    t.advance(1)
    assert.equal(s.phase, 'tally')
    assert.equal(s.flashes.filter((f) => f.kind === 'wolfDeath').length, 1)
    assert(!s.barrels.includes(powder))
    assert.equal(a.hp, 0)
  }
})

test('a ridge barrel can be claimed once, carried, previewed and placed under the same ID', () => {
  const t = new Trial()
  const { s, a, b } = t
  const original = s.barrels[2]
  const start = { ...original }
  t.by('a', start)
  t.by('b', start, 1.2, 0)
  assert.equal(target(a, s)?.kind, 'barrel')
  t.ok('a', 'e')
  t.ok('b', 'e', {}, b.yaw, 0)
  assert.equal(original.carrier, a.id)
  assert.deepEqual(a.hand, { kind: 'barrel', id: original.id })
  assert(!b.hand)
  assert(!s.dropped.length)
  assert.equal(s.barrels.length, 4)
  assert.match(t.send('a', 'equip', { qty: 1 })!, /belt/)
  t.settings('a', 'chest')
  t.step()
  assert.match(t.send('a', 'store')!, /barrel/)
  assert(placement(a, s)?.blocked)
  assert(t.send('a', 'e', {}, a.yaw, 150))
  assert.equal(a.hand?.id, original.id)
  t.by('a', { x: 0, z: 6 })
  t.step()
  assert(dist(a, original) < 0.75)
  assert(dist(start, original) > 60)
  assert(!slapTarget(a, s))
  const q = placement(a, s)!
  assert(!q.blocked)
  t.ok('a', 'e')
  assert(!a.hand)
  assert(!original.carrier)
  assert(dist(original, q) < 0.001)
  t.by('b', original, -1.5, 0)
  t.ok('b', 'e')
  assert.equal(original.carrier, b.id)
  t.ok('b', 'x')
  assert(!b.hand && !original.carrier)
  assert(!s.dropped.length)
  assert.equal(s.barrels.length, 4)
  const last = { ...original }
  t.next()
  assert.deepEqual(last, original)
})

test('a thrown or stolen barrel stays a target, drops on injury and releases on disconnect', () => {
  const t = new Trial()
  const { s, a, b } = t
  const k = s.barrels[0]
  t.by('a', k)
  t.ok('a', 'e')
  t.by('b', a, -1.4, 0)
  t.ok('b', 'snatch')
  assert.equal(k.carrier, b.id)
  assert.equal(b.hand?.id, k.id)
  assert(!a.hand)
  hurt(s, b, 100, a)
  assert(!k.carrier && !b.hand)
  t.ok('a', 'e')
  b.x = 3
  t.by('a', k)
  t.ok('a', 'e')
  assert.equal(k.carrier, a.id)
  t.game.disconnect(a.id, s.now)
  assert(!k.carrier && !a.hand)
  assert.equal(s.barrels.length, 4)
  assert(!s.dropped.length)
})

test('lighting a held barrel drops it in place and its fuse cannot be pocketed or reset', () => {
  const t = new Trial()
  const { s, a, b } = t
  const k = s.barrels[1]
  t.by('a', k)
  t.ok('a', 'e')
  assert.equal(k.carrier, a.id)
  ignite(s, k, b)
  assert(!k.carrier && !a.hand)
  const due = k.explodeAt!
  t.ok('a', 'e')
  assert(!a.hand)
  ignite(s, k, a)
  assert.equal(due, k.explodeAt)
  t.advance(tune.barrelFuse)
  assert(!s.barrels.includes(k))
  assert.equal(a.hp, 0)
  assert(!s.dropped.length)
  const other = s.barrels[0]
  t.by('b', other)
  t.ok('b', 'e')
  assert.equal(other.carrier, b.id)
  detonate(s, other)
  assert(!b.hand)
  assert.equal(b.hp, 0)
  assert(!s.barrels.includes(other))
})
