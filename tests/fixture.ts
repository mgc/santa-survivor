// Tests only. The built client sees the same room protocol and uses normal
// controls. Only the test process can set a scenario or advance its own clock.
import { Workshop, serve } from '../src/workshop.ts'
import { Shift } from '../src/game/shift.ts'
import type { Elf } from '../src/game/player.ts'
import type { World } from '../src/game/world.ts'
import { bearing, type Vec } from '../src/game/geometry.ts'

export class Laboratory extends Workshop {
  static current: Laboratory
  shift = new Shift(628)
  offset = 0
  async onCreate() {
    Laboratory.current = this
    await super.onCreate()
  }
  protected now() {
    return super.now() + this.offset
  }
  advance(ms: number) {
    this.offset += ms
    this.shift.step(this.now())
  }
  get s() {
    return this.shift.s
  }
  get crew() {
    return Object.values(this.s.players).sort((a, b) => a.i - b.i)
  }
  change(edit: (s: World, crew: Elf[]) => void) {
    edit(this.s, this.crew)
  }
  pose(i: number, x: number, z: number, face: Vec | number = 0) {
    const p = this.crew[i]
    const yaw = typeof face === 'number' ? face : bearing({ x, z }, face)
    Object.assign(p, { x, z, yaw, face: yaw, vx: 0, vz: 0 })
    Object.assign(this.shift.pads.get(p.id)!, { x: 0, z: 0, yaw })
  }
}
export async function fixtures(seed = 628) {
  if (seed === 628) return serve(Laboratory)
  return serve(
    class extends Laboratory {
      override shift = new Shift(seed)
    },
  )
}
