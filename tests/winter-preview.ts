// This replaces the network peer only for preview:winter. The regular worker,
// controls, prediction and renderer still run against a private local shift.
import type { Command, Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { spawnBarrel } from '../src/game/drops.ts'
import { offset, type Mount } from '../src/game/cannon-body.ts'
import { board, seatRiders } from '../src/game/hauling.ts'
import { atRest, newHorse, seatHorse, seatOffset } from '../src/game/horse.ts'
import { clear, free } from '../src/game/movement.ts'
import { runnerRadius, setHitch } from '../src/game/tow.ts'
import { defaults } from '../src/game/profile.ts'
import { tune } from '../src/game/rules.ts'
import { Shift } from '../src/game/shift.ts'
import { timber } from '../src/game/terrain.ts'
import { bench } from '../src/game/yard.ts'
import type { Enemy, Sled, World } from '../src/game/world.ts'
import {
  downhill,
  forecast,
  startView,
  type Forecast,
  type Gear,
  type Preset,
} from './winter-settings.ts'

// A continuous bank below Wisp Fen. Leave another deep lane to the left
// and walk off to the right at the crest so the follower can pass.
const lane = { x: 49, z: -34, yaw: -Math.PI / 6 }
const guide = 'trail-guide'
const ridge = { x: 13.5, z: -44, yaw: 0 }
const yard = { x: 0, z: 9.5, yaw: 0 }
const summit = { ...timber, yaw: Math.PI }
const starts: Record<Preset, typeof lane> = {
  storm: yard,
  workbench: { x: bench.x, z: bench.z + 1.65, yaw: 0 },
  skis: summit,
  sled: summit,
  horse: summit,
  timber: { x: 11, z: -69.5, yaw: Math.atan2(1, 2.5) },
  drifts: ridge,
  trail: lane,
  forest: { x: -10.44, z: -26.4, yaw: -1.24 },
  fen: { x: 55.5, z: -38.7, yaw: 0 },
  wolf: yard,
}

// Keep the elf on the same patch of snow, including when mounted. Try the
// closest clear heading if a tree would occupy the runners or the saddle.
function outfit(s: World, id: string, gear: Gear) {
  const p = s.players[id]
  if (gear.shoes || gear.skis) {
    const kind = gear.skis ? 'skis' : 'shoes'
    s.owned.push(kind)
    p.footwear = { kind, id: ++s.serial }
  }
  if (!gear.horse && !gear.sled) return true
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6, 8]) {
    const yaw = p.yaw + (turn * Math.PI) / 8
    const spot = { x: p.x, z: p.z, yaw }
    const saddle = { ...offset(spot, 0, -seatOffset(false)), yaw }
    if (gear.horse && [0, 0.78, -0.68].some((d) => !free(offset(saddle, 0, d), 0.54, s))) continue
    const bed = gear.horse ? offset(saddle, 0, -3.5) : offset(spot, 0, 1.45)
    if (
      gear.sled &&
      (!free(bed, runnerRadius, s) || !clear(spot, bed, undefined, s, undefined, 0.37))
    )
      continue
    if (gear.horse) {
      const h = (s.horse = newHorse(s.now))
      h.parked = saddle
      h.motion = atRest(saddle, s.now)
      h.motion.mode = 'ride'
      h.motion.until = 0
      h.name = 'Holly'
      h.tamedAt = s.now
      h.tamer = id
      h.riders.push(id)
      seatHorse(s)
    }
    if (gear.sled) {
      const sled: Sled = {
        ...bed,
        yaw,
        id: ++s.serial,
        vx: 0,
        vz: 0,
        riders: [],
        pusher: '',
        cargo: [],
      }
      s.sleds.push(sled)
      if (gear.horse) setHitch(s, p, sled, true)
      else if (board(s, p, true)) {
        s.sleds.pop()
        continue
      }
    }
    p.yaw = p.aim = yaw
    return true
  }
  return false
}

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
  let { scene: preset, calendar, gear } = startView(room)
  let start = 0
  let waiting: Enemy | undefined
  let walking: ReturnType<typeof lead> | undefined

  function reset(now: number, here?: Mount) {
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
    const compare = preset === 'drifts' || preset === 'timber'
    const today = compare ? forecast(calendar) : undefined
    if (compare) s.days = 12
    s.day = compare ? calendar.day : 3
    s.shiftDuskMs = 0
    s.crows = []
    s.weather = preset === 'storm' || preset === 'forest' || today?.storm ? 'storm' : 'sun'
    s.orders = [{ kind: 'car', qty: 8, done: 0, day: s.day }]

    if (today?.last) s.lastStormDay = today.last
    if (preset === 'trail') s.lastStormDay = 2
    const p = s.players[id]
    const spot = here ?? starts[preset]
    Object.assign(p, spot, { face: spot.yaw, aim: spot.yaw })
    if (preset === 'workbench') {
      s.owned.push('walk', 'shoes', 'skis')
      s.stock.stick = 15
      s.stock.wood = 6
      s.lastStormDay = 2
    }
    if (downhill(preset)) {
      s.lastStormDay = 2
      const friend = game.join('blue', now)
      Object.assign(friend, { x: timber.x, z: timber.z + 30, face: 0, yaw: 0 })
      if (preset !== 'horse') spawnBarrel(s, { x: timber.x + 3, z: timber.z + 24 })
      if (preset === 'skis') s.owned.push('walk')
      if (preset === 'sled') {
        const v = { ...summit, id: ++s.serial, vx: 0, vz: 0, riders: [], pusher: '', cargo: [] }
        s.sleds.push(v)
        p.z -= 1.45
        const blocked = board(s, p, false)
        if (blocked) throw Error(blocked)
        seatRiders(s, v)
      } else
        outfit(s, id, {
          shoes: false,
          skis: preset === 'skis',
          horse: preset === 'horse',
          sled: false,
        })
    }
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
    if (compare && !outfit(s, id, gear)) {
      gear = { ...gear, horse: false, sled: false }
      send('blocked', 'Move to a clearing for the horse or sled')
    }
    game.attach(id)
  }

  // Advance the weather clock independently of the 30 Hz simulation. Keep
  // each view playable at its target hour without triggering the day bell.
  function tick() {
    if (prepared()) {
      const now = Date.now()
      const p = game?.s.players[id]
      if (!game || game.s.phase !== 'working' || (p && !p.hp && now - p.hitAt > 2200)) reset(now)
      const s = game.s
      const duration = preset === 'forest' ? 308000 : tune.duration
      const elapsed =
        preset === 'forest'
          ? 250000
          : s.weather === 'storm'
            ? Math.round(duration * 0.62 * Math.min(1, (now - start) / 35000))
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
  send('join', { sessionId: id, roomId: preset, practice: true })
  let due = performance.now()
  let timer = setTimeout(tick, 0)
  return {
    command(
      m:
        | Command
        | { type: 'winter'; data: Preset }
        | { type: 'morning'; data: Forecast }
        | { type: 'gear'; data: Gear },
    ) {
      const now = Date.now()
      if (m.type === 'morning' || m.type === 'gear') {
        // Start each comparison on untracked snow at the current position.
        if (preset !== 'drifts' && preset !== 'timber') return
        if (m.type === 'morning') calendar = m.data
        else gear = m.data
        const p = game?.s.players[id]
        return reset(now, p && { x: p.x, z: p.z, yaw: p.yaw })
      }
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
