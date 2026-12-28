// Preview-only starting positions. The resulting invite opens the same
// live Automerge room for the rest of the party with the normal game worker.
import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { bedside } from '../src/game/interior.ts'
import { Shift } from '../src/game/shift.ts'

class RecorderPreview extends Shift {
  wildlife = false

  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    s.started -= 24_000
    const host = s.players[id]
    Object.assign(host, { x: bedside.x + 1.48, z: bedside.z + 1.25, yaw: 0, face: -1.9 })
    if (this.wildlife) {
      spawnEnemy(s, 'wolf', { x: -46, z: -16 })
      spawnEnemy(s, 'bear', { x: 43, z: -46 })
    }
    return host
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  if (join.room !== 'recorder' && join.room !== 'music') return connect(join, send)
  const game = new RecorderPreview(42)
  game.wildlife = join.room === 'recorder'
  return connect({ ...join, room: '' }, send, game)
}
