// This replaces the network peer only for preview:winter. The regular worker,
// controls, prediction and renderer still run against a real solo shift.
import type { Command, Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { board, seatRiders } from '../src/game/hauling.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import type { Enemy, Sled } from '../src/game/world.ts'
import type { Preset } from './winter-controls.ts'

export function openPeer(
  { id, room, prepared = () => true }: Join,
  send: (type: string, data: unknown) => void,
) {
  let game: Shift
  let preset = room as Preset
  let start = 0
  let waiting: Enemy | undefined

  function reset(now: number) {
    const round = (game?.s.round ?? 0) + 1
    start = now
    waiting = undefined
    game = new Shift(42)
    game.join(id, now)
    game.press(id, { round: 0, seq: 1, yaw: 0, key: 'solo' }, now)
    const s = game.s
    s.round = round
    s.serial += 100 * round
    s.day = 3
    s.shiftDuskMs = 0
    s.crows = []
    s.weather = preset === 'storm' || preset === 'forest' ? 'storm' : 'sun'
    s.orders = [{ kind: 'car', qty: 8, done: 0, day: 3 }]

    const trail = preset === 'drifts' || preset === 'snowshoes' || preset === 'sled'
    if (trail) s.lastStormDay = 2
    if (preset === 'snowshoes') s.owned.push('shoes')
    const p = s.players[id]
    const spot = trail
      ? { x: 13.5, z: -44, yaw: 0 }
      : preset === 'fen'
        ? { x: 55.5, z: -38.7, yaw: 0 }
        : preset === 'forest'
          ? { x: -10.44, z: -26.4, yaw: -1.24 }
          : { x: 0, z: 9.5, yaw: 0 }
    Object.assign(p, spot, { face: spot.yaw, aim: spot.yaw })
    if (preset === 'wolf') {
      p.hand = { kind: 'sword', id: ++s.serial }
      // Leave time to inspect the fur and find the controls before the fight.
      waiting = spawnEnemy(s, 'wolf', { x: -0.6, z: 6.6 })
    }
    if (preset === 'sled') {
      const sled: Sled = {
        ...spot,
        id: ++s.serial,
        vx: 0,
        vz: 0,
        riders: [],
        pusher: '',
        cargo: [],
      }
      s.sleds.push(sled)
      p.z += 1.45
      const blocked = board(s, p, true)
      if (blocked) throw Error(blocked)
      seatRiders(s, sled)
    }
    game.attach(id)
  }

  // Advance the weather clock independently of the 30 Hz simulation. Keep
  // each view playable at its target hour without triggering the day bell.
  function tick() {
    if (prepared()) {
      const now = Date.now()
      if (!game || game.s.phase !== 'working') reset(now)
      const s = game.s
      const duration = preset === 'forest' ? 308000 : tune.duration
      const elapsed =
        preset === 'storm'
          ? Math.round(duration * 0.62 * Math.min(1, (now - start) / 35000))
          : preset === 'forest'
            ? 250000
            : Math.round(duration * 0.19)
      s.started = now - elapsed
      s.deadline = s.started + duration
      if (waiting) waiting.readyAt = now + 1000
      game.step(now)
      if (s.phase === 'working') send('snap', s)
    }
    due = Math.max(due + 1000 / tune.hz, performance.now())
    timer = setTimeout(tick, due - performance.now())
  }
  send('join', { sessionId: id, roomId: room, practice: true })
  let due = performance.now()
  let timer = setTimeout(tick, 0)
  return {
    command(m: Command | { type: 'winter'; data: Preset }) {
      const now = Date.now()
      if (m.type === 'winter') {
        preset = m.data
        return reset(now)
      }
      if (!game || (m.type !== 'input' && m.type !== 'press') || m.data.round !== game.s.round)
        return
      if (m.type === 'press' && (m.data.key === 'snatch' || m.data.key === 'restart'))
        return reset(now)
      if (waiting && (m.type === 'press' || m.data.x || m.data.z)) {
        waiting.readyAt = now
        waiting = undefined
      }
      if (m.type === 'input') game.input(id, m.data, now)
      else {
        const reason = game.press(id, m.data, now)
        if (reason) send('blocked', reason)
      }
    },
    close() {
      clearTimeout(timer)
    },
  }
}
