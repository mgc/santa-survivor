import { setSubductionLogLevel } from '@automerge/subduction'
import { openPeer, type Join, type Command } from './peer.ts'
import type { World } from '../game/world.ts'
import { Snapshots } from './snapshot.ts'

// Subduction's default warning level leaves a User Timing span for
// every received packet in this worker. Keep errors in production and
// the full diagnostics in development.
if (import.meta.env.PROD) setSubductionLogLevel('error')

const snapshots = new Snapshots()
function send(type: string, data?: unknown) {
  if (type === 'snap') data = snapshots.encode(data as World)
  postMessage({ type, data })
}

onmessage = async ({ data }: MessageEvent<Join & { preparing?: boolean }>) => {
  let prepared = !data.preparing
  let peer: Awaited<ReturnType<typeof openPeer>> | undefined
  // The renderer can finish before or after the initial document lookup.
  onmessage = ({ data }: MessageEvent<Command | { type: 'close' } | { type: 'prepared' }>) => {
    if (data.type === 'prepared') prepared = true
    else if (data.type === 'close') void peer?.close()
    else peer?.command(data)
  }
  try {
    peer = await openPeer({ ...data, prepared: () => prepared }, send)
  } catch (error) {
    send('error', String(error))
  }
}
send('ready')
