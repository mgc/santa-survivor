import type { Vec } from './geometry.ts'
import { SnowPressure } from './snow-pressure.ts'
import { snowCover, snowDepth, support } from './snowpack.ts'
import { live, type World } from './world.ts'

type Contact = Vec & { at: number; cover: number }
export type TrailStamp = (
  x: number,
  z: number,
  dx: number,
  dz: number,
  cover: number,
  sled: boolean,
) => void

// Each worker already has the crew's ephemeral 30 Hz poses. Sweep those
// same positions on the worker and the page, even inside the cabin or
// when a remote rig is culled. No atlas, print history or new messages
// enter the Automerge document. A new arrival starts with a clean slate.
export class SnowPaths extends SnowPressure {
  private last = new Map<string | number, Contact>()
  private round = -1
  private day = -1
  private active = false

  override clear() {
    super.clear()
    this.last.clear()
    this.active = false
  }

  // A worker can start a new shift inside step(), before the first new
  // positions are sampled. Never apply yesterday's cut to that first step.
  begin(s: World) {
    if (s.round === this.round && s.day === this.day) return
    // Tally and Santa's attack each get a new round number. The yard
    // keeps its snow until morning, but the elves regroup at spawn.
    const regroup = s.day === this.day && !s.drill && s.phase !== 'waiting' && s.phase !== 'working'
    if (regroup) this.last.clear()
    else if (this.active || this.last.size) this.clear()
    this.round = s.round
    this.day = s.day
  }

  // Test the next step, beyond the leading edge of the stamp under us.
  // Otherwise the first walker gets full speed from their own last tick.
  ahead(p: Vec, direction: Vec) {
    if (!this.active) return 0
    const length = Math.hypot(direction.x, direction.z)
    if (length < 0.001) return 0
    const scale = 0.76 / length
    return this.pressure(p.x + direction.x * scale, p.z + direction.z * scale)
  }

  sample(s: World, stamp?: TrailStamp) {
    this.begin(s)
    if (!live(s)) return
    const cover = s.owned.includes('shoes') ? 0 : snowCover(s)
    if (!cover) {
      if (this.active || this.last.size) this.clear()
      return
    }
    for (const id in s.players) {
      const p = s.players[id]
      if (!p.connected || !p.hp || p.on || p.horse || p.sled || p.y > 0.025 || p.vy || p.slip) {
        this.last.delete(id)
        continue
      }
      this.contact(p, id, s.now, cover, false, stamp)
    }
    for (const v of s.sleds) this.contact(v, v.id, s.now, cover, true, stamp)
    // Every contact, even a stationary one, has refreshed its timestamp.
    for (const [id, p] of this.last) if (p.at !== s.now) this.last.delete(id)
  }

  private contact(
    p: Vec,
    id: string | number,
    now: number,
    cover: number,
    sled: boolean,
    stamp?: TrailStamp,
  ) {
    // Match the centimetre precision of remote boot positions. Ignore
    // corrections across the map, mounts and gaps in the stream.
    const x = Math.round(p.x * 100) / 100
    const z = Math.round(p.z * 100) / 100
    const prev = this.last.get(id)
    if (!prev) {
      this.last.set(id, { x, z, at: now, cover })
      return
    }
    const dx = x - prev.x,
      dz = z - prev.z
    const distance = dx * dx + dz * dz
    const elapsed = now - prev.at
    if (elapsed >= 0 && elapsed < 300 && distance < 0.15 ** 2 && cover - prev.cover < 0.02) {
      prev.at = now
      return
    }
    prev.x = x
    prev.z = z
    prev.at = now
    prev.cover = cover
    if (elapsed < 0 || elapsed >= 300 || distance > (sled ? 2.7 ** 2 : 1.6 ** 2)) return
    // Use the centre so the same strip is equally wide in both directions.
    const depth = snowDepth(x - 0.5 * dx, z - 0.5 * dz, cover)
    if (depth < 0.08) return
    // A boot trench exposes the firm bed. The two runners leave a wider
    // route with some loose snow between them. Snow falling later fills
    // either route by increasing cover without increasing its pressure.
    const pressure = cover * (sled ? 0.4 : 1 - support.boots)
    // A repeat pass on an unchanged surface costs no additional history
    // or instance uploads. The first pass through fresh snowfall still digs.
    if (!this.press(x, z, dx, dz, sled ? 0.79 : 0.41 + 0.12 * depth, pressure)) return
    this.active = true
    stamp?.(x, z, dx, dz, cover, sled)
  }
}
