import { bearing, dist, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'
import { spawn } from './game/yard.ts'

// The middle bay has open snow in both directions. Using it from every
// seat keeps the outside players away from the sleds and snowbanks.
export const lobbyOrigin = spawn[0]

// Place a copy of the local elf first. Keep the initial heading while
// the viewer orbits, but let the lens pull back for late arrivals.
export function lobbyPortrait(people: Elf[], eye: Vec) {
  const [me, ...others] = people
  const yaw = me.face
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const radius = dist(lobbyOrigin, eye)
  const lens = { x: lobbyOrigin.x - radius * sin, z: lobbyOrigin.z + radius * cos }
  const even = people.length % 2 === 0
  return [me, ...others.sort((a, b) => a.i - b.i)].map((p, i) => {
    const slot = (i % 2 ? (i + 1) / 2 : -i / 2) - (even ? 0.5 : 0)
    const across = slot * 0.926
    const back = Math.abs(slot) * 0.35 + (i ? 0.19 : 0)
    const at = {
      x: lobbyOrigin.x + across * cos + back * sin,
      z: lobbyOrigin.z + across * sin - back * cos,
    }
    const face = bearing(at, lens)
    return { ...p, ...at, face, aim: face }
  })
}
