// Private solo preview. The normal page, worker port, simulation and controls
// stay in place. Replace the network peer only in this separate Vite build.
import type { Command, Join } from '../src/coop/peer.ts'
import { board, seatRiders } from '../src/game/hauling.ts'
import { Shift } from '../src/game/shift.ts'
import { tune } from '../src/game/rules.ts'
import { timber } from '../src/game/terrain.ts'
import type { Sled } from '../src/game/world.ts'

export function openPeer({ id, room }: Join, send: (type: string, data: unknown) => void) {
  let game: Shift
  let round = 0
  const ride = room.includes('ride')
  const yard = room.includes('yard')
  function reset() {
    game = new Shift(42)
    const now = Date.now()
    game.join(id, now)
    game.press(id, { round: 0, seq: 1, yaw: 0, key: 'solo' }, now)
    const s = game.s
    s.round = ++round
    s.serial += 100 * round
    s.started -= 15000
    s.day = 3
    s.crows = []
    s.weather = 'sun'
    s.orders = [{ kind: 'car', qty: 8, done: 0, day: 3 }]
    const v: Sled = {
      ...(yard ? { x: 0, z: 13.5, yaw: 0 } : { ...timber, yaw: Math.PI }),
      id: ++s.serial,
      vx: 0,
      vz: 0,
      riders: [],
      pusher: '',
      cargo: Array.from({ length: yard ? 0 : 4 }, () => ({
        id: ++s.serial,
        kind: 'bundle',
        items: ['wood', 'wood', 'wood', 'wood'],
      })),
    }
    s.sleds.push(v)
    const p = s.players[id]
    Object.assign(p, { x: v.x, z: v.z + 1.45 * Math.cos(v.yaw), yaw: v.yaw, face: v.yaw })
    game.attach(id)
    const blocked = board(s, p, !ride)
    if (blocked) throw Error(blocked)
    seatRiders(s, v)
  }
  reset()
  send('join', { sessionId: id, roomId: room || 'push' })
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
    command(m: Command) {
      if (m.type === 'input') game.input(id, m.data, Date.now())
      if (m.type === 'press') {
        if (m.data.key === 'snatch') return reset()
        const reason = game.press(id, m.data, Date.now())
        if (reason) send('blocked', reason)
      }
    },
    close() {
      clearTimeout(timer)
    },
  }
}
