import { freezing, onIce } from './ice.ts'
import { indoors } from './interior.ts'
import { trapped, type Elf } from './player.ts'
import { tune } from './rules.ts'
import { onBridge, onDeck } from './terrain.ts'
import { logRise } from './timber.ts'
import { live, type World } from './world.ts'

// One tap rolls the elf over, sweeps the snow and rolls back to a crawl.
// Only the starting pose travels with the other short-lived activity cues.
export const angelDuration = 2_000
export const angelLinger = 2_000
// Keep the opening and closing rolls outside the repeating arm and leg stroke.
const roll = 400
export const angelStroke = angelDuration - 2 * roll

export function continueSnowAngel(p: Elf, s: World) {
  const a = snowAngel(p, s.now)
  if (!a || s.now - a.at < angelDuration - roll || !canMakeSnowAngel(p, s)) return
  // At both ends of this interval the elf is flat on their back with
  // arms and legs tucked in. Keep the anchor and send only a new pose.
  p.activity = { ...a, at: a.at + angelStroke }
}

export function snowAngel(p: Partial<Elf>, now: number, linger = 0) {
  const a = p.activity
  if (p.hp !== 0 || a?.kind !== 'angel' || (p.healAt ?? 0) > a.at) return
  if (now >= a.at && now < a.at + angelDuration + linger) return a
}

export function canMakeSnowAngel(p: Elf, s: World) {
  return (
    p.hp === 0 &&
    p.connected &&
    (live(s) || s.phase === 'waiting') &&
    !p.y &&
    !p.vy &&
    !p.on &&
    !p.sled &&
    !p.horse &&
    !p.slip &&
    !trapped(p, s.now) &&
    (!p.knock || s.now >= p.knock.at + tune.knockTime) &&
    !freezing(s, p.id) &&
    !indoors(p) &&
    !onDeck(p.x, p.z) &&
    !onBridge(p.x, p.z) &&
    !onIce(p.x, p.z) &&
    !logRise(s, p)
  )
}
