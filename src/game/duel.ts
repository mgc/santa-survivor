// Shared by the room, local pose prediction and the HUD. Times use the room clock.
import { dist } from './geometry.ts'
import type { Elf } from './player.ts'
import type { World } from './world.ts'

export const swings = {
  axe: { contact: 213, recover: 860, lock: 505, damage: 16, counter: 23, stop: 62 },
  pickaxe: { contact: 229, recover: 900, lock: 540, damage: 14, counter: 20, stop: 66 },
  sword: { contact: 146, recover: 520, lock: 276, damage: 18, counter: 26, stop: 43 },
  cane: { contact: 120, recover: 420, lock: 230, damage: 8, counter: 11, stop: 36 },
}
export type Melee = keyof typeof swings
export type Swing = {
  kind: Melee
  item: number
  at: number
  combo: number
  hit: number
  aim: number
}
export const dodgeTime = 235,
  dodgeDelay = 1680,
  guardDelay = 975,
  guardTime = 600
export const parryTime = (kind: Melee) => (kind === 'sword' ? 230 : 175)
export const mittenDamage = 11
export const mittenDelay = 540
export const bufferTime = 155
export function melee(k: unknown): k is Melee {
  return k === 'axe' || k === 'pickaxe' || k === 'sword' || k === 'cane'
}
export function wolfNear(s: World, p: Elf) {
  return s.enemies.some((e) => e.kind === 'wolf' && e.hp && dist(p, e) < 9)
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
export function windup(p: Elf, kind: Melee, at: number, aim: number): Swing {
  const last = p.melee
  const combo =
    kind === 'sword' && last?.kind === kind && last.item === p.hand?.id && at - last.at < 900
      ? (last.combo % 3) + 1
      : 1
  return { kind, at, item: p.hand!.id, hit: 0, aim, combo }
}
