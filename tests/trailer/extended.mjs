import { finale, toBlack } from './plan.mjs'

// Use --extended with pnpm record:trailer, review:trailer and test:trailer.
// The offsets are seconds from actions on the individual recording clocks.
export function sequence(cut) {
  cut('morning', 'turn', -0.18, 4, 'Twelve days to fill his list', { plate: 'list' })

  // Two pairs of strokes, then follow the trunk into Green's point of view.
  // Cut in once the blade has settled in the trunk. Keep the reversal on stroke two.
  cut('crosscut', 'stroke1', 0.26, 1.38, 'Red and Blue pull the saw through the redwood', {
    crop: [1504, 846, 172, 204],
    gain: 4,
  })
  cut('crosscut', 'stroke9', -0.11, 1.78, 'Reverse angle on the last two pulls', { gain: 4 })
  cut('teeth', 'hinge', 0.77, 1.11, 'The redwood starts to fall', { gain: 1 })
  cut('revive', 'impact', -1.29, 2.05, 'The redwood lands on Green', { gain: -4 })
  cut('revive', 'help', -0.64, 2.53, 'Blue runs to Green and revives them beside the fallen log', {
    crop: [1248, 702, 368, 338],
    gain: 3,
  })
  cut('needles', 'lift', -0.45, 1.84, 'Blue lifts Green and Red lifts them both', { gain: 3 })
  cut('branch', 'pick', -0.26, 1.97, 'Green picks four pinecones from the high branch', {
    crop: [1536, 864, 138, 188],
    gain: 4,
  })
  cut('branch', 'basket', 0.24, 2.37, 'The stack wobbles down the mountain', { gain: 3 })

  // Unhitched descent, then the separate bridge run with Green on the logs.
  cut('loading', 'haul', -0.26, 2.69, 'Load the last eight logs and climb aboard', { gain: 4 })
  cut('sled', 'push', 0.14, 3.54, 'Take the sled under the spruce arch', { gain: 5 })
  cut('downhill', 'gate6', 0.39, 1.76, 'Race down Timber Run', {
    crop: [1216, 684, 352, 270],
    gain: 4,
  })
  cut('chasecam', 'reins', 0.15, 1.34, 'Look along the tow rope past Green to the two riders', {
    crop: [1440, 810, 216, 58],
    gain: 4,
  })
  cut(
    'tow',
    'crest',
    -0.3,
    2.43,
    'Blaze pulls all sixteen logs across the bridge and turns right into town',
    { gain: 4 },
  )

  // The first creak is shared with the minute trailer. Stay with Blue for
  // the wisp, switch to Red on the bank for the pull out of the hole.
  cut('glow', 'creak', -0.31, 4.38, 'Blue edges across Wisp Fen at dusk and takes the light', {
    crop: [1504, 846, 312, 114],
    gain: 4,
  })
  cut('glow', 'break', -0.24, 1.29, 'The ice gives way under Blue', {
    crop: [1376, 774, 276, 210],
    gain: 4,
  })
  cut(
    'icebank',
    'frost',
    -0.38,
    3.12,
    'Red jumps to the hole and pulls Blue out of the freezing water',
    { gain: 4 },
  )
  cut('cook', 'stove', -0.59, 1.49, 'At the workshop Snack bar', { gain: 3 })
  cut('cook', 'recipes', -0.06, 1.87, 'Cook a hotdog from wolf meat', { gain: 4 })
  cut('cook', 'hotdog', 0.01, 2.19, 'Turn around with a hotdog and a popsicle', {
    crop: [1248, 702, 652, 254],
    gain: 4,
  })

  // Keep the trench in view until both miners reach the vein. Cut closer
  // on the first swing, then stay behind Blue all the way down Split Crown.
  cut(
    'stormpick',
    'deep',
    -0.8,
    1.75,
    'In a snowstorm, Red and Blue push through a drift in boots with their pickaxes',
    {
      crop: [1344, 756, 246, 234],
      gain: 6,
    },
  )
  cut('stormpick', 'pick0', -0.07, 1.92, 'Trade four blows and knock copper loose in the storm', {
    crop: [1088, 612, 358, 354],
    gain: 3,
  })
  cut(
    'skiturn',
    'carve',
    -2.41,
    2.43,
    'Ski from Split Crown. Red jumps and lands, then Blue carves gently to the right',
    { crop: [1504, 846, 326, 234], gain: 1.5 },
  )

  cut('latebow', 'select', -0.91, 4.2, 'Night 9 · Spend ten team points to unlock the bow', {
    gain: 5,
  })
  cut('copper', 'shoot', -1.66, 4.79, 'Red shoots a keg and blasts the copper vein open', {
    gain: -2,
  })
  cut('pickup', 'mine', -1.05, 2.12, 'Blue collects the loose ore', { gain: 3 })

  cut('workshop', 'chute', -2.65, 4.89, 'Blue speeds up the mill and Red collects the robot', {
    gain: 4,
  })
  cut('workshop', 'fold', -0.09, 3.44, 'Blue wraps while Red ties the bow at the next mat', {
    crop: [1408, 792, 62, 76],
    gain: 4,
  })
  cut('workshop', 'gift', -3.64, 5.23, 'Both elves deliver their parcels under the tree', {
    gain: 3,
  })
  cut('box', 'last', -0.45, 1.42, 'A fourth robot goes in and the lid snaps shut', {
    crop: [1344, 756, 168, 218],
    gain: 3,
  })
  cut('box', 'load', -0.5, 1.61, 'Red and Blue carry the giant present together', {
    crop: [1408, 792, 214, 216],
    gain: 3,
  })
  cut('giant', 'under', -1.61, 2.79, 'Set the giant box under the same tree', { gain: 3 })

  cut('flurry', 'caw', -0.36, 1.25, 'Red brings up the shotgun', { gain: 2 })
  cut('swooping', 'dive', -1.43, 1.95, 'The flock swoops down', { gain: 3 })
  cut('returnfire', 'shotgun', -1.28, 2.58, 'A crow strikes Red and Red shoots it down', {
    crop: [1632, 918, 118, 12],
    gain: -1,
  })
  cut('returnfire', 'taken', -0.36, 1.1, 'Blue picks up the fallen crow', { gain: 3 })
  cut('millinery', 'recipe', -0.36, 2.39, 'Craft the fancy crow hat at the workbench', { gain: 4 })
  cut('millinery', 'wear', -0.51, 2.87, 'Blue puts it on and turns to camera', {
    crop: [1216, 684, 348, 294],
    gain: 4,
  })
  cut('millinery', 'hop', -0.39, 1.82, 'Jump solo for a low pinecone in the new hat', { gain: 3 })

  cut('hoist', 'grip', -0.12, 2.24, 'Yellow takes the fourth grip as the elves lift the cannon', {
    gain: 3,
  })
  cut('ropes', 'heave', 0.03, 1.03, 'All six elves start walking in step', { gain: 3 })
  cut('six', 'carry4', -0.03, 1.14, 'Reverse to show all six carriers and their prints', {
    crop: [1472, 828, 234, 122],
    gain: 4,
  })
  cut('wolf', 'sprint', -0.11, 2.29, 'Outrun the wolf in a snowstorm', {
    crop: [1280, 720, 400, 328],
    gain: 3,
  })
  cut('skid', 'slip', -0.5, 0.92, 'Blue jumps as Red slips on ice', {
    crop: [1536, 864, 30, 190],
    gain: 3,
  })
  cut('bite', 'bite', -0.27, 0.74, 'The wolf nips Red as he gets back on his feet', {
    crop: [1248, 702, 304, 292],
    gain: 1,
  })
  cut('powder', 'spark', -0.03, 3.3, 'Blue covers Red as the powder keg blows', {
    crop: [1600, 900, 80, 56],
    gain: -2,
  })
  cut(
    'gate',
    'build',
    -0.26,
    2.94,
    'Christmas Eve · Place two turrets at the Timber Run entrance',
    { crop: [1568, 882, 288, 108], gain: 4 },
  )
  cut('rampart', 'kitBlue', -0.86, 3.8, 'Set up two barricades and fall back into the yard', {
    gain: 4,
  })
  cut('wallsky', 'sky', 1.32, 3.43, 'Miss a single gift…', { plate: 'debt' })
  // Match the descent between draws. Leave the longer arrow flights on
  // screen and let the last stride towards the lantern fall into black.
  cut('volleywall', 'looseBlue', -2.39, 3.52, 'He collects in person', {
    plate: 'santa',
    crop: [1536, 864, 146, 106],
    gain: 5,
  })
  cut(
    'wallreverse',
    'looseAgain',
    -1.7,
    3.25,
    'Over Blue’s shoulder as the second volley hits Santa above the lantern',
    { crop: [1152, 648, 180, 138], gain: 7, toBlack },
  )
  cut('wallsky', 'sky', 5.29, 5.05, 'Santa Survivor', { plate: 'title', crop: [960, 540, 480, 0] })
}

export function score(start, total) {
  const downhill = start('push')
  const ice = start('creak')
  const thaw = ice + 1.77
  // Put the first woodwind flourish on the cut to Split Crown. Leave
  // the fuse and the blast to the players' own sounds.
  const skis = start('carve') - 5.65
  const aim = start('shoot')
  const workshop = start('chute') - 0.37
  // Bring Daybreak back as they carry the big box. Its first flourish
  // follows the diving crows and the second phrase still lands on the hat.
  const reprise = start('recipe') - 10.52
  const wolf = start('sprint')
  const yard = start('sky')
  const end = start('sky', 1)
  return [
    ['daybreak', 0, 0.78, downhill - 0.1, 0.21, 1.07, 15.4],
    ['victory', downhill - 0.19, 3.42, ice - downhill + 0.06, 0.18, 0.68, -6.2],
    ['dreams', thaw, 34.25, skis - thaw + 0.43, 0.87, 1.05, 12.5],
    ['daybreak', skis, 0.78, aim - skis + 0.58, 0.28, 0.71, 16.5],
    ['victory', workshop, 0.24, reprise - workshop + 0.69, 0.45, 0.79, -5.2],
    ['daybreak', reprise, 0.67, wolf - reprise - 0.14, 0.2, 0.84, 15.4],
    ['blue-hour', wolf - 0.1, 50.47, yard - wolf + 0.22, 0.1, 0.68, 0],
    // The first attack in Last Stand is at 0.47 s. Land it on the yard
    // cut as Blue Hour fades, then stay with the siege through both volleys.
    ...finale({ start: yard - 0.16, offset: 0.31, rise: 0.15 }, end, total),
  ]
}
