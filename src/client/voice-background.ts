import { clamp } from '../game/geometry.ts'
import { voiceRange } from './spatial.ts'

// Keep the workshop steady even when several distant players call at once.
const maxDip = 1 - 10 ** (-1.5 / 20)

// Use the incoming mic level before distance loss. Quiet mics, nearby
// conversations and players fading out at the range boundary need no dip.
export function backgroundDip(metres: number, level: number, playback: number, range = voiceRange) {
  // Start at the same fraction of earshot as the storm closes in.
  const distance = clamp(((metres * voiceRange) / range - 30) / 20, 0, 1)
  const strength = clamp((level - 0.012) / 0.028, 0, 1)
  return maxDip * distance * strength * clamp(playback / 0.1, 0, 1)
}

// Renew the dip while a loud call continues. Schedule recovery on the audio
// clock so a suspended tab, lost connection or paused frame can't latch it.
export function duckBackground(background: GainNode, dip: number) {
  // Let the scheduled release handle softer syllables between peaks.
  if (dip && background.gain.value < 1 - dip - 0.01) return
  const now = background.context.currentTime
  background.gain.cancelScheduledValues(now)
  background.gain.setTargetAtTime(1 - dip, now, dip ? 0.045 : 0.12)
  if (dip) background.gain.setTargetAtTime(1, now + 0.22, 0.32)
}
