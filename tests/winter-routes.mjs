import { spawnEnemy } from '../src/game/combat.ts'
import { atRest, newHorse, seatHorse } from '../src/game/horse.ts'
import { Shift } from '../src/game/shift.ts'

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
    if (mode === 'shoes') {
      s.owned.push('walk', 'shoes')
      s.players.me.footwear = { kind: 'shoes', id: ++s.serial }
    }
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
  const routes = {
    'winter-yard': walk(2.51, 16.46, 3),
    'winter-forest': walk(-10.44, -26.4, 1.2, -1.24, 'storm'),
    'winter-storm': walk(2.51, 16.46, 3, 0, 'storm'),
    // A clear 10.9 m stretch of deep powder in the benchmark's valley.
    // The old camera path now crossed a fence on bare ground.
    'winter-drift': walk(6.5, -22, 10.9, 0, 'boots'),
    'winter-shoes': walk(6.5, -22, 10.9, 0, 'shoes'),
    'winter-sled': walk(-6.5, 1, 63, 0, 'sled'),
    'winter-fen': walk(55.5, -38.7, 3.9),
    'winter-wolf': wolf,
    'winter-timber': walk(11, -69.5, 10.9, Math.atan2(1, 2.5), 'boots'),
  }
  // Run the cold transition by itself. The existing fight replay accepts
  // a partial world snapshot for each 30 Hz simulation step.
  const onset = walk(2.51, 16.46, 3)
  const weather = Array.from({ length: 180 }, (_, i) => {
    const now = onset.s.now + (i * 1000) / 30
    const fraction = Math.max(0, (i - 50) / 133)
    const started = now - fraction * 300000
    return { now, started, deadline: started + 300000, weather: i < 50 ? 'sun' : 'storm' }
  })
  // Cross the coat cutoff on foot, then ride the same snowy lane as
  // the sled. Feed both the rider and horse at 30 Hz during the replay.
  function horseRoute(ridden) {
    const { s, poses } = ridden ? walk(-6.5, 1, 63, 0, 'ride') : walk(0, 20, 10.5)
    const horse = (s.horse = newHorse(s.now))
    if (ridden) {
      horse.tamedAt = s.now - 10000
      horse.tamer = 'me'
      horse.riders.push('me')
      Object.assign(horse.motion, poses[0], { mode: 'ride', yaw: 0 })
      seatHorse(s)
    } else horse.motion = atRest({ x: 0, z: 8, yaw: Math.PI / 2 }, s.now)
    const initial = structuredClone(s)
    const fight = Array.from({ length: 180 }, (_, i) => {
      const now = s.now + (i * 1000) / 30
      const pose = poses[Math.max(0, 2 * i - 60)]
      if (ridden) {
        Object.assign(horse.motion, pose)
        seatHorse(s)
      } else Object.assign(s.players.me, pose)
      return structuredClone({ now, horse, players: s.players })
    })
    return { s: initial, poses, fight }
  }
  return {
    ...routes,
    'winter-onset': { ...onset, fight: weather },
    'winter-graze': horseRoute(false),
    'winter-horse': horseRoute(true),
  }
}

// Six separate cuts, then a close pack encounter. Simulate the actual
// movement, attacks and recoveries before profiling the rendering cost.
export function winterCrew() {
  const game = new Shift(8127, 1)
  const start = 1734999236000
  const ids = ['me', 'friend', 'green', 'gold', 'violet', 'teal']
  for (const id of ids) game.join(id, start)
  for (const id of ids) game.press(id, { round: 0, key: 'ready', seq: 1, yaw: 0 }, start)
  const s = game.s
  Object.assign(s, {
    day: 3,
    weather: 'storm',
    lastStormDay: 2,
    started: start - 214500,
    deadline: start + 85500,
    enemies: [],
    crows: [],
  })
  const lanes = [
    [13.55, -45],
    [11.8, -46.1],
    [15, -46.5],
    [8.55, -46.9],
    [16.42, -46.22],
    [21.3, -46.5],
  ]
  for (const [i, id] of ids.entries()) {
    const [x, z] = lanes[i]
    const hand = { id: ++s.serial, kind: i % 2 ? 'axe' : 'sword' }
    Object.assign(s.players[id], { x, z, face: 0, yaw: 0, aim: 0, hand })
  }
  for (const x of [10.2, 14.6, 17.2]) spawnEnemy(s, 'wolf', { x, z: -57.7 }, 1070)
  const initial = structuredClone(s)
  initial.round = 725
  let seq = 1
  const fight = Array.from({ length: 180 }, (_, i) => {
    const now = start + (i * 1000) / 30
    for (const [j, id] of ids.entries()) {
      const round = s.round
      game.input(id, { seq: ++seq, round, x: 0, z: -1, yaw: 0 }, now)
      if (i === 75 + j * 4 || i === 103 + j * 3) {
        const key = i < 100 ? 'guard' : 'dodge'
        game.press(id, { seq: ++seq, round, key, yaw: 0 }, now)
      }
    }
    game.step(now)
    const { players, enemies, flashes, blood } = s
    const frame = structuredClone({ now, players, enemies, flashes, blood })
    frame.players.me.ack = 100000
    return frame
  })
  return { s: initial, poses: Array(300), fight }
}
