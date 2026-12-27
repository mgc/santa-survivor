// All angles are from one room. Switch perspectives on a common clock,
// keeping the post-compressor stereo mix recorded by that player.
import assert from 'node:assert/strict'
import { edit } from './cuts.mjs'

const raw = process.env.FILM_DIR || '.work/felling-reel'
const { excerpt, exportFilm, play, cues } = await edit(raw, 'felling', ['red', 'blue', 'green'])
assert.deepEqual(
  play.trees.map((t) => t.hits),
  [['Green'], ['Blue'], [], []],
)
assert.deepEqual(
  play.loads.map((l) => l.left),
  [12, 8, 4, 0],
)
const { first, second, revive, cut0, cut2, cut3, done, hill, pair } = play.cues
function take(shot, start, end, fade = 0.08) {
  excerpt(shot, (start - cues[shot].at) / 1000, (end - start) / 1000, fade)
}

// Hold on the first cut and the step round the stump. Stay with Blue
// through the full impact, approach and rescue.
take('notch-red', first - 920, second + 530, 0.04)
take('break', second + 530, revive + 1260, 0.16)

// Show the first bundle, then cut ahead to bucking the last few metres.
take('load0-red', cut0 - 590, cues.picked0.at + 154)
take('load2-blue', cut2 - 240, cues['load2-blue'].at + 335)
take('load3-red', cut3 - 200, done + 1090, 0.16)

// This time the cutter stays put. Keep the hillside in frame as the
// trunk comes down and switch to the player next to the crown.
take('ridge-blue', hill - 680, hill + 1620, 0.04)
take('downhill-red', hill + 1620, cues['powder-red'].at + 420, 0.04)
take('rest-green', cues['powder-red'].at + 420, cues['rest-green'].at + 680, 0.16)
take('two-trees', pair - 665, cues['together-red'].at + 345, 0.37)

await exportFilm(
  'tree-felling',
  'Three players in one room. Starting positions, weather and gear were staged. Real-time gameplay with each player’s own game audio and music off. The edit skips some repeated cuts and pickups, and travel between trees.',
  3,
)
