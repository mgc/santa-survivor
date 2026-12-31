import type { World } from '../game/world.ts'
import { valley } from '../game/terrain.ts'
import type { RoomCheck } from './reopen.ts'
import type { VoiceMessage } from './voice.ts'
import { packageUrl } from '../client/host.ts'
import { readSnapshot } from './snapshot.ts'
import { HighScore } from '../client/high-score.ts'
import { savedElf } from '../client/wardrobe.ts'

type Events = {
  voice: (message: VoiceMessage) => void
  waiting: (check: RoomCheck) => void
  snap: (s: World) => void
  blocked: (reason: string) => void
  drop: () => void
  reconnect: () => void
  leave: () => void
}
export class Session {
  sessionId = ''
  roomId = ''
  practice = false
  openedLobby = false
  private readonly prepare?: (seed: number) => Promise<void>
  prepared?: Promise<void>
  constructor(prepare?: (seed: number) => Promise<void>) {
    this.prepare = prepare
  }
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
  private highScore = new HighScore()
  on<K extends keyof Events>(key: K, listener: Events[K]) {
    this.handlers[key] = listener
  }
  send(type: string, data: unknown) {
    this.worker.postMessage({ type, data })
  }
  private close = () => this.worker.postMessage({ type: 'close' })
  terminate() {
    removeEventListener('pagehide', this.close)
    this.worker?.terminate()
  }
  async open(room: string, id: string) {
    const error = await this.ready
    if (error) throw error
    return new Promise<Session>((resolve, reject) => {
      const fail = (reason: string) => {
        if (!this.roomId) return reject(new Error(reason))
        this.terminate()
        this.handlers.leave?.()
      }
      this.worker.onerror = (e) => fail(e.message)
      let previous: World | undefined
      this.worker.onmessage = ({ data: { type, data } }) => {
        if (type === 'error') return fail(data)
        if (type === 'valley' && this.prepare) {
          this.prepared = this.prepare(data)
          this.prepared.then(() => this.send('prepared', null), reject)
        } else if (type === 'waiting') this.handlers.waiting?.(data)
        else if (type === 'join') {
          this.roomId = data.roomId
          this.sessionId = data.sessionId
          this.practice = !!data.practice
          this.openedLobby = !!data.openedLobby
          resolve(this)
        } else if (type === 'snap') {
          previous = readSnapshot(data, previous)
          const best = this.highScore.finish(previous, this.roomId, this.sessionId)
          if (best) this.send('best', best)
          this.handlers.snap?.(previous)
        } else if (type === 'voice') this.handlers.voice?.(data)
        else if (type === 'blocked') this.handlers.blocked?.(data)
        else if (type === 'drop') this.handlers.drop?.()
        else if (type === 'reconnect') this.handlers.reconnect?.()
      }
      const url = import.meta.env.VITE_SYNC_URL || 'wss://subduction.sync.inkandswitch.com'
      const params = new URLSearchParams(location.search)
      const practice = params.has('practice')
      addEventListener('pagehide', this.close, { once: true })
      const kit = params.has('shotgun') ? 'shotgun' : params.has('bow') ? 'bow' : undefined
      const preset = kit && { kit, foe: params.get(kit) === 'crows' ? 'crows' : 'bear' }
      this.worker.postMessage({
        room,
        id,
        url,
        practice,
        ...(!room && { mapSeed: valley.seed }),
        profile: savedElf(),
        packageUrl,
        preset,
        preparing: !!this.prepare,
      })
    })
  }
}
