import type { World } from '../game/world.ts'

type History = 'blood' | 'corpses' | 'flashes'
type Cached = History | 'patches' | 'timber' | 'stats'
type Frame = Omit<World, Cached> & Partial<Pick<World, Cached>> & { reuseTuning?: true }

// These event records are immutable after emission. The lists themselves
// can grow, expire, roll over at capacity or be replaced by remote motion.
// Save the row references, not the live array or just its length.
function unchanged(rows: unknown[], previous: unknown[]) {
  if (rows.length !== previous.length) return false
  for (let i = 0; i < rows.length; i++) if (rows[i] !== previous[i]) return false
  return true
}

export class Snapshots {
  private previous: Partial<Record<History, unknown[]>> = {}
  private round?: number
  private tuning?: World['tuning']
  private patches = ''
  private timber = ''
  private stats = ''

  encode(s: World): Frame {
    const frame: Frame = { ...s }
    // A fresh full world without tuning must clear any old overrides.
    // Mark only intentional reuse, including across JSON-only transports.
    if (s.tuning && this.round === s.round && this.tuning === s.tuning) {
      delete frame.tuning
      frame.reuseTuning = true
    }
    this.tuning = s.tuning
    // Patch counts change in place. Reusing them on the page also keeps
    // the forest's instance buffers valid while nobody is harvesting.
    const patches = JSON.stringify(s.patches)
    if (this.round === s.round && patches === this.patches) frame.patches = undefined
    this.patches = patches
    const timber = JSON.stringify(s.timber)
    if (this.round === s.round && timber === this.timber) frame.timber = undefined
    this.timber = timber
    const stats = JSON.stringify(s.stats)
    if (this.round === s.round && stats === this.stats) frame.stats = undefined
    this.stats = stats
    for (const key of ['blood', 'corpses', 'flashes'] as const) {
      const previous = this.previous[key]
      if (this.round === s.round && previous && unchanged(s[key], previous)) {
        frame[key] = undefined
      } else {
        this.previous[key] = s[key].slice()
      }
    }
    this.round = s.round
    return frame
  }
}

// A Session consumes every message from one ordered worker port. Each
// frame owns its live data and can share unchanged history with the last.
export function readSnapshot(frame: Frame, previous?: World): World {
  if (frame.reuseTuning) {
    frame.tuning = previous!.tuning
    delete frame.reuseTuning
  }
  frame.patches ??= previous!.patches
  frame.timber ??= previous!.timber
  frame.stats ??= previous!.stats
  frame.blood ??= previous!.blood
  frame.corpses ??= previous!.corpses
  frame.flashes ??= previous!.flashes
  return frame as World
}
