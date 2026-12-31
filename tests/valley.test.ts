import test from 'node:test'
import assert from 'node:assert/strict'
import { bearing, dist, type Vec } from '../src/game/geometry.ts'
import { crossesBox, speed, free } from '../src/game/movement.ts'
import { southGate } from '../src/game/valley.ts'
import { pathTo } from '../src/game/navigation.ts'
import { elevation, valley, pond, fen } from '../src/game/terrain.ts'
import { cargoSize } from '../src/game/hauling.ts'
import { target } from '../src/game/interaction.ts'
import { flightTime } from '../src/game/inventory.ts'
import { tune } from '../src/game/rules.ts'
import { designs } from '../src/game/designs.ts'
import { bench, chest, coneSpruce, patches, routes } from '../src/game/yard.ts'
import { wispNeed, wispMissing, starLit } from '../src/game/orders.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { Trial } from './simulation.ts'

function follow(t: Trial, points: Vec[], id = 'a', tolerance = 0.32) {
  const elf = t.s.players[id]
  const p = elf.pushing ? elf : (t.s.sleds.find((v) => v.id === elf.sled) ?? elf)
  const started = t.s.now
  for (const goal of points) {
    let steps = 0
    // Aim farther ahead on bends but finish at the last marker.
    const reach = goal === points.at(-1) ? Math.min(1.12, tolerance) : tolerance
    while (dist(p, goal) > reach) {
      const d = dist(p, goal)
      if (steps++ > 400)
        throw Error(
          'Stuck approaching ' + JSON.stringify(goal) + ' at ' + JSON.stringify({ x: p.x, z: p.z }),
        )
      t.game.input(
        id,
        {
          round: t.s.round,
          seq: ++t.sequence,
          yaw: bearing(p, goal),
          x: (goal.x - p.x) / d,
          z: (goal.z - p.z) / d,
        },
        t.s.now,
      )
      t.step()
    }
  }
  t.game.input(id, { round: t.s.round, seq: ++t.sequence, yaw: p.yaw, x: 0, z: 0 }, t.s.now)
  t.step(6)
  return (t.s.now - started) / 1000
}

test('all marked trails work in both directions and the south fence matches its gate', () => {
  const t = new Trial()
  for (const { path, length } of valley.links) {
    t.by('a', path[0], 0, 0)
    const outbound = follow(t, path)
    const back = follow(t, path.toReversed())
    assert(outbound > length / 7 && back > length / 7)
    assert(Math.abs(outbound - back) < 3)
    assert(dist(t.a, path[0]) < 0.42)
  }
  for (let x = -23; x < 23; x += 0.11) {
    const open = !!valley.nodes.south && Math.abs(x) < southGate.halfSpan - tune.radius
    assert.equal(free({ x, z: southGate.z }, tune.radius, t.s), open)
  }
})

test('Walk faster applies at dawn, but only the elf who picks up a crafted pair gets snow speed', () => {
  const t = new Trial(),
    { s, a } = t
  const base = speed(a, s)
  s.made = designs.walk.price + designs.shoes.price
  t.bell()
  t.reveal()
  t.ok('a', 'buy', { choice: 'walk' })
  t.ok('a', 'buy', { choice: 'shoes' })
  assert.equal(speed(a, s), base)
  t.unanimous()
  assert.equal(base, 5.6)
  const start = { x: a.x, z: a.z }
  assert.equal(speed(a, s), base * 1.2)
  assert.equal(speed(t.b, s), base * 1.2)
  t.by('a', bench)
  s.stock.stick = 2
  assert.equal(t.send('a', 'craft', { choice: 'shoes' }), 'Need 1 stick')
  assert.equal(s.stock.stick, 2)
  s.stock.stick++
  t.ok('a', 'craft', { choice: 'shoes' })
  assert.equal(s.stock.stick, 0)
  assert.equal(a.footwear, null)
  assert.equal(a.hand, null)
  const pair = s.dropped.find((d) => d.item.kind === 'shoes')!
  assert.deepEqual(pair.from, bench)
  assert.notEqual(target(a, s)?.drop, pair)
  t.advance(flightTime(pair))
  assert.equal(target(a, s)?.drop, pair)
  t.ok('a', 'e')
  assert.deepEqual(a.footwear, pair.item)
  assert(!s.dropped.includes(pair))
  t.by('a', start, 0, 0)
  assert.equal(speed(t.b, s), base * 1.2)
  assert(Math.abs(speed(a, s) - base * 1.5) < 0.01)
  t.by('a', bench)
  assert(Math.abs(speed(a, s) - base * 1.2) < 0.01)
  a.hand = { kind: 'bundle', items: ['ore', 'ore', 'ore', 'ore'], id: 20 }
  assert(speed(a, s) < base * 1.1)
})

test('each extraction drops one piece, with four separate pickups to fill both hands', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial(),
      { s, a } = t
    s.owned.push(tool)
    const site = patches.find((p) => p.tool === tool)!
    t.by('a', site)
    a.hand = { id: ++s.serial, kind: tool }
    const held = a.hand
    t.ok('a', 'e')
    assert.equal(s.patches[site.id], site.capacity)
    assert.equal(s.dropped.length, 0)
    t.ok('a', 'click', { choice: site.id }, a.yaw, 0)
    assert.equal(a.hand, held)
    assert.equal(s.dropped.length, 1)
    assert.equal(target(a, s)?.kind, 'gather')
    t.advance(tune.flight - 1)
    assert.equal(target(a, s)?.kind, 'gather')
    t.ok('a', 'e', {}, a.yaw, 0)
    assert.equal(a.hand, held)
    t.advance(1)
    assert.equal(target(a, s)?.kind, 'drop')
    if (tool === 'axe') t.fellNotched('a', site)
    for (let i = 1; i < tune.capacity; i++) {
      t.ok('a', 'click', { choice: site.id }, a.yaw, tune.chopDelay)
      assert.equal(a.hand, held)
      assert.equal(s.dropped.length, i + 1)
      assert.equal(s.patches[site.id], site.capacity - i - 1)
    }
    assert.equal(new Set(s.dropped.map((d) => d.item.id)).size, tune.capacity)
    for (const d of s.dropped) {
      assert(free(d, 0.14, s))
      assert(dist(d, a) <= tune.reach.drop)
      assert(d.item.kind === 'bundle')
      assert.deepEqual(d.item.items, [site.item])
    }
    t.advance(tune.flight)
    for (let n = 1; n <= tune.capacity; n++) {
      t.ok('a', 'e', {}, bearing(a, s.dropped[0]))
      assert.equal(a.pack[0], held)
      const load = t.a.hand
      assert(load?.kind === 'bundle')
      assert.deepEqual(load.items, Array(n).fill(site.item))
      assert.equal(s.dropped.length, tune.capacity - n)
    }
    a.yaw = bearing(a, s.timber[site.id]?.fall?.rest ?? site)
    assert.match(target(a, s)?.blocked ?? '', /Hands full/)
    assert.match(t.send('a', 'e', {}, a.yaw, 500)!, /unload/)
    assert.equal(s.patches[site.id], site.capacity - tune.capacity)
    a.hand = { id: ++s.serial, kind: 'bundle', items: ['stone'] }
    assert.match(target(a, s)?.blocked ?? '', /Unload your bundle/)
  }
})

test('a late E after another player takes the drop never starts a second swing', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { a, s } = t
    const site = patches.find((q) => q.tool === tool)!
    t.by('a', site)
    a.hand = { kind: tool, id: ++s.serial }
    t.ok('a', 'click', { choice: site.id })
    t.advance(tune.chopDelay)
    assert.equal(target(a, s)?.kind, 'drop')
    t.by('b', s.dropped[0], 0, 0.8)
    t.ok('b', 'e')
    t.ok('a', 'e', {}, a.yaw, 0)
    assert.equal(s.dropped.length, 0)
    assert.equal(s.patches[site.id], site.capacity - 1)
    t.ok('a', 'click', { choice: site.id }, a.yaw, 0)
    assert.equal(s.patches[site.id], site.capacity - (tool === 'axe' ? 1 : 2))
    assert.equal(!!s.timber[site.id]?.fall, tool === 'axe')
  }
})

test('the cutter can keep swinging while a teammate fills a bundle and leaves the fifth piece', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { a, b, s } = t
    const site = patches.find((q) => q.tool === tool)!
    t.by('a', site, 0, 2)
    a.hand = { kind: tool, id: ++s.serial }
    for (let i = 0; i <= tune.capacity; i++) {
      if (i === 1 && tool === 'axe') t.fellNotched('a', site)
      t.ok('a', 'click', { choice: site.id }, tool === 'axe' && i ? a.yaw : 0.81, tune.chopDelay)
      const piece = s.dropped[0]
      assert.equal(piece.source, site.id)
      t.by('b', piece, 0, 0.8)
      t.advance(tune.flight)
      if (i < tune.capacity) t.ok('b', 'e')
      else t.send('b', 'e')
    }
    assert(b.hand?.kind === 'bundle')
    assert.deepEqual(b.hand.items, Array(tune.capacity).fill(site.item))
    assert.equal(s.dropped.length, 1)
    assert.equal(a.hand.kind, tool)
    t.ok('a', 'click', { choice: site.id }, a.yaw, tune.chopDelay)
    assert.equal(s.dropped.length, 2)
  }
})

test('A deliberate tool click gathers only from the named tree or vein. A missed swing never stows it.', () => {
  for (const item of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { s, a } = t
    const site = patches.find((q) => q.tool === item)!
    const choice = site.id
    t.by('a', site, 0, 2)
    a.hand = { kind: item, id: ++s.serial }
    t.ok('a', 'click', { choice: 'wrong' })
    t.ok('a', 'click', { choice }, Math.PI)
    assert.equal(a.hand.kind, item)
    const wolf = spawnEnemy(s, 'wolf', { x: a.x + 0.74, z: a.z - 0.7 })
    t.ok('a', 'click', { choice }, 0)
    assert.equal(a.hand.kind, item)
    t.ok('a', 'click', {}, 0)
    assert.equal(wolf.hp, wolf.maxHp)
    t.advance(250)
    assert(wolf.hp < wolf.maxHp)
    s.enemies = []
    t.advance(1000)
    t.ok('a', 'click', {}, 0)
    assert.equal(a.hand.kind, item)
    assert.equal(s.patches[choice], site.capacity)
    t.ok('a', 'click', { choice })
    assert.equal(a.hand.kind, item)
    assert.equal(s.patches[choice], site.capacity - 1)
    t.ok('a', 'click', { choice })
    assert.equal(s.patches[choice], site.capacity - 1)
    assert.equal(s.dropped.length, 1)
  }
})

test('a teammate can take the last log or ore, with one winner for simultaneous pickups', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const t = new Trial()
    const { a, s } = t
    const site = patches.find((q) => q.tool === tool)!
    t.by('a', site, 0, 2)
    s.patches[site.id] = 1
    a.hand = { kind: tool, id: ++s.serial }
    t.ok('a', 'click', { choice: site.id })
    const drop = s.dropped[0]
    t.by('b', drop, 0.6, 0.36)
    t.advance(tune.flight)
    t.ok('b', 'e', {}, t.b.yaw, 0)
    t.send('a', 'e')
    assert.equal(t.b.hand, drop.item)
    assert.equal(a.hand.kind, tool)
    assert.equal(s.dropped.length, 0)
    assert.equal(s.patches[site.id], 0)
  }
})

test('six-elf stacks overshoot the highest bough, follow a jumping carrier and separate safely on a slap', () => {
  const t = new Trial(6),
    { s } = t
  const high = patches.find((p) => p.id === 'crown3')!
  t.by('f', high, 1.36, -0.34)
  assert.match(t.send('f', 'e')!, /Stack/)
  for (let i = 4; i >= 0; i--) {
    const me = t.ids[i],
      other = s.players[t.ids[i + 1]]
    t.by(me, other, 0.8, 0)
    t.ok(me, 'lift')
    assert.equal(other.on, me)
  }
  assert(s.players.f.y > 8)
  t.by('a', high, 0, 1.7)
  t.ok('a', 'jump')
  t.step(8)
  assert(s.players.f.y > 9 && s.players.f.z === t.a.z)
  assert.match(t.send('f', 'e', {}, 0)!, /Too high/)
  assert.equal(s.players.f.hand, null)
  assert.equal(s.patches[high.id], high.capacity)
  t.step(25)
  t.ok('f', 'lift')
  assert.equal(s.players.f.on, '')
  t.by('f', t.a, 0, 0.84)
  t.ok('f', 'f')
  t.advance(tune.windup)
  for (const p of Object.values(s.players)) {
    assert.equal(p.on, '')
    assert.equal(p.y, 0)
    assert.equal(p.hp, 100)
  }
})

test('a stack carrier needs both hands until the upper elf is lowered', () => {
  const t = new Trial(),
    { a, b, s } = t
  t.by('a', { x: 0, z: 4 }, 0, 0)
  t.by('b', a, 0, -1.1)
  const item = { id: ++s.serial, kind: 'bow' as const }
  a.pack[0] = item
  t.ok('a', 'lift', {}, 0)
  assert.equal(b.on, a.id)
  assert.match(t.send('a', 'equip', { qty: 1 })!, /Lower/)
  assert.equal(a.hand, null)
  assert.equal(a.pack[0], item)
  t.ok('a', 'lift')
  t.ok('a', 'equip', { qty: 1 })
  assert.equal(b.on, '')
  assert.equal(a.hand, item)
})

test('a physical sled loads 16 units, seats two riders, pushes and unloads at the chest without consuming rider slots', () => {
  const t = new Trial(4),
    { s, a, b } = t
  s.owned.push('sled')
  s.stock.wood = 3
  s.stock.stick = 1
  t.by('a', bench)
  t.ok('a', 'craft', { choice: 'sled' })
  assert.equal(a.hand?.kind, 'sled')
  assert.equal(s.sleds.length, 0)
  t.by('a', { x: -1.7, z: 6 }, 0, 0)
  t.ok('a', 'e', {}, 0)
  const v = s.sleds[0]
  assert(v)
  for (let i = 0; i < 4; i++) {
    a.hand = { kind: 'bundle', id: ++s.serial, items: ['ore', 'wood', 'wood', 'wood'] }
    t.ok('a', 'e')
  }
  assert.equal(cargoSize(v), 16)
  a.hand = { kind: 'bundle', id: ++s.serial, items: ['ice'] }
  assert.match(t.send('a', 'e', {}, 0, 150)!, /full/)
  t.ok('a', 'x')
  for (const id of ['b', 'c', 'd']) {
    t.by(id, v, 1.6, 0)
    if (id === 'd') assert.match(t.send(id, 'ride')!, /Both/)
    else t.ok(id, 'ride')
  }
  t.ok('a', 'push')
  assert.equal(v.riders.length, 2)
  assert.equal(v.pusher, a.id)
  assert.equal(cargoSize(v), 16)
  follow(t, [{ x: chest.x, z: 0 }])
  assert(dist(v, chest) < 5.6)
  assert.equal(target(a, s)?.kind, 'sled')
  t.ok('a', 'e')
  assert.equal(cargoSize(v), 0)
  assert.equal(s.stock.wood, 12)
  assert.equal(s.stock.ore, 4)
  assert.equal(b.sled, v.id)
  t.game.disconnect('b', s.now + 1)
  assert.deepEqual(v.riders, ['c'])
  t.ok('a', 'push')
  assert.equal(v.pusher, '')
  t.game.join('b', s.now + 50)
  t.next()
  assert.equal(s.sleds[0], v)
  assert.equal(v.riders.length, 0)
  assert.equal(s.stock.ore, 4)
})

test('a pusher outruns a walking elf on level snow, while seated elves can only inch along', () => {
  for (const key of ['ride', 'push'] as const) {
    const t = new Trial()
    const { s, a } = t
    const start = { x: -12, z: 13 }
    const v = {
      ...start,
      id: ++s.serial,
      riders: [],
      pusher: '',
      yaw: Math.PI / 2,
      vx: 0,
      vz: 0,
      cargo: Array.from({ length: 4 }, () => ({
        id: ++s.serial,
        kind: 'bundle' as const,
        items: Array(4).fill('wood'),
      })),
    }
    s.sleds.push(v)
    t.by('a', start, -1.45, 0)
    t.ok('a', key)
    for (let i = 0; i < tune.hz; i++) {
      t.game.input(a.id, { round: s.round, seq: ++t.sequence, yaw: a.yaw, x: 1, z: 0 }, s.now)
      t.step()
    }
    assert.equal(cargoSize(v), tune.sledCapacity)
    const travel = v.x - start.x
    if (key === 'push') assert(travel > tune.speed)
    else assert(travel > 1 && travel < tune.speed / 2)
  }
})

test('a loaded two-rider sled can steer down the central shortcut faster than carrying a bundle on foot', () => {
  const course = [...routes.timber, ...routes[valley.runGate]]
  const t = new Trial(),
    { s } = t
  const v = {
    ...course[0],
    yaw: Math.PI,
    riders: [] as string[],
    pusher: '',
    id: 77,
    vx: 0,
    vz: 0,
    cargo: Array.from({ length: 4 }, (_, i) => ({
      id: 90 + i,
      kind: 'bundle' as const,
      items: Array(4).fill('wood'),
    })),
  }
  s.sleds.push(v)
  for (const id of t.ids) {
    t.by(id, v, id === 'a' ? 1 : -1, 0)
    t.ok(id, 'ride')
  }
  t.step()
  assert.equal(cargoSize(v), 16)
  const ride = follow(t, course.slice(1), 'a', 3.6)
  assert.equal(cargoSize(v), 16)
  const q = new Trial()
  q.by('a', course[0], 0, 0)
  q.a.hand = { kind: 'bundle', id: 81, items: ['wood', 'wood', 'wood', 'wood'] }
  const foot = follow(q, course.slice(1))
  assert(ride < foot, 'sled ' + ride + 's vs feet ' + foot + 's')
})

test('only dusk supplies wild wisps, in every weather; uncollected lights vanish but stored wisps stay', () => {
  for (const weather of ['sun', 'storm', 'snow', 'fog'] as const) {
    const t = new Trial(),
      { s } = t
    s.weather = weather
    s.orders = [{ day: 1, kind: 'console', qty: 3, done: 0 }]
    s.stock.wisp = 1
    const raw = () => patches.filter((p) => p.item === 'wisp' && s.patches[p.id])
    assert.equal(wispNeed(s), 3)
    assert.equal(wispMissing(s), 2)
    t.game.advance(s.deadline - tune.duskStart - 1)
    assert.equal(raw().length, 0)
    assert.equal(s.enemies.length, 0)
    t.advance(1)
    assert(s.dusk)
    assert(raw().length >= 2)
    assert(s.enemies.some((e) => e.kind === 'wolf'))
    const w = raw()[0]
    t.by('a', w, 0, 0)
    t.ok('a', 'e')
    t.by('a', chest)
    t.ok('a', 'e')
    assert.equal(s.stock.wisp, 2)
    t.bell()
    assert.equal(raw().length, 0)
    assert.equal(s.enemies.length, 0)
    t.reveal()
    t.unanimous()
    assert.equal(s.stock.wisp, 2)
    assert.equal(raw().length, 0)
    assert.equal(s.enemies.length, 0)
  }
})

test('a lit star leaves the dusk threat and the full shift playable', () => {
  const t = new Trial(),
    { s } = t
  for (const o of s.orders) o.done = o.qty
  assert(starLit(s))
  t.game.advance(s.deadline - tune.duskStart)
  assert(starLit(s))
  assert(s.enemies.length > 0)
  assert.equal(s.phase, 'working')
  assert(s.deadline > s.now)
})

test('A full shelf leaves refused cargo on the runner and still unloads the raw supplies beneath it', () => {
  const t = new Trial()
  const { s, a } = t
  const lower = { kind: 'car' as const, wrap: 'ribbon' as const, id: ++s.serial }
  const upper = { kind: 'axe' as const, id: ++s.serial }
  const log = { kind: 'bundle' as const, items: ['wood' as const], id: ++s.serial }
  const ice = { kind: 'bundle' as const, items: ['ice' as const], id: ++s.serial }
  s.shelf = Array.from({ length: tune.shelf - 1 }, () => ({ kind: 'car', id: ++s.serial }))
  s.sleds.push({
    x: -5.2,
    z: -2.59,
    vx: 0,
    vz: 0,
    id: ++s.serial,
    yaw: 2.373,
    riders: [],
    pusher: '',
    cargo: [log, lower, upper, ice],
  })
  const v = s.sleds[0]
  t.by('a', v, 1.3, 0.37)
  assert.equal(target(a, s)?.kind, 'sled')
  const wood = s.stock.wood
  assert.match(t.send('a', 'e', {}, a.yaw, 150)!, /shelf full/)
  assert.equal(s.shelf.at(-1), upper)
  assert.deepEqual(v.cargo, [lower])
  assert.equal(s.stock.wood, wood + 1)
  assert.equal(s.stock.ice, 1)
  const receipt = v.unloadedAt
  assert.equal(receipt, s.now)
  assert.match(t.send('a', 'e', {}, a.yaw, 150)!, /shelf full/)
  assert.equal(receipt, v.unloadedAt)
  s.shelf.shift()
  t.ok('a', 'e')
  assert.equal(s.shelf.at(-1), lower)
  assert.equal(s.shelf.length, tune.shelf)
  assert(!v.cargo.length)
  assert.equal(s.stock.wood, wood + 1)
})

test('climbing down, lowering and losing a connection leave separate standing positions', () => {
  for (const mode of ['rider', 'base', 'disconnect'] as const) {
    const t = new Trial(),
      { a, b, s } = t
    t.by('a', { x: 1, z: 4 }, 0, 0)
    t.by('b', a, 0, -1.21)
    t.ok('a', 'lift')
    assert.equal(b.on, a.id)
    t.step(10)
    if (mode === 'disconnect') {
      t.game.disconnect('b', s.now)
      t.game.join('b', s.now + 120)
    } else t.ok(mode === 'rider' ? 'b' : 'a', 'lift')
    t.step(20)
    assert.equal(b.on, '')
    assert.equal(b.y, 0)
    assert(dist(a, b) > 0.69 && free(b, tune.radius, s), 'overlap after ' + mode)
  }
})

test('a clear landing is visible to both elves even if they turned during the lift', () => {
  const t = new Trial(),
    { a, b } = t
  for (let i = 0; i <= 12; ++i) {
    t.by('a', { x: 0, z: 5 }, 0, 0)
    t.by('b', a, 0, -1.1)
    t.ok('a', 'lift')
    a.yaw = 0.2
    b.yaw = a.yaw + (i * Math.PI) / 6
    t.ok('a', 'lift')
    for (const { yaw } of [a, b]) {
      const across = (b.x - a.x) * Math.cos(yaw) + (b.z - a.z) * Math.sin(yaw)
      assert(Math.abs(across) > 0.7)
    }
  }
})

test('taking a sled by the handles cannot snap the riders and cargo through the fence', () => {
  const t = new Trial()
  const { s, a, b } = t
  t.by('a', { x: 19.62, z: 16 }, 0, 0)
  a.hand = { kind: 'sled', id: ++s.serial }
  t.ok('a', 'e', {}, Math.PI / 2)
  const v = s.sleds[0]
  v.cargo.push({ kind: 'car', wrap: 'ribbon', id: ++s.serial })
  t.by('b', v, -1.3, 0)
  t.ok('b', 'ride')
  t.step()
  t.by('a', v, -0.15, 0)
  const parked = structuredClone(v)
  assert.match(t.send('a', 'push')!, /Runners blocked/)
  t.step()
  assert.deepEqual(v, parked)
  assert(b.x < 23 && !a.pushing)
  t.by('a', v, -1.52, 0)
  t.ok('a', 'push')
  t.step()
  assert(a.pushing && v.x < 23 && b.x < 23)
  assert.deepEqual(v.cargo, parked.cargo)
})

test('three elves can hike up from Wisp Fen and pick both uphill-facing boughs', () => {
  const t = new Trial(3)
  const west = patches.find((p) => p.id === 'fenWest')!
  const east = patches.find((p) => p.id === 'fenEast')!
  assert.notEqual(west.trunk, east.trunk)
  for (const [i, id] of t.ids.entries()) t.by(id, fen, 0, -1.25 * i)
  t.ok('b', 'lift', {}, 0)
  t.ok('a', 'lift', {}, 0)
  const ice = { ...pond, w: pond.r, d: pond.r }
  for (const spot of [west, east]) {
    assert(spot.trunk && elevation(spot.x, spot.z) > elevation(spot.trunk.x, spot.trunk.z))
    assert.equal(spot.high, 2)
    const goal = { x: spot.x - 1.5, z: spot.z }
    const path = pathTo(t.a, goal, 0.5, (a, b, r) => crossesBox(a, b, ice, r))
    assert(path.length > 0)
    follow(t, [...path, goal])
    t.ok('c', 'e', {}, bearing(t.a, spot))
    assert.equal(t.s.patches[spot.id], spot.capacity - 1)
  }
  const item = t.s.players.c.hand
  assert(item?.kind === 'bundle')
  assert.deepEqual(item.items, ['cone', 'cone'])
})

test('Timber Run has two boughs for stacks of two and three elves', () => {
  const wood = patches.find((p) => p.id === 'wood')!
  const boughs = patches.filter((p) => p.trunk === coneSpruce)
  assert.deepEqual(boughs.map((p) => p.high), [1, 2])
  for (let n = 2; n <= 6; n++) {
    const t = new Trial(n),
      { s, ids } = t
    const top = ids[n - 1]
    for (let i = 0; i < n; i++) t.by(ids[i], { x: 3, z: 15 }, 0, -1.28 * i)
    for (let i = n - 2; i >= 0; i--) t.ok(ids[i], 'lift', {}, 0)
    const original = s.patches.wood
    t.by('a', wood)
    t.step()
    assert.match(t.send(top, 'e', {}, 0)!, /Climb down/)
    assert.equal(s.patches.wood, original)
    assert.equal(s.players[top].hand, null)
    for (const bough of boughs) {
      if (n - 1 <= bough.high!) continue
      t.by('a', bough)
      t.step()
      assert.match(t.send(top, 'e', {}, 0)!, /Too high/)
      assert.equal(s.players[top].hand, null)
    }
    const spot = boughs.find((p) => p.high === n - 1)
    if (!spot) continue
    const current = s.patches[spot.id]
    t.by('a', spot, 1, -1.19)
    t.step()
    t.ok(top, 'e', {}, bearing(t.a, spot))
    assert.equal(s.patches[spot.id], current - 1)
    const item = t.s.players[top].hand
    assert(item?.kind === 'bundle')
    assert.deepEqual(item.items, ['cone'])
    assert.equal(t.a.hand, null)
    t.ok(top, 'x')
    const falling = s.dropped[0]
    assert.equal(falling.height, (n - 1) * tune.liftHeight)
    assert.equal(falling.item.id, item.id)
    assert.equal(dist(falling, t.a), 0)
    t.ok('a', 'lift', {}, 0, 0)
    t.advance(flightTime(falling) - 1)
    assert.notEqual(target(t.a, s)?.kind, 'drop')
    t.advance(1)
    assert.equal(target(t.a, s)?.kind, 'drop')
    t.ok('a', 'e', {}, 0, 0)
    assert.deepEqual(t.a.hand, item)
    assert.equal(s.dropped.length, 0)
  }
})
