import assert from 'node:assert/strict'

// Use the story card or action to distinguish repeat visits to a camera.
const snowstorm = [
  ['list', 0.4, 2.1, 'Playful woodwinds'],
  ['list', 2.64, 1.5, 'Boots crunch in the snow'],
  ['axe', 0.6, 1.43, 'Axes strike wood'],
  ['crash', 0.43, 2.37, 'Wood creaks, then the tree crashes down'],
  ['buck', 0.23, 1.92, 'Rhythmic chopping'],
  ['gather', 0.1, 1.66, 'Wood knocks together'],
  ['haul', 0.91, 1.68, 'Logs clatter onto the sled'],
  ['push', 0.25, 2.83, 'Sled runners scrape over snow'],
  ['gate6', 0.04, 2.13, 'Wind rushes past'],
  ['chute', 0.24, 2.87, 'Mill whirs and clatters'],
  ['fold', 0.14, 2.6, 'Wrapping paper rustles'],
  ['gift', 1.8, 1.99, 'Two bright chimes'],
  ['select', 0.11, 1.75, 'Low strings pulse'],
  ['select', 1.99, 1.46, 'A high chime sounds'],
  ['sprint', 0.06, 2.01, 'Running footsteps in gusting wind'],
  ['slip', 0.01, 1, 'Boots skid on ice'],
  ['snap', 0.17, 1.19, 'Wolf snarls'],
  ['spark', 0.7, 1.91, 'Fuse crackles, bowstring twangs'],
  ['spark', 2.85, 1.14, 'Explosion'],
  ['debt', 0.53, 2.15, 'Wind and footsteps'],
  ['santa', 0.01, 1.5, 'Urgent strings swell'],
  ['santa', 1.59, 1.44, 'Bowstrings twang, arrows thud'],
  ['looseAgain', 1.53, 1.24, 'Two more arrows strike'],
  ['title', 0.25, 3.88, 'Triumphant fanfare'],
]

// Keep earlier exports verifiable against their own soundtracks.
const minute = [
  ['list', 0.4, 2.1, 'Playful woodwinds'],
  ['list', 2.64, 1.51, 'Boots crunch in the snow'],
  ['axe', 0.65, 1.45, 'Axes strike wood'],
  ['crash', 0.48, 2.02, 'Wood creaks, then the tree crashes down'],
  ['haul', 0.99, 1.67, 'Logs clatter onto the sled'],
  ['push', 0.25, 2.78, 'Sled runners scrape over snow'],
  ['gate8', 0.03, 2.34, 'Wind rushes past'],
  ['chute', 0.14, 2.47, 'Mill whirs and clatters'],
  ['fold', 0.17, 2.43, 'Wrapping paper rustles'],
  ['gift', 2.14, 1.44, 'A bright chime rings out'],
  ['alarm', 0.28, 2.4, 'A low growl under pulsing strings'],
  ['sprint', 0.02, 2.2, 'Running footsteps'],
  ['snap', 0.03, 1.6, 'Wolf snarls and snaps'],
  ['spark', 0.87, 1.88, 'Fuse crackles'],
  ['spark', 2.96, 1.13, 'Explosion'],
  ['debt', 0.63, 1.98, 'Only the wind remains'],
  ['santa', 0.02, 3.17, 'Bells jangle over urgent strings'],
  ['looseRed', 1.55, 1.95, 'Bowstrings twang, arrows thud'],
  ['looseAgain', 1.17, 1.18, 'Another arrow strikes'],
  ['hit', 0.71, 1.06, 'A thump and a scream'],
  ['wave', 0.49, 1.11, 'Heavy stomp'],
  ['coal-hit', 0.18, 1.08, 'Whoosh and a fiery crack'],
  ['title', 0.25, 3.88, 'Triumphant fanfare'],
]

// Retain the original cue sheet for verification of earlier exports.
function sceneId({ take, anchor, plate }) {
  if (plate === 'title') return 'title'
  if (take === 'workshop' || take === 'window' || anchor === 'throw') return anchor
  return take
}

// Time these against the recorded effects and the final mix. Attach them to
// cuts so new workshop takes can vary in length without shifting the ending.
// Earlier cuts without the sled collision use different wolf and close-up cues.
const cues = (collision) => [
  ['morning', 0.55, 2.1, 'Playful woodwinds'],
  ['morning', 2.82, 1.95, 'Boots crunch in the snow'],
  ['timber', 0.99, 1.57, 'Axe strikes wood'],
  ['pine-cone', 0.55, 1.38, 'Soft pop'],
  ['sled', 0.24, 2.65, 'Sled runners scrape over snow'],
  ['crossing', 0.28, 2.42, 'Wind rushes past'],
  ...(collision ? [['collision', 1.01, 1.37, 'A barrel erupts with a bang']] : []),
  ['hurry', 0.49, 1.5, 'Sharp slap'],
  ['hurry', 2.28, 1.86, 'Paper crinkles'],
  ['chute', 0.72, 2.47, 'Mill clatters, then dings'],
  ['fold', 0.07, 1.72, 'Wrapping paper rustles'],
  ['gift', 1.79, 2.13, 'A bright chime rings out'],
  ['tally', 0.04, 3.1, 'Bell tolls over a flurry of chimes'],
  ['dream', 0.24, 2.98, 'Music softens to a lullaby'],
  ['fen', 0.07, 2.9, 'Low strings pulse under the wind'],
  collision
    ? ['wolf', 0.52, 3.93, 'Two shots, a snarl and a yelp']
    : ['wolf', 1.51, 2.05, 'Wolf snarls, snaps and yelps'],
  ['bear', 0.28, 2.26, 'Bear growls'],
  ['bear', 2.79, 1.12, 'Elf screams'],
  ['rescue', 0.48, 1.1, 'Chime'],
  ['powder', 0.92, 1.87, 'Fuse crackles'],
  ['powder', 2.95, 1.3, 'Explosion'],
  ['aurora', 0.15, 2.54, 'Only the wind remains'],
  ['arrival', 0.04, 3.65, 'Bells jangle over urgent strings'],
  collision
    ? ['horns', 0.34, 2.42, 'Brass swells, then a thud and a scream']
    : ['horns', 0.05, 2.08, 'Brass swells'],
  ['jump', 0.03, 2.29, 'Cowbells, then a heavy stomp'],
  ['throw', 0.14, 2.08, 'Whoosh, then a fiery crack'],
  ['title', 0.22, 4.24, 'Triumphant fanfare'],
]
function stamp(seconds) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23)
}
export function trailerCaptions(cuts) {
  const short = cuts.some((cut) => cut.take === 'loading')
  const scenes = new Map(
    cuts.map((cut) => [short ? (cut.plate ?? cut.anchor) : sceneId(cut), cut.time]),
  )
  const track = scenes.has('gate6') ? snowstorm : short ? minute : cues(scenes.has('collision'))
  let end = 0
  return (
    'WEBVTT\n\n' +
    track
      .map(([id, offset, length, sound]) => {
        const at = scenes.get(id) + offset
        assert(at >= end, 'Missing or overlapping caption at ' + id)
        end = at + length
        // Leave the story text and player count unobstructed.
        const top = short && ['list', 'debt', 'santa', 'title'].includes(id)
        return (
          stamp(at) + ' --> ' + stamp(at + length) + (top ? ' line:7%' : '') + '\n[' + sound + ']\n'
        )
      })
      .join('\n')
  )
}
