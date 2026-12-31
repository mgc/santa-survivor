// Preview-only starting positions. The resulting invite opens the same
// live Automerge room for the rest of the party with the normal game worker.
import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { fenWolves, spawnEnemy } from '../src/game/combat.ts'
import { bedside } from '../src/game/interior.ts'
import { Shift } from '../src/game/shift.ts'
import { outsideGate } from '../src/game/terrain.ts'
import { bench, split } from '../src/game/yard.ts'

class RecorderPreview extends Shift {
  mode = 'music'

  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    s.started -= 24_000
    const host = s.players[id]
    s.owned.push('barricade', 'recorder')
    if (this.mode === 'music') {
      s.stock.stick = 4
      Object.assign(host, { x: bench.x, z: bench.z + 1.8, yaw: 0, face: 0 })
      return host
    }
    host.hand = { kind: 'recorder', id: ++s.serial }
    if (this.mode === 'fen' || this.mode === 'hunt') {
      if (this.mode === 'fen') {
        spawnEnemy(s, 'wolf', fenWolves[1])
        spawnEnemy(s, 'bear', split)
      }
    } else {
      Object.assign(host, {
        x: bedside.x + 1.48,
        z: bedside.z + 1.25,
        yaw: 0,
        face: -1.9,
      })
      if (this.mode === 'recorder') {
        spawnEnemy(s, 'wolf', outsideGate('west', 15))
        spawnEnemy(s, 'bear', { x: 51, z: -73 })
      }
    }
    return host
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  if (!['recorder', 'music', 'fen', 'hunt'].includes(join.room)) return connect(join, send)
  const game = new RecorderPreview(42)
  game.mode = join.room
  return connect({ ...join, room: '' }, send, game)
}
