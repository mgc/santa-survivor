import { spawnEnemy } from '../src/game/combat.ts'

// Five seconds per route, measured against the same 60 Hz walk in both builds.
// Keep these opt-in so the original forest and visibility studies stay comparable.
export function winterRoutes(route) {
  let round = 650
  function walk(x, z, distance, yaw = 0, mode = 'clear') {
    const end = { x: x + Math.sin(yaw) * distance, z: z - Math.cos(yaw) * distance }
    const data = route([{ x, z }, end], yaw, mode === 'sled', ++round)
    const { s, poses } = data
    s.day = 3
    s.enemies = []
    Object.assign(s.players.me, poses[0])
    if (s.sleds.length) Object.assign(s.sleds[0], poses[0])
    if (mode === 'shoes') s.owned.push('walk', 'shoes')
    if (mode === 'storm') {
      s.weather = 'storm'
      s.started = s.now - 214500
      s.deadline = s.now + 85500
    } else if (mode !== 'clear') s.lastStormDay = 2
    return data
  }

  const wolf = walk(0, 9.5, 1.4)
  const { s, poses } = wolf
  const p = s.players.me
  p.hand = { kind: 'sword', id: ++s.serial }
  for (const [x, z] of [
    [-0.6, 6],
    [2.13, 5.4],
    [-3.7, 3.5],
  ]) {
    const e = spawnEnemy(s, 'wolf', { x, z })
    e.yaw = Math.atan2(-x, z - p.z)
  }
  for (const [i, pose] of poses.entries()) {
    // Raise the guard twice and dodge to one side in between. The
    // renderer sees 30 Hz timestamps and ordinary 60 Hz interpolation.
    if (i === 30 || i === 206) {
      pose.guardItem = p.hand.id
      pose.guardAt = s.now + ((60 + i) * 1000) / 60
    }
    if (i === 122) {
      pose.dodgeAt = s.now + ((60 + i) * 1000) / 60
      pose.dodgeYaw = Math.PI / 2
    }
  }
  return {
    'winter-yard': walk(2.51, 16.46, 3),
    'winter-forest': walk(-10.44, -26.4, 1.2, -1.24, 'storm'),
    'winter-storm': walk(2.51, 16.46, 3, 0, 'storm'),
    'winter-drift': walk(13.5, -44, 10.9, 0, 'boots'),
    'winter-shoes': walk(13.5, -44, 10.9, 0, 'shoes'),
    'winter-sled': walk(-6.5, 1, 63, 0, 'sled'),
    'winter-fen': walk(55.5, -38.7, 3.9),
    'winter-wolf': wolf,
  }
}
