// Voice lives only on the ephemeral channel. Each opt-in gets a new address,
// even when a tab reclaims the same seat. Only the offerer numbers retries.
export type VoiceSignal = { session: string } & (
  | { kind: 'hello'; radio?: number }
  | { kind: 'bye' }
  | { kind: 'offer' | 'answer' | 'ice'; to: string; attempt: number; value: string }
)
export type VoiceMessage = VoiceSignal & { type: 'voice'; id: string }

// Presence can invite an elf who has not opted in. A directed offer,
// answer or ICE candidate still needs a live local voice session.
export function validVoice(m: VoiceMessage, session?: string) {
  if (
    typeof m.id !== 'string' ||
    typeof m.session !== 'string' ||
    !/^[0-9a-f-]{36}$/.test(m.session)
  )
    return false
  if (m.kind === 'hello')
    return m.radio === undefined || (Number.isSafeInteger(m.radio) && m.radio > 0)
  if (m.kind === 'bye') return true
  if (m.kind !== 'offer' && m.kind !== 'answer' && m.kind !== 'ice') return false
  if (!session || m.to !== session || !Number.isSafeInteger(m.attempt) || m.attempt < 1) return false
  if (typeof m.value !== 'string') return false
  if (m.kind === 'ice') return m.value.length < 2048 && m.value.startsWith('candidate:')
  // This game negotiates one audio transceiver, never video or data channels.
  return (
    m.value.length < 16384 && m.value.match(/^m=/gm)?.length === 1 && /^m=audio /m.test(m.value)
  )
}
