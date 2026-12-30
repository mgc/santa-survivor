// Solo fixture for the headphone test. Only the preview aliases the peer to this module.
import type { Command, Join } from '../src/coop/peer.ts'
import { ignite } from '../src/game/damage.ts'
import { spawnBarrel } from '../src/game/drops.ts'
import { atRest, newHorse } from '../src/game/horse.ts'
import { stopAt } from '../src/game/player.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'

type Cue = { type: 'listen'; data: 'front' | 'behind' | 'reset' }

export function openPeer({ id }: Join, send: (type: string, data: unknown) => void) {
  let game: Shift
  let round = 0
  const yard = { x: 2.5, z: 15 }
  const target = { x: yard.x + 3.2, z: yard.z - 7 }

  function reset() {
    const now = Date.now()
    game = new Shift(42)
    game.join(id, now)
    game.press(id, { round: 0, seq: 1, yaw: 0, key: 'solo' }, now)
    const s = game.s
    s.round = ++round
    s.serial += round * 100
    s.started -= 15000
    s.day = 3
    s.weather = 'sun'
    s.crows = []
    s.enemies = []
    s.barrels = []
    const player = s.players[id]
    stopAt(player, yard)
    player.yaw = player.face = 0
    game.attach(id)
    const horse = newHorse(now)
    horse.name = 'Echo'
    horse.tamedAt = now - 10000
    horse.tamer = id
    horse.parked = { x: yard.x - 0.88, z: yard.z - 2.08, yaw: 0 }
    horse.motion = atRest(horse.parked, now)
    horse.motion.until = now + 3600000
    s.horse = horse
    spawnBarrel(s, target)
  }

  reset()
  send('join', { sessionId: id, roomId: 'headphones' })
  const step = 1000 / tune.hz
  let due = performance.now()
  function tick() {
    const now = Date.now()
    game.s.deadline = now + tune.duration
    game.step(now)
    send('snap', game.s)
    due = Math.max(due + step, performance.now())
    timer = setTimeout(tick, due - performance.now())
  }
  let timer = setTimeout(tick, 0)
  return {
    command(m: Command | Cue) {
      if (m.type === 'input') game.input(id, m.data, Date.now())
      if (m.type === 'press') {
        const reason = game.press(id, m.data, Date.now())
        if (reason) send('blocked', reason)
      }
      if (m.type !== 'listen') return
      if (m.data === 'reset') return reset()
      const s = game.s
      const p = s.players[id]
      if (s.barrels.some((b) => b.explodeAt || b.carrier)) return
      // Six metres behind the elf is inside the usual camera boom but
      // just outside the blast radius. Keep the source still as the player turns.
      const at = m.data === 'behind'
        ? { x: p.x - 6 * Math.sin(p.yaw), z: p.z + 6 * Math.cos(p.yaw) }
        : target
      s.barrels = []
      ignite(s, spawnBarrel(s, at), p)
    },
    close() {
      clearTimeout(timer)
    },
  }
}
