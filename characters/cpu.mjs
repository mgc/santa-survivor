// Isolate the sub-millisecond JavaScript work hidden by browser timer
// resolution. Do not include shadow passes, camera, uploads or body IK here.
import { cpus } from 'node:os'
import { writeFile } from 'node:fs/promises'
import { Group, Mesh, MeshStandardMaterial } from 'three'
import { buildFace } from '../src/faces/rig.ts'
import { reactions } from '../src/faces/reactions.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { newElf } from '../src/game/player.ts'
import { Shift } from '../src/game/shift.ts'

const round = (x) => Number(x.toFixed(4))
const clock = 1734999236000
const frames = 3600
const material = new MeshStandardMaterial()
let seed = 1792
const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
const boot = performance.now()
const rigs = Array.from({ length: 6 }, (_, seat) => ({
  face: buildFace(new Group(), new Mesh(), material, seat),
  act: reactions(random),
}))
const coldMs = performance.now() - boot
const metadata = {
  node: process.version,
  cpu: cpus()[0].model,
  frames,
  elves: 6,
  buildAllMs: round(coldMs),
}
function run(name, roundId) {
  const s = new Shift(8127).s
  const players = rigs.map((_, i) => newElf(i))
  s.enemies = []
  s.crows = []
  Object.assign(s, {
    phase: name === 'lobby' ? 'waiting' : 'working',
    now: clock,
    started: clock - 10000,
    round: roundId,
  })
  for (const [i, p] of players.entries()) {
    s.players[p.id] = p
    const yaw = i % 2 ? Math.PI : 0
    Object.assign(p, {
      x: 2.51 + (Math.floor(i / 2) - 1) * 2.6,
      z: i % 2 ? 14.6 : 16.46,
      yaw,
      face: yaw,
    })
  }
  if (name === 'combat') {
    for (const [i, p] of players.entries()) spawnEnemy(s, 'wolf', { x: p.x, z: i % 2 ? 22 : 9 })
  }
  const costs = []
  let uploads = 0,
    bytes = 0
  for (let n = -600; n < frames; n++) {
    s.now = clock + (n * 1000) / 60
    if (name === 'combat') {
      for (const [i, wolf] of s.enemies.entries())
        wolf.x = players[i].x + Math.sin(i + n * 0.065) * 1.64
      if (n % 49 === 0) for (const p of players) p.swingAt = s.now
    }
    const begin = performance.now()
    for (let i = 0; i < rigs.length; i++) {
      const { act, face } = rigs[i]
      face.apply(act(s, players[i], players, s.now))
    }
    const ms = performance.now() - begin
    if (n >= 0) costs.push(ms)
    // Model the renderer consuming pending changes between frames.
    for (const rig of rigs) {
      const attrs = rig.face.head.geometry.attributes
      if (n >= 0 && attrs.position.updateRanges.length) {
        uploads++
        bytes += attrs.position.updateRanges[0].count * 4 * 2
      }
      attrs.position.clearUpdateRanges()
      attrs.normal.clearUpdateRanges()
    }
  }
  costs.sort((a, b) => a - b)
  return {
    meanMs: round(costs.reduce((a, b) => a + b) / frames),
    medianMs: round(costs[Math.floor(0.5 * frames)]),
    p95Ms: round(costs[Math.floor(0.95 * frames)]),
    meanHeadsChanged: round(uploads / frames),
    meanDirtyBytes: Math.round(bytes / frames),
  }
}
const result = {
  ...metadata,
  lobby: run('lobby', 1),
  social: run('social', 2),
  combat: run('combat', 3),
}
console.log(result)
await writeFile('evidence/characters/cpu.json', JSON.stringify(result, null, 2) + '\n')
