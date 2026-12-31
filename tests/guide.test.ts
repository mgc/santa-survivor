import test from 'node:test'
import assert from 'node:assert/strict'
import { destination, fenLead, guidance, learning } from '../src/client/guide.ts'
import { newSaw } from '../src/game/cannon-body.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { emergenceMs, queue } from '../src/game/machine.ts'
import { offer, stockYard } from '../src/game/planner.ts'
import { newElf } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { newWorld } from '../src/game/world.ts'
import { fell } from '../src/game/timber.ts'
import { bench, mill, patches, redwoods, smallTrees, snackbar } from '../src/game/yard.ts'

function morning() {
  const s = newWorld(),
    p = newElf(0)
  s.players[p.id] = p
  s.phase = 'working'
  s.day = 3
  s.delivered = 8
  s.now = s.started = 1_000
  s.deadline = s.now + tune.duration
  s.owned.push('pickaxe', 'electronic')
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

test('the opening guide takes the first two logs home, teaches the axe and then suggests a train', () => {
  const s = newWorld()
  const p = newElf(0)
  s.players[p.id] = p
  s.day = 1
  s.phase = 'working'
  s.deadline = tune.duration
  stockYard(s, 1)
  s.orders = offer(s, () => 0.5, 1)
  const tip = () => guidance(s, p, [])!.tip
  assert.match(tip(), /Gather 2 wood for a car/)
  s.patches.wood = 0
  p.hand = { kind: 'bundle', id: ++s.serial, items: ['wood', 'wood'] }
  assert.match(tip(), /chest/)
  p.hand = null
  s.stock.wood = 2
  assert.match(tip(), /Queue a car/)
  s.stock.wood = 0
  s.orders[0].done = 1
  s.delivered = 1
  assert.match(tip(), /Gather 2 sticks for an axe/)
  p.hand = { kind: 'bundle', id: ++s.serial, items: ['stick', 'stick'] }
  assert.match(tip(), /Gather 1 stone for an axe/)
  p.hand.items.push('stone')
  assert.match(tip(), /craft an axe/)
  p.hand = { kind: 'axe', id: ++s.serial }
  assert.match(tip(), /Chop wood/)
  p.hand = null
  s.stock.wood = 2
  assert.match(tip(), /Gather 1 berry for a train/)
  s.stock.berry = 1
  assert.match(tip(), /Queue a train/)
  s.orders[1].done = 1
  assert.match(tip(), /Queue a car/)
})

test('the Redwoods pin follows the log and moves on when a tree is spent', () => {
  const { s, p } = morning()
  const tree = redwoods[0]
  p.x = tree.x
  p.z = tree.z + 3
  const point = () => destination('redwoods', s, p)
  assert.equal(point()?.x, tree.x)
  assert.match(point()!.tip, /64 wood/)
  assert.notEqual(destination('wood', s, p, true)?.x, tree.x)
  const trunk = { at: s.now, notch: Math.PI, strokes: 10 }
  const fall = fell(tree, trunk, 12, s.now)
  s.timber[tree.id] = { ...trunk, fall }
  s.patches[tree.id] = 60
  assert.equal(point()?.z, fall.rest.z)
  assert.match(point()!.tip, /Stand clear/)
  fall.settled = true
  assert.match(point()!.tip, /60 wood/)
  assert.match(point()!.tip, /axe or the two-handled saw/)
  p.hand = { kind: 'axe', id: ++s.serial }
  const wood = destination('wood', s, p, true)
  assert.equal(wood?.tool, 'axe')
  assert.equal(wood?.z, point()?.z)
  s.patches[tree.id] = 0
  assert.notEqual(point()?.x, tree.x)
  for (const q of redwoods) s.patches[q.id] = 0
  assert.equal(point(), undefined)
})

test('hunting parts lead to storage until their designs are learned, respecting pinned destinations', () => {
  const { s, p, next } = morning()
  p.hand = { kind: 'bone', id: ++s.serial }
  assert.equal(next()?.label, 'Shared chest')
  assert.match(next()!.tip, /Dream of Bone Knife tonight\./)
  s.owned.push('boneKnife')
  assert.equal(next()?.label, 'Workbench')
  assert.equal(guidance(s, p, [], 'chest')?.label, 'Shared chest')
  assert.equal(guidance(s, p, []), undefined)
  s.day = 1
  assert.equal(guidance(s, p, [])!.tip, 'Craft a bone knife at the Workbench.')
  for (const kind of ['crowBody', 'wolfHead'] as const) {
    p.hand = { kind, id: ++s.serial }
    assert.match(next()!.tip, /Millinery/)
    s.owned.push('millinery')
    assert.equal(next()?.label, 'Workbench')
    s.owned.pop()
  }
})

test('the Snack bar and cabin waypoints describe separate places and opening hours', () => {
  const { s, p } = morning()
  const food = () => destination('kitchen', s, p)!
  const cabin = () => destination('cabin', s, p)!
  assert.equal(food().label, 'Snack bar')
  assert.equal(food().x, snackbar.x)
  assert.equal(food().z, snackbar.z)
  assert.match(cabin().tip, /bed that matches your color/)
  s.day = 5
  assert.match(food().tip, /Make treats/)
  assert.match(cabin().tip, /Christmas Eve/)
  s.phase = 'siege'
  assert.match(food().tip, /Make treats/)
  assert.match(cabin().tip, /cabin is closed/)
})

test('the guide points to available work when the required designs are still locked', () => {
  const { s, next } = morning()
  s.days = 12
  s.day = 9
  s.owned = ['wooden', 'basic', 'axe']
  s.orders.unshift({ day: 9, kind: 'robot', qty: 1, done: 0 })
  s.stock.wisp = 1
  assert.match(next()!.tip, /Queue a car/)
  s.owned.push('pickaxe', 'mechanical')
  assert.match(next()!.tip, /Queue a robot/)
})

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

test('The guide finds radio sticks, uses daylight while waiting on wisps and finds a belt radio', () => {
  const { s, p, next } = morning()
  s.orders.unshift({ kind: 'walkieTalkie', day: s.day, qty: 2, done: 0 })
  s.stock.ore = 4
  assert.equal(queue(s, 'walkieTalkie'), undefined)
  assert.equal(next()?.icon, 'stick')
  s.stock.stick = 4
  assert.match(next()!.tip, /Queue a car/)
  s.now = s.deadline - tune.duskStart - 20000
  assert.equal(next()?.onward, 'Wisp Fen')
  p.pack[1] = { id: ++s.serial, kind: 'walkieTalkie' }
  assert.equal(next()?.label, 'Wrapping table')
  assert.match(next()!.tip, /2 to equip the Walkie Talkie/)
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
  assert.equal(next()?.onward, 'Wisp Fen')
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

test('12 Days gives the crew time to bank wisps for tomorrow even before buying the design', () => {
  const { s, next } = morning()
  s.days = 12
  s.day = 7
  s.orders = []
  s.owned = ['basic', 'wooden', 'axe']
  s.now = s.deadline - 58_000
  assert.equal(fenLead(s), 0)
  s.day++
  assert.equal(fenLead(s), 28)
  assert.equal(next()?.onward, 'Wisp Fen')
  assert.deepEqual(s.orders, [])
  s.stock.wisp = 1
  assert.equal(fenLead(s), 0)
  s.stock.wisp = 0
  s.mill.output.push({ kind: 'console', id: ++s.serial })
  assert.equal(fenLead(s), 0)
  s.mill.output.length = 0
  s.day = 12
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

test('Pinecones direct the crew to the right bough, from a low cone to a three-elf stack', () => {
  const { s, p, next } = morning()
  s.orders = [{ kind: 'bird', day: 3, qty: 1, done: 0 }]
  s.stock.stick = 2
  const cone = (level: number) => patches.find((q) => q.item === 'cone' && q.high === level)!
  const at = (level: number) => ({ x: cone(level).x, z: cone(level).z + 0.5 })
  Object.assign(p, at(0))
  assert.match(next()!.tip, /low pinecone/)
  for (const site of patches) if (site.item === 'cone' && !site.high) s.patches[site.id] = 0
  Object.assign(p, at(1))
  assert.match(next()!.tip, /Chop the pine/)
  p.hand = { kind: 'axe', id: ++s.serial }
  const pine = cone(1).trunk!
  const route = destination('cone', s, p)!
  assert.equal(route.x, pine.x)
  assert.equal(route.z, pine.z)
  assert.match(route.tip, /Chop the trunk/)
  p.hand = null
  const hat = ++s.serial
  s.crowns[hat] = { x: p.x, z: p.z, yaw: 0, at: s.now, by: p.id, kind: 'crowHat' }
  assert.equal(next()?.label, 'Pinecone · High jump')
  assert.match(next()!.tip, /Jump with Space and press E/)
  delete s.crowns[hat]
  const blue = newElf(1)
  s.players[blue.id] = blue
  assert.equal(next()?.high, 1)
  assert.match(next()!.tip, /Lift a friend/)
  blue.on = p.id
  Object.assign(blue, at(1))
  assert.match(next()!.tip, /top elf/)
  assert.match(destination('cone', s, blue)!.tip, /Press E/)
  const green = newElf(2)
  s.players[green.id] = green
  green.on = blue.id
  for (const player of [p, blue, green]) Object.assign(player, at(2))
  assert.equal(next()?.high, 2)
  assert.equal(destination('cone', s, green)?.high, 2)
  for (const site of patches) if (site.item === 'cone') s.patches[site.id] = 0
  assert.equal(destination('cone', s, p), undefined)
})

test('the map offers a search area first and only points to a cone up close', () => {
  const { s, p } = morning()
  const fruit = patches.find((q) => q.item === 'cone' && q.high === 0)!
  for (const q of patches) if (q.item === 'cone' && q !== fruit) s.patches[q.id] = 0
  const found = () => destination('cone', s, p)
  p.x = fruit.x + 25
  p.z = fruit.z
  const area = found()!
  assert.equal(area.label, 'Pinecone search area')
  assert(Math.hypot(area.x - fruit.x, area.z - fruit.z) < 15)
  assert.notEqual(area.x, fruit.x)
  p.x = area.x
  p.z = area.z
  assert.equal(found()?.x, fruit.x)
  assert.equal(found()?.z, fruit.z)
  s.patches[fruit.id] = 0
  assert.equal(found(), undefined)
})

test('the guide takes axe ingredients straight to the Workbench and counts a held bundle once', () => {
  const { s, p, next } = morning()
  s.day = 2
  s.orders = [{ day: 2, kind: 'car', qty: 1, done: 0 }]
  s.stock.wood = 0
  p.hand = { kind: 'bundle', id: ++s.serial, items: ['stick', 'stick', 'stone'] }
  assert.equal(next()?.label, 'Workbench')
  Object.assign(p, { x: bench.x, z: bench.z + 1.7 })
  assert.match(next()!.tip, /Craft an axe here/)
  p.hand.items.pop()
  assert.doesNotMatch(next()!.tip, /Craft an axe here/)
  s.stock.stone = 1
  assert.match(next()!.tip, /Craft an axe here/)
})

test('The guide distinguishes free belt slots from a trip to the chest', () => {
  const { s, p, next } = morning()
  p.hand = { id: ++s.serial, kind: 'shotgun' }
  p.pack[0] = { id: ++s.serial, kind: 'axe' }
  assert.match(next()!.tip, /Queue a car/)
  assert.equal(next()?.label, 'Magic Mill')
  p.pack[1] = { id: ++s.serial, kind: 'saw' }
  p.pack[2] = { id: ++s.serial, kind: 'pickaxe' }
  assert.match(next()!.tip, /belt is full/)
  assert.equal(next()?.label, 'Shared chest')
})

test('Day one tracks the requested handoffs. Extra drops respect a map pin', () => {
  const { s, p } = morning()
  s.day = 1
  s.orders = [{ kind: 'car', day: 1, qty: 3, done: 0 }]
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
  assert.equal(locate()?.label, 'Parcel')
  assert.equal(learning(s), true)
  s.delivered = s.orders[0].done = 2
  assert.equal(locate()?.label, 'Parcel')
  assert.equal(learning(s), true)
  s.delivered = s.orders[0].done = 3
  assert.equal(locate()?.label, 'Wood')
  assert.equal(guidance(s, p, [])?.label, 'Parcel')
  assert.equal(guidance(s, p, [], undefined, false, true), undefined)
  assert.equal(learning(s), true)
  s.day = 2
  s.delivered = 0
  assert.equal(learning(s), false)
  assert.equal(guidance(s, p, []), undefined)
  assert.equal(guidance(s, p, [], undefined, true)?.label, 'Parcel')
})

test('A hand at the mill counts once. A teammate can supply the rest and take an emerging toy with a tool in hand', () => {
  const { s, p, next } = morning()
  s.orders.shift()
  s.stock.wood = 0
  s.patches.wood = 5
  Object.assign(p, { x: mill.x, z: mill.z + 1.8 })
  p.hand = { kind: 'bundle', id: ++s.serial, items: ['wood'] }
  assert.match(next()!.tip, /Save your bundle/)
  const blue = newElf(1, 'other')
  s.players[blue.id] = blue
  Object.assign(blue, { x: mill.x + 0.9, z: mill.z + 1.8 })
  blue.hand = { kind: 'bundle', id: ++s.serial, items: ['wood'] }
  assert.match(next()!.tip, /Queue a car here/)
  assert.equal(queue(s, 'car'), undefined)
  assert.equal(blue.hand, null)
  assert.equal(p.hand, null)
  blue.hand = { kind: 'saw', id: ++s.serial }
  s.now = s.mill.running!.finish - emergenceMs - 1
  const locate = () => guidance(s, blue, [p], undefined, true)
  assert.equal(locate(), undefined)
  s.now++
  assert.equal(locate()?.label, 'Mill chute')
  assert.match(locate()!.tip, /coming out/)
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

test('First-day teammates start another car while a friend wraps, even after two deliveries', () => {
  const { s, p } = morning()
  s.day = 1
  s.delivered = 2
  s.orders = [{ kind: 'car', day: 1, qty: 4, done: 2 }]
  const blue = newElf(1)
  s.players[blue.id] = blue
  p.hand = { kind: 'car', id: ++s.serial }
  assert.equal(guidance(s, p, [blue])?.label, 'Wrapping table')
  assert.match(guidance(s, blue, [p])!.tip, /Queue a car/)
  s.stock.wood = 0
  s.patches.wood = 6
  assert.match(guidance(s, blue, [p])!.tip, /Gather 2 wood/)
  p.hp = 0
  assert.match(guidance(s, blue, [p])!.label, /Revive/)
})

test('Through the last second of the first day new arrivals can make extras and bank supplies', () => {
  const { s, p } = morning()
  s.day = 1
  s.orders = [{ kind: 'car', day: 1, qty: 6, done: 6 }]
  s.delivered = 8
  s.patches.wood = 4
  const late = newElf(1)
  s.players[late.id] = late
  for (const elf of [p, late]) assert.match(guidance(s, elf, [])!.tip, /extra car/)
  s.stock.wood = 0
  assert.match(guidance(s, late, [p])!.tip, /another present/)
  late.hand = { kind: 'bundle', id: ++s.serial, items: ['wood', 'wood'] }
  assert.match(guidance(s, late, [p])!.tip, /chest for tomorrow/)
  Object.assign(late, { x: mill.x, z: mill.z + 1.7 })
  assert.match(guidance(s, late, [p])!.tip, /extra car/)
  s.dusk = true
  s.now = s.deadline - 1
  assert.match(guidance(s, late, [p])!.tip, /chest for tomorrow/)
  assert.match(guidance(s, p, [late])!.tip, /for tomorrow/)
  s.phase = 'tally'
  assert.equal(learning(s), false)
  assert.equal(guidance(s, p, [late]), undefined)
})

test('an approaching wolf clears automatic tool guidance until the fight ends', () => {
  const { s, p } = morning()
  p.hand = { id: ++s.serial, kind: 'axe' }
  const locate = () => guidance(s, p, [], undefined, false, true, true)
  assert.equal(locate()?.icon, 'wood')
  const wolf = spawnEnemy(s, 'wolf', { x: p.x, z: p.z - 2 })
  assert.equal(locate(), undefined)
  assert.equal(guidance(s, p, [], 'chest')?.label, 'Shared chest')
  wolf.hp = 0
  assert.equal(locate()?.icon, 'wood')
})

test('the axe guide tracks a nearby notched stick tree until the last cut', () => {
  const { s, p } = morning()
  const tree = smallTrees.values().next().value!
  p.hand = { id: ++s.serial, kind: 'axe' }
  p.x = tree.x
  p.z = tree.z - 1.68
  const locate = () => guidance(s, p, [], undefined, false, true, true)
  assert.equal(locate()?.icon, 'wood')
  s.patches[tree.id] = 3
  const bite = { at: s.now, notch: 0 }
  s.timber[tree.id] = bite
  assert.equal(locate()?.icon, 'stick')
  assert.match(locate()!.tip, /fell the tree/)
  const f = fell(tree, bite, ++s.serial, s.now)
  s.timber[tree.id].fall = f
  assert.equal(locate()?.icon, 'stick')
  f.settled = true
  p.z = f.rest.z - 4
  assert.match(locate()!.tip, /Pick up sticks/)
  s.patches[tree.id] = 0
  delete s.timber[tree.id]
  assert.equal(locate()?.icon, 'wood')
})

test('tool guides skip loose pieces, uncut stick trees and starter piles and retarget when a source runs out', () => {
  for (const tool of ['axe', 'pickaxe'] as const) {
    const { s, p } = morning()
    const item = tool === 'axe' ? 'wood' : 'ore'
    const sites = patches.filter((q) => q.tool === tool)
    p.hand = { id: ++s.serial, kind: tool }
    s.patches.wood = 10
    const locate = () => guidance(s, p, [], undefined, false, true, true)
    const pos = { x: -9, z: 9.5 }
    Object.assign(p, pos)
    s.dropped.push({
      ...pos,
      from: pos,
      at: 0,
      item: { id: ++s.serial, kind: 'bundle', items: [item] },
    })
    sites.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
    for (const site of sites) {
      const g = locate()
      assert(g)
      assert.deepEqual([g.x, g.z, g.icon], [site.x, site.z, item])
      s.patches[site.id] = 0
    }
    assert.equal(locate(), undefined)
  }
})

test('a long Hard order still guides the crew when ordinary wood is gone', () => {
  const { s, p, next } = morning()
  s.day = s.days = 12
  s.difficulty = 'hard'
  s.orders = [{ day: 12, kind: 'car', done: 0, qty: 1 }]
  s.stock.wood = 0
  for (const q of patches) if (q.item === 'wood' && q.tool !== 'saw') s.patches[q.id] = 0
  assert.equal(next()?.icon, 'stick')
  s.saws[1] = newSaw(1, { x: 0, z: 0, yaw: 0 })
  assert.equal(next()?.icon, 'stick')
  s.players.b = newElf(1, 'b')
  assert.equal(next()?.icon, 'saw')
  s.stock.stick = 4
  assert.equal(next()?.icon, 'hammer')
  s.stock.stick = 0
  for (const q of patches) if (q.tool === 'saw' || q.item === 'stick') s.patches[q.id] = 0
  p.hand = { kind: 'axe', id: ++s.serial }
  assert.match(next()!.tip, /small tree/)
})
