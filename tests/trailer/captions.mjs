// The same shot can occur twice in the movie. Use the action for the
// workshop, tally and second throw angle so each link remains unique.
export function sceneId({ take, anchor, plate }) {
  if (plate === 'title') return 'title'
  if (take === 'workshop' || take === 'window' || anchor === 'throw') return anchor
  return take
}

// Time these against the recorded effects and the final mix. Attach them to
// cuts so new workshop takes can vary in length without shifting the ending.
// The film in the gallery predates the extra sled collision. It also
// has different wolf and close-up sound cues. Use its original timings.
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
  const scenes = new Map(cuts.map((cut) => [sceneId(cut), cut.time]))
  return (
    'WEBVTT\n\n' +
    cues(scenes.has('collision'))
      .map(([id, offset, length, sound]) => {
        const at = scenes.get(id) + offset
        return stamp(at) + ' --> ' + stamp(at + length) + '\n[' + sound + ']\n'
      })
      .join('\n')
  )
}
