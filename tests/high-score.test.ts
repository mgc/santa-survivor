import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { HighScore } from '../src/client/high-score.ts'
import { Trial } from './simulation.ts'

const key = 'santa-survivor:high-score'

function storage(t: TestContext) {
  const store = new Map<string, string>()
  for (const name of ['localStorage', 'sessionStorage']) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: {
        getItem: (id: string) => store.get(id) ?? null,
        setItem: (id: string, value: string) => store.set(id, value),
      },
    })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else Reflect.deleteProperty(globalThis, name)
    })
  }
  return store
}

test('victory shares the previous record once, even on reload, and the next room sees the new best', (t) => {
  const store = storage(t)
  store.set(key, '14')
  const { s } = new Trial()
  const high = new HighScore()
  s.score = 37
  for (const phase of ['working', 'tally', 'siege', 'defeat'] as const) {
    s.phase = phase
    assert.equal(high.finish(s, 'workshop', 'a'), undefined)
    assert.equal(store.get(key), '14')
  }
  s.phase = 'freedom'
  assert.equal(high.finish(s, 'workshop', 'late-visitor'), undefined)
  const best = { round: s.round, score: 14 }
  assert.deepEqual(high.finish(s, 'workshop', 'a'), best)
  assert.equal(store.get(key), '37')
  assert.equal(high.finish(s, 'workshop', 'a'), undefined)
  assert.deepEqual(new HighScore().finish(s, 'workshop', 'a'), best)
  s.phase = 'vacation'
  s.score = 21
  assert.equal(new HighScore().finish(s, 'other-room', 'a')?.score, 37)
  assert.equal(store.get(key), '37')
})

test('invalid and blocked storage cannot stop a first win or a later celebration', (t) => {
  const store = storage(t)
  const { s } = new Trial()
  s.phase = 'vacation'
  s.score = 16
  store.set(key, 'broken')
  assert.equal(new HighScore().finish(s, 'room', 'a')?.score, 0)
  assert.equal(store.get(key), '16')
  for (const name of ['localStorage', 'sessionStorage'])
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get() {
        throw new Error('Storage blocked')
      },
    })
  const high = new HighScore()
  assert.equal(high.finish(s, 'room', 'a')?.score, 0)
  s.round++
  s.score = 11
  assert.equal(high.finish(s, 'room', 'a')?.score, 16)
  s.round++
  s.score = 42
  assert.equal(high.finish(s, 'room', 'a')?.score, 16)
})
