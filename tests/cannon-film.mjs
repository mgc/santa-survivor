// The two angles have independent capture clocks. Match both to UI
// changes and motion in the screenshots, keeping the local stereo mix.
import assert from 'node:assert/strict'
import { edit } from './cuts.mjs'

const raw = process.env.FILM_DIR || '.work/cannon-reel'
const { excerpt, exportFilm, play, cues } = await edit(raw, 'cannon', ['red', 'blue'])
assert.equal(play.santa.before, 2 * play.santa.after)
assert.equal(play.santa.guards, 2)
assert.ok(play.santa.knockback > 2)
const { disagree, again, push, home, reposition, turned, fire, hit } = play.cues
function take(shot, from, until, fade = 0.08) {
  excerpt(shot, (from - cues[shot].at) / 1000, (until - from) / 1000, fade)
}

// Red struggles, Blue joins, then one drags, they steer and finally split.
take('heave', cues['found-red'].at - 1210, disagree + 1720)
// Four more players join the same load. Follow the bend at the pond,
// cut down to the last hill and continue past the fir into the yard.
take('running-red', again - 460, push + 4260, 0.15)
take('bend10', cues.bend7.at - 570, cues.bend10.at + 1000, 0.15)
take('camp-red', cues.bend13.at - 1720, home + 1780, 0.17)
// The pair turns the barrel by carrying it. It stays put through the
// bell. Cut to Blue for the flash and back to Red for the impact.
take('turning-red', reposition - 450, turned + 800, 0.12)
take('sight-red', cues.breech.at - 250, fire - 490, 0.04)
take('boom-blue', fire - 490, hit, 0.04)
take('impact-red', hit, cues['cooldown-red'].at + 1320, 0.38)
await exportFilm(
  'wisp-fen-cannon',
  'Real-time gameplay from two Chromium views in one six-peer room. Game audio is on and music is muted. The fixture staged the discovery, weather and siege. The crew carried and turned the cannon using ordinary controls. The recording labels both players’ keys during the two-elf pull. Cuts skip part of the return and the wait for the siege.',
  2,
)
