import assert from 'node:assert/strict'
import test from 'node:test'
import { paperPreference } from '../src/client/paper.ts'
import { foldTime } from '../src/game/machine.ts'
import type { Toy } from '../src/game/items.ts'
import { newWorld } from '../src/game/world.ts'
import { tree, wrap } from '../src/game/yard.ts'
import { Trial } from './simulation.ts'

test('Paper follows a returning elf across shifts, independently of teammates and replay', () => {
  const values = new Map<string, string>()
  const storage = () => ({
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => values.set(k, v),
  })
  const red = paperPreference(storage),
    blue = paperPreference(storage)
  const t = new Trial()
  t.s.owned.push('ribbon', 'fancy')
  red.update(t.s, 'a')
  blue.update(t.s, 'b')
  assert.equal(red.current, 'fancy')
  assert(!red.choose(t.s, 'ribbon'))
  assert(red.choose(t.s, 'basic'))
  assert.equal(blue.current, 'fancy')
  assert(blue.choose(t.s, 'basic'))
  assert(!red.choose(t.s, 'bag'))
  assert(!red.choose(t.s, 'wooden'))
  t.next()
  red.update(t.s, 'a')
  assert.equal(red.current, 'basic')
  const rejoined = paperPreference(storage)
  rejoined.update(t.s, 'b')
  assert.equal(rejoined.current, 'basic')
  rejoined.update(t.s, 'new-elf')
  assert.equal(rejoined.current, 'fancy')
  t.s.owned.push('bag')
  red.update(t.s, 'a')
  assert.equal(red.current, 'bag')
  // Blue missed the upgrade while disconnected.
  rejoined.update(t.s, 'b')
  assert.equal(rejoined.current, 'bag')
  const replay = newWorld()
  red.update(replay, 'a')
  assert.equal(red.current, 'basic')
  replay.owned.push('ribbon')
  rejoined.update(replay, 'a')
  assert.equal(rejoined.current, 'basic')
})

test('the last committed paper wins in purchase order, even after undo, for everyone', () => {
  const t = new Trial()
  const { s } = t
  s.bank = 25
  const choice = paperPreference(() => {
    throw Error('storage blocked')
  })
  choice.update(s, 'a')
  t.bell()
  t.reveal()
  t.ok('a', 'buy', { choice: 'fancy' })
  t.ok('b', 'buy', { choice: 'bag' })
  t.ok('a', 'undo', { choice: 'fancy' })
  t.ok('a', 'buy', { choice: 'fancy' })
  t.ok('b', 'buy', { choice: 'walk' })
  choice.update(s, 'a')
  assert.equal(choice.current, 'basic')
  t.unanimous()
  choice.update(s, 'a')
  assert.equal(choice.current, 'fancy')
  t.by('b', wrap)
  t.b.hand = { kind: 'car', id: ++s.serial }
  t.ok('b', 'e')
  assert.equal(s.fold?.wrap, 'fancy')
  assert.equal(s.fold?.duration, foldTime('fancy'))
  assert(choice.choose(s, 'basic'))
  t.next('ribbon')
  choice.update(s, 'a')
  assert.equal(choice.current, 'basic')
  t.by('a', wrap)
  t.a.hand = { kind: 'car', id: ++s.serial }
  t.ok('a', 'wrap')
  assert.equal(s.fold?.wrap, 'fancy')
})

test('Paper stays selected without browser storage, and a new choice supersedes the old one', () => {
  const s = newWorld()
  s.owned.push('bag')
  const choice = paperPreference(() => {
    throw Error('storage blocked')
  })
  choice.update(s, 'a')
  assert(choice.choose(s, 'bag'))
  choice.update(s, 'a')
  assert.equal(choice.current, 'bag')
  assert(choice.choose(s, 'basic'))
  assert.equal(choice.current, 'basic')
})

test('E validates the selected paper and leaves a teammate’s fold and handoff intact', () => {
  const t = new Trial(),
    { a, b, s } = t
  t.by('a', wrap, -0.65)
  t.by('b', wrap, 0.65)
  const toy: Toy = { kind: 'car', id: ++s.serial }
  a.hand = toy
  s.owned.push('ribbon', 'bag')
  assert.match(t.send('a', 'e', { choice: 'fancy' })!, /unlocked/)
  assert.equal(a.hand, toy)
  assert.match(t.send('a', 'wrap', { choice: 'ribbon' })!, /unlocked/)
  t.ok('a', 'e', { choice: 'basic' })
  assert.equal(s.fold?.wrap, 'basic')
  assert.equal(s.fold?.duration, foldTime('basic'))
  assert.match(t.send('b', 'e', { choice: 'bag' })!, /Wrapping/)
  assert.equal(s.fold?.owner, 'a')
  t.by('a', tree)
  t.advance(foldTime('basic'))
  t.ok('b', 'e', { choice: 'bag' })
  assert.equal(b.hand, toy)
  assert.equal(toy.wrap, 'basic')
  assert.equal(s.fold, null)
  t.by('b', tree, -0.8)
  t.ok('b', 'e', { choice: 'bag' })
  assert.equal(s.parked[0].wrap, 'basic')
  t.by('b', wrap)
  b.hand = { kind: 'car', id: ++s.serial }
  t.ok('b', 'e', { choice: 'bag' })
  assert.equal(t.s.fold?.duration, foldTime('bag'))
})

test('A nearby revive still takes priority over E with a preferred paper', () => {
  const t = new Trial()
  t.s.owned.push('fancy', 'ribbon')
  t.by('a', wrap, -0.65)
  t.by('b', wrap, 0.65)
  t.a.hand = { kind: 'car', id: ++t.s.serial }
  t.b.hp = 0
  t.holdE('a', { choice: 'fancy' })
  assert.equal(t.b.hp, 50)
  assert.equal(t.s.fold, null)
  assert.equal(t.a.hand.kind, 'car')
})
