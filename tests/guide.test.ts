import test from 'node:test'
import assert from 'node:assert/strict'
import { destination, fenLead, guidance } from '../src/client/guide.ts'
import { queue } from '../src/game/machine.ts'
import { stockYard } from '../src/game/planner.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld } from '../src/game/world.ts'
import { patches } from '../src/game/yard.ts'

function morning() {
  const s = newWorld(),
    p = newElf(0)
  s.players[p.id] = p
  s.phase = 'working'
  s.day = 3
  s.delivered = 8
  s.now = s.started = 1_000
  s.deadline = s.now + tune.duration
  s.owned.push('axe', 'pickaxe', 'electronic')
  s.orders = [
    { kind: 'console', day: 3, qty: 1, done: 0 },
    { kind: 'car', day: 3, qty: 3, done: 0 },
  ]
  stockYard(s, 2)
  s.patches.wood = s.patches.berry = 0
  s.stock.wood = 6
  s.stock.ore = 2
  const next = () => guidance(s, p, [], undefined, true)
  return { s, p, next }
}

test('During daylight the guide skips a console waiting on dusk, including one already queued', () => {
  const { s, next } = morning()
  assert.match(next()!.tip, /Queue a car/)
  assert.equal(queue(s, 'console'), undefined)
  assert.equal(s.mill.running, null)
  assert.match(next()!.tip, /Queue a car/)
  s.stock.wood = 0
  assert.equal(next()?.icon, 'wood')
  s.now = s.deadline - tune.duskStart
  s.dusk = true
  s.patches.wisp0 = 1
  assert.equal(next()?.label, 'Wisp')
  assert.match(next()!.tip, /Gather 1 wisp/)
})

test('The guide uses a saved wisp or retrieves a dropped one without waiting for dusk', () => {
  const { s, p, next } = morning()
  s.stock.wisp = 1
  assert.match(next()!.tip, /Queue a console/)
  s.stock.wisp = 0
  const item = { id: ++s.serial, kind: 'bundle' as const, items: ['wisp' as const] }
  s.dropped.push({ x: 0, z: 0, from: { x: 0, z: 0 }, at: 0, item })
  assert.equal(next()?.label, 'Wisp bundle')
  s.dropped.length = 0
  p.hand = item
  assert.match(next()!.tip, /shared chest/)
})

test('When only a wisp remains, show the player exactly when to visit the fen', () => {
  const { s, next } = morning()
  s.orders[1].done = 3
  assert.equal(next()?.label, 'Wisp Fen')
  assert.match(next()!.tip, /dusk · 01:00 left/)
})

test('At dusk minus 28 seconds, suggest the Fen without overriding pins or gifts', () => {
  const { s, p, next } = morning()
  s.now = s.deadline - tune.duskStart - 28001
  assert.equal(fenLead(s), 0)
  assert.equal(next()?.label, 'Magic Mill')
  s.now++
  assert.equal(fenLead(s), 28)
  assert.equal(next()?.label, 'Wisp Fen')
  assert.equal(guidance(s, p, [], 'chest')?.label, 'Shared chest')
  p.hand = { id: ++s.serial, kind: 'car' }
  assert.equal(next()?.label, 'Wrapping table')
  p.hand = null
  s.now += 27000
  assert.equal(fenLead(s), 1)
  s.now += 1000
  s.dusk = true
  assert.equal(fenLead(s), 0)
})

test('A finished console, a saved wisp or one on its way home avoids the early Fen trip', () => {
  const { s, p } = morning()
  s.now = s.deadline - tune.duskStart - 26000
  s.stock.wisp = 1
  assert.equal(fenLead(s), 0)
  s.stock.wisp = 0
  s.mill.output.push({ kind: 'console', id: ++s.serial })
  assert.equal(fenLead(s), 0)
  s.mill.output.length = 0
  const friend = newElf(1, 'b')
  s.players.b = friend
  const item = {
    kind: 'bundle' as const,
    id: ++s.serial,
    items: ['wood' as const, 'wisp' as const],
  }
  friend.hand = item
  assert.equal(fenLead(s), 0)
  friend.hand = null
  s.dropped.push({ x: p.x, z: p.z, at: s.now, from: p, item })
  assert.equal(fenLead(s), 0)
  s.dropped.length = 0
  assert.equal(fenLead(s), 26)
})

test('Pinecones direct the crew to the right bough, including a solo invitation and a three-elf stack', () => {
  const { s, p, next } = morning()
  s.orders = [{ kind: 'bird', day: 3, qty: 1, done: 0 }]
  s.stock.stick = 2
  assert.match(next()!.tip, /invite a friend/)
  const blue = newElf(1)
  s.players[blue.id] = blue
  assert.equal(next()?.high, 1)
  assert.match(next()!.tip, /Lift a friend/)
  blue.on = p.id
  assert.match(next()!.tip, /top elf/)
  assert.match(destination('cone', s, blue)!.tip, /Press E/)
  const green = newElf(2)
  s.players[green.id] = green
  green.on = blue.id
  assert.equal(next()?.high, 2)
  assert.equal(destination('cone', s, green)?.high, 2)
  for (const site of patches) if (site.item === 'cone') s.patches[site.id] = 0
  assert.equal(destination('cone', s, p), undefined)
})

test('The west switchback and uphill trail both support pins. An empty branch retires.', () => {
  const { s, p } = morning()
  s.players.blue = newElf(1, 'blue')
  for (const id of ['switchback', 'uphill'] as const) {
    const branch = patches.find((q) => q.id === id)!
    const found = destination(id, s, p)!
    assert.equal(found.x, branch.x)
    assert.equal(found.z, branch.z)
    assert.equal(found.high, 1)
    assert.equal(found.icon, 'cone')
    s.patches[id] = 0
    assert.equal(destination(id, s, p), undefined)
  }
})

test('The guide distinguishes free belt slots from a trip to the chest', () => {
  const { s, p, next } = morning()
  p.hand = { id: ++s.serial, kind: 'shotgun' }
  p.pack[0] = { id: ++s.serial, kind: 'axe' }
  assert.match(next()!.tip, /Press 2 to stow/)
  assert.equal(next()?.label, 'Magic Mill')
  p.pack[1] = { id: ++s.serial, kind: 'saw' }
  p.pack[2] = { id: ++s.serial, kind: 'pickaxe' }
  assert.match(next()!.tip, /belt is full/)
  assert.equal(next()?.label, 'Shared chest')
})

test('the first chute, carrier and drop have priority over a pinned wood source', () => {
  const { s, p } = morning()
  s.delivered = 0
  s.patches.wood = 4
  const locate = () => guidance(s, p, [], 'wood')
  assert.equal(locate()?.label, 'Wood')
  const toy = { kind: 'car' as const, id: ++s.serial }
  s.mill.output.push(toy)
  assert.equal(locate()?.label, 'Mill chute')
  p.hand = s.mill.output.shift()!
  assert.equal(locate()?.label, 'Wrapping table')
  p.hand = { ...toy, wrap: 'basic' }
  assert.equal(locate()?.label, 'Courtyard fir')
  s.dropped.push({ x: 0, z: 0, from: { x: 0, z: 0 }, item: p.hand, at: 0 })
  p.hand = null
  assert.equal(locate()?.label, 'Parcel')
  s.delivered = 1
  assert.equal(locate()?.label, 'Wood')
})

test('a requested gift on a parked sled takes priority over a surplus item in the chest', () => {
  const { s, next } = morning()
  s.orders[1].done = 3
  s.shelf.push({ id: ++s.serial, kind: 'car' })
  s.sleds.push({
    id: ++s.serial,
    x: 4,
    z: 3,
    yaw: 0,
    riders: [],
    pusher: '',
    vx: 0,
    vz: 0,
    cargo: [{ id: ++s.serial, kind: 'console', wrap: 'ribbon' }],
  })
  assert.equal(next()?.icon, 'sled')
  assert.match(next()!.tip, /console/i)
  s.shelf.push(...s.sleds[0].cargo.splice(0))
  assert.equal(next()?.label, 'Shared chest')
})
