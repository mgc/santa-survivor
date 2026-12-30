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

// Keep the cues shared with the one-minute cut tied to their actions.
const fromMinute = (...ids) => snowstorm.filter(([id]) => ids.includes(id))
const extended = [
  ...fromMinute('list', 'axe'),
  ['split', 0.19, 1.45, 'The trunk creaks and splits'],
  ['crash', 0.84, 1.94, 'A crash and a yell'],
  ['help', 0.63, 1.6, 'A chime rings out over the chopping'],
  ...fromMinute('buck', 'gather'),
  ['lift', 0.08, 1.55, 'Strings pick up speed'],
  ['pick', 0.24, 1.62, 'Soft rustling'],
  ['basket', 1.41, 1.89, 'Crunching footsteps'],
  ['caw', 0.36, 2.07, 'Crows caw and flap their wings'],
  ['dive', 1.35, 1.52, 'A rush of wings, then a smack'],
  ['shotgun', 1.19, 1.31, 'Shotgun blast'],
  ...fromMinute('haul', 'push', 'gate6'),
  ['canter', 0.11, 2.32, 'Hoofbeats in the snow'],
  ['bank', 1.08, 2.45, 'Ice creaks, then breaks'],
  ['frost', 1.7, 1.17, 'A bright chime'],
  ['stove', 0.07, 1.31, 'Boots on floorboards'],
  ['hotdog', 0.05, 1.5, 'Crackling and a clink'],
  ...fromMinute('chute', 'fold', 'gift', 'select', 'sprint', 'slip', 'snap', 'spark'),
  ['build', 0.12, 2.56, 'Footsteps in howling wind'],
  ['kitBlue', 0.42, 2.38, 'Wooden clacks and rustling'],
  ...fromMinute('debt'),
  ['santa', 0.01, 1.76, 'Turrets fire as the strings swell'],
  ['santa', 1.95, 1.3, 'Bowstrings twang, arrows thud'],
  ...fromMinute('looseAgain', 'title'),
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
// The two edits share sounds but visit the workshop and the upgrade screen
// in a different order. Keep cues relative to their cuts, including the
// pause in the score for the first footfall on the ice.
function crossing(scenes, approach, songs) {
  const full = scenes.has('stroke1')
  const single = scenes.has('load12')
  const skiPass = scenes.has('pass')
  // Archived edits have a different score over the same camera angles.
  const playing = (cue, scene) => {
    const time = scenes.get(scene)
    return songs.some(
      ({ name, at, duration }) => name === cue && at <= time && time < at + duration,
    )
  }
  const reprise = playing('daybreak', 'carve')
  const siege = playing('last-stand', 'debt')
  const saw = full ? Math.min(3.11, scenes.get('hinge') - scenes.get('stroke1') - 0.28) : 0
  const common = full ? extended : snowstorm
  const track = [
    ...common.filter(([id]) =>
      [
        ...(skiPass ? [] : ['fold']),
        ...(skiPass || reprise ? [] : ['push', 'select']),
        ...(single ? [] : ['gift']),
        'stove',
        'hotdog',
        'build',
        'kitBlue',
        ...(siege ? [] : ['debt']),
        ...(approach ? [] : ['santa', 'looseAgain']),
        'title',
        'pick',
        'caw',
        'shotgun',
      ].includes(id),
    ),
    ...(siege ? [['debt', 0.04, 2.59, 'Urgent strings rise over running footsteps']] : []),
    // On the longer approach Santa only enters turret range on the second volley.
    ...(approach
      ? [
          ['santa', 0.01, 1.64, siege ? 'Bows creak as the horns fade' : 'Urgent strings swell'],
          ['santa', 1.81, 1.55, 'Bowstrings twang, arrows thud'],
          ['looseAgain', 1.55, 1.18, 'Turrets fire and two more arrows strike'],
        ]
      : []),
    ['list', 0.36, 1.71, 'Playful woodwinds'],
    ['list', skiPass ? 2.18 : 2.24, skiPass ? 0.98 : 1.16, 'Boots crunch in the snow'],
    ['axe', 0.12, 1.28, 'Axes strike wood'],
    ['crash', 0.1, skiPass ? 2.1 : 2.24, 'Wood creaks, then the tree crashes down'],
    ['buck', 0.1, skiPass ? 1.39 : 1.48, 'Rhythmic chopping'],
    ['gather', 0.1, 1.09, 'Wood knocks together'],
    ['stroke1', 0.17, saw, 'Saw rasps back and forth'],
    ['hinge', 0.11, 1.56, 'The trunk splits'],
    ['impact', 1.21, 1.23, 'A crash and a yell'],
    ['angel', 0.62, 1.42, 'Snow rustles'],
    ['help', scenes.has('angel') ? 0.58 : 1.08, 1.18, 'A bright chime'],
    ['lift', 0.09, 1.51, reprise ? 'Bells and plucked notes' : 'Strings pick up speed'],
    ['basket', 0.32, 1.72, 'Crunching footsteps'],
    ['load12', 0.04, 1.07, 'Logs clatter onto the sled'],
    ['haul', 0.75, 1.27, 'Logs clatter onto the sled'],
    ['gate6', 0.04, 1.44, 'Wind rushes past'],
    ['deep', 0.05, 1.6, 'Footsteps crunch in the storm'],
    ['pick0', 0.12, 1.57, 'Pickaxes strike stone'],
    ...(reprise
      ? [
          ['push', 0.25, 2.83, 'Lively brass over scraping sled runners'],
          ['carve', 0.04, 2.32, 'Skis hiss under playful woodwinds'],
          ['select', 0.11, 1.75, 'Woodwinds hold a long note'],
          ['select', 1.99, 1.46, 'A high chime sounds'],
        ]
      : [['carve', 0.04, 2.32, 'Ski poles tap, then skis hiss over snow']]),
    ['cross', 0.14, 2.12, 'Hooves drum across the bridge'],
    ['reins', 0.17, 2.19, 'Hoofbeats and rattling runners'],
    ['grip', 0.19, 1.36, 'Wood creaks under the weight'],
    ['heave', 0.06, 1.75, 'Boots pound in unison'],
    ...(single
      ? [
          ['grip', 1.87, 1.55, 'Footsteps crunch together'],
          ['creak', 3.47, 1.38, 'Footsteps on ice'],
          ['gift', skiPass ? 1.21 : 1.51, 1.09, 'A bright chime'],
        ]
      : []),
    ...(skiPass
      ? [
          ['push', 0.17, 2.69, 'Sled runners scrape over snow'],
          ['fold', 0.13, 2.54, 'Wrapping paper rustles'],
          ['select', 0.11, 1.48, 'Low strings pulse'],
          ['select', 1.68, 1.37, 'A high chime sounds'],
          ['pass', 0.03, 1.22, 'Boots crunch in deep snow'],
          ['pass', 1.29, 1.48, 'Skis swish past'],
        ]
      : []),
    ['creak', 0.22, 2.53, 'The ice creaks under slow footsteps'],
    ['break', 0.04, 1.31, 'Ice cracks, then a splash'],
    ['frost', 1.32, 1.44, 'A bright chime'],
    ['shoot', 1.42, 1.89, 'Bowstring twangs and a fuse hisses'],
    ['shoot', 3.81, 1.28, 'A blast scatters rocks'],
    ['chute', 0.23, skiPass ? 1.85 : 2.25, 'Mill whirs and clatters'],
    ['last', 0.23, 1.09, 'A box snaps shut'],
    ...(playing('daybreak', 'caw') ? [['load', 0.93, 1.82, 'Playful woodwinds return']] : []),
    ['under', 1.27, 1.14, 'A chime rings out'],
    ['dive', 1.35, 1.52, 'A rush of wings, then a smack'],
    ['recipe', 1.4, 1.31, 'Crafting chime'],
    ['hop', 0.32, 1.19, 'A soft pop'],
    [
      'sprint',
      0.06,
      1.97,
      reprise ? 'Low strings pulse under running feet' : 'Running footsteps in gusting wind',
    ],
    ['slip', 0.01, 0.89, 'Boots skid on ice'],
    ['bite', 0.06, 0.96, 'Wolf snarls'],
    ['spark', 0.4, 1.57, 'Fuse crackles, bowstring twangs'],
    ['spark', 2.13, 1.14, 'Explosion'],
  ]
  return track
    .filter(([id]) => scenes.has(id))
    .sort(([a, offsetA], [b, offsetB]) => scenes.get(a) + offsetA - (scenes.get(b) + offsetB))
}

function stamp(seconds) {
  return new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23)
}
export function trailerCaptions(cuts, songs = []) {
  const short = cuts.some((cut) => cut.take === 'loading')
  const scenes = new Map(
    cuts.map((cut) => [short ? (cut.plate ?? cut.anchor) : sceneId(cut), cut.time]),
  )
  const track = scenes.has('creak')
    ? crossing(
        scenes,
        cuts.some((cut) => Number.isFinite(cut.events?.lantern)),
        songs,
      )
    : scenes.has('shotgun')
      ? extended
      : scenes.has('gate6')
        ? snowstorm
        : short
          ? minute
          : cues(scenes.has('collision'))
  let end = 0
  return (
    'WEBVTT\n\n' +
    track
      .map(([id, offset, length, sound]) => {
        const at = scenes.get(id) + offset
        assert(at >= end, 'Missing or overlapping caption at ' + id)
        end = at + length
        if (id === 'title' && cuts.at(-2)?.toBlack) {
          const title = cuts.at(-1)
          end = Math.min(end, title.time + title.length - 0.25)
        }
        // Leave the story text and player count unobstructed.
        const top = short && ['list', 'debt', 'santa', 'title'].includes(id)
        return (
          stamp(at) + ' --> ' + stamp(at + length) + (top ? ' line:7%' : '') + '\n[' + sound + ']\n'
        )
      })
      .join('\n')
  )
}
