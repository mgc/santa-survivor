import { bearing, dist, forward, type Vec } from './geometry.ts'
import { release } from './hauling.ts'
import { releaseHand } from './inventory.ts'
import { clear, resolve } from './movement.ts'
import { elevation } from './terrain.ts'
import type { Weapon } from './items.ts'
import type { Elf } from './player.ts'
import { online, type Enemy, type Flash, type World } from './world.ts'

export const weaponStats: Record<
  Weapon,
  { range: number; damage: number; cooldown: number; arc: number }
> = {
  cane: { range: 2.3, damage: 16, cooldown: 560, arc: 0.8 },
  sword: { range: 2.65, damage: 26, cooldown: 810, arc: 1.12 },
  bow: { range: 26, damage: 24, cooldown: 890, arc: 0.065 },
  shotgun: { range: 8.6, damage: 54, cooldown: 1640, arc: 0.46 },
  grenade: { range: 9, damage: 170, cooldown: 1000, arc: 0.4 },
}
export const bodyRadius = (kind: Enemy['kind']) =>
  kind === 'santa' ? 0.94 : kind === 'bear' ? 0.68 : 0.41

// Foot-level obstacle traces alone miss the crest of a hill or the arched
// bridge. Trace the shallow arc between the two actors at hand height.
function arcFraction(a: Vec & { y?: number }, b: Vec & { y?: number }) {
  const steps = Math.ceil(dist(a, b) * 3)
  const start = elevation(a.x, a.z) + (a.y ?? 0) + 1.04
  const end = elevation(b.x, b.z) + (b.y ?? 0) + 1.04
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const height = start + (end - start) * t + Math.sin(Math.PI * t) * 0.21
    if (height <= elevation(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return t
  }
  return 1
}
export function clearShot(a: Vec, b: Vec, s: World) {
  return clear(a, b, undefined, s) && arcFraction(a, b) === 1
}

export function flash(s: World, kind: Flash['kind'], at: Vec, from: Vec = at) {
  s.flashes.push({
    id: ++s.serial,
    at: s.now,
    kind,
    x: at.x,
    z: at.z,
    from: { x: from.x, z: from.z },
  })
}

export function hurt(s: World, p: Elf, damage: number) {
  if (!p.hp || !p.connected || (p.healAt && s.now - p.healAt < 2_000)) return
  p.hp = Math.max(0, p.hp - damage)
  p.hitAt = s.now
  if (!p.hp) {
    p.impactAt = 0
    releaseHand(s, p)
    release(s, p)
  }
}

export function strike(s: World, e: Enemy, damage: number, from: Vec, push = 0, automatic = false) {
  if (!e.hp) return
  // Defenses buy rescue time and clear minions. Santa must be driven over
  // the retreat mark by the elves rather than an unattended timer.
  const floor = e.kind === 'santa' ? s.retreat + Number(automatic) : 0
  e.hp = Math.max(Math.min(floor, e.hp), e.hp - damage)
  e.hitAt = s.now
  flash(s, 'hit', e, from)
  if (push > 0 && e.kind !== 'santa') {
    const aim = forward(bearing(from, e)),
      k = push / (e.kind === 'bear' ? 18 : 9)
    for (let i = 0; i < 9; i++) {
      e.x += aim.x * k
      e.z += aim.z * k
      resolve(e, bodyRadius(e.kind), s)
    }
    if (e.kind !== 'bear' || push >= 1.5) {
      e.stunUntil = s.now + 270
      e.attackAt = 0
      e.readyAt = s.now + 600
    }
  }
}
export const blastRadius = 4.45
export function inBlast(s: World, at: Vec, q: Vec) {
  return dist(q, at) < blastRadius && clear(at, q, undefined, s)
}
export function blast(s: World, at: Vec, damage = 120) {
  flash(s, 'blast', at)
  for (const p of online(s)) if (inBlast(s, at, p)) hurt(s, p, Math.ceil(damage * 0.36))
  for (const e of s.enemies) if (inBlast(s, at, e)) strike(s, e, damage, at, 2)
  for (const v of s.defenses)
    if (v.hp && dist(v, at) < blastRadius && clear(at, v, undefined, s, v.id)) {
      v.hp = Math.max(0, v.hp - 60)
      v.hitAt = s.now
    }
  for (const b of [...s.barrels]) {
    if (!s.barrels.includes(b) || !inBlast(s, at, b)) continue
    s.barrels.splice(s.barrels.indexOf(b), 1)
    blast(s, b, 120)
  }
}

// Arc and target checks are read-only. The HUD uses these same functions
// to warn the shooter. An actual attack always resolves again in the room.
export function flightEnd(s: World, p: Elf, k: Weapon) {
  const cfg = weaponStats[k]
  const f = forward(p.yaw)
  const end = { x: p.x, z: p.z }
  // Resolve static cover in short segments. Grenades burst against cover.
  for (let i = 0; i < Math.ceil(cfg.range * 3); i++) {
    const d = Math.min((i + 1) / 3, cfg.range)
    const next = { x: p.x + f.x * d, z: p.z + f.z * d }
    if (!clear(end, next, undefined, s)) break
    Object.assign(end, next)
  }
  if (k !== 'grenade') {
    const t = arcFraction(p, end)
    end.x = p.x + (end.x - p.x) * t
    end.z = p.z + (end.z - p.z) * t
  }
  return end
}

export function shotTargets(s: World, p: Elf, k: Weapon) {
  if (k === 'grenade') return []
  const cfg = weaponStats[k]
  const ranged = k === 'bow' || k === 'shotgun'
  const targets = [...s.enemies, ...online(s).filter((q) => q.id !== p.id), ...s.barrels]
    .filter((q) => {
      const r = 'kind' in q ? bodyRadius(q.kind) : 0.4
      const d = dist(p, q)
      return (
        (!('hp' in q) || q.hp > 0) &&
        d <= cfg.range + r &&
        Math.cos(bearing(p, q) - p.yaw) >= Math.cos(cfg.arc + Math.atan2(r, d)) &&
        (ranged ? clearShot(p, q, s) : clear(p, q, undefined, s))
      )
    })
    .sort((a, b) => dist(a, p) - dist(b, p))
  return k === 'bow' || k === 'cane' ? targets.slice(0, 1) : targets
}

export function fire(s: World, p: Elf, k: Weapon) {
  const cfg = weaponStats[k]
  if (p.fireAt && s.now - p.fireAt < cfg.cooldown) return
  p.fireAt = s.now
  p.face = p.aim = p.yaw
  if (k === 'grenade') {
    p.hand = null
    blast(s, flightEnd(s, p, k), cfg.damage)
    return
  }
  const targets = shotTargets(s, p, k)
  for (const q of targets) {
    if ('kind' in q) strike(s, q, cfg.damage, p, k === 'cane' ? 2 : k === 'shotgun' ? 1.4 : 0)
    else if ('hp' in q) hurt(s, q, Math.ceil(cfg.damage * 0.45))
    else if (s.barrels.includes(q)) {
      s.barrels.splice(s.barrels.indexOf(q), 1)
      blast(s, q)
    }
  }
  if (k === 'bow' || k === 'shotgun') {
    flash(s, k, targets[0] ?? flightEnd(s, p, k), p)
  }
}
