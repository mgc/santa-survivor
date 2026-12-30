// One beat of darkness separates the battle from the title fanfare.
export const toBlack = { fade: 0.5, hold: 0.15 }

export function finale(boss, title, total) {
  const start = boss - 0.44
  return [
    ['last-stand', start, 6, title - toBlack.hold - start, 0.59, 0.65, -5],
    ['victory', title + 0.04, 11.69, total - title - 0.06, 0.16, 0.7, -6.2],
  ]
}

// Mark each shot from a live event. Fixed lengths keep the running time
// at one minute even when the sled or arrow arrives a little later.
export function sequence(cut) {
  cut('morning', 'turn', 0.08, 3.5, '12 days to fill his list', { plate: 'list' })
  cut('timber', 'axe', -0.54, 1.5, 'Red notches the trunk, Blue cuts the hinge', {
    crop: [1472, 828, 130, 184],
    gain: 5,
  })
  cut('timber', 'crash', -1.94, 2.4, 'Both cutters get clear of the falling tree', { gain: -4 })
  cut('timber', 'buck', -0.19, 1.7, 'Chop the fallen log from both ends', {
    crop: [1632, 918, 20, 134],
    gain: 3,
  })
  // Cut on the last axe stroke straight to the two loads landing.
  cut('loading', 'load12', -0.12, 1.17, 'Blue and Red load the last eight logs and board', {
    gain: 4,
  })
  cut('sled', 'push', 0.24, 3.35, 'Two elves sled downhill under the spruce arch', { gain: 5 })
  cut('quarry', 'pick0', -0.19, 1.85, 'Red and Blue alternate swings at the copper vein', {
    crop: [1248, 702, 392, 249],
    gain: 3,
  })
  cut(
    'bridge',
    'cross',
    -0.15,
    2.65,
    'Gallop across the bridge, turn right and bring the ore through the gate',
    {
      crop: [1600, 900, 156, 72],
      gain: 4,
    },
  )
  cut(
    'hoist',
    'grip',
    -0.12,
    3.7,
    'Yellow joins the lift and the four elves take their first steps',
    { gain: 3 },
  )
  cut(
    'homeward',
    'creak',
    -0.31,
    5.05,
    'Blue crosses the creaking ice at dusk, takes the wisp and turns back',
    {
      crop: [1472, 828, 226, 144],
      gain: 4,
    },
  )

  // Keep Red and the same robot in the foreground from the chute to the fir.
  cut('parcel', 'chute', -0.55, 2.47, 'Red takes the robot from the mill to the wrapping table', {
    gain: 4,
  })
  cut('parcel', 'fold', -0.13, 2.9, 'Red wraps the robot while Blue runs up with the next toy', {
    crop: [1568, 882, 152, 138],
    gain: 4,
  })
  cut('parcel', 'gift', -1.92, 2.57, 'Red carries the blue parcel under the tree', { gain: 3 })
  cut('window', 'select', -0.92, 4.2, 'Night 4 · Spend ten team points to unlock the bow', {
    gain: 5,
  })

  cut('wolf', 'sprint', 0.04, 2.15, 'Outrun the wolf in a snowstorm', {
    crop: [1280, 720, 400, 328],
    gain: 3,
  })
  cut('skid', 'slip', -0.5, 0.92, 'Blue leaps as Red slips on the ice', {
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

  cut('aurora', 'sky', 1.24, 3.25, 'Miss a single gift…', { plate: 'debt' })
  cut('archers', 'looseBlue', -2.15, 3.05, 'He collects in person', { plate: 'santa', gain: 7 })
  // Keep the last half-second of Santa’s approach on the outgoing cue.
  cut('arrows', 'looseAgain', -1.6, 3.5, 'Both archers land a second shot', { gain: 7, toBlack })
  cut('aurora', 'sky', 5.36, 4.1, 'Santa Survivor', { plate: 'title', crop: [960, 540, 480, 0] })
}

export function score(start, total) {
  // The workshop theme ends as the upgrade tree opens.
  // Leave room for the wind and running footsteps after the blast.
  const ice = start('creak')
  const home = start('chute') - 0.42
  const night = start('select')
  const twilight = start('sky')
  const boss = start('looseBlue')
  const end = start('sky', 1)
  return [
    ['daybreak', 0, 0.78, ice + 0.14, 0.21, 1.07, 16.5],
    ['victory', home - 0.37, 0.24, night - home + 0.68, 0.45, 1.3, -5.2],
    ['blue-hour', night - 0.63, 64.56 - (twilight - night), twilight - night + 0.74, 0.88, 0.68, 0],
    ...finale(boss, end, total),
  ]
}
