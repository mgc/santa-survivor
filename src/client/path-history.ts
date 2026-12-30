import { SnowPaths, type TrailStamp } from '../game/snow-paths.ts'
import type { World } from '../game/world.ts'

// Only the page needs a copy of the actual cuts. Keep recent strips in
// centimetres for a graphics reset, for trips through the cabin and for
// slow displays that skip several motion updates. Never stash this in a save.
const capacity = 65536
const stride = 5

export class PathHistory extends SnowPaths {
  private strips?: Int16Array
  count = 0

  override clear() {
    super.clear()
    this.count = 0
  }

  private write: TrailStamp = (x, z, dx, dz, cover, sled) => {
    const data = (this.strips ??= new Int16Array(capacity * stride))
    const i = (this.count++ % capacity) * stride
    data[i] = Math.round(x * 100)
    data[i + 1] = Math.round(z * 100)
    data[i + 2] = Math.round(dx * 100)
    data[i + 3] = Math.round(dz * 100)
    data[i + 4] = Math.round(cover * 32767) * (sled ? -1 : 1)
  }

  override sample(s: World) {
    super.sample(s, this.write)
  }

  // A renderer owns its cursor. Read only as much as fits this pass,
  // leaving room for handprints, animated slides and other current effects.
  replay(start: number, budget: number, stamp: TrailStamp) {
    const data = this.strips
    if (!data) return 0
    let cursor = Math.max(this.count - capacity, start > this.count ? 0 : start)
    const end = Math.min(this.count, cursor + budget)
    for (; cursor < end; cursor++) {
      const i = (cursor % capacity) * stride
      const value = data[i + 4]
      stamp(
        data[i] / 100,
        data[i + 1] / 100,
        data[i + 2] / 100,
        data[i + 3] / 100,
        Math.abs(value) / 32767,
        value < 0,
      )
    }
    return cursor
  }
}
