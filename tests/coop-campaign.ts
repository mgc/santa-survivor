// Sample the full six-player route through the co-op document projection.
// The ordinary scripted Trial drives all actors so it needs no wall-clock sleeps.
import assert from 'node:assert/strict'
import * as A from '@automerge/automerge'
import { createDoc, Projection } from '../src/coop/state.ts'
import { Shift } from '../src/game/shift.ts'
import { Trial } from './simulation.ts'
import { Expedition } from './expedition.ts'

class Calendar extends Trial {
  out = new Projection()
  incoming = new Projection()
  copy = new Shift(553)
  doc = A.from(createDoc(this.game, 'a'))
  ticks = 0
  commits = 0
  sample() {
    const s = this.s
    this.ticks++
    const edits = this.out.changes(this.game)
    if (!edits.length) return
    this.commits++
    this.doc = A.change(this.doc, (d) => {
      for (const edit of edits) edit(d)
    })
    this.incoming.read(this.copy, this.doc, s.now)
    // JSON normalization ignores absent optional fields.
    for (const k of [
      'phase',
      'round',
      'day',
      'stock',
      'patches',
      'orders',
      'delivered',
      'mill',
      'shelf',
      'owned',
      'bank',
      'tally',
      'score',
      'fold',
    ] as const) {
      assert.deepEqual(
        JSON.parse(JSON.stringify(this.copy.s[k])),
        JSON.parse(JSON.stringify(s[k])),
        k + ' at tick ' + this.ticks,
      )
    }
  }
  override step(n = 1) {
    for (let i = 0; i < n; i++) {
      super.step()
      this.sample()
    }
  }
  override bell() {
    super.bell()
    this.sample()
  }
  override reveal() {
    super.reveal()
    this.sample()
  }
}
const route = new Expedition(6, 553, 'bankWisps')
const trial = (route.t = new Calendar(6, 553))
trial.out.remember(trial.game)
trial.incoming.read(trial.copy, trial.doc, trial.s.now, true)
const result = route.campaign()
assert.deepEqual(result.errors, [])
assert.equal(result.outcome, 'vacation')
assert.equal(trial.copy.s.phase, 'vacation')
console.log('Five days, six elves', {
  ticks: trial.ticks,
  commits: trial.commits,
  bytes: A.save(trial.doc).length,
  delivered: trial.s.delivered,
})
