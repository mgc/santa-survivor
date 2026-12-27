import type { World } from '../game/world.ts'

type Events = {
  snap: (s: World) => void
  blocked: (reason: string) => void
  drop: () => void
  reconnect: () => void
  leave: () => void
}
export class Session {
  sessionId = ''
  roomId = ''
  private worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  private handlers: Partial<Events> = {}
  on<K extends keyof Events>(key: K, listener: Events[K]) {
    this.handlers[key] = listener
  }
  send(type: string, data: unknown) {
    this.worker.postMessage({ type, data })
  }
  open(room: string, id: string) {
    return new Promise<Session>((resolve, reject) => {
      const fail = (reason: string) => {
        this.worker.terminate()
        if (this.roomId) this.handlers.leave?.()
        else reject(new Error(reason))
      }
      this.worker.onerror = (e) => fail(e.message)
      this.worker.onmessage = ({ data: { type, data } }) => {
        if (type === 'ready') return this.worker.postMessage({ room, id, url, practice })
        if (type === 'error') return fail(data)
        if (type === 'join') {
          this.roomId = data.roomId
          this.sessionId = data.sessionId
          resolve(this)
        } else if (type === 'snap') this.handlers.snap?.(data)
        else if (type === 'blocked') this.handlers.blocked?.(data)
        else if (type === 'drop') this.handlers.drop?.()
        else if (type === 'reconnect') this.handlers.reconnect?.()
      }
      const url = import.meta.env.VITE_SYNC_URL || 'wss://subduction.sync.inkandswitch.com'
      const practice = new URLSearchParams(location.search).has('practice')
      addEventListener('pagehide', () => this.worker.postMessage({ type: 'close' }), { once: true })
    })
  }
}
