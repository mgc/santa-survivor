import { Room, Server, type Client } from 'colyseus'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { createServer } from 'node:http'
import express from 'express'
import { Shift } from './src/shift.ts'
import { tune } from './src/yard.ts'

class Workshop extends Room {
  maxClients = 2
  shift = new Shift()
  async onCreate() {
    await this.setPrivate(true)
    this.onMessage('ready', (c) => this.shift.ready(c.sessionId, Date.now()))
    this.onMessage('input', (c, m) => this.shift.input(c.sessionId, m, Date.now()))
    this.onMessage('press', (c, m) => {
      const reason = this.shift.press(c.sessionId, m, Date.now())
      if (reason) c.send('blocked', reason)
    })
    this.setFixedTimestep(() => {
      this.shift.step(Date.now())
      this.broadcast('snap', this.shift.s)
    }, tune.hz)
  }
  onJoin(c: Client) {
    this.shift.join(c.sessionId)
  }
  onLeave(c: Client) {
    this.shift.leave(c.sessionId, Date.now())
  }
}
const app = express()
app.use(express.static('dist', { maxAge: 0 }))
const server = createServer(app)
const game = new Server({
  transport: new WebSocketTransport({ server, maxPayload: 4096 }),
  greet: false,
})
game.define('workshop', Workshop)
const port = Number(process.env.PORT || 4188)
await game.listen(port, '127.0.0.1')
console.log('One Shift · http://127.0.0.1:' + port + '/')
