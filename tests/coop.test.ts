import { stage } from '../src/game/orders.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as A from '@automerge/automerge'
import { Shift } from '../src/game/shift.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { strike } from '../src/game/damage.ts'
import { newElf } from '../src/game/player.ts'
import { createDoc, Projection, type GameDoc } from '../src/coop/state.ts'
import { beforeStep, MotionStream } from '../src/coop/motion.ts'

function room() {
  const game = new Shift(42)
  game.join('red', 100)
  game.join('blue', 100)
  for (const id of ['red', 'blue']) game.press(id, { round: 0, key: 'ready', seq: 1, yaw: 0 }, 101)
  game.localSeat = 'red'
  return game
}
function peer(doc: A.Doc<GameDoc>) {
  const replica = new Shift(42),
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
  assert.equal(replica.s.players.blue.z, newElf(1).z)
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
