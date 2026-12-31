// Only the preview build imports this file. Create a real room so an
// invite link still works after the host has reached the Snack bar.
import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { snackbar } from '../src/game/yard.ts'
import { Shift } from '../src/game/shift.ts'

class KitchenPreview extends Shift {
  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    // Let the opening ribbon clear before showing the counter.
    s.started -= 15_000
    const host = s.players[id]
    Object.assign(host, { x: snackbar.x, z: snackbar.z + 1.65, yaw: 0, face: 0 })
    Object.assign(s.stock, { berry: 18, ice: 8, cone: 2, wisp: 10, wood: 8 })
    for (const kind of ['snowball', 'meat', 'bearMeat', 'snowball', 'meat', 'bearMeat'] as const)
      s.shelf.push({ kind, id: ++s.serial })
    return host
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  return join.room === 'kitchen'
    ? connect({ ...join, room: '' }, send, new KitchenPreview(42))
    : connect(join, send)
}
