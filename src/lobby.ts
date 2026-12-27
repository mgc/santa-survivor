import { bearing, dist, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'

// Use the ordinary view from this player's spawn. Only the drawn elves
// move. New arrivals fill the next gap without shifting the local player.
export function lobbyPortrait(people: Elf[], eye: Vec) {
  const [me, ...others] = people
  // Keep facing the initial viewpoint when someone drags to look around.
  const sin = Math.sin(me.face),
    cos = Math.cos(me.face)
  const radius = dist(me, eye)
  const lens = { x: me.x - radius * sin, z: me.z + radius * cos }
  return [me, ...others.sort((a, b) => a.i - b.i)].map((p, i) => {
    const slot = i % 2 ? (i + 1) / 2 : -i / 2
    const across = slot * 0.99
    const back = Math.abs(slot) * 0.47
    const at = {
      x: me.x + across * cos + back * sin,
      z: me.z + across * sin - back * cos,
    }
    const face = bearing(at, lens)
    return { ...p, ...at, face, aim: face }
  })
}
