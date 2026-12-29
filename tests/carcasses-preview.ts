import { openPeer as connect, type Join } from '../src/coop/peer.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { crowFall } from '../src/game/crow-flight.ts'
import { perched } from '../src/game/crows.ts'
import { strike } from '../src/game/damage.ts'
import { treeCost } from '../src/game/designs.ts'
import { benchMaterials } from '../src/game/items.ts'
import { Shift } from '../src/game/shift.ts'

class CarcassesPreview extends Shift {
  private dream: boolean
  constructor(dream: boolean) {
    super(42)
    this.dream = dream
  }

  override join(id: string, now = this.s.now) {
    const elf = super.join(id, now)
    if (this.s.phase !== 'waiting') return elf
    this.press(id, { key: 'solo', round: this.s.round, seq: 1, yaw: 0 }, now)
    const { s } = this
    s.started -= 15_000
    const host = s.players[id]
    const crown = { x: -3.55, z: 7.8 }
    s.dropped.push({
      ...crown,
      from: crown,
      at: now - 2000,
      item: { kind: 'bearCrown', id: ++s.serial },
    })
    if (this.dream) {
      // Open the real vote, with enough points to inspect every branch.
      // The workbench draws from the shelf after the player votes for dawn.
      for (const kind of benchMaterials) s.shelf.push({ kind, id: ++s.serial })
      s.bank = treeCost() - 1
      s.deadline = now
      this.advance(now)
      s.deadline = now
      this.advance(now)
      return host
    }
    s.owned.push('cane', 'boneKnife', 'walk', 'shoes', 'millinery')
    Object.assign(host, { x: 1, z: 8, yaw: 0, face: 0 })
    host.hand = { kind: 'axe', id: ++s.serial }
    host.pack[0] = { kind: 'sword', id: ++s.serial }
    host.pack[1] = { kind: 'bow', id: ++s.serial }
    // Stage the bear's crown beside it. The host starts in the ordinary elf cap.
    for (const kind of ['wolf', 'bear'] as const) {
      const animal = spawnEnemy(s, kind, { x: kind === 'wolf' ? 1 : -3.6, z: 6 })
      strike(s, animal, animal.hp, host, 0, kind === 'wolf')
      if (kind === 'bear') delete s.crowns[animal.id]
    }
    s.enemies = s.enemies.filter((e) => e.hp)
    s.corpses.push({ ...crowFall(s, perched(0), host, now - 3000), x: 3.95, z: 5.3 })
    return host
  }
}

export function openPeer(join: Join, send: Parameters<typeof connect>[1]) {
  return join.room === 'carcasses' || join.room === 'millinery'
    ? connect({ ...join, room: '' }, send, new CarcassesPreview(join.room === 'millinery'))
    : connect(join, send)
}
