import { MathUtils } from 'three'
import { dist } from '../game/geometry.ts'
import { walk } from '../game/movement.ts'
import type { Control, Elf, Input } from '../game/player.ts'
import { tune } from '../game/rules.ts'

// Each round starts with new display poses. Never advance a server snapshot
// in place. Only the local elf replays input the server has yet to acknowledge.
export class Prediction {
  readonly local: Elf
  remote?: Elf
  private pending: Input[] = []
  private partner?: Elf

  constructor(me: Elf) {
    this.local = { ...me }
  }

  sent(input: Input) {
    this.pending.push(input)
    if (this.pending.length > 18) this.pending.shift()
  }

  reconcile(me: Elf, other: Elf | undefined, playing: boolean) {
    this.partner = other
    if (!other) this.remote = undefined
    else if (!this.remote) this.remote = { ...other }
    this.pending = this.pending.filter((u) => u.seq > me.ack)
    const corrected = { ...me }
    if (playing) for (const u of this.pending) walk(corrected, u, 1 / tune.hz, other)
    const local = this.local
    const blend = dist(local, corrected) > 1 ? 1 : 0.28
    Object.assign(local, me, {
      x: MathUtils.lerp(local.x, corrected.x, blend),
      z: MathUtils.lerp(local.z, corrected.z, blend),
      vx: corrected.vx,
      vz: corrected.vz,
    })
  }

  advance(control: Control, playing: boolean, dt: number) {
    const { local, remote, partner } = this
    if (playing) walk(local, control, dt, remote)
    local.yaw = control.yaw
    const people = [local]
    if (partner && remote) {
      const k = 1 - Math.exp(-dt * 17)
      Object.assign(remote, partner, {
        x: MathUtils.lerp(remote.x, partner.x, k),
        z: MathUtils.lerp(remote.z, partner.z, k),
      })
      people.push(remote)
    }
    return people
  }
}
