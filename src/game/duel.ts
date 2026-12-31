// Shared by the room, local pose prediction and the HUD. Times use the room clock.
import { timber } from './terrain.ts'
import { bearing, dist, type Vec } from './geometry.ts'
import type { Elf } from './player.ts'
import type { EnemyKind, World } from './world.ts'

export const trials = ['wolf', 'bear', 'minion', 'crows', 'yardCrows', 'santa'] as const
export type TrialKind = (typeof trials)[number]
export const crowTrial = (kind?: TrialKind) => kind === 'crows' || kind === 'yardCrows'
export const practiceDuration = (kind?: TrialKind) => (crowTrial(kind) ? 141000 : 49000)
// Menu order is also the number-key layout and the room's kit index.
export const practiceKits = [
  'axe',
  'sword',
  'cane',
  'mittens',
  'bow',
  'shotgun',
  'grenade',
  'pickaxe',
  'boneKnife',
] as const
export type PracticeKit = (typeof practiceKits)[number]
export function quickBlade(k: unknown): k is 'cane' | 'boneKnife' {
  return k === 'cane' || k === 'boneKnife'
}
const quickSwing = { contact: 120, recover: 420, lock: 230, damage: 8, counter: 11, stop: 36 }
export const swings = {
  axe: { contact: 213, recover: 860, lock: 505, damage: 16, counter: 23, stop: 62 },
  pickaxe: { contact: 229, recover: 900, lock: 540, damage: 14, counter: 20, stop: 66 },
  sword: { contact: 146, recover: 520, lock: 276, damage: 18, counter: 26, stop: 43 },
  cane: quickSwing,
  boneKnife: quickSwing,
}
export type Melee = keyof typeof swings
export type Swing = {
  kind: Melee
  carcass?: number
  item: number
  at: number
  combo: number
  hit: number
  aim: number
}
export const dodgeTime = 235,
  dodgeDelay = 1680,
  guardDelay = 975,
  guardTime = 900
export const parryTime = (kind: Melee) => (kind === 'sword' ? 230 : 175)
export const mittenDamage = (kind: EnemyKind) => (kind === 'bear' ? 2 : kind === 'santa' ? 4 : 11)
export const mittenDelay = 540
export const bufferTime = 155
export function melee(k: unknown): k is Melee {
  return k === 'axe' || k === 'pickaxe' || k === 'sword' || quickBlade(k)
}
export function combatNear(s: World, p: Elf) {
  return (
    s.enemies.some(
      (e) => e.hp && (dist(p, e) < 9 || (e.attack === 'coal' && dist(p, e.attackPos) < 6)),
    ) ||
    (s.crows.length > 0 &&
      s.crows.some(
        (c) => c.mode !== 'perch' && c.mode !== 'return' && dist(p, c.orbit ?? timber) < 15,
      ))
  )
}
export function recovery(m: Swing) {
  return swings[m.kind].recover + (m.combo === 3 ? 220 : 0)
}
export function locked(p: Elf, now: number) {
  return p.melee && now - p.melee.at < swings[p.melee.kind].lock
}
export function guarding(p: Elf, now: number) {
  return p.guardAt && now >= p.guardAt && now - p.guardAt < guardTime && p.guardItem === p.hand?.id
}
export function dodging(p: Elf, now: number) {
  return p.dodgeAt && now - p.dodgeAt < dodgeTime
}
// Check the instant of contact, independent of the next simulation tick.
// A dive comes from above. A ground attack requires facing its source.
export function defense(p: Elf, at: number, source?: Vec) {
  if (p.dodgeAt && p.dodgeAt <= at && at - p.dodgeAt <= 185) return 'dodge'
  if (!guarding(p, at) || !melee(p.hand?.kind)) return
  if (source && Math.cos(bearing(p, source) - p.aim) <= 0.32) return
  return at - p.guardAt <= parryTime(p.hand.kind) ? 'parry' : 'block'
}
export function windup(p: Elf, kind: Melee, at: number, aim: number): Swing {
  const last = p.melee
  const combo =
    kind === 'sword' && last?.kind === kind && last.item === p.hand?.id && at - last.at < 900
      ? (last.combo % 3) + 1
      : 1
  return { kind, at, item: p.hand!.id, hit: 0, aim, combo }
}
