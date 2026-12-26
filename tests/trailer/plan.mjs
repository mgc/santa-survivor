// Offsets are seconds from actual gameplay events. A pair in the
// duration column cuts directly to a second event in the same take.
export function sequence(cut) {
  cut('morning', 'turn', -0.55, 5.25, 'Five days to fill his list', { plate: 'list' })
  cut('timber', 'axe', -1.06, 2.47, 'Chop a tree', { crop: [1280, 720, 336, 276], gain: 2 })
  cut('orchard', 'lift', -0.68, 2.08, 'Lend a shoulder', { crop: [1376, 774, 322, 190] })
  cut('pine-cone', 'pick', -0.63, 2.32, 'Reach the pinecone', {
    crop: [1376, 774, 244, 306],
    gain: 2,
  })
  cut('sled', 'push', -0.22, 4.03, 'Under the spruce arch')
  cut('crossing', 'gate8', -0.62, 1.65, 'At the crossroads', { gain: -0.5 })
  cut('riders', 'gate9', -0.12, 1.49, 'Sled into the yard')
  cut('collision', 'run', -0.45, ['impact', 1.36], 'Watch the barrel!', { gain: -1 })
  cut('hurry', 'slap', -0.58, ['gift', 0.46], 'Steal a present', {
    crop: [1536, 864, 226, 176],
    gain: 1,
  })
  cut('workshop', 'chute', -1.48, ['fold', -0.17], 'Take a robot from the Magic Mill')
  cut('workshop', 'fold', -0.17, ['wrapped', 0.26], 'Wrap the present', {
    crop: [1280, 720, 422, 239],
    gain: 3,
  })
  cut('workshop', 'gift', -2.26, 4.15, 'Deliver to the fir')
  cut('window', 'tally', -0.06, 3.6, 'Count the gifts')
  cut('window', 'dream', 0.04, 3.92, 'Dream Upgrades')
  cut('fen', 'wisp', -1.65, 3.22, 'A wisp at dusk')
  cut('wolf', 'first', -0.66, ['shot', 1.18], 'The wolf strikes', {
    crop: [1280, 720, 220, 256],
    gain: 2,
  })
  cut('bear', 'bite', -2.94, 3.55, 'The bear in a paper crown', {
    crop: [1280, 720, 274, 292],
    gain: 1,
  })
  cut('rescue', 'rescue', -0.98, 1.84, 'Help an elf up', { crop: [1536, 864, 178, 134] })
  cut('powder', 'spark', -0.9, 4.32, 'Race a burning fuse')
  cut('aurora', 'sky', 0, 3.24, 'An unpaid debt', { plate: 'debt' })
  cut('arrival', 'lane', 1.01, 5.55, 'Santa walks in', { plate: 'santa' })
  cut('horns', 'hit', -1.8, 2.92, 'The sweep', { crop: [1600, 900, 160, 78] })
  cut('jump', 'wave', -1.61, 2.44, 'Leap over the stomp', { crop: [1536, 864, 134, 70] })
  cut('arrival', 'throw', -0.74, 1.01, 'Flaming coal')
  cut('fireball', 'coal-hit', -0.57, 1.24, 'Incoming', { gain: 3 })
  cut('aurora', 'sky', 3.22, 5.82, 'Santa Survivor', { plate: 'title' })
}
export function score(start, total) {
  // The same original WAV masters used to build the game’s music.
  const night = start('dream'),
    // Keep the bang clear of the fanfare, then bring it in on the
    // slap. Leave room for the whole crossfade on the 22-second master.
    handoff = Math.max(start('slap') + 0.45, night + 0.57 - 21.95),
    wolf = start('wisp'),
    twilight = start('sky'),
    boss = start('lane'),
    end = start('sky', 1)
  return [
    ['daybreak', 0, 0, 23.7, 0.2, 1.8, 16],
    ['victory', handoff, 0, night - handoff + 0.57, 0.51, 1.5, -6.9],
    ['dreams', night - 0.33, 1.2, wolf - night + 0.92, 0.49, 0.78, 12],
    [
      'blue-hour',
      wolf - 0.68,
      66.3 - (twilight - wolf) - 0.9,
      twilight - wolf + 0.87,
      1.4,
      0.86,
      -0.1,
    ],
    ['last-stand', boss - 0.61, 6, end - boss + 0.82, 0.87, 0.2, -5],
    ['victory', end + 0.11, 11.02, total - end - 0.14, 0.21, 0.76, -6],
  ]
}
