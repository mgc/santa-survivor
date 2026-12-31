// Local preview only. Keep the real invite, workbench and shared carry.
import { Shift as Campaign } from '../src/game/shift.ts'
import { newSaw, sawSlots, station } from '../src/game/cannon-body.ts'
import { stopAt } from '../src/game/player.ts'
import { bench, redwoods } from '../src/game/yard.ts'

declare const __REDWOODS__: boolean

// The room chooses its valley after the worker has loaded this module.
function groveStart() {
  return { x: redwoods[0].x, z: redwoods[0].z + 4.7, yaw: 0 }
}

export class Shift extends Campaign {
  private positioned = -1

  override step(now: number) {
    super.step(now)
    const s = this.s
    if (s.drill || s.phase !== 'working' || s.day !== 1 || !this.localSeat) return
    if (this.coordinator && !s.owned.includes('saw')) {
      s.weather = 'sun'
      s.owned.push('saw')
      s.stock.wood = 1
      s.stock.stone = 2
      if (__REDWOODS__) {
        const saw = newSaw(++s.serial, groveStart())
        s.saws[saw.id] = saw
      }
    }
    const p = s.players[this.localSeat]
    if (!p?.connected || this.positioned === s.round) return
    this.positioned = s.round
    if (__REDWOODS__) p.pack[0] = { kind: 'axe', id: ++s.serial }
    const at = __REDWOODS__
      ? station(groveStart(), sawSlots[p.i % 2])
      : { x: bench.x + (p.i % 2 ? 0.64 : -0.64), z: bench.z + 1.7 }
    stopAt(p, { x: at.x, z: at.z + Math.floor(p.i / 2) })
    p.yaw = p.face = this.pads.get(p.id)!.yaw = 0
  }
}
