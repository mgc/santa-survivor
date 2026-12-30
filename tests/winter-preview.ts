// This replaces the network peer only for preview:winter. The regular worker,
// controls, prediction and renderer still run against a private local shift.
import type { Command, Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { board, seatRiders } from '../src/game/hauling.ts'
import { defaults } from '../src/game/profile.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import type { Enemy, Sled } from '../src/game/world.ts'
import type { Preset } from './winter-controls.ts'

// A continuous bank below Wisp Fen. Leave another deep lane to the left
// and walk off to the right at the crest so the follower can pass.
const lane = { x: 49, z: -34, yaw: -Math.PI / 6 }
const guide = 'trail-guide'

function lead(game: Shift) {
  const p = game.s.players[guide]
  const x = Math.sin(lane.yaw),
    z = -Math.cos(lane.yaw)
  const profile = defaults[2]
  Object.assign(p, {
    x: lane.x + 1.3 * x,
    z: lane.z + 1.3 * z,
    yaw: lane.yaw,
    face: lane.yaw,
    profile,
    name: profile.name,
  })
  game.attach(guide)
  let seq = 0
  let aside = false
  let stopAt = 0
  return (now: number) => {
    const distance = (p.x - lane.x) * x + (p.z - lane.z) * z
    const side = (p.z - lane.z) * x - (p.x - lane.x) * z
    if (distance >= 15.4) aside = true
    // One short step back toward the trail turns the guide to face us.
    if (aside && side >= 2.35 && !stopAt) stopAt = now + 125
    const yaw = lane.yaw + (stopAt ? Math.PI + 0.32 : aside ? Math.PI / 2 : 0)
    const pace = !stopAt ? 1 : now < stopAt ? 0.32 : 0
    game.input(
      guide,
      {
        round: game.s.round,
        seq: ++seq,
        x: pace * Math.sin(yaw),
        z: -pace * Math.cos(yaw),
        yaw,
      },
      now,
    )
    return pace === 0
  }
}

export function openPeer(
  { id, room, prepared = () => true }: Join,
  send: (type: string, data: unknown) => void,
) {
  let game: Shift
  let preset = room as Preset
  let start = 0
  let waiting: Enemy | undefined
  let walking: ReturnType<typeof lead> | undefined

  function reset(now: number) {
    const round = (game?.s.round ?? 0) + 1
    start = now
    waiting = undefined
    walking = undefined
    game = new Shift(42)
    game.join(id, now)
    if (preset === 'trail') {
      game.join(guide, now)
      for (const seat of [id, guide])
        game.press(seat, { round: 0, seq: 1, yaw: 0, key: 'ready' }, now)
    } else game.press(id, { round: 0, seq: 1, yaw: 0, key: 'solo' }, now)
    const s = game.s
    s.round = round
    s.serial += 100 * round
    s.day = 3
    s.shiftDuskMs = 0
    s.crows = []
    s.weather = preset === 'storm' || preset === 'forest' ? 'storm' : 'sun'
    s.orders = [{ kind: 'car', qty: 8, done: 0, day: 3 }]

    const ridge = preset === 'drifts' || preset === 'snowshoes' || preset === 'sled'
    if (ridge || preset === 'trail') s.lastStormDay = 2
    if (preset === 'snowshoes') s.owned.push('shoes')
    const p = s.players[id]
    const spot =
      preset === 'trail'
        ? lane
        : ridge
          ? { x: 13.5, z: -44, yaw: 0 }
          : preset === 'fen'
            ? { x: 55.5, z: -38.7, yaw: 0 }
            : preset === 'forest'
              ? { x: -10.44, z: -26.4, yaw: -1.24 }
              : { x: 0, z: 9.5, yaw: 0 }
    Object.assign(p, spot, { face: spot.yaw, aim: spot.yaw })
    if (preset === 'trail') {
      // Leave the end of the crossing open beyond the trail lamp.
      s.cannon = null
      walking = lead(game)
    }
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
      if (walking?.(now)) walking = undefined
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
