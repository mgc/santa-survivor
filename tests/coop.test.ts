import { stage } from '../src/game/orders.ts'
import { craft, queue } from '../src/game/machine.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as A from '@automerge/automerge'
import { Shift } from '../src/game/shift.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { perched } from '../src/game/crows.ts'
import { contact, detonate, fire, strike } from '../src/game/damage.ts'
import { crowFall } from '../src/game/crow-flight.ts'
import { launch } from '../src/game/bow.ts'
import { Practice } from '../src/game/practice.ts'
import { practiceKits } from '../src/game/duel.ts'
import { edit } from '../src/game/designs.ts'
import { use } from '../src/game/interaction.ts'
import { newElf } from '../src/game/player.ts'
import { timberSites, timberPose, alongBole } from '../src/game/timber.ts'
import { bearing } from '../src/game/geometry.ts'
import {
  selectValley,
  bench,
  snackbar,
  oreVeins,
  stickTrees,
  smallTrees,
  patches,
  type Patch,
} from '../src/game/yard.ts'
import { createDoc, Projection, type GameDoc } from '../src/coop/state.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'

selectValley(1)

function room() {
  const game = new Shift(42, 1)
  game.join('red', 100)
  game.join('blue', 100)
  for (const id of ['red', 'blue']) game.press(id, { round: 0, key: 'ready', seq: 1, yaw: 0 }, 101)
  game.localSeat = 'red'
  return game
}
function peer(doc: A.Doc<GameDoc>) {
  const replica = new Shift(42, 1),
    projection = new Projection()
  replica.coordinator = false
  replica.localSeat = 'blue'
  projection.read(replica, doc, 101, true)
  return { replica, projection }
}
function commit(doc: A.Doc<GameDoc>, projection: Projection, game: Shift) {
  const edits = projection.changes(game)
  return A.change(doc, (d) => {
    for (const edit of edits) edit(d)
  })
}

test('one guest can restart for the crew and late edits stay in the old campaign', () => {
  const host = room()
  const round = host.s.round
  const red = new Projection()
  red.remember(host)
  const start = A.from(createDoc(host, 'red'))
  const { replica, projection: blue } = peer(start)
  replica.press('blue', { key: 'restart', round, seq: 2, yaw: 0 }, 102)
  assert.equal(replica.s.phase, 'working')
  const request = commit(A.clone(start), blue, replica)
  red.read(host, request, 103)
  host.step(104)
  assert.equal(host.s.phase, 'waiting')
  const lobby = commit(request, red, host)

  const late = peer(start)
  late.replica.s.stock.wood += 10
  late.replica.s.players.blue.hand = { kind: 'bow', id: ++late.replica.s.serial }
  late.replica.press('blue', { key: 'restart', round, seq: 3, yaw: 0 }, 105)
  const merged = A.merge(lobby, commit(start, late.projection, late.replica))
  blue.read(replica, merged, 106)
  assert.equal(replica.s.phase, 'waiting')
  assert.equal(replica.s.round, round + 1)
  assert.equal(replica.s.restartRound, undefined)
  assert.deepEqual(replica.s.stock, host.s.stock)
  for (const id of ['red', 'blue']) {
    const p = replica.s.players[id]
    assert(p.connected && !p.ready)
    assert.equal(p.i, host.s.players[id].i)
    assert.equal(p.hand, null)
  }
  assert.equal(merged.coordinator, 'red')
})

test('two peers retrieving the same trap converge on one owner during another defense hit', () => {
  const host = room()
  const s = host.s
  const trap = {
    kind: 'trap' as const,
    id: ++s.serial,
    x: 10,
    z: 6,
    hp: 85,
    yaw: 0,
    hitAt: 0,
    fireAt: 0,
  }
  s.defenses.push(trap, { ...trap, id: ++s.serial, x: 15, kind: 'turret' })
  const start = A.from(createDoc(host, 'red'))
  const red = new Projection()
  red.remember(host)
  const { replica, projection: blue } = peer(start)
  for (const [game, id] of [
    [host, 'red'],
    [replica, 'blue'],
  ] as const) {
    const p = game.s.players[id]
    Object.assign(p, { x: 10, z: 7.4, yaw: 0 })
    use(p, game.s)
    assert.equal(p.hand?.id, trap.id)
  }
  s.defenses[0].hp -= 60
  const other = commit(A.clone(start), blue, replica)
  const merged = A.merge(commit(start, red, host), other)
  for (const [projection, game] of [
    [red, host],
    [blue, replica],
  ] as const) {
    projection.read(game, merged, 201)
    assert.deepEqual(
      game.s.defenses.map((d) => [d.kind, d.hp]),
      [['turret', 25]],
    )
    assert.equal(Object.values(game.s.players).filter((p) => p.hand?.id === trap.id).length, 1)
  }
})

test('starting practice at the same time a guest picks the shotgun keeps the chosen weapon', () => {
  const host = new Practice(),
    guest = new Practice()
  host.reset(false)
  for (const id of ['red', 'blue']) {
    host.shift.join(id, 100)
    host.outfit(id)
  }
  const red = new Projection(),
    blue = new Projection()
  const start = A.from(createDoc(host.shift, 'red'), { actor: 'ff' })
  red.remember(host.shift)
  blue.read(guest.shift, start, 100, true)
  const round = host.shift.s.round
  guest.shift.s.serial = 1000
  guest.command('blue', { round, kit: practiceKits.indexOf('shotgun') })
  host.command('red', { round, start: true })
  const picking = commit(A.clone(start, { actor: '01' }), blue, guest.shift)
  const playing = commit(start, red, host.shift)
  const merged = A.merge(playing, picking)
  for (const [projection, practice] of [[red, host], [blue, guest]] as const) {
    projection.read(practice.shift, merged, 103)
    const s = practice.shift.s
    assert.equal(s.drill, 'live')
    assert.equal(s.trial?.kits.blue, 'shotgun')
    assert.equal(s.players.blue.hand?.kind, 'shotgun')
  }
})

test('moving characters and a carried barrel produce no document operations', () => {
  const g = room(),
    s = g.s,
    p = s.players.red
  const enemy = spawnEnemy(s, 'bear', { x: 12, z: 12 })
  s.barrels[0].carrier = p.id
  const doc = createDoc(g, p.id)
  assert.equal('now' in doc.world, false)
  assert.equal('x' in doc.world.players.red, false)
  assert.equal('x' in doc.enemies[enemy.id], false)
  assert.equal('x' in doc.world.barrels[0], false)
  const projection = new Projection()
  projection.remember(g)
  for (let i = 0; i < 300; i++) {
    s.now += 33
    p.x += 0.1
    p.yaw += 0.04
    enemy.z += 0.1
    s.barrels[0].x = p.x
    assert.equal(projection.changes(g).length, 0)
  }
})
test('unchanged poses stay silent, stale poses are ignored and a periodic pose repairs a lost stop', () => {
  const g = room(),
    stream = new MotionStream(),
    incoming = new MotionStream()
  const { replica } = peer(A.from(createDoc(g, 'red')))
  const send = () => stream.frame(g, 'red', beforeStep(g.s))
  const first = send()!
  g.s.now += 33
  assert.equal(send(), undefined)
  g.s.players.red.x += 1
  const moved = send()!
  assert(!moved.enemies)
  incoming.receive(replica, moved, 'red')
  incoming.receive(replica, first, 'red')
  assert.equal(replica.s.players.red.x, 3.51)
  g.s.players.red.x = 7
  send()
  g.s.now += 1600
  incoming.receive(replica, send()!, 'red')
  assert.equal(replica.s.players.red.x, 7)
})
test('concurrent damage and stock changes add up and a dead enemy stays gone', () => {
  const g = room()
  spawnEnemy(g.s, 'wolf', { x: 2, z: 9 })
  const base = A.from(createDoc(g, 'red'))
  function attack(n: number) {
    const { replica, projection } = peer(base)
    strike(replica.s, replica.s.enemies[0], n, replica.s.players.blue)
    replica.s.stock.wood += 2
    return commit(A.clone(base), projection, replica)
  }
  const result = A.merge(attack(53), attack(45))
  const { replica } = peer(result)
  assert.equal(replica.s.enemies.length, 0)
  assert.equal(replica.s.stock.wood, g.s.stock.wood + 4)
  assert.equal(Object.values(result.enemies)[0].damage.value, 98)
})
test('two concurrent half-points survive a co-op merge on the enemy and both scorecards', () => {
  const g = room()
  const bear = spawnEnemy(g.s, 'bear', { x: 0, z: 6 })
  const base = A.from(createDoc(g, 'red'))
  const attack = (id: string) => {
    const { replica, projection } = peer(base)
    strike(replica.s, replica.s.enemies[0], 1.5, replica.s.players[id])
    return commit(A.clone(base), projection, replica)
  }
  const { replica, projection } = peer(A.merge(attack('blue'), attack('red')))
  assert.equal(replica.s.enemies[0].hp, bear.maxHp - 3)
  assert.equal(replica.s.stats.red.damage, 1.5)
  assert.equal(replica.s.stats.blue.damage, 1.5)
  assert.deepEqual(projection.changes(replica), [])
})

test('an arrow released as another player resets cannot enter the next fight', () => {
  const base = A.from(createDoc(room(), 'red'))
  const { replica, projection } = peer(base)
  const s = replica.s
  const a = launch(s, s.players.blue, s.now)
  a.id = ++s.serial
  s.arrows[a.id] = a
  const shot = commit(A.clone(base), projection, replica)
  const retry = peer(base)
  retry.replica.s.round++
  const reset = commit(A.clone(base), retry.projection, retry.replica)
  for (const [first, second] of [
    [shot, reset],
    [reset, shot],
  ]) {
    const merged = A.merge(A.clone(first), A.clone(second))
    assert.deepEqual(peer(merged).replica.s.arrows, {})
  }
})
test('a concurrent takeoff cannot bring shot crows back or carry a kill into a retry', () => {
  const g = room()
  g.s.crows = [0, 1, 2].map(perched)
  g.s.trial = { kind: 'crows', score: 0, goal: 3, kits: {} }
  const base = A.from(createDoc(g, 'red'))
  function change(edit: (s: Shift['s']) => void) {
    const { replica, projection } = peer(base)
    edit(replica.s)
    return commit(A.clone(base), projection, replica)
  }
  const rise = change((s) => {
    for (const c of s.crows) Object.assign(c, { mode: 'rise', start: s.now, end: s.now + 1500 })
  })
  const shot = (id: number) =>
    change((s) => {
      s.crows = s.crows.filter((c) => c.id !== id)
    })
  const kills = A.merge(A.merge(shot(1), shot(1)), shot(0))
  const flight = A.merge(A.clone(rise), A.clone(kills))
  const survivors = peer(flight).replica.s.crows
  assert.deepEqual(survivors, [rise.world.crows[2]])
  assert.deepEqual(peer(A.merge(A.clone(kills), rise)).replica.s.crows, survivors)
  const retry = change((s) => {
    s.round++
  })
  assert.deepEqual(peer(A.merge(retry, kills)).replica.s.crows, g.s.crows)
})
test('a refund racing a snowflake purchase cancels only the broken branch on both peers', () => {
  const g = room()
  g.s.made = 12
  g.advance(g.s.deadline)
  g.advance(g.s.deadline)
  assert.equal(g.s.phase, 'snowflake')
  const red = g.s.players.red
  assert.equal(edit(g.s, red, 'barricade', false), undefined)
  assert.equal(edit(g.s, red, 'walk', false), undefined)
  const base = A.from(createDoc(g, 'red'))
  const refund = peer(base)
  const purchase = peer(base)
  const a = refund.replica.s,
    b = purchase.replica.s
  assert.equal(edit(a, a.players.red, 'walk', true), undefined)
  assert.equal(edit(b, b.players.blue, 'sled', false), undefined)
  const left = commit(A.clone(base), refund.projection, refund.replica)
  const right = commit(A.clone(base), purchase.projection, purchase.replica)
  for (const [first, second] of [
    [left, right],
    [right, left],
  ]) {
    const merged = A.merge(A.clone(first), A.clone(second))
    const { replica, projection } = peer(merged)
    replica.localSeat = 'red'
    replica.coordinator = true
    replica.step(replica.s.now + 33)
    const synced = peer(commit(merged, projection, replica)).replica.s
    for (const s of [replica.s, synced]) {
      assert.deepEqual(s.chosen, { barricade: 'Red' })
      assert.equal(s.bank, g.s.tally!.bank - 1)
    }
  }
})

test('two stations spending the last log converge without displaying negative stock', () => {
  const g = room()
  g.s.owned.push('mechanical', 'pickaxe', 'barricade')
  Object.assign(g.s.stock, { wood: 1, ore: 1, stick: 1 })
  const base = A.from(createDoc(g, 'red'))
  const mill = peer(base)
  const bench = peer(base)
  mill.replica.localSeat = 'red'
  mill.replica.coordinator = true
  mill.replica.s.serial = 1000
  bench.replica.s.serial = 2000
  // Each buyer still sees the last log. Check convergence without making
  // either player's local input wait for permission from the other.
  queue(mill.replica.s, 'robot')
  const s = bench.replica.s
  craft(s, s.players.blue, 'barricade')
  assert.equal(mill.replica.s.mill.running?.kind, 'robot')
  assert.equal(s.players.blue.hand?.kind, 'barricade')
  const red = commit(A.clone(base), mill.projection, mill.replica)
  const blue = commit(A.clone(base), bench.projection, bench.replica)
  const left = peer(A.merge(A.clone(red), A.clone(blue))).replica.s
  const right = peer(A.merge(blue, red)).replica.s
  assert.equal(left.stock.wood, 0)
  assert.deepEqual(left.stock, right.stock)
  assert.deepEqual(left.mill, right.mill)
  assert.deepEqual(left.players.blue.hand, right.players.blue.hand)
})
test('two optimistic grabs of one tool converge on one hand', () => {
  const g = room()
  g.s.shelf.push({ kind: 'axe', id: 72 })
  const base = A.from(createDoc(g, 'red'))
  function claim(id: string) {
    const { replica, projection } = peer(base)
    replica.s.players[id].hand = replica.s.shelf.pop()!
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(claim('red'), claim('blue'))
  const { replica } = peer(merged)
  assert.equal(replica.s.shelf.length, 0)
  assert.deepEqual(
    Object.values(replica.s.players)
      .filter((p) => p.hand?.id === 72)
      .map((p) => p.id),
    [merged.owners[72]],
  )
})
test('only coordinator settles the day, then the peer receives new clock, roster and orders', () => {
  const g = room(),
    out = new Projection()
  out.remember(g)
  let doc = A.from(createDoc(g, 'red'))
  const { replica, projection } = peer(doc)
  const bell = g.s.deadline
  replica.step(bell)
  assert.equal(replica.s.phase, 'working')
  g.step(bell)
  doc = commit(doc, out, g)
  projection.read(replica, doc, bell)
  assert.equal(replica.s.phase, 'tally')
  g.step(g.s.deadline)
  assert.equal(g.s.phase, 'snowflake')
  for (const id of ['red', 'blue'])
    g.press(id, { round: g.s.round, key: 'ready', seq: 2, yaw: 0 }, g.s.now)
  doc = commit(doc, out, g)
  projection.read(replica, doc, g.s.now)
  assert.equal(replica.s.day, 2)
  assert.deepEqual(replica.s.orders, g.s.orders)
  assert.equal(replica.s.players.blue.z, newElf(1, 'blue', 2).z)
  assert.equal(replica.s.players.blue.x, g.s.players.blue.x)
  assert.equal(replica.s.players.blue.z, g.s.players.blue.z)
  assert.equal(replica.s.deadline, g.s.deadline)
})

test('concurrent deliveries credit both parcels against one order', () => {
  const base = A.from(createDoc(room(), 'red'))
  function deliver(id: number) {
    const { replica, projection } = peer(base)
    assert(stage(replica.s, { id, kind: 'car', wrap: 'basic' }))
    return commit(A.clone(base), projection, replica)
  }
  const { replica, projection } = peer(A.merge(deliver(73), deliver(74)))
  assert.equal(replica.s.delivered, 2)
  assert.equal(replica.s.orders[0].done, 2)
  assert.equal(projection.changes(replica).length, 0)
})

function sledRoom() {
  const game = room()
  game.join('green', game.s.now)
  game.s.sleds.push({
    id: 73,
    x: 0,
    z: 7,
    yaw: 0,
    vx: 0,
    vz: 0,
    pusher: '',
    riders: [],
    cargo: [],
  })
  return A.from(createDoc(game, 'red'))
}

// Fork the same heads, giving each elf a chance to act before seeing a peer's change.
function boardAt(doc: A.Doc<GameDoc>, id: string, key: 'ride' | 'push') {
  const { replica, projection } = peer(doc)
  replica.localSeat = id
  const s = replica.s
  Object.assign(s.players[id], { x: 0, z: 8.45, yaw: 0 })
  assert.equal(replica.press(id, { round: s.round, seq: 1, key, yaw: 0 }, s.now), undefined)
  return commit(A.clone(doc), projection, replica)
}

test('simultaneous V presses merge into separate seats on a single sled', () => {
  const base = sledRoom()
  const red = boardAt(base, 'red', 'ride')
  const blue = boardAt(base, 'blue', 'ride')
  const merged = A.merge(A.clone(red), blue)
  const reversed = A.merge(A.clone(blue), red)
  assert.equal(merged.world.sleds.length, 1)
  assert.deepEqual(merged.world.sleds[0].riders, reversed.world.sleds[0].riders)
  assert.deepEqual([...merged.world.sleds[0].riders].sort(), ['blue', 'red'])
  const { replica, projection } = peer(merged)
  replica.step(134)
  const { players, sleds } = replica.s
  assert.equal(players.red.sled, sleds[0].id)
  assert.equal(players.blue.sled, sleds[0].id)
  assert.ok(Math.abs(players.red.x - players.blue.x) > 0.79)
  assert.equal(projection.changes(replica).length, 0)
})

test('riding, pushing and loading merge independently, G releases only the handles', () => {
  const base = sledRoom()
  const rider = boardAt(base, 'red', 'ride')
  const pusher = boardAt(base, 'blue', 'push')
  const { replica, projection } = peer(base)
  const cargo = { id: 74, kind: 'axe' as const }
  replica.s.sleds[0].cargo.push(cargo)
  const load = commit(A.clone(base), projection, replica)
  const merged = A.merge(A.merge(rider, pusher), load)
  assert.equal(merged.world.sleds.length, 1)
  assert.equal(merged.world.sleds[0].pusher, 'blue')
  assert.deepEqual(merged.world.sleds[0].riders, ['red'])
  const released = boardAt(merged, 'blue', 'push')
  assert.equal(released.world.players.blue.sled, 0)
  assert.equal(released.world.players.blue.pushing, false)
  assert.equal(released.world.sleds[0].pusher, '')
  assert.deepEqual(released.world.sleds[0].riders, ['red'])
  assert.deepEqual(released.world.sleds[0].cargo, [cargo])
})

test('simultaneous claims cannot leave a third rider or a second pusher attached', () => {
  for (const key of ['ride', 'push'] as const) {
    const base = key === 'ride' ? boardAt(sledRoom(), 'green', 'ride') : sledRoom()
    const merged = A.merge(boardAt(base, 'blue', key), boardAt(base, 'red', key))
    const { replica, projection } = peer(merged)
    const { players, sleds } = replica.s
    assert.equal(sleds.length, 1)
    const v = sleds[0]
    const taken = key === 'ride' ? v.riders : [v.pusher]
    assert.equal(taken.length, key === 'ride' ? 2 : 1)
    if (key === 'ride') assert.equal(taken[0], 'green')
    const winner = taken.at(-1)!
    const loser = winner === 'red' ? 'blue' : 'red'
    assert.equal(players[loser].sled, 0)
    assert.equal(players[loser].pushing, false)
    assert.equal(players[loser].y, 0)
    const repaired = commit(merged, projection, replica)
    assert.equal(repaired.world.players[loser].sled, 0)
    const after = boardAt(repaired, winner, key)
    const other = peer(after).replica.s
    assert.equal(other.players[loser].sled, 0)
    assert.deepEqual(other.sleds[0].riders, key === 'ride' ? ['green'] : [])
    assert.equal(other.sleds[0].pusher, '')
  }
})

test('an older pond room preserves the hole and each side of a rescue on upgrade', () => {
  for (const rescued of [false, true]) {
    const game = room()
    const legacy = createDoc(game, 'red')
    const hole = { x: 55, z: -48, at: 70, victim: 'red' }
    const exit = { x: 56.14, z: -48, at: 100 }
    Reflect.deleteProperty(legacy.world, 'iceHoles')
    Reflect.deleteProperty(legacy.world.players.red, 'iceExit')
    Object.assign(legacy.world, { iceHole: rescued ? { ...hole, exit } : hole })
    legacy.world.players.red.hp = rescued ? 50 : 0
    const old = A.from(legacy)
    const { replica, projection } = peer(old)
    const saved = commit(old, projection, replica)
    assert.equal(saved.world.iceHoles.fen?.victim, rescued ? '' : 'red')
    assert.equal(saved.world.iceHoles.fen?.openedAt, hole.at)
    const elf = peer(saved).replica.s.players.red
    assert.equal(elf.x, rescued ? exit.x : hole.x)
  }
})

test('an older room with two copies of a sled recovers its crew and cargo once', () => {
  const split = A.change(sledRoom(), (doc) => {
    const v = doc.world.sleds[0]
    v.riders.push('red')
    v.cargo.push({ id: 81, kind: 'axe' })
    doc.world.players.red.sled = v.id
    doc.world.sleds.push({
      id: v.id,
      riders: [],
      pusher: 'blue',
      unloadedAt: 100,
      cargo: [{ id: 81, kind: 'axe' }],
    })
    doc.world.players.blue.sled = v.id
    doc.world.players.blue.pushing = true
  })
  const { replica, projection } = peer(split)
  assert.equal(replica.s.sleds.length, 1)
  const fixed = commit(split, projection, replica)
  assert.deepEqual(fixed.world.sleds, [
    { id: 73, riders: ['red'], pusher: 'blue', cargo: [{ id: 81, kind: 'axe' }] },
  ])
  const released = boardAt(fixed, 'blue', 'push')
  assert.equal(released.world.sleds[0].pusher, '')
  projection.read(replica, released, 150)
  assert.equal(projection.changes(replica).length, 0)
})

test('a guest drives the handles locally, even when motion arrives before the G change', () => {
  let doc = boardAt(sledRoom(), 'red', 'ride')
  const { replica: blue, projection: guest } = peer(doc)
  const { replica: red, projection: host } = peer(doc)
  red.localSeat = 'red'
  red.coordinator = true
  const out = new MotionStream(),
    incoming = new MotionStream()
  const frame = () => out.frame(blue, 'blue', beforeStep(blue.s))!
  const receive = () => {
    host.read(red, doc, blue.s.now)
    incoming.hydrate(red.s)
  }
  const round = blue.s.round
  Object.assign(blue.s.players.blue, { x: -1.45, z: 7 })
  assert.equal(blue.press('blue', { key: 'push', round, seq: 1, yaw: Math.PI / 2 }, 102), undefined)
  blue.step(135)
  doc = commit(doc, guest, blue)
  incoming.receive(red, frame(), 'red')
  assert.equal(red.s.sleds[0].yaw, 0)
  receive()
  assert.equal(red.s.sleds[0].yaw, Math.PI / 2)
  for (let i = 0; i < 12; i++) {
    const now = blue.s.now + 33
    blue.input('blue', { round, seq: i + 2, x: 0, z: -1, yaw: 0 }, now)
    red.input('red', { round, seq: i + 2, x: 1, z: 0, yaw: 0 }, now)
    blue.step(now)
    incoming.receive(red, frame(), 'red')
    red.step(now)
    assert.deepEqual(red.s.sleds, blue.s.sleds)
    assert.equal(guest.changes(blue).length, 0)
    assert.equal(host.changes(red).length, 0)
  }
  // Reverse the arrival order on release. An old pusher pose must not
  // drive the sled after steering passes to the rider.
  blue.step(blue.s.now + 33)
  const late = frame()
  blue.press('blue', { key: 'push', round, seq: 16, yaw: 0 }, blue.s.now)
  doc = commit(doc, guest, blue)
  receive()
  const v = red.s.sleds[0]
  const released = structuredClone(v)
  incoming.receive(red, late, 'red')
  assert.deepEqual(v, released)
  incoming.receive(red, frame(), 'red')
  red.step(red.s.now + 33)
  assert.ok(v.x > released.x)
  const packet = incoming.frame(red, 'red', beforeStep(red.s))!
  out.receive(blue, packet, 'red')
  assert.deepEqual(blue.s.sleds, red.s.sleds)
  assert.equal(blue.s.players.blue.sled, 0)
  assert.equal(blue.s.players.blue.pushing, false)
})

test('a concurrent pickaxe strike and barrel blast converge on one vein of loose ore', () => {
  const game = room()
  const s = game.s
  const [site] = oreVeins
  s.players.blue.hand = { kind: 'pickaxe', id: ++s.serial }
  const barrel = Object.assign(s.barrels[0], { x: site.x + 3, z: site.z })
  const host = new Projection()
  host.remember(game)
  const base = A.from(createDoc(game, 'red'))
  const { replica, projection } = peer(base)
  replica.s.serial = 1000
  Object.assign(replica.s.players.blue, { x: site.x, z: site.z + 1.8 })
  replica.press('blue', { round: s.round, key: 'click', choice: site.id, yaw: 0, seq: 1 }, 1000)
  const mined = commit(A.clone(base), projection, replica)
  assert.equal(mined.world.patches[site.id], site.capacity - 1)
  detonate(s, barrel)
  const blasted = commit(base, host, game)
  const merged = A.merge(blasted, mined)
  host.read(game, merged, 1010)
  assert.equal(s.patches[site.id], 0)
  assert.equal(s.dropped.length, site.capacity)
  assert.equal(new Set(s.dropped.map((d) => d.item.id)).size, site.capacity)
  const repaired = commit(merged, host, game)
  assert.equal(repaired.world.dropped.length, site.capacity)
  const late = peer(repaired)
  assert.equal(late.replica.s.patches[site.id], 0)
  assert.deepEqual(late.replica.s.dropped, s.dropped)
  assert.equal(late.projection.changes(late.replica).length, 0)
})

test('concurrent trimmings on the delivery tree merge, and the last cut drops just one stick', () => {
  const game = room()
  for (const p of Object.values(game.s.players)) p.hand = { kind: 'axe', id: ++game.s.serial }
  const tree = stickTrees.get('tree')!
  const base = A.from(createDoc(game, 'red'))
  assert.equal(base.world.patches[tree.id], undefined)
  function cut(doc: A.Doc<GameDoc>, id: string, serial: number) {
    const { replica, projection } = peer(doc)
    replica.localSeat = id
    const s = replica.s
    s.serial = serial
    Object.assign(s.players[id], { x: tree.x, z: tree.z + 2 })
    const command = { round: s.round, yaw: 0 }
    replica.press(id, { ...command, seq: 1, key: 'click', choice: tree.id }, 1000)
    return commit(A.clone(doc), projection, replica)
  }
  const first = cut(base, 'red', 100)
  assert.equal(first.world.patches[tree.id], 3)
  const both = A.merge(first, cut(base, 'blue', 200))
  const { replica, projection } = peer(both)
  assert.equal(replica.s.patches[tree.id], 2)
  assert.equal(replica.s.dropped.length, 2)
  const third = cut(both, 'blue', 300)
  const last = A.merge(cut(third, 'red', 400), cut(third, 'blue', 500))
  projection.read(replica, last, 2000)
  assert.equal(replica.s.patches[tree.id], 0)
  assert.equal(replica.s.dropped.length, 4)
  const fixed = commit(last, projection, replica)
  assert.equal(fixed.world.dropped.length, 4)
  const late = peer(fixed)
  assert.deepEqual(late.replica.s.dropped, replica.s.dropped)
  assert.equal(late.replica.s.patches[tree.id], 0)
  assert.equal(late.projection.changes(late.replica).length, 0)
})

// Cone trees have their own drop and replication checks.
const plainSpruce = [...smallTrees.values()].find(
  (tree) => !patches.some((p) => p.trunk?.id === tree.id),
)!
for (const tree of [timberSites[0], plainSpruce])
  test(tree.id + ' concurrent felling, a new coordinator and a contested last piece converge', () =>
    concurrentFelling(tree),
  )

function concurrentFelling(tree: Patch) {
  const game = room()
  game.join('green', 101)
  for (const p of Object.values(game.s.players)) p.hand = { kind: 'axe', id: ++game.s.serial }
  const base = A.from(createDoc(game, 'red'))
  function guestCut(doc: A.Doc<GameDoc>, id: string, serial: number, at: number) {
    const { replica, projection } = peer(doc)
    replica.localSeat = id
    const s = replica.s
    s.serial = serial
    const fall = s.timber[tree.id]?.fall
    const aim = fall ? alongBole(fall.rest, fall.yaw, 1.5) : tree
    const p = Object.assign(s.players[id], {
      x: aim.x + (fall ? 1.55 : 0),
      z: aim.z + (fall ? 0 : 1.7),
    })
    const swing = {
      round: s.round,
      seq: 1,
      yaw: bearing(p, aim),
      key: 'click' as const,
      choice: tree.id,
    }
    replica.press(id, swing, at)
    replica.press(id, swing, at + 5)
    assert.equal(Object.keys(s.axeStrokes).length, 1)
    return commit(A.clone(doc), projection, replica)
  }
  const first = guestCut(base, 'blue', 100, 1000)
  const second = guestCut(base, 'green', 200, 1000)
  const both = A.merge(first, second)
  assert.equal(Object.keys(both.world.axeStrokes).length, 2)
  const host = new Projection()
  host.read(game, both, 1020)
  game.s.serial = 300
  game.advance(1030)
  const falling = commit(both, host, game)
  assert.equal(falling.world.dropped.length, 1)
  assert.equal(falling.cuts?.length, 1)
  assert.equal(falling.world.patches[tree.id], tree.capacity - 1)
  assert.deepEqual(Object.keys(falling.world.axeStrokes), [])
  const fall = game.s.timber[tree.id].fall!
  assert(fall)
  // Animation ticks belong to local physics, never Automerge history.
  for (let at = fall.at; at < fall.impact; at += 33) {
    game.advance(at)
    assert.equal(host.changes(game).length, 0)
  }
  const { replica: successor, projection: next } = peer(falling)
  const incoming = successor.s.timber[tree.id].fall!
  assert.deepEqual(
    timberPose(tree, incoming, fall.at + 1210),
    timberPose(tree, fall, fall.at + 1210),
  )
  successor.coordinator = true
  successor.s.serial = 400
  successor.advance(fall.end)
  const settled = commit(falling, next, successor)
  assert.deepEqual(peer(settled).replica.s.timber[tree.id].fall?.rest, fall.rest)
  const log = alongBole(fall.rest, fall.yaw, 1.5)
  const cutter = Object.assign(successor.s.players.blue, { x: log.x + 1.55, z: log.z })
  for (let i = 0; i < tree.capacity - 2; i++)
    successor.press(
      'blue',
      {
        round: successor.s.round,
        seq: i + 1,
        yaw: bearing(cutter, log),
        key: 'click',
        choice: tree.id,
      },
      5000 + i * 750,
    )
  assert.equal(successor.s.patches[tree.id], 1)
  const oneLeft = commit(settled, next, successor)
  const contested = A.merge(
    guestCut(oneLeft, 'red', 500, 16000),
    guestCut(oneLeft, 'green', 600, 16000),
  )
  next.read(successor, contested, 16030)
  successor.advance(16033)
  const done = commit(contested, next, successor)
  for (const snapshot of [done, A.merge(A.clone(done), A.clone(first))]) {
    const { replica, projection } = peer(snapshot)
    assert.equal(replica.s.patches[tree.id], 0)
    assert.equal(replica.s.dropped.length, tree.capacity)
    assert.equal(snapshot.cuts?.length, tree.capacity)
    assert.equal(new Set(replica.s.dropped.map((d) => d.item.id)).size, tree.capacity)
    assert.equal(Object.keys(replica.s.axeStrokes).length, 0)
    assert.equal(projection.changes(replica).length, 0)
  }
}

test('an out-of-order pose cannot undo a tree hit or move a revived player back to the trunk', () => {
  const game = room(),
    s = game.s
  const tree = timberSites[0]
  const p = s.players.blue
  Object.assign(p, { x: tree.x, z: tree.z - 6 })
  Object.assign(s.players.red, {
    x: tree.x,
    z: tree.z - 1.7,
    hand: { kind: 'axe', id: ++s.serial },
  })
  const stream = new MotionStream(),
    incoming = new MotionStream()
  const late = stream.frame(game, 'blue', beforeStep(s))!
  game.press('red', { key: 'click', choice: tree.id, seq: 3, round: s.round, yaw: Math.PI }, 1000)
  Object.assign(s.players.red, { x: tree.x + 1.7, z: tree.z })
  game.press(
    'red',
    { key: 'click', choice: tree.id, seq: 4, round: s.round, yaw: -Math.PI / 2 },
    2000,
  )
  const f = s.timber[tree.id].fall!
  game.advance(f.end)
  assert(p.knock)
  const landed = p.knock.to
  const { replica, projection } = peer(A.from(createDoc(game, 'red')))
  incoming.receive(replica, late, 'red')
  const q = replica.s.players.blue
  assert.equal(q.hp, 0)
  assert.deepEqual({ x: q.x, z: q.z }, landed)
  const during = stream.frame(game, 'blue', beforeStep(s))!
  Object.assign(s.players.red, { x: p.x - 1.25, z: p.z })
  game.press('red', { key: 'e', seq: 5, round: s.round, yaw: 1.57 }, f.end + 500)
  assert.equal(p.hp, 0)
  game.input('red', { seq: 6, round: s.round, yaw: 1.57, x: 0, z: 0, useHeld: true }, f.end + 850)
  game.advance(f.end + 1200)
  assert.equal(p.hp, 50)
  projection.read(replica, createDoc(game, 'red'), s.now)
  q.x += 2
  incoming.receive(replica, during, 'red')
  assert.equal(q.hp, 50)
  assert.equal(q.knock, null)
  assert.equal(q.x, landed.x + 2)
})

test('an unchanged world still commits counters and calendar, and a remote read replaces the baseline', () => {
  const g = room()
  const s = g.s
  const wolf = spawnEnemy(s, 'wolf', s.players.red)
  const out = new Projection()
  const base = A.from(createDoc(g, 'red'))
  out.remember(g)
  assert.deepEqual(out.changes(g), [])
  s.stock.wood++
  wolf.hp--
  g.resumeCalendar(0, 1200)
  const doc = commit(base, out, g)
  assert.equal(doc.stock.wood.value, s.stock.wood)
  assert.equal(doc.enemies[wolf.id].damage.value, 1)
  assert.equal(doc.calendar.waveAt, 1200)
  assert.deepEqual(out.changes(g), [])

  const wood = s.patches.wood
  const remote = A.change(doc, (d) => {
    d.world.patches.wood--
  })
  out.read(g, remote, s.now)
  assert.equal(s.patches.wood, wood - 1)
  // Return to exactly the cached value from before the remote update.
  s.patches.wood = wood
  assert.equal(commit(remote, out, g).world.patches.wood, wood)
  assert.deepEqual(out.changes(g), [])
})

test('a cached projection ignores passive healing but commits a subsequent hit', () => {
  const g = room()
  const p = g.s.players.red
  p.hp = 60
  const doc = A.from(createDoc(g, p.id))
  const out = new Projection()
  out.remember(g)
  for (const hp of [60, 70, 80]) {
    p.hp = hp
    assert.deepEqual(out.changes(g), [])
    assert.equal(p.hp, hp)
  }
  // Taking damage can still leave more health than the last published value.
  p.hp = 75
  p.hitAt = ++g.s.now
  const updated = commit(doc, out, g)
  assert.equal(updated.world.players.red.hp, 75)
  assert.equal(updated.world.players.red.hitAt, p.hitAt)
  assert.deepEqual(out.changes(g), [])
})

test('a room names itself and its package for Patchwork, and gameplay leaves that alone', () => {
  const type = 'santa-survivor'
  assert.deepEqual(createDoc(room(), 'red')['@patchwork'], { type })
  const game = room()
  const suggestedImportUrl = 'automerge:package'
  const base = A.from(createDoc(game, 'red', suggestedImportUrl))
  const { replica, projection } = peer(base)
  replica.s.stock.wood++
  const next = commit(base, projection, replica)
  assert.deepEqual(A.toJS(next)['@patchwork'], { type, suggestedImportUrl })
})

for (const kind of ['wolf', 'bear'] as const)
  for (const lethal of [true, false]) {
    test(
      'one ' +
        kind +
        ' leaves one harvestable body after concurrent ' +
        (lethal ? 'killing blows' : 'combined damage'),
      () => {
        const host = room()
        const animal = spawnEnemy(host.s, kind, { x: 1.7, z: 6 })
        const base = A.from(createDoc(host, 'red'))
        const red = new Projection()
        red.remember(host)
        const { replica, projection: blue } = peer(base)
        const target = replica.s.enemies.find((e) => e.id === animal.id)!
        Object.assign(target, { x: animal.x, z: animal.z })
        const damage = lethal ? animal.hp : Math.ceil(animal.hp * 0.58)
        strike(host.s, animal, damage, host.s.players.red)
        replica.s.now = host.s.now + 1
        strike(replica.s, target, damage, replica.s.players.blue)
        const merged = A.merge(commit(base, red, host), commit(A.clone(base), blue, replica))
        red.read(host, merged, 151)
        const resolved = commit(merged, red, host)
        blue.read(replica, resolved, 200)
        const late = peer(resolved)
        for (const game of [host, replica, late.replica]) {
          assert(!game.s.enemies.some((e) => e.id === animal.id))
          assert.equal(game.s.dropped.length, 0)
          assert.equal(game.s.corpses.length, 1)
          assert.equal(game.s.corpses[0].id, animal.id)
          assert.equal(game.s.corpses[0].kind, kind)
          assert.equal(game.s.corpses[0].z, 6)
          assert.equal(game.s.stats.red.damage, damage)
          assert.equal(game.s.stats.blue.damage, damage)
          assert.deepEqual(game.s.corpses, host.s.corpses)
          assert.deepEqual(game.s.crowns, host.s.crowns)
          assert.equal(Object.keys(game.s.crowns).length, kind === 'wolf' ? 0 : 1)
          if (kind === 'bear') {
            const { by } = game.s.crowns[animal.id]
            assert(lethal ? by === 'red' || by === 'blue' : by === 'blue')
          }
        }
        assert.equal(resolved.world.dropped.length, 0)
        assert.equal(late.projection.changes(late.replica).length, 0)
      },
    )
  }

test('two bear finishers wearing hats only drop the crown winner’s hat', () => {
  const host = room()
  const { s } = host
  const spot = { x: 0, z: 6 }
  const bear = spawnEnemy(s, 'bear', spot, 9000)
  bear.hp = 20
  const hats: Record<string, number> = {}
  for (const p of Object.values(s.players)) {
    p.hand = { kind: 'shotgun', id: ++s.serial }
    hats[p.id] = ++s.serial
    s.crowns[hats[p.id]] = { ...spot, by: p.id, kind: 'wolfHat', at: -2000, yaw: 0 }
  }
  const base = A.from(createDoc(host, 'red'))
  const red = new Projection()
  red.remember(host)
  const { replica, projection: blue } = peer(base)
  for (const game of [host, replica]) {
    const id = game.localSeat!
    Object.assign(game.s.players[id], { x: 0, z: 9, yaw: 0 })
    game.attach(id)
    game.press(id, { key: 'click', round: s.round, seq: 2, yaw: 0 }, 120)
    assert(!game.s.enemies.some((e) => e.id === bear.id && e.hp))
  }
  const merged = A.merge(commit(base, red, host), commit(A.clone(base), blue, replica))
  red.read(host, merged, 151)
  const done = commit(merged, red, host)
  blue.read(replica, done, 180)
  for (const world of [s, replica.s, peer(done).replica.s]) {
    const winner = world.crowns[bear.id].by
    const other = winner === 'red' ? 'blue' : 'red'
    assert.equal(world.dropped.length, 1)
    assert.equal(world.dropped[0].item.id, hats[winner])
    assert.equal(world.crowns[hats[other]].by, other)
    assert(!world.crowns[hats[winner]])
  }
})

test('a guest taking over during a bear kill settles one crown without replaying the fall', () => {
  const host = room()
  const { s } = host
  const spot = { x: 0, z: 6 }
  const bear = spawnEnemy(s, 'bear', spot, 9000)
  bear.hp = 10
  const hat = ++s.serial
  s.crowns[hat] = { ...spot, by: 'blue', kind: 'crowHat', at: -2000, yaw: 0 }
  s.players.blue.hand = { kind: 'sword', id: ++s.serial }
  const base = A.from(createDoc(host, 'red'))
  const { replica, projection } = peer(base)
  const guest = replica.s
  Object.assign(guest.players.blue, { x: 0, z: 7.5, yaw: 0 })
  replica.attach('blue')
  replica.press('blue', { key: 'click', round: s.round, seq: 2, yaw: 0 }, 120)
  replica.advance(620)
  const body = guest.corpses[0]
  assert.equal(body.by, 'blue')
  const killed = commit(base, projection, replica)
  assert.equal(guest.crowns[hat].by, 'blue')
  assert(!guest.dropped.length)
  assert.equal(projection.changes(replica).length, 0)
  replica.coordinator = true
  const promoted = commit(killed, projection, replica)
  assert.equal(promoted.enemies[bear.id].felled, true)
  for (const world of [guest, peer(promoted).replica.s]) {
    assert.deepEqual(world.corpses, [body])
    assert.equal(world.crowns[bear.id].by, 'blue')
    assert.equal(world.crowns[bear.id].at, body.at)
    assert(!world.crowns[hat])
    assert.deepEqual(world.dropped.map((d) => d.item.id), [hat])
  }
  assert.equal(projection.changes(replica).length, 0)
})

test('a second killing blow arriving after a chop cannot restore the animal', () => {
  const host = room()
  const { s } = host
  const red = s.players.red
  Object.assign(red, { x: 0, z: 7.6, yaw: 0 })
  red.hand = { kind: 'axe', id: ++s.serial }
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 6 })
  const base = A.from(createDoc(host, 'red'))
  const projection = new Projection()
  projection.remember(host)
  const guest = peer(base)
  const other = guest.replica.s
  const target = other.enemies.find((e) => e.id === wolf.id)!
  Object.assign(target, { x: wolf.x, z: wolf.z })
  strike(other, target, target.hp, other.players.blue)
  const late = commit(A.clone(base), guest.projection, guest.replica)

  strike(s, wolf, wolf.hp, red)
  const killed = commit(base, projection, host)
  fire(s, red, 'axe')
  s.now += 213
  contact(s, red, 'axe')
  const merged = A.merge(commit(killed, projection, host), late)
  projection.read(host, merged, s.now + 1)
  assert.equal(s.corpses.length, 0)
  assert.equal(peer(merged).replica.s.corpses.length, 0)
  const settled = commit(merged, projection, host)
  assert.deepEqual(A.toJS(settled).world.corpses, {})
  assert.deepEqual(
    s.dropped.map((d) => d.item.kind),
    ['meat', 'bone', 'wolfHead'],
  )
  assert.equal(projection.changes(host).length, 0)
})

test('two simultaneous guest chops and a late request yield just one set of wolf drops', () => {
  const host = room()
  host.join('green', 101)
  const { s } = host
  const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 6 })
  strike(s, wolf, wolf.hp, s.players.red)
  s.players.blue.hand = { kind: 'axe', id: ++s.serial }
  s.players.green.hand = { kind: 'sword', id: ++s.serial }
  const base = A.from(createDoc(host, 'red'))
  const red = new Projection()
  red.remember(host)
  const chop = (id: string, kind: 'axe' | 'sword') => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[id]
    Object.assign(p, { x: 0, z: 7.7, yaw: 0 })
    fire(replica.s, p, kind)
    assert.equal(p.melee?.carcass, wolf.id)
    replica.s.now += 220
    contact(replica.s, p, kind, false)
    assert.equal(replica.s.dropped.length, 0)
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(chop('blue', 'axe'), chop('green', 'sword'))
  red.read(host, merged, 400)
  host.advance(401)
  const done = commit(merged, red, host)
  const stale = A.merge(done, chop('blue', 'axe'))
  red.read(host, stale, 501)
  host.advance(502)
  const late = peer(commit(stale, red, host))
  for (const world of [s, late.replica.s]) {
    assert.equal(world.corpses.length, 0)
    assert.deepEqual(
      world.dropped.map((d) => d.item.kind),
      ['meat', 'bone', 'wolfHead'],
    )
    assert.equal(world.dropped[0].item.id, wolf.id)
    assert.equal(new Set(world.dropped.map((d) => d.item.id)).size, 3)
  }
  assert.equal(late.projection.changes(late.replica).length, 0)
})

for (const hat of ['wolfHat', 'crowHat', 'bearCrown'] as const) {
  test('only one elf can wear a contested ' + hat + ', including after a late join', () => {
    const host = room()
    const { s } = host
    const spot = { x: 0, z: 6 }
    s.dropped.push({ ...spot, from: spot, at: -2000, item: { kind: hat, id: ++s.serial } })
    const base = A.from(createDoc(host, 'red'))
    const take = (id: string) => {
      const { replica, projection } = peer(base)
      const p = replica.s.players[id]
      Object.assign(p, { x: 0, z: 7.7, yaw: 0 })
      use(p, replica.s)
      assert.equal(Object.values(replica.s.crowns)[0]?.by, id)
      return commit(A.clone(base), projection, replica)
    }
    const merged = A.merge(take('red'), take('blue'))
    const { replica, projection } = peer(merged)
    const again = peer(commit(merged, projection, replica))
    assert.deepEqual(again.replica.s.crowns, replica.s.crowns)
    const awards = Object.values(again.replica.s.crowns)
    assert.equal(awards.length, 1)
    assert.equal(awards[0].kind, hat)
    for (const p of Object.values(again.replica.s.players))
      assert.equal(p.hp, hat === 'wolfHat' && awards[0].by === p.id ? 200 : 100)
    assert(!again.replica.s.dropped.length && !again.replica.s.corpses.length)
  })
}

test('simultaneous pickups of a fallen crow leave one body, even after rejoining', () => {
  const host = room()
  const { s } = host
  const spot = { x: 0, z: 6 }
  s.corpses.push({ ...crowFall(s, perched(0), spot, -2000), ...spot })
  const base = A.from(createDoc(host, 'red'))
  const take = (id: string) => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[id]
    Object.assign(p, { x: 0, z: 7.7, yaw: 0 })
    use(p, replica.s)
    assert.equal(p.hand?.kind, 'crowBody')
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(take('red'), take('blue'))
  const { projection, replica } = peer(merged)
  for (const world of [replica.s, peer(commit(merged, projection, replica)).replica.s]) {
    assert.deepEqual(
      Object.values(world.players)
        .map((p) => p.hand?.kind)
        .filter(Boolean),
      ['crowBody'],
    )
    assert.equal(world.corpses.length, 0)
    assert.deepEqual(world.crowns, {})
  }
})

test('when two guests swap for one hat the loser keeps theirs and only the winner’s drops', () => {
  const host = room()
  host.join('green')
  const { s } = host
  const red = new Projection()
  const spot = { x: 0, z: 6 }
  const keys = ['blue', 'green']
  const old = keys.map((by) => {
    const serial = ++s.serial
    s.crowns[serial] = { ...spot, yaw: 0, kind: 'wolfHat', by, at: -3000 }
    return serial
  })
  const id = ++s.serial
  s.dropped.push({ ...spot, from: spot, at: -2000, item: { kind: 'crowHat', id } })
  const base = A.from(createDoc(host, 'red'))
  red.remember(host)
  const request = (key: string) => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[key]
    Object.assign(p, { x: 0, z: 7.7, yaw: 0 })
    use(p, replica.s, undefined, false)
    assert.equal(p.tryOn?.id, id)
    assert.equal(replica.s.dropped.length, 1)
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(request('blue'), request('green'))
  red.read(host, merged, 200)
  host.advance(201)
  const done = commit(merged, red, host)
  for (const world of [s, peer(done).replica.s]) {
    const winner = keys.indexOf(world.crowns[id].by)
    assert.notEqual(winner, -1)
    assert.equal(world.crowns[old[1 - winner]].by, keys[1 - winner])
    assert.equal(Object.keys(world.crowns).length, 2)
    assert.deepEqual(
      world.dropped.map((d) => d.item),
      [{ kind: 'wolfHat', id: old[winner] }],
    )
    assert(keys.every((key) => !world.players[key].tryOn))
  }
})

test('two guests claiming one wooden cuirass equip it once and keep their other gear', () => {
  const host = room()
  host.join('green')
  const { s } = host
  const red = new Projection()
  const spot = { x: 0, z: 6 }
  const item = { kind: 'armor', id: ++s.serial } as const
  s.dropped.push({ ...spot, from: spot, at: -2000, item })
  const guests = ['blue', 'green']
  for (const key of guests) s.players[key].footwear = { kind: 'skis', id: ++s.serial }
  const base = A.from(createDoc(host, 'red'))
  red.remember(host)
  const requests = guests.map((key) => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[key]
    Object.assign(p, { x: 0, z: 7.6, yaw: 0 })
    use(p, replica.s, undefined, false)
    assert.equal(p.tryOn?.id, item.id)
    return commit(A.clone(base), projection, replica)
  })
  const merged = A.merge(requests[0], requests[1])
  red.read(host, merged, 200)
  host.advance(201)
  const joined = peer(commit(merged, red, host)).replica.s
  for (const world of [s, joined]) {
    assert.deepEqual(guests.flatMap((id) => world.players[id].armor ?? []), [item])
    assert(guests.every((id) => world.players[id].footwear?.kind === 'skis'))
    assert(!world.dropped.length)
  }
})

test('two guests racing to swap snowshoes for one pair of skis exchange exactly one pair', () => {
  const host = room()
  host.join('green')
  const { s } = host
  const red = new Projection()
  const keys = ['blue', 'green']
  const old = keys.map((key) => (s.players[key].footwear = { kind: 'shoes', id: ++s.serial }))
  const spot = { x: 0, z: 6 }
  const skis = { kind: 'skis', id: ++s.serial } as const
  s.dropped.push({ ...spot, from: spot, at: -2000, item: skis })
  const base = A.from(createDoc(host, 'red'))
  red.remember(host)
  const requests = keys.map((key) => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[key]
    Object.assign(p, { x: 0, z: 7.7, yaw: 0 })
    use(p, replica.s, undefined, false)
    assert.equal(p.tryOn?.id, skis.id)
    return commit(A.clone(base), projection, replica)
  })
  const merged = A.merge(requests[0], requests[1])
  red.read(host, merged, 200)
  host.advance(201)
  const done = commit(merged, red, host)
  for (const world of [s, peer(done).replica.s]) {
    const winner = keys.findIndex((key) => world.players[key].footwear?.id === skis.id)
    assert.notEqual(winner, -1)
    assert.deepEqual(world.players[keys[winner]].footwear, skis)
    assert.deepEqual(world.players[keys[1 - winner]].footwear, old[1 - winner])
    assert.deepEqual(world.dropped.map((d) => d.item), [old[winner]])
    assert(keys.every((key) => !world.players[key].tryOn))
  }
})

test('swapping a full hand for a bone cannot restore a wolfskin picked up by another elf', () => {
  const host = room()
  const { s } = host
  const blue = s.players.blue
  blue.hand = { kind: 'axe', id: ++s.serial }
  blue.pack = blue.pack.map(() => ({ kind: 'sword', id: ++s.serial }))
  const from = { x: 0, z: 6 }
  const bone = { kind: 'bone', id: ++s.serial } as const
  const hat = { kind: 'wolfHat', id: ++s.serial } as const
  s.dropped.push(
    { x: -1, z: 6, from, at: -2000, item: bone },
    { x: 1, z: 6, from, at: -2000, item: hat },
  )
  const base = A.from(createDoc(host, 'red'))
  const take = (id: string, x: number) => {
    const { replica, projection } = peer(base)
    const p = replica.s.players[id]
    Object.assign(p, { x, z: 7.5, yaw: 0 })
    use(p, replica.s)
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(take('red', 1), take('blue', -1))
  const { replica, projection } = peer(merged)
  for (const world of [replica.s, peer(commit(merged, projection, replica)).replica.s]) {
    assert.equal(world.crowns[hat.id].by, 'red')
    assert.deepEqual(world.players.blue.hand, bone)
    assert.deepEqual(world.dropped.map((d) => d.item), [blue.hand])
  }
})

for (const [kind, meal] of [
  ['meat', 'hotdog'],
  ['bearMeat', 'bearrito'],
  ['bone', 'boneKnife'],
  ['wolfHead', 'wolfHat'],
  ['crowBody', 'crowHat'],
] as const) {
  test('concurrent crafts sharing one ' + kind + ' keep one ' + meal, () => {
    const host = room()
    const cut = { kind, id: ++host.s.serial }
    host.s.owned.push('boneKnife', 'millinery')
    host.s.stock.berry = 3
    host.s.shelf.push(cut)
    const base = A.from(createDoc(host, 'red'))
    const cook = (id: string, serial: number) => {
      const { replica, projection } = peer(base)
      replica.s.serial = serial
      const p = replica.s.players[id]
      const station = kind === 'meat' || kind === 'bearMeat' ? 'kitchen' : 'bench'
      Object.assign(
        p,
        station === 'bench'
          ? { x: bench.x, z: bench.z + 1.65 }
          : { x: snackbar.x, z: snackbar.z + 1.65 },
      )
      assert.equal(craft(replica.s, p, meal, 1, station), undefined)
      return commit(A.clone(base), projection, replica)
    }
    const doc = A.merge(cook('red', 1500), cook('blue', 2000))
    const { replica, projection } = peer(doc)
    for (const s of [replica.s, peer(commit(doc, projection, replica)).replica.s]) {
      assert(!s.shelf.length)
      const held = Object.values(s.players).flatMap((p) => (p.hand ? [p.hand] : []))
      const made = [{ kind: meal, id: cut.id }]
      const hat = meal === 'crowHat' || meal === 'wolfHat'
      assert.deepEqual(held, hat ? [] : made)
      assert.deepEqual(
        s.dropped.map((d) => d.item),
        hat ? made : [],
      )
    }
  })
}

test('concurrent guest drinks share one refill deadline across a host handoff and late join', () => {
  const host = room()
  host.join('green')
  const s = host.s
  const red = new Projection()
  const id = ++s.serial
  s.defenses.push({ id, kind: 'fountain', x: 0, z: 8, yaw: 0, hp: 85, fireAt: 0, hitAt: 0 })
  for (const key of ['blue', 'green']) {
    s.players[key].hp = 17
    Object.assign(s.players[key], { x: 0, z: 10, yaw: 0 })
  }
  const base = A.from(createDoc(host, 'red'))
  red.remember(host)
  function drink(key: string) {
    const { replica, projection } = peer(base)
    const p = replica.s.players[key]
    Object.assign(p, { x: 0, z: 10, yaw: 0 })
    assert.equal(use(p, replica.s, undefined, false), undefined)
    assert.equal(p.drink?.id, id)
    assert.equal(p.hp, 17)
    return commit(A.clone(base), projection, replica)
  }
  const merged = A.merge(drink('blue'), drink('green'))
  red.read(host, merged, 200)
  host.advance(201)
  const resolved = commit(merged, red, host)
  const { replica, projection } = peer(resolved)
  const { blue, green } = replica.s.players
  assert.deepEqual([blue.hp, green.hp].sort((a, b) => a - b), [17, 100])
  assert.equal(blue.drink, null)
  assert.equal(green.drink, null)
  assert.equal(replica.s.defenses[0].fireAt, 201)
  const waiting = blue.hp === 17 ? blue : green
  Object.assign(waiting, { x: 0, z: 10, yaw: 0 })
  replica.coordinator = true
  replica.advance(60_200)
  assert.equal(use(waiting, replica.s), 'Refills in 1s')
  assert.deepEqual(projection.changes(replica), [], 'no per-tick refill edits')
  replica.advance(60_201)
  assert.equal(use(waiting, replica.s), undefined)
  const next = commit(resolved, projection, replica)
  const late = peer(next).replica.s
  assert.equal(late.players[waiting.id].hp, 100)
  assert.equal(late.players[waiting.id].drinkAt, 60_201)
  assert.equal(late.defenses[0].fireAt, 60_201)
})

test('Hand Jam healing reaches the host and late joiners without streaming regeneration', () => {
  const host = room()
  const p = host.s.players.blue
  p.hp = 22
  p.hitAt = host.s.now
  p.hand = { kind: 'handJam', id: ++host.s.serial }
  const doc = A.from(createDoc(host, 'red'))
  const red = new Projection()
  red.remember(host)
  const { replica, projection } = peer(doc)
  const blue = replica.s.players.blue
  Object.assign(blue, { x: snackbar.x, z: snackbar.z + 1.65 })
  replica.s.now += 450
  assert.equal(use(blue, replica.s), undefined)
  const healed = commit(doc, projection, replica)
  red.read(host, healed, replica.s.now)
  for (const elf of [blue, host.s.players.blue, peer(healed).replica.s.players.blue]) {
    assert.equal(elf.hp, 72)
    assert.equal(elf.hand, null)
    assert.equal(elf.healAt, 0)
  }
  host.s.players.blue.hp += 2
  assert.equal(red.changes(host).length, 0)
  red.read(host, healed, replica.s.now + 13000)
  assert.equal(host.s.players.blue.hp, 74)
})

test('a guest melee hit and their concurrent arrow merge into one stat, even for late arrivals', () => {
  const host = room()
  const animal = spawnEnemy(host.s, 'bear', { x: 2, z: 8 })
  const base = A.from(createDoc(host, 'red'))
  const red = new Projection()
  red.remember(host)
  const { replica, projection: blue } = peer(base)
  const arrow = { x: 2, z: 7, owner: 'blue' }
  strike(host.s, animal, 30, arrow)
  strike(replica.s, replica.s.enemies[0], 12, replica.s.players.blue)
  const merged = A.merge(commit(base, red, host), commit(A.clone(base), blue, replica))
  red.read(host, merged, 145)
  blue.read(replica, merged, 145)
  for (const game of [host, replica, peer(merged).replica]) {
    assert.equal(game.s.stats.blue.damage, 42)
    assert.equal(game.s.stats.red.damage, 0)
  }
  assert.deepEqual(red.changes(host), [])
  assert.deepEqual(blue.changes(replica), [])
})

test('older crew stats keep their totals and start counting slaps and horse rides from zero', () => {
  const host = room()
  host.s.stats.blue.wood = 5
  const previous = createDoc(host, 'red')
  delete previous.stats!.blue.slaps
  delete previous.stats!.blue.horseRides
  const doc = A.from(previous)
  const { projection, replica } = peer(doc)
  const row = replica.s.stats.blue
  assert.equal(row.slaps, 0)
  assert.equal(row.horseRides, 0)
  row.slaps++
  row.horseRides++
  const next = commit(doc, projection, replica)
  const copy = peer(next)
  assert.deepEqual(copy.replica.s.stats.blue, { ...host.s.stats.blue, slaps: 1, horseRides: 1 })
  assert.deepEqual(copy.projection.changes(copy.replica), [])
})

test('a room saved without stats accepts new contributions and never persists personal records', () => {
  const previous = createDoc(room(), 'red')
  delete previous.stats
  const doc = A.from(previous)
  const { projection, replica } = peer(doc)
  const { s } = replica
  s.players.blue.previousBest = 888
  s.stats.blue.resources++
  const next = commit(doc, projection, replica)
  const copy = peer(next)
  assert.equal(copy.replica.s.stats.blue.resources, 1)
  assert.equal(copy.replica.s.players.blue.previousBest, undefined)
  assert.equal(copy.replica.s.stats.red.resources, 0)
  assert.equal(copy.projection.changes(copy.replica).length, 0)
})
