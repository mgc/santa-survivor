import type { Room } from '@colyseus/sdk'
import type { Action } from '../src/game/player.ts'
import type { World } from '../src/game/world.ts'
import { receive, type Patch } from '../src/wire.ts'

// Send every edge twice to exercise sequence validation on a real connection.
export class Driver {
  room: Room
  s!: World
  seq = 0
  blocked: string[] = []
  constructor(room: Room) {
    this.room = room
    room.onMessage('snap', (s: World) => (this.s = s))
    room.onMessage('patch', (f: Patch) => {
      if (this.s) this.s = receive(this.s, f)
    })
    room.onMessage('blocked', (r: string) => this.blocked.push(r))
    room.reconnection.enabled = false
  }
  get p() {
    return this.s.players[this.room.sessionId]
  }
  send(key: Action['key'], extra: Partial<Action> = {}) {
    const action = { key, seq: ++this.seq, round: this.s.round, yaw: this.p.yaw, ...extra }
    this.room.send('press', action)
    this.room.send('press', action)
    return action
  }
}
