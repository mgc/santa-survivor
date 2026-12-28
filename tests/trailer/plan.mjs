// Mark each shot from a live event. Fixed lengths keep the running time
// at one minute even when the sled or arrow arrives a little later.
export function sequence(cut) {
  cut('morning', 'turn', 0.08, 4.25, 'Five days to fill his list', { plate: 'list' })
  cut('timber', 'axe', -0.61, 1.75, 'Red notches the trunk, Blue cuts the hinge', {
    crop: [1472, 828, 130, 184],
    gain: 5,
  })
  cut('timber', 'crash', -2.03, 3.25, 'Both cutters get clear of the falling tree', { gain: -4 })
  cut('timber', 'buck', -0.25, 2.35, 'Chop the fallen log from both ends', {
    crop: [1632, 918, 20, 134],
    gain: 3,
  })
  cut('falling', 'gather', 0.12, 1.85, 'Pick up four logs each', { gain: 4 })
  cut('loading', 'haul', -0.09, 2.8, 'Load the last eight logs and climb aboard', { gain: 4 })
  cut('sled', 'push', -0.06, 3.75, 'Two riders under the spruce arch', { gain: 5 })
  cut('downhill', 'gate6', 0.39, 2.45, 'Face the riders as they race downhill', {
    crop: [1216, 684, 352, 270],
    gain: 4,
  })

  cut('workshop', 'chute', -2.06, 4.35, 'Blue speeds up the mill and Red collects the robot', {
    gain: 4,
  })
  cut('workshop', 'fold', -0.13, 3.15, 'Fold the paper and tie the ribbon', {
    crop: [1344, 756, 278, 200],
    gain: 4,
  })
  cut('workshop', 'gift', -2.68, 4.5, 'Deliver both parcels under the fir', {
    gain: 3,
  })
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
  cut('wolf', 'snap', -0.12, 0.78, 'The wolf lunges', { crop: [1440, 810, 256, 250] })
  cut('powder', 'spark', -0.66, 3.6, 'Blue covers Red as the powder keg blows', {
    crop: [1600, 900, 80, 56],
    gain: -2,
  })

  cut('aurora', 'sky', 1.24, 3.25, 'Miss a single gift…', { plate: 'debt' })
  cut('archers', 'looseBlue', -2.15, 3.05, 'He collects in person', { plate: 'santa', gain: 7 })
  cut('arrows', 'looseAgain', -1.6, 2.85, 'Both archers land a second shot', { gain: 7 })
  cut('aurora', 'sky', 5.36, 4.75, 'Santa Survivor', { plate: 'title', crop: [960, 540, 480, 0] })
}

export function score(start, total) {
  // The workshop theme ends as the upgrade tree opens.
  // Leave room for the wind and running footsteps after the blast.
  const home = start('chute') - 0.86
  const night = start('select')
  const twilight = start('sky')
  const boss = start('looseBlue')
  const end = start('sky', 1)
  return [
    ['daybreak', 0, 0.78, home + 1.31, 0.21, 1.48, 16.5],
    ['victory', home - 0.37, 0.24, night - home + 0.68, 0.45, 1.3, -5.2],
    ['blue-hour', night - 0.63, 64.56 - (twilight - night), twilight - night + 0.74, 0.88, 0.68, 0],
    ['last-stand', boss - 0.44, 6, end - boss + 0.58, 0.59, 0.2, -5],
    ['victory', end + 0.04, 11.69, total - end - 0.06, 0.16, 0.7, -6.2],
  ]
}
