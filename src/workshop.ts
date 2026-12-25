import { ClientState, Room, Server, type Client } from 'colyseus'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { createServer } from 'node:http'
import express from 'express'
import { Shift } from './game/shift.ts'
import { tune } from './game/rules.ts'
import { spawn } from './game/yard.ts'
import { Frames } from './wire.ts'
import { port, url } from './endpoint.ts'

// Colyseus owns seat reservations and rotating reconnect tokens. Only the
// public session ID goes into gameplay state, never the reconnection secret.
export class Workshop extends Room {
  maxClients = spawn.length
  maxMessagesPerSecond = 110
  shift = new Shift()
  private frames = new Frames()
  private resync = new Set<string>()
  protected now() {
    return Math.floor(performance.timeOrigin + performance.now())
  }
  async onCreate() {
    await this.setPrivate(true)
    this.onMessage('input', (c, m) => this.shift.input(c.sessionId, m, this.now()))
    this.onMessage('press', (c, m) => {
      const reason = this.shift.press(c.sessionId, m, this.now())
      if (reason) c.send('blocked', reason)
    })
    this.setFixedTimestep(() => {
      this.shift.step(this.now())
      if (!this.clients.length) return
      const s = this.shift.s
      const frame = this.frames.next(s)
      for (const c of this.clients) {
        // Colyseus queues all sends in memory until JOIN_ROOM is acknowledged.
        // Leave resync pending so a slow handshake gets one current snapshot.
        if (c.state !== ClientState.JOINED) continue
        // Avoid unbounded application queues for an offline or suspended tab.
        if ((c.ref as { bufferedAmount?: number }).bufferedAmount! > 128 * 1024) {
          this.resync.add(c.sessionId)
          continue
        }
        if (this.resync.delete(c.sessionId) || !frame) c.send('snap', s)
        else c.send('patch', frame)
      }
    }, tune.hz)
  }
  onJoin(c: Client) {
    this.shift.join(c.sessionId, this.now())
    this.resync.add(c.sessionId)
    this.clock.setTimeout(() => {
      if (c.state === ClientState.JOINING) c.leave()
    }, 15_000)
  }
  onDrop(c: Client) {
    this.shift.disconnect(c.sessionId, this.now())
    // A close before the SDK acknowledges JOIN_ROOM cannot reserve a seat.
    // Colyseus calls onLeave for this case and for an expired reservation.
    void this.allowReconnection(c, 60).catch(() => {})
  }
  onReconnect(c: Client) {
    this.onJoin(c)
  }
  onLeave(c: Client) {
    this.resync.delete(c.sessionId)
    this.shift.leave(c.sessionId, this.now())
  }
}

export async function serve(RoomClass: typeof Workshop) {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.static('dist-game', { maxAge: 0 }))
  const server = createServer(app)
  const game = new Server({
    transport: new WebSocketTransport({ server, maxPayload: 4096 }),
    greet: false,
  })
  game.define('workshop', RoomClass)
  await game.listen(port, '127.0.0.1')
  console.log('Santa Survivor · ' + url)
  return game
}
