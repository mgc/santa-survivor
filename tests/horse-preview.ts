// The local preview swaps in this subclass only in its worker bundle.
// Keep the real peer, crew votes, pickups and controls for invite testing.
import { Shift as Campaign } from '../src/game/shift.ts'
import { newHorse } from '../src/game/horse.ts'
import { holly } from '../src/game/terrain.ts'
import { bearing } from '../src/game/geometry.ts'
import { stopAt, type Elf } from '../src/game/player.ts'

export class Shift extends Campaign {
  private positioned = -1

  private supply(p: Elf) {
    p.hand = {
      kind: 'bundle',
      id: ++this.s.serial,
      items: p.i ? ['wood', 'wood', 'wood', 'wood'] : ['berry'],
    }
  }

  override join(id: string, now = this.s.now) {
    const first = !this.s.players[id]
    const p = super.join(id, now)
    if (first && this.s.day === 3 && this.s.phase === 'working') this.supply(p)
    return p
  }

  override step(now: number) {
    super.step(now)
    const s = this.s
    if (s.phase !== 'working' || s.drill) return
    if (this.coordinator && s.day === 1) {
      s.day = 3
      s.weather = 'sun'
      s.enemies = []
      s.horse = newHorse(now)
      s.horse.motion.until = now + 14000
      for (const p of Object.values(s.players)) this.supply(p)
    }
    if (s.day !== 3 || this.positioned === s.round || !this.localSeat) return
    const p = s.players[this.localSeat]
    if (!p?.connected) return
    this.positioned = s.round
    const side = p.i % 2 ? -1 : 1
    stopAt(p, { x: holly.x + 0.62 - 1.13 * Math.floor(p.i / 2), z: holly.z + side * 2.13 })
    p.yaw = p.face = bearing(p, holly)
    this.pads.get(p.id)!.yaw = p.yaw
  }
}
