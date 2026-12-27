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
  // Load the module and Wasm while the yard is being built. Save early failures
  // for open() so they use the same retry path as a refused connection.
  private worker!: Worker
  private ready = new Promise<void>((resolve, reject) => {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker.onerror = (event) => reject(new Error(event.message))
    this.worker.onmessage = ({ data }) => {
      if (data.type === 'ready') resolve()
    }
  }).catch((reason: unknown) => (reason instanceof Error ? reason : new Error(String(reason))))
  private handlers: Partial<Events> = {}
  on<K extends keyof Events>(key: K, listener: Events[K]) {
    this.handlers[key] = listener
  }
  send(type: string, data: unknown) {
    this.worker.postMessage({ type, data })
  }
  terminate() {
    this.worker?.terminate()
  }
  async open(room: string, id: string) {
    const error = await this.ready
    if (error) {
      this.terminate()
      throw error
    }
    return new Promise<Session>((resolve, reject) => {
      const close = () => this.worker.postMessage({ type: 'close' })
      const fail = (reason: string) => {
        removeEventListener('pagehide', close)
        this.terminate()
        if (this.roomId) this.handlers.leave?.()
        else reject(new Error(reason))
      }
      this.worker.onerror = (e) => fail(e.message)
      this.worker.onmessage = ({ data: { type, data } }) => {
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
      addEventListener('pagehide', close, { once: true })
      this.worker.postMessage({ room, id, url, practice })
    })
  }
}
