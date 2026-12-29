import assert from 'node:assert/strict'
import test from 'node:test'
import { Reopen, checkInMs, reservationMs } from '../src/coop/reopen.ts'

const alone = new Set(['a'])
const now = 1_000_000
const grace = reservationMs + checkInMs
function pollFor(attempt: Reopen, ms: number, mode = 'lobby') {
  for (let t = 0; t < ms; t += 1000) assert(attempt.poll(now + t, 'a', alone) > 0)
  assert.equal(attempt.poll(now + ms, 'a', alone), 0)
  assert.equal(attempt.mode, mode)
}

test('a recent shift resumes after five seconds of silence, up to the reservation boundary', () => {
  for (const age of [0, 10_000, reservationMs - 1])
    pollFor(new Reopen(now, false, now - age), 5000, 'resume')
  pollFor(new Reopen(now, false, now - reservationMs), 5000)
})

test('a full room waits for a real vacancy or the end of protection', () => {
  const full = new Reopen(now, false, now, Infinity)
  assert.equal(full.mode, 'full')
  pollFor(full, grace)
  pollFor(new Reopen(now, false, now - 10_000, Infinity), grace - 10_000)
  pollFor(new Reopen(now, false, now, now + 8000), 8000, 'resume')
  pollFor(new Reopen(now, false, now, now - 1), 5000, 'resume')
})

test('legacy and future-dated games get a full reservation', () => {
  for (const active of [undefined, now * 2, 0, NaN, Infinity, -1])
    pollFor(new Reopen(now, false, active), grace)
})

test('only check-ins older than five minutes qualify for the short check', () => {
  for (const waiting of [true, false]) {
    for (const age of [grace, 300_000]) pollFor(new Reopen(now, waiting, now - age), 5000)
    pollFor(new Reopen(now, waiting, now - 300_001), 2000)
  }
  for (const active of [now, undefined, now * 2, 0, NaN]) {
    pollFor(new Reopen(now, true, active), 5000)
  }
})

test('a suspended visitor must listen again before reopening', () => {
  for (const [age, seconds] of [
    [0, 5],
    [400_000, 2],
  ]) {
    const asleep = new Reopen(now, true, now - age)
    asleep.poll(now, 'a', alone)
    assert.equal(asleep.poll(now + 99_000, 'a', alone), seconds)
  }
})

test('time asleep does not count toward a takeover', () => {
  const attempt = new Reopen(now, false, now)
  attempt.poll(now, 'a', alone)
  for (let t = 7000; t <= 11_000; t += 1000)
    assert.equal(attempt.poll(now + t, 'a', alone), (12_000 - t) / 1000)
  assert.equal(attempt.poll(now + 12_000, 'a', alone), 0)
  assert.equal(attempt.mode, 'resume')
})

test('an ineligible visitor cannot beat a returning seat with a later ID', () => {
  const attempt = new Reopen(now, false, now)
  for (let t = 0; t <= 8000; t += 1000) assert(attempt.poll(now + t, 'a', new Set(['z'])) > 0)
})

test('competing visitors settle the election after loading, even in an old room', () => {
  const attempt = new Reopen(now, false, now - 400_000)
  for (let t = 0; t < 6000; t += 1000) assert(attempt.poll(now + t, 'a', alone, true) > 0)
  assert.equal(attempt.poll(now + 6000, 'a', alone), 1)
  assert.equal(attempt.poll(now + 7000, 'a', alone), 0)
})

test('only the elected visitor can reopen, including after the first candidate leaves', () => {
  const attempt = new Reopen(now, true)
  for (let t = 0; t <= 8000; t += 1000) assert(attempt.poll(now + t, 'b', new Set(['b', 'a'])) > 0)
  assert.equal(attempt.poll(now + 9000, 'b', new Set(['b'])), 2)
  assert.equal(attempt.poll(now + 10000, 'b', new Set(['b'])), 1)
  assert.equal(attempt.poll(now + 11000, 'b', new Set(['b'])), 0)
})
