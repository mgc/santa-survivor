// Two real cameras and their own post-compressor Web Audio. Leave the
// actual warnings, impacts, tally beats and Santa's final retreat intact.
import assert from 'node:assert/strict'
import { edit } from './cuts.mjs'

const raw = process.env.FILM_DIR || '.work/feedback-reel'
const { excerpt, exportFilm, play, cues } = await edit(raw, 'feedback', ['red', 'blue'])
assert.deepEqual(play.replay, ['freedom', 'defeat'])
assert.deepEqual(
  play.bars.map((b) => b.ignition),
  ['wolf', 'mitten'],
)

excerpt('morning', -0.24, 4.32)
excerpt('forest', -0.08, 4)
excerpt('dusk', -0.12, 7.92)
excerpt('crown-red', -2.36, 6.12)
excerpt('ambush-blue', -1.16, 5.92)
excerpt('mitten-red', -0.9, 1.68)
excerpt('impact-blue', -1.11, 3.48)
excerpt('gathering-dark', -0.38, 3.32)
excerpt('deadline', -3.84, 12.2)
excerpt('lullaby', -3.32, 6.36)
// Stay on the same clock. Cut to Blue as the coal leaves Santa's hand,
// then return to Red for the finishing shot and the retreat.
const start = cues.arrival.at - 3470
const cut = cues['release-blue'].at - 210
const back = cues['embers-red'].at + 80
excerpt('strike', (start - cues.strike.at) / 1000, (cut - start) / 1000)
excerpt('release-blue', -0.21, (back - cut) / 1000)
excerpt('embers-red', 0.08, (cues.triumph.at + 4760 - back) / 1000, 0.48)
await exportFilm(
  'winter-in-the-yard',
  'Two players in the same room. The test sets up encounters, stock and the last few hits of the siege, and skips time between scenes. All shots play at their original speed with the audio from that player’s browser.',
)
