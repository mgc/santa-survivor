import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as A from '@automerge/automerge'
import { createDoc, Projection, type GameDoc } from '../src/coop/state.ts'
import { Shift } from '../src/game/shift.ts'
import { queue } from '../src/game/machine.ts'
import { bowMat, mill, wrap, tree } from '../src/game/yard.ts'
import { target } from '../src/game/interaction.ts'

function room(saw: boolean, qty = 1) {
  const game = new Shift(42, 1)
  for (const id of ['red', 'blue']) game.join(id, 100)
  for (const id of ['red', 'blue']) game.press(id, { key: 'ready', seq: 1, round: 0, yaw: 0 }, 101)
  const s = game.s
  if (saw) s.players.blue.hand = { kind: 'saw', id: ++s.serial }
  s.stock.wood = 8
  queue(s, 'car', qty)
  return A.from(createDoc(game, 'red'))
}

function peer(base: A.Doc<GameDoc>, seat: string, now: number) {
  const game = new Shift(42, 1),
    projection = new Projection()
  game.coordinator = seat === 'red'
  game.localSeat = seat
  let doc = A.clone(base)
  projection.read(game, doc, now, true)
  const s = game.s,
    p = s.players[seat]
  // Match the independent serial ranges assigned by the live workers.
  s.serial = game.coordinator ? 1000 : 2000
  Object.assign(p, { x: mill.x, z: mill.z + 2 })
  let seq = 1
  return {
    game,
    s,
    p,
    press(key: 'e' | 'click', at: number) {
      assert.equal(
        game.press(seat, { key, id: s.mill.running?.id, seq: ++seq, round: s.round, yaw: 0 }, at),
        undefined,
      )
    },
    commit() {
      const edits = projection.changes(game)
      doc = A.change(doc, (d) => {
        for (const edit of edits) edit(d)
      })
      return doc
    },
    merge(other: A.Doc<GameDoc>, at: number) {
      doc = A.merge(doc, A.clone(other))
      projection.read(game, doc, at)
    },
  }
}

for (const key of ['e', 'click'] as const) {
  const action = key === 'e' ? 'early chute pickup' : 'final saw click'
  test(action + ' racing the timer keeps one toy and charges the next job once', () => {
    const base = room(key === 'click', 2)
    const { id, finish } = base.world.mill.running!
    const red = peer(base, 'red', finish - 100),
      blue = peer(base, 'blue', finish - 100)
    // Neither replica has seen the other change when the timer expires.
    blue.press(key, finish - 50)
    if (key === 'e') assert.equal(blue.p.hand?.id, id)
    else assert.equal(blue.s.mill.running?.finish, finish - 50)
    const guest = blue.commit()
    assert.equal(guest.world.mill.running?.id, id)
    assert.equal(guest.world.made, 0)
    red.game.advance(finish)
    const next = red.s.mill.running!.id
    const leader = red.commit()
    red.merge(guest, finish + 50)
    blue.merge(leader, finish + 50)
    const repaired = red.commit()
    for (const { s } of [red, blue, peer(repaired, 'blue', finish + 100)]) {
      assert.equal(s.made, 1)
      assert.equal(s.stock.wood, 4)
      assert.equal(s.mill.running?.id, next)
      assert.equal(s.mill.queue.length, 0)
      assert.deepEqual(s.mill.output, key === 'click' ? [{ id, kind: 'car' }] : [])
      if (key === 'e') assert.equal(s.players.blue.hand?.id, id)
      else assert.equal(s.players.blue.hand?.kind, 'saw')
    }
    assert.equal(repaired.world.mill.output.length, key === 'click' ? 1 : 0)
  })
}

test('guest pickup before the timer settles once, even after wrapping and delivery', () => {
  const base = room(false)
  const { id, finish } = base.world.mill.running!
  const red = peer(base, 'red', finish - 800),
    blue = peer(base, 'blue', finish - 800)
  blue.press('e', finish - 700)
  red.merge(blue.commit(), finish - 500)
  red.game.step(finish - 500)
  assert.equal(red.s.made, 1)
  assert.equal(red.s.mill.running, null)
  blue.merge(red.commit(), finish - 400)
  Object.assign(blue.p, { x: wrap.x, z: wrap.z + 2 })
  blue.press('e', finish + 500)
  const ready = blue.s.fold!.finish
  red.merge(blue.commit(), ready - 50)
  red.game.advance(ready)
  blue.merge(red.commit(), ready + 100)
  blue.press('e', ready + 200)
  assert.equal(blue.p.hand?.id, id)
  Object.assign(blue.p, { x: tree.x, z: tree.z + 2 })
  blue.press('e', ready + 1000)
  red.merge(blue.commit(), ready + 1100)
  assert.equal(red.s.parked[0]?.id, id)
  assert.equal(red.s.made, 1)
  assert.equal(target(red.p, red.s)?.menu, 'mill')
  assert.equal(red.s.fold, null)
})

test('a guest saw click advances the coordinator timer', () => {
  const base = room(true)
  const { id, finish } = base.world.mill.running!
  const red = peer(base, 'red', finish - 300),
    blue = peer(base, 'blue', finish - 300)
  blue.press('click', finish - 250)
  const guest = blue.commit()
  assert.equal(guest.world.mill.running?.finish, finish - 250)
  assert.deepEqual(guest.world.mill.output, [])
  red.merge(guest, finish - 200)
  red.game.step(finish - 200)
  blue.merge(red.commit(), finish - 150)
  assert.deepEqual(blue.s.mill.output, [{ id, kind: 'car' }])
  assert.equal(blue.s.made, 1)
})

test('simultaneous bow placements and pickups transfer only the winning gift', () => {
  const spot = { x: bowMat.x, z: bowMat.z + 1.68 }
  const base = A.change(room(false), (d) => {
    d.world.owned.push('ribbon')
    for (const [seat, id] of [
      ['red', 84],
      ['blue', 85],
    ] as const) {
      d.world.players[seat].hand = { kind: 'car', id, wrap: 'basic' }
      d.owners[id] = seat
    }
  })
  const red = peer(base, 'red', 400)
  const blue = peer(base, 'blue', 400)
  Object.assign(red.p, spot)
  Object.assign(red.s.players.blue, spot)
  Object.assign(blue.p, spot)
  blue.press('e', 600)
  red.press('e', 600)
  red.commit()
  red.merge(blue.commit(), 650)
  red.game.advance(680)
  assert.equal(red.s.tying?.toy.id, 84)
  assert.equal(red.s.players.blue.hand?.id, 85)
  assert.equal(red.s.players.blue.bowRequest, null)
  red.s.shelf.push(red.s.players.blue.hand!)
  red.s.players.blue.hand = null
  red.game.advance(red.s.tying!.finish)
  const ready = red.commit()
  blue.merge(ready, 3100)
  assert(blue.s.tying?.toy.bow)
  assert.equal(blue.p.hand, null)
  blue.press('e', 3200)
  red.press('e', 3200)
  red.commit()
  red.merge(blue.commit(), 3250)
  red.game.advance(3300)
  const result = red.commit()
  blue.merge(result, 3320)
  for (const { s } of [red, blue, peer(result, 'blue', 3400)]) {
    assert.equal(s.tying, null)
    assert.deepEqual(s.players.red.hand, { kind: 'car', id: 84, wrap: 'basic', bow: true })
    assert.equal(s.players.blue.hand, null)
    assert.equal(s.players.blue.bowRequest, null)
    assert.deepEqual(s.shelf, [{ kind: 'car', id: 85, wrap: 'basic' }])
  }
})

test('a saved room discards duplicate chute entries and a delivered parcel on the table', () => {
  const doc = A.change(room(false), (d) => {
    const car = { id: d.world.mill.running!.id, kind: 'car' as const }
    const gift = { ...car, wrap: 'basic' as const }
    d.world.mill.running = null
    d.world.mill.output = [car, { ...car, id: 99 }, car, { ...car, id: 99 }, { ...car, id: 100 }]
    d.world.parked[car.id] = { ...gift, forDay: 1 }
    d.world.fold = { toy: gift, owner: 'blue', wrap: 'basic', duration: 3200, finish: 4000 }
  })
  const red = peer(doc, 'red', 5000)
  assert.equal(red.s.fold, null)
  assert.deepEqual(
    red.s.mill.output.map((t) => t.id),
    [99, 100],
  )
  red.press('e', 5001)
  const cleaned = red.commit()
  assert.equal(cleaned.world.fold, null)
  assert.deepEqual(
    cleaned.world.mill.output.map((t) => t.id),
    [100],
  )
  const late = peer(cleaned, 'blue', 5200)
  assert.equal(late.s.players.red.hand?.id, 99)
  assert.equal(late.s.parked.length, 1)
})

test('a guest taking over after an early pickup settles the pending job once', () => {
  const base = room(false, 2)
  const { id, finish } = base.world.mill.running!
  const blue = peer(base, 'blue', finish - 700)
  blue.press('e', finish - 600)
  const pending = blue.commit()
  assert.equal(pending.world.mill.running?.id, id)
  assert.equal(pending.world.players.blue.hand?.id, id)
  // The guest keeps its local pickup across cached ticks. Only the
  // document still shows the pending job until a coordinator settles it.
  assert.equal(blue.commit().world.mill.running?.id, id)
  assert.equal(blue.s.mill.running, null)
  // No response from the old coordinator before this guest takes over.
  blue.game.coordinator = true
  blue.game.step(finish + 100)
  const settled = blue.commit()
  const { s } = peer(settled, 'red', finish + 150)
  assert.equal(s.made, 1)
  assert.equal(s.stock.wood, 4)
  assert.equal(s.players.blue.hand?.id, id)
  assert.deepEqual(s.mill.output, [])
  assert.ok(s.mill.running && s.mill.running.id !== id)
})
