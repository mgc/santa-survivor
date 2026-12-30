import assert from 'node:assert/strict'
import test from 'node:test'
import { preview } from '../src/client/signs.ts'
import { latestPaper } from '../src/game/designs.ts'
import { bearing } from '../src/game/geometry.ts'
import { target } from '../src/game/interaction.ts'
import { fancy, hasBow, itemName, qualityBonus, type Toy } from '../src/game/items.ts'
import { foldTime, hurry } from '../src/game/machine.ts'
import { goods, unmade } from '../src/game/orders.ts'
import { tune } from '../src/game/rules.ts'
import { bowMat, chest, paperMat, tree } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

test('buying Ribbon bows adds a second mat and keeps the current paper', () => {
  const t = new Trial()
  const { a, s } = t
  t.by('a', bowMat)
  a.hand = { kind: 'car', id: ++s.serial, wrap: 'basic' }
  assert.equal(target(a, s)?.kind, 'wrap')
  assert.match(t.send('a', 'e')!, /fir/)
  assert.equal(s.tying, null)
  s.bank = 10
  t.next('fancy', 'ribbon')
  assert.equal(latestPaper(s), 'fancy')
  t.by('a', bowMat)
  a.hand = { kind: 'car', id: ++s.serial }
  assert.equal(target(a, s)?.kind, 'tie')
  assert.match(t.send('a', 'e')!, /wrapped parcel/)
  assert.equal(s.tying, null)
  assert.equal(s.fold, null)
  t.by('a', paperMat)
  assert.match(t.send('a', 'wrap', { choice: 'ribbon' })!, /finish/)
})

for (const paper of ['basic', 'fancy', 'bag'] as const) {
  test(
    paper + ' needs a pickup, placement on the right, then another pickup to earn the bow',
    () => {
      const t = new Trial()
      const { a, s } = t
      s.owned.push('fancy', 'ribbon', 'bag')
      const toy: Toy = { kind: 'car', id: ++s.serial }
      const scissors = { id: ++s.serial, kind: 'scissors' as const }
      a.pack[2] = scissors
      t.by('a', paperMat)
      a.hand = toy
      t.ok('a', 'e', { choice: paper })
      t.advance(foldTime(paper))
      assert.equal(s.fold?.toy, toy)
      assert.equal(a.hand, scissors)
      assert.equal(toy.wrap, paper)
      assert.equal(hasBow(toy), false)
      const base = Number(paper === 'fancy')
      assert.equal(qualityBonus(toy), base)
      t.ok('a', 'e')
      assert.equal(a.hand, toy)
      assert.equal(a.pack[2], scissors)
      assert.equal(s.fold, null)
      assert.equal(target(a, s)?.kind, 'wrap')
      assert(t.send('a', 'e'))
      assert.equal(t.s.tying, null)
      // Turn without moving. The right mat now accepts the very same parcel.
      const right = bearing(a, bowMat)
      t.ok('a', 'e', {}, right)
      assert.equal(a.hand, null)
      assert.equal(s.tying?.toy, toy)
      assert.deepEqual(goods(s), [toy])
      assert.equal(unmade(s).car, s.orders[0].qty - 1)
      t.advance(tune.tieBow - 1)
      assert.match(t.send('a', 'e', {}, right)!, /Tying/)
      assert.equal(hasBow(toy), false)
      t.advance(1000)
      assert.equal(a.hand, null)
      assert.equal(s.tying?.toy, toy)
      assert.equal(fancy(toy), true)
      assert.match(itemName(toy), /bow/)
      assert.equal(qualityBonus(toy), base + 1)
      assert.equal(s.delivered, 0)
      assert.equal(s.score, 0)
      t.ok('a', 'e', {}, right)
      assert.equal(s.tying, null)
      assert.equal(a.hand, toy)
      assert.equal(toy.wrap, paper)
      assert.match(t.send('a', 'e', {}, right)!, /fir/)
      assert.equal(s.tying, null)
      t.by('a', tree)
      assert(preview(s, toy).includes('Fancy +' + (base + 1)))
      t.ok('a', 'e')
      assert.deepEqual(s.parked, [{ ...toy, forDay: 1 }])
      assert.equal(s.score, 0)
      t.bell()
      assert.equal(s.tally?.fancy, base + 1)
      assert.equal(s.tally?.earned, 1 + base + 1)
      assert.equal(s.bank, s.score)
    },
  )
}

test('another elf can wrap and deliver directly while the first gift waits for its bow', () => {
  const t = new Trial()
  const { a, b, s } = t
  s.owned.push('ribbon', 'bag')
  t.by('a', bowMat)
  const first: Toy = { id: ++s.serial, kind: 'robot', wrap: 'fancy' }
  a.hand = first
  t.ok('a', 'e')
  t.by('b', paperMat)
  const second: Toy = { id: ++s.serial, kind: 'car' }
  b.hand = second
  t.ok('b', 'e', { choice: 'bag' })
  assert.equal(s.tying?.toy, first)
  assert.equal(s.fold?.toy, second)
  t.advance(foldTime('bag'))
  t.ok('b', 'e')
  t.by('b', bowMat)
  assert(t.send('b', 'e'))
  assert.equal(b.hand, second)
  t.by('b', tree)
  t.ok('b', 'e')
  assert.equal(s.parked[0].bow, undefined)
  t.game.disconnect(a.id, s.now)
  t.advance(tune.tieBow)
  t.by('b', bowMat)
  t.ok('b', 'e')
  assert.equal(b.hand, first)
  t.by('b', chest)
  t.ok('b', 'e')
  assert.deepEqual(s.shelf, [first])
  t.next()
  assert.equal(s.score, 1)
  t.by('b', chest)
  t.ok('b', 'take', { id: first.id })
  assert.equal(b.hand, first)
  t.by('b', tree)
  t.ok('b', 'e')
  t.bell()
  assert.equal(s.tally?.fancy, 2)
  assert.equal(s.tally?.giftBonus, 1)
  assert.equal(s.tally?.extra, 1)
  assert.equal(s.tally?.earned, 4)
})

test('ice cream speeds up tying and the bell freezes a last-second bow until dawn', () => {
  const t = new Trial()
  const { a, s } = t
  s.owned.push('ribbon')
  t.game.advance(s.deadline - 1050)
  t.by('a', bowMat)
  hurry(s, a)
  const toy: Toy = { kind: 'car', id: ++s.serial, wrap: 'basic' }
  a.hand = toy
  t.ok('a', 'e')
  assert.equal(s.tying?.duration, tune.tieBow / 2)
  const workLeft = tune.tieBow - (s.deadline - s.now) * 2
  t.next()
  assert.equal(s.tying?.toy, toy)
  assert.equal(s.tying?.finish, s.now + workLeft)
  assert(!toy.bow)
  t.advance(workLeft)
  assert(toy.bow)
  t.next()
  assert.equal(s.tying?.toy, toy)
  assert.equal(s.tally, null)
  assert.equal(s.score, 1)
  t.by('b', bowMat)
  t.ok('b', 'e')
  assert.equal(t.b.hand, toy)
})
