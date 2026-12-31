// Fixed render load. The live playthrough exercises AI, simulation,
// networking and irregular delivery separately.
import assert from 'node:assert/strict'
import { Snapshots } from '../src/coop/snapshot.ts'
import { fight } from './scripted-fight.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { arrive, spawnEnemy } from '../src/game/combat.ts'
import { reinforcements, rulesFor } from '../src/game/tuning.ts'
import { bearing } from '../src/game/geometry.ts'
import { crowdedSiege } from './perf.mjs'
import { equip } from './playthrough/siege.mjs'

// Share the same defenses and body counts with the simulation benchmark.
export function populateSiege(s, variant) {
  crowdedSiege(s)
  assert.equal(s.corpses.length, 51)
  if (variant === 'clear') s.corpses.length = 0
  if (variant === 'limit') {
    // Continue the spiral around the moving crew to the actual history limit.
    for (let i = s.corpses.length; i < tune.maxCorpses; i++) {
      const x = Math.cos(i * 2.4) * (2.3 + 1.72 * Math.sqrt(i))
      const z = 3.5 + Math.sin(i * 2.4) * Math.sqrt(i)
      s.corpses.push({ ...s.corpses[4], id: ++s.serial, x, z, yaw: i * 2.4 })
    }
  }
  return reinforcements(rulesFor(s), s.dayCrew).cap
}

export function siegeView(variant) {
  const round = { clear: 391, crowd: 390, fall: 392, limit: 393, fight: 394 }[variant]
  assert(round)
  const game = new Shift(8127, 1)
  const start = 1734999236000
  const ids = Array.from({ length: 10 }, (_, i) => (i ? 'friend' + i : 'me'))
  for (const id of ids) game.join(id, start)
  game.press('me', { round: 0, key: 'difficulty', choice: 'hard', seq: 1, yaw: 0 }, start)
  for (const id of ids) game.press(id, { round: 0, key: 'ready', seq: 2, yaw: 0 }, start)
  const s = game.s
  assert.equal(s.dayCrew, ids.length)
  assert.equal(s.difficulty, 'hard')
  Object.assign(s, { phase: 'siege', day: s.days, round, started: start - 60000 })
  equip(s, Object.values(s.players))
  arrive(s, () => 0.3)
  const cap = populateSiege(s, variant === 'fight' ? 'limit' : variant)
  if (variant !== 'fall') for (const v of s.corpses) v.at = start - 1000
  const santa = s.enemies.find((e) => e.kind === 'santa')
  Object.assign(santa, { x: 0, z: 4, yaw: Math.PI, readyAt: start })
  while (s.enemies.length <= cap) spawnEnemy(s, 'minion', { x: 0, z: 0 }, 0)
  assert.equal(s.enemies.length, cap + 1)
  for (const [i, e] of s.enemies.slice(1).entries()) {
    const x = ((i % 7) - 3) * 2.12 + (i % 2 ? 0.35 : -0.35)
    const z = 0.6 + 2.33 * Math.floor(i / 7)
    const a = (i + 1) * 2.4
    const spot =
      variant === 'fight' ? { x: 11.2 * Math.cos(a), z: 3 + 8.9 * Math.sin(a) } : { x, z }
    Object.assign(e, spot, { yaw: Math.PI, readyAt: start })
  }
  for (const [i, p] of Object.values(s.players).entries()) {
    p.x = i ? (((i - 1) % 5) - 2) * 2.6 + (i >= 6 ? 1.3 : 0) : 0
    p.z = i ? (i >= 6 ? 10.5 : 8) : 14
    p.face = p.yaw = p.aim = bearing(p, santa)
    p.ack = 100000
  }
  if (variant === 'fight') return recordFight(game)
  const poses = Array.from({ length: 300 }, (_, i) => ({
    x: Math.sin((i * Math.PI) / 150) * 2,
    z: 14,
    vx: Math.cos((i * Math.PI) / 150) * 2.513,
    vz: 0,
  }))
  return { s, poses, repeatFalls: variant === 'fall' }
}

// Run combat once outside the timed window. Both renderers get exactly
// the same attacks, falls and history reuse at the worker's 30 Hz.
function recordFight(game) {
  const { s } = game
  const initial = structuredClone(s)
  const snapshots = new Snapshots()
  const frames = []
  fight(
    {
      s,
      game,
      sequence: 100000,
      send(id, key, args, yaw) {
        game.press(id, { key, seq: ++this.sequence, round: s.round, yaw, ...args }, s.now)
      },
      step() {
        game.step(s.now + 1000 / tune.hz)
        frames.push(structuredClone(snapshots.encode(s)))
      },
    },
    6,
  )
  assert.equal(frames.length, 180)
  return { s: initial, poses: Array(300), fight: frames }
}
