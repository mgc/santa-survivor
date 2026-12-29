import type { Vec } from '../game/geometry.ts'
import { isUnwrappedRadio } from '../game/items.ts'
import type { Elf } from '../game/player.ts'
import { live, type World } from '../game/world.ts'
import { mill } from '../game/yard.ts'
import { voiceDistance } from './spatial.ts'

export const radioRange = 5

export function heldRadio(elf?: Elf) {
  if (elf?.connected && elf.hp && isUnwrappedRadio(elf.hand)) return elf.hand.id
}

// The sender checks the shared positions before attaching its mic. The
// listener checks again against the poses on screen and pans to the nearest
// receiver. One call plays once, even beside an entire sled of radios.
export function radioReceiver(
  world: World,
  caller: Elf | undefined,
  listener: Elf,
  serial?: number,
  people?: readonly Elf[],
): Vec | undefined {
  if (
    !serial ||
    !caller ||
    caller.id === listener.id ||
    !listener.connected ||
    heldRadio(caller) !== serial ||
    !live(world)
  )
    return
  if (isUnwrappedRadio(listener.hand)) return listener

  let nearest: Vec | undefined
  let range = radioRange
  function check(at: Vec) {
    const distance = voiceDistance(listener, at)
    if (distance <= range) {
      nearest = at
      range = distance
    }
  }
  // The transmitting set isn't a speaker. Other exposed sets work even
  // when the elf holding one hasn't joined voice. Gifts and storage are silent.
  for (const p of people ?? Object.values(world.players))
    if (p.connected && p.id !== caller.id && isUnwrappedRadio(p.hand)) check(p)
  for (const d of world.dropped) if (isUnwrappedRadio(d.item)) check(d)
  for (const sled of world.sleds) if (sled.cargo.some(isUnwrappedRadio)) check(sled)
  if (world.mill.output.some(isUnwrappedRadio)) check(mill)
  return nearest
}
