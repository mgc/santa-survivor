import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowFall } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { strike } from '../src/game/damage.ts'
import { Shift } from '../src/game/shift.ts'

class CarcassesPreview extends Shift {
  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    s.started -= 15_000
    const host = s.players[id]
    Object.assign(host, { x: 1, z: 8, yaw: 0, face: 0 })
    host.hand = { kind: 'axe', id: ++s.serial }
    host.pack[0] = { kind: 'sword', id: ++s.serial }
    // Neither animal has a finisher. Start in the regular elf cap.
    for (const kind of ['wolf', 'bear'] as const) {
      const animal = spawnEnemy(s, kind, { x: kind === 'wolf' ? 1 : -3.6, z: 6 })
      strike(s, animal, animal.hp, host, 0, true)
    }
    s.enemies = s.enemies.filter((e) => e.hp)
    s.corpses.push({ ...crowFall(s, perched(0), host, now - 3000), x: 3.95, z: 5.3 })
    return host
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  return join.room === 'carcasses'
    ? connect({ ...join, room: '' }, send, new CarcassesPreview(42))
    : connect(join, send)
}
