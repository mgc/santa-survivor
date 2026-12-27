// Loopback practice server only. No practice messages in the campaign.
import { type Client } from 'colyseus'
import { Workshop, serve } from '../src/workshop.ts'
import { Practice, Sparring } from '../src/game/practice.ts'
export { Sparring }
export class PracticeRoom extends Workshop {
  private practice = new Practice()
  override shift = this.practice.shift
  override async onCreate() {
    await super.onCreate()
    this.practice.now = () => this.now()
    this.practice.reset(false)
    this.shift = this.practice.shift
    this.onMessage('practice', (c, m) => {
      this.practice.command(c.sessionId, m)
      this.shift = this.practice.shift
    })
  }
  override onJoin(c: Client) {
    super.onJoin(c)
    this.practice.outfit(c.sessionId)
  }
  override onLeave(c: Client) {
    super.onLeave(c)
    delete this.shift.s.trial!.kits[c.sessionId]
  }
}
if (import.meta.main) await serve(PracticeRoom)
