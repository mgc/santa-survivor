import assert from 'node:assert/strict'
import test from 'node:test'
import { Reopen, checkInMs, reservationMs } from '../src/coop/reopen.ts'

const alone = new Set(['a'])
const now = 1_000_000
const grace = reservationMs + checkInMs
function pollFor(attempt: Reopen, ms: number) {
  for (let t = 0; t < ms; t += 1000) assert(attempt.poll(now + t, 'a', alone) > 0)
  assert.equal(attempt.poll(now + ms, 'a', alone), 0)
}

test('recent, legacy and future-dated games get a full reservation', () => {
  for (const active of [now, undefined, now * 2]) pollFor(new Reopen(now, false, active), grace)
  pollFor(new Reopen(now, false, now - 10_000), grace - 10_000)
})

test('old games and empty lobbies still need a continuous presence check', () => {
  pollFor(new Reopen(now, false, now - grace), 7000)
  pollFor(new Reopen(now, true, now), 7000)
  const asleep = new Reopen(now, true)
  asleep.poll(now, 'a', alone)
  assert.equal(asleep.poll(now + 99_000, 'a', alone), 7)
})

test('only the elected visitor can reopen, including after the first candidate leaves', () => {
  const attempt = new Reopen(now, true)
  for (let t = 0; t <= 8000; t += 1000) assert(attempt.poll(now + t, 'b', new Set(['b', 'a'])) > 0)
  assert.equal(attempt.poll(now + 9000, 'b', new Set(['b'])), 2)
  assert.equal(attempt.poll(now + 11000, 'b', new Set(['b'])), 0)
})
