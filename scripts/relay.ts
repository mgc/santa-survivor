// Loopback-only, memory-only Subduction peer. No game code or static files.
import { once } from 'node:events'
import { Repo } from '@automerge/automerge-repo'
import { SubductionBackend, MemoryStorageAdapter } from '@automerge/automerge-repo-subduction'
import { WebSocketListenerAdapter } from '@automerge/automerge-repo-subduction-network-websocket'
import { WebSocketServer } from 'ws'

export async function relay(port = 4199, audience?: string) {
  const server = new WebSocketServer({ host: '127.0.0.1', port })
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Expected a TCP listener')
  const serviceName = '127.0.0.1:' + address.port
  const adapter = new WebSocketListenerAdapter(server, {
    audience: { serviceName: audience ?? serviceName },
  })
  const repo = new Repo({
    backend: new SubductionBackend({ storage: new MemoryStorageAdapter(), network: [adapter] }),
  })
  return {
    repo,
    server,
    url: 'ws://' + serviceName,
    async close() {
      for (const peer of server.clients) peer.terminate()
      await repo.shutdown()
      server.close()
    },
  }
}
if (import.meta.main) {
  const sync = await relay(Number(process.env.SYNC_PORT || 4199))
  console.log('In-memory sync on ' + sync.url)
  process.on('SIGTERM', () => sync.close())
}
