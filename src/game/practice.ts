import { Shift } from './shift.ts'
import { spawnEnemy } from './combat.ts'
import { santaPracticeGoal } from './damage.ts'
import { crowTrial, practiceDuration, practiceKits, trials } from './duel.ts'
import { crowRoosts, perched, yardFlock } from './crows.ts'
import type { Action, Elf } from './player.ts'
import { online } from './world.ts'
import { bearing } from './geometry.ts'
import { valley } from './terrain.ts'
import { arch } from './yard.ts'
import { resolve } from './movement.ts'

export class Sparring extends Shift {
  private scored = 0
  // Hits can land in advance() on a button press between simulation ticks.
  // End and score the trial atomically, before another attack can resolve.
  protected override outcome() {
    if (!this.coordinator) return
    const s = this.s
    const trial = s.trial
    if (!trial || s.drill !== 'live') return
    if (crowTrial(trial.kind)) {
      for (const f of s.flashes) {
        if (f.id <= this.scored || f.crowId === undefined) continue
        this.scored = f.id
        if (f.kind === 'crowMiss' || f.kind === 'parry' || f.kind === 'block')
          trial.divesCleared = (trial.divesCleared ?? 0) + 1
      }
      // Count missing birds, not transient hit effects. Two elves shooting
      // the same bird must earn just one point, even after a reconnect.
      const kills = trial.goal - s.crows.length
      trial.score = Math.min(trial.goal, kills + (trial.divesCleared ?? 0))
    } else {
      const foe = s.enemies[0]
      trial.score = foe ? foe.maxHp - foe.hp : trial.goal
    }
    const crew = Object.values(s.players)
    if (crew.some((p) => p.connected) && crew.every((p) => !p.hp)) s.drill = 'lost'
    else if (trial.score >= trial.goal) s.drill = 'won'
  }
  override step(now: number) {
    const s = this.s
    s.deadline = now + practiceDuration(s.trial?.kind)
    super.step(now)
  }
  override press(id: string, m: Action, now: number) {
    if (
      this.s.drill !== 'live' ||
      !m ||
      !['draw', 'loose', 'lower', 'click', 'f', 'jump', 'guard', 'dodge', 'e', 'unqueue'].includes(
        m.key,
      )
    )
      return
    return super.press(id, m, now)
  }
}
export class Practice {
  // Stay on the room's valley across kit changes and practice retries.
  private current?: Sparring
  get shift() {
    return (this.current ??= new Sparring(undefined, valley.seed))
  }
  now = () => this.shift.s.now
  private foe: (typeof trials)[number] = 'wolf'
  reset(fight: boolean) {
    const prev = this.shift.s
    const next = new Sparring(undefined, prev.mapSeed)
    const s = next.s
    const kind = this.foe
    s.round = prev.round + 1
    s.phase = kind === 'santa' ? 'siege' : 'working'
    s.drill = fight ? 'live' : 'ready'
    s.day = kind === 'santa' ? 5 : 2
    s.started = s.now = this.now()
    s.deadline = s.now + practiceDuration(kind)
    s.dusk = !crowTrial(kind)
    s.serial = prev.serial
    s.orders = [{ kind: 'car', qty: 1, day: 2, done: 0 }]
    // A spent grenade leaves empty hands. Keep each player's selection for
    // the results menu and the next fight, independently of their inventory.
    s.trial = { kind, score: 0, goal: 3, kits: prev.trial?.kits ?? {} }
    if (crowTrial(kind)) {
      s.crows = kind === 'crows' ? crowRoosts.map((_, i) => perched(i)) : yardFlock(s.now)
      s.trial.goal = s.crows.length
    } else {
      const foe = spawnEnemy(s, kind, { x: 0, z: 0 }, fight ? 800 : 1000000)
      s.trial.goal = kind === 'santa' ? santaPracticeGoal : foe.maxHp
      s.retreat = foe.maxHp - s.trial.goal
    }
    for (const old of online(prev)) {
      const p = next.join(old.id)
      this.outfit(p.id, next)
      // Starting the fight must leave an unchanged hand alone in the
      // shared document. A guest may still be selecting their weapon.
      if (prev.drill === 'ready' && p.hand && p.hand.kind === old.hand?.kind)
        p.hand.id = old.hand.id
    }
    this.current = next
  }
  outfit(id: string, shift = this.shift) {
    const s = shift.s,
      p = s.players[id]
    const k = s.trial!.kits[id] ?? practiceKits[0]
    positionForPractice(p, s.trial!.kind)
    // The first simulation step can precede the client's first input. Keep
    // the selected sight line instead of turning back to the lobby spawn.
    shift.pads.get(id)!.yaw = p.yaw
    p.hand = k === 'mittens' ? null : { kind: k, id: ++s.serial }
  }
  command(
    id: string,
    m: { round: number; reset?: boolean; foe?: string; kit?: number; start?: boolean },
  ) {
    this.foe = this.shift.s.trial!.kind
    const s = this.shift.s
    if (!s.players[id]?.connected || m?.round !== s.round) return
    if (m.reset === true) return this.reset(false)
    if (s.drill === 'live') return
    const foe = trials.find((k) => k === m.foe)
    if (foe) {
      this.foe = foe
      this.reset(false)
    } else if (m.kit !== undefined && Number.isInteger(m.kit) && practiceKits[m.kit]) {
      s.trial!.kits[id] = practiceKits[m.kit]
      if (!s.players[id].hp) this.reset(false)
      else this.outfit(id)
    } else if (m.start === true) this.reset(true)
  }
}
export function positionForPractice(p: Elf, kind: (typeof trials)[number]) {
  const ridge = kind === 'crows'
  if (ridge) {
    // Stay on the straight part of the trail. Further downhill a bend
    // can put a tree right between the archer and the birds.
    p.x = arch.x + [0, 1, -1, 2, -2][p.i % 5]
    p.z = arch.z + (p.i < 5 ? 5.1 : 3.5)
  } else {
    p.x = [0, 2, -2, 4, -4, 1, -1, 3, -3, 5][p.i]
    p.z = 8 + (p.i >= 5 ? 2 : 0)
  }
  resolve(p)
  p.yaw = p.face = bearing(p, ridge ? arch : { x: 0, z: 0 })
}
