import { openPeer, type Join, type Command } from './peer.ts'

const send = (type: string, data?: unknown) => postMessage({ type, data })

onmessage = async ({ data }: MessageEvent<Join>) => {
  onmessage = null
  try {
    const peer = await openPeer(data, send)
    onmessage = ({ data }: MessageEvent<Command | { type: 'close' }>) => {
      if (data.type === 'close') void peer.close()
      else peer.command(data)
    }
  } catch (error) {
    send('error', String(error))
  }
}
send('ready')
