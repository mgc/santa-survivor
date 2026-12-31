import { diff, dist } from '../game/geometry.ts'
import { seatRiders } from '../game/hauling.ts'
import { seatHorse } from '../game/horse.ts'
import { horseSlots } from '../game/mounts.ts'
import type { World } from '../game/world.ts'

export const visitor = 'visitor'

// The local tour advances the same world object at 30 Hz. Remember the
// last two poses, never the whole world, for a continuous display clock.
export function previousPose(s: World) {
  const p = s.players[visitor]
  return {
    p: { x: p.x, z: p.z, y: p.y, face: p.face, sled: p.sled, horse: p.horse },
    horse: s.horse && { ...s.horse.motion },
    secondHorse: s.secondHorse && { ...s.secondHorse.motion },
    sled: s.sleds[0] && { ...s.sleds[0] },
  }
}

export function tourFrame(s: World, previous: ReturnType<typeof previousPose>, alpha: number) {
  const p = { ...s.players[visitor] }
  const frame = { ...s, players: { [visitor]: p } }
  if (previous.p.horse !== p.horse || previous.p.sled !== p.sled || dist(previous.p, p) > 2.1)
    return frame
  const blend = (a: number, b: number) => a + (b - a) * alpha
  const rotate = (a: number, b: number) => a + diff(b, a) * alpha
  for (const slot of horseSlots) {
    const a = previous[slot],
      h = s[slot]
    if (!a || !h) continue
    const b = h.motion
    frame[slot] = {
      ...h,
      motion: {
        ...b,
        x: blend(a.x, b.x),
        z: blend(a.z, b.z),
        yaw: rotate(a.yaw, b.yaw),
        vx: blend(a.vx, b.vx),
        vz: blend(a.vz, b.vz),
        turnRate: blend(a.turnRate, b.turnRate),
      },
    }
    // The rider, mount and camera must all use this exact same pose.
    if (p.horse) seatHorse(frame, slot)
  }
  if (previous.sled && s.sleds[0]?.id === previous.sled.id) {
    const a = previous.sled,
      b = s.sleds[0]
    const sled = { ...b, x: blend(a.x, b.x), z: blend(a.z, b.z), yaw: rotate(a.yaw, b.yaw) }
    frame.sleds = [sled]
    seatRiders(frame, sled)
  }
  if (!p.horse && (!p.sled || p.pushing)) {
    p.x = blend(previous.p.x, p.x)
    p.z = blend(previous.p.z, p.z)
    p.y = blend(previous.p.y, p.y)
    p.face = rotate(previous.p.face, p.face)
  }
  return frame
}
