// Each connection has one audio transceiver. Keep only counters and timing.
// ICE addresses, hardware labels and SDP never go into diagnostics.
type Counters = { at: number; sent?: number; received?: number; ping?: number }

function counters(report: RTCStatsReport, at: number) {
  const sample: Counters = { at }
  for (const row of report.values()) {
    if (row.type === 'outbound-rtp') sample.sent = row.packetsSent
    if (row.type === 'inbound-rtp') sample.received = row.packetsReceived
    if (row.type === 'transport' && row.selectedCandidatePairId)
      sample.ping = report.get(row.selectedCandidatePairId)?.currentRoundTripTime ?? sample.ping
    if (row.type === 'remote-inbound-rtp') sample.ping ??= row.roundTripTime
  }
  return sample
}

// Use deltas rather than totals. A missing report or a counter reset isn't
// evidence of a stalled stream. Silence can still generate RTP packets.
export function voiceRates(current: Counters, previous?: Counters) {
  const elapsed = current.at - (previous?.at ?? current.at)
  function rate(now?: number, before?: number) {
    if (now == null || before == null || elapsed <= 0 || elapsed > 3000 || now < before) return
    return Math.round(((now - before) * 1000) / elapsed)
  }
  return {
    sent: rate(current.sent, previous?.sent),
    received: rate(current.received, previous?.received),
    ping: current.ping == null ? undefined : Math.round(current.ping * 1000),
  }
}

// Read lazily from the open voice dialog. No background timers or overlapping
// queries. A new call always starts with fresh counters.
export function voiceStats(pc: Pick<RTCPeerConnection, 'getStats'>) {
  let previous: Counters | undefined
  let rates: ReturnType<typeof voiceRates> | undefined
  let next = 0
  let pending = false
  async function poll(now: number) {
    pending = true
    try {
      const current = counters(await pc.getStats(), now)
      rates = voiceRates(current, previous)
      previous = current
    } catch {
      // Diagnostics are optional, even when the browser disallows getStats.
      previous = rates = undefined
    } finally {
      pending = false
    }
  }
  return (now: number) => {
    if (!pending && now >= next) {
      next = now + 1000
      void poll(now)
    }
    return previous && now - previous.at < 3000 ? rates : undefined
  }
}
