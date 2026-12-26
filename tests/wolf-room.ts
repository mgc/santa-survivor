// Separate loopback-only playtest entry. The campaign server never registers
// these messages. Use the same shift, physics, renderer and wire protocol.
import { type Client } from 'colyseus'
import { Workshop, serve } from '../src/workshop.ts'
import { Shift } from '../src/game/shift.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import type { Action } from '../src/game/player.ts'
import { online } from '../src/game/world.ts'
import { bearing } from '../src/game/geometry.ts'

const kits = ['axe', 'sword', 'cane', 'mittens'] as const
class Sparring extends Shift {
  override step(now: number) {
    const s = this.s
    if (s.drill !== 'live') {
      s.now = now
      s.deadline = now + 49000
      return
    }
    s.deadline = now + 49000
    super.step(now)
    if (!s.enemies.length && s.drill === 'live') s.drill = 'won'
  }
  override press(id: string, m: Action, now: number) {
    if (
      this.s.drill !== 'live' ||
      !m ||
      !['click', 'f', 'jump', 'guard', 'dodge', 'e', 'unqueue'].includes(m.key)
    )
      return
    return super.press(id, m, now)
  }
}
class WolfRoom extends Workshop {
  override shift = new Sparring()
  private gear = new Map<string, number>()
  private reset(fight: boolean) {
    const prev = this.shift.s
    const next = new Sparring()
    const s = next.s
    s.round = prev.round + 1
    s.phase = 'working'
    s.drill = fight ? 'live' : 'ready'
    s.day = 2
    s.started = s.now = this.now()
    s.deadline = s.now + 49000
    s.dusk = true
    s.serial = prev.serial
    s.orders = [{ kind: 'car', qty: 1, day: 2, done: 0 }]
    const wolf = spawnEnemy(s, 'wolf', { x: 0, z: 0 }, fight ? 800 : 1000000)
    wolf.yaw = Math.PI
    for (const old of online(prev)) {
      const p = next.join(old.id)
      this.outfit(p.id, next)
    }
    this.shift = next
  }
  private outfit(id: string, shift = this.shift) {
    const s = shift.s,
      p = s.players[id]
    const k = kits[this.gear.get(id) ?? 0]
    p.x = [0, 2, -2, 4, -4, 1][p.i]
    p.z = p.i === 5 ? 10 : 8
    p.yaw = p.face = bearing(p, { x: 0, z: 0 })
    p.hand = k === 'mittens' ? null : { kind: k, id: ++s.serial }
  }
  override async onCreate() {
    await super.onCreate()
    this.reset(false)
    this.onMessage('practice', (c, m) => {
      const s = this.shift.s
      if (!s.players[c.sessionId]?.connected || m?.round !== s.round) return
      if (Number.isInteger(m.kit) && m.kit >= 0 && m.kit < kits.length && s.drill !== 'live') {
        this.gear.set(c.sessionId, m.kit)
        if (!s.players[c.sessionId].hp) this.reset(false)
        else this.outfit(c.sessionId)
      } else if (m.start === true && s.drill !== 'live') this.reset(true)
      else if (m.reset === true) this.reset(false)
    })
  }
  override onJoin(c: Client) {
    super.onJoin(c)
    this.outfit(c.sessionId)
  }
  override onLeave(c: Client) {
    super.onLeave(c)
    this.gear.delete(c.sessionId)
  }
}
await serve(WolfRoom)
