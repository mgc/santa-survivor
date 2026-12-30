// Start at an undisturbed fen with time to try a rescue. The preview uses
// normal movement, pickup and ice rules and accepts real co-op invites.
import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { bearing } from '../src/game/geometry.ts'
import { stopAt } from '../src/game/player.ts'
import { Shift } from '../src/game/shift.ts'
import { pond } from '../src/game/terrain.ts'

class FenPreview extends Shift {
  placed = false
  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    s.started -= 15_000
    s.shiftDuskMs = 540_000
    s.dusk = true
    s.owned.push('pickaxe', 'electronic')
    s.orders = [{ kind: 'console', day: 1, qty: 1, done: 0 }]
    s.stock.ore = 2
    for (const i of [0, 2, 5, 7, 9]) s.patches['wisp' + i] = 1
    return s.players[id]
  }

  override step(now: number) {
    super.step(now)
    if (this.placed || !this.localSeat || this.s.phase !== 'working') return
    const p = this.s.players[this.localSeat]
    if (!p?.connected) return
    this.placed = true
    stopAt(p, { x: pond.x - 1.2 + (p.i % 3) * 1.25, z: pond.z + 7.5 + Math.floor(p.i / 3) })
    p.yaw = p.face = this.pads.get(p.id)!.yaw = bearing(p, pond)
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  return connect(join.room === 'fen' ? { ...join, room: '' } : join, send, new FenPreview())
}
