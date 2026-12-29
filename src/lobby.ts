import { bearing, dist, type Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'

// Use the ordinary view from this player's spawn. Only the drawn elves
// move. New arrivals fill the next gap without shifting the local player.
export function lobbyPortrait(people: Elf[], eye: Vec, places: string[] = []) {
  const [me, ...others] = people
  // Keep a gap when somebody drops. Re-sorting the whole line on a
  // reconnect would teleport the remaining elves from side to side.
  for (const [i, id] of places.entries()) if (!others.some((p) => p.id === id)) places[i] = ''
  for (const p of others.sort((a, b) => a.i - b.i)) {
    if (places.includes(p.id)) continue
    const gap = places.indexOf('')
    places[gap < 0 ? places.length : gap] = p.id
  }
  // Keep facing the initial viewpoint when someone drags to look around.
  const sin = Math.sin(me.face),
    cos = Math.cos(me.face)
  const radius = dist(me, eye)
  const lens = { x: me.x - radius * sin, z: me.z + radius * cos }
  return [me, ...others].map((p) => {
    const i = p === me ? 0 : places.indexOf(p.id) + 1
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
