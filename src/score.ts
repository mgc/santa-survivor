import type { World } from './game/world.ts'
import { duskDuration } from './game/campaign.ts'
import { clamp } from './game/geometry.ts'

// The room clock locates the passage, even when a player unlocks audio
// late, rejoins a game, or sees a shortened shift after a crew wipe.
export type Cue = 'daybreak' | 'blue-hour' | 'last-stand' | 'dreams' | 'victory' | 'loss'
export type Passage = { name: Cue; seconds: number; level: number; loop?: boolean }
// Audio can keep playing while a browser paints a slow frame. The first
// resumed frame may still carry an old simulation timestamp. Give the next
// snapshot a chance to catch up before restarting the same passage.
export function needsSeek(
  clock: { origin: number; driftSince?: number },
  audioTime: number,
  wanted: number,
) {
  if (Math.abs(audioTime - clock.origin - wanted) <= 0.85) {
    clock.driftSince = undefined
    return false
  }
  clock.driftSince ??= audioTime
  return audioTime - clock.driftSince >= 0.2
}

export function scoreAt(s: World, now: number): Passage | undefined {
  const age = Math.max(0, now - s.started) / 1000
  switch (s.phase) {
    case 'waiting':
      return { name: 'dreams', seconds: age, level: 0.125, loop: true }
    case 'working': {
      const left = (s.deadline - now) / 1000
      if (s.dusk) {
        const twilight = duskDuration(s.days, s) / 1000 - left
        // Let the opening notes decay into the forest. After 10.5 seconds
        // of wildlife, re-enter just before the stronger pulse at 36 s.
        if (s.days === 5 && twilight >= 0 && twilight < 18.5)
          return { name: 'blue-hour', seconds: twilight, level: 0.43 }
        if (left <= 31 && left > 0) {
          const elapsed = 31 - left
          return {
            name: 'blue-hour',
            seconds: 35.8 + elapsed,
            level: 0.142 + 0.132 * (elapsed / 31),
          }
        }
        break
      }
      if (age < 23) return { name: 'daybreak', seconds: age, level: 0.184 }
      break
    }
    case 'snowflake':
      return { name: 'dreams', seconds: age, level: 0.139, loop: true }
    case 'siege': {
      const santa = s.enemies.find((e) => e.kind === 'santa')
      const closeCall = !!santa && santa.attackAt > now
      const finalPush = santa
        ? 1 - clamp((santa.hp - s.retreat) / ((santa.maxHp - s.retreat) * 0.38), 0, 1)
        : 0
      return {
        name: 'last-stand',
        seconds: age,
        level: 0.211 + 0.054 * finalPush + (closeCall ? 0.103 : 0),
        loop: true,
      }
    }
    case 'vacation':
    case 'freedom':
      if (age < 21.8) return { name: 'victory', seconds: age, level: 0.29 }
      break
    case 'defeat':
      if (age < 10.95) return { name: 'loss', seconds: age, level: 0.24 }
  }
}

// Keep the next entrance warm without decoding an entire soundtrack.
export function upcoming(s: World): Cue | undefined {
  // Practice reuses working and siege for individual opponents. A drill
  // returns to kit selection and never advances to a tally or victory.
  if (s.drill) return
  switch (s.phase) {
    case 'waiting':
    case 'snowflake':
      return 'daybreak'
    case 'working':
      if (!s.dusk && s.deadline - s.now < duskDuration(s.days, s) + 16_000) return 'blue-hour'
      if (s.dusk && s.day < s.days) return 'dreams'
      break
    case 'tally':
      return s.day < s.days ? 'dreams' : s.tally?.missing.length ? 'last-stand' : 'victory'
    case 'siege':
      // There is no deadline in the siege. Keep the short victory
      // fanfare handy, even if the fight runs longer than seven minutes.
      return 'victory'
  }
}
