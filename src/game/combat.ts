import { bearing, dist, forward, type Vec } from './geometry.ts'
import { bodyRadius, clearShot, hurt, strike, flash } from './damage.ts'
import { barrierGap, clear, free, resolve } from './movement.ts'
import { Pursuit } from './navigation.ts'
import { tune } from './rules.ts'
import { east, west } from './yard.ts'
import { online, type World, type Enemy, type EnemyKind } from './world.ts'

export const creature = {
  wolf: { hp: 46, speed: 3.54, reach: 1.55, windup: 780, recover: 1550, radius: 1.6, damage: 15 },
  bear: { hp: 112, speed: 2.26, reach: 2.3, windup: 1310, recover: 2030, radius: 2.58, damage: 29 },
  minion: { hp: 36, speed: 2.48, reach: 1.6, windup: 900, recover: 2150, radius: 1.55, damage: 10 },
  santa: {
    hp: 6500,
    speed: 1.76,
    reach: 3.22,
    windup: 1340,
    recover: 1650,
    radius: 2.93,
    damage: 32,
  },
} as const

export function spawnEnemy(s: World, kind: EnemyKind, pos: Vec, delay = 1700) {
  const radius = bodyRadius(kind)
  const spot = { x: pos.x, z: pos.z }
  for (let i = 0; i < 48; i++) {
    if (free(spot, radius, s) && s.enemies.every((q) => dist(q, spot) > 1.5)) break
    const f = forward(i * 2.39996),
      r = 1 + i * 0.12
    spot.x = pos.x + f.x * r
    spot.z = pos.z + f.z * r
  }
  const maxHp =
    kind === 'santa'
      ? Math.round(creature.santa.hp * Math.max(1.5, online(s).length) ** 0.89)
      : creature[kind].hp
  const e: Enemy = {
    ...spot,
    id: ++s.serial,
    kind,
    maxHp,
    hp: maxHp,
    yaw: Math.PI,
    hitAt: 0,
    attackAt: 0,
    readyAt: s.now + delay,
    stunUntil: 0,
    attackPos: { ...spot },
  }
  s.enemies.push(e)
  return e
}

export function wildlife(s: World, roll: () => number) {
  spawnEnemy(s, 'wolf', roll() < 0.5 ? { x: 43, z: -46 } : { x: 63, z: -36 }, 3800)
  spawnEnemy(s, roll() < 0.4 ? 'bear' : 'wolf', roll() < 0.5 ? { x: 3, z: -72 } : { x: 23, z: -75 })
  if (s.day >= 2) spawnEnemy(s, 'bear', { x: -53, z: -39 })
  if (s.day >= 3 || online(s).length >= 4) spawnEnemy(s, 'wolf', { x: -46, z: -16 })
  if (online(s).length >= 5) spawnEnemy(s, 'wolf', { x: 27, z: -60 })
}
export function arrive(s: World) {
  s.enemies = []
  const boss = spawnEnemy(s, 'santa', { x: -6.5, z: -18.6 }, 2600)
  s.retreat = Math.ceil(boss.maxHp * 0.16)
  spawnEnemy(s, 'minion', east, 1550)
  spawnEnemy(s, 'minion', west, 1950)
}

function defend(s: World) {
  for (const v of s.defenses) {
    if (v.hp <= 0 || v.kind === 'barricade') continue
    const trap = v.kind === 'trap'
    if (v.fireAt && s.now - v.fireAt < (trap ? tune.trapReset : tune.turretDelay)) continue
    const q = s.enemies
      .filter(
        (e) =>
          e.hp > 0 &&
          dist(v, e) < (trap ? 0.84 + bodyRadius(e.kind) : 15) &&
          (trap || Math.cos(v.yaw - bearing(v, e)) > 0.5) &&
          (trap ? clear(v, e, undefined, s) : clearShot(v, e, s)),
      )
      .sort((a, b) => dist(a, v) - dist(b, v))[0]
    if (!q) continue
    v.fireAt = s.now
    strike(s, q, trap ? 40 : 12, v, 0, true)
    if (trap) {
      q.stunUntil = s.now + (q.kind === 'santa' ? 1150 : 2350)
      q.attackAt = 0
    } else flash(s, 'turret', q, v)
  }
}

function hit(s: World, e: Enemy) {
  const cfg = creature[e.kind]
  for (const p of online(s)) {
    if (
      dist(p, e.attackPos) > cfg.radius ||
      dist(p, e) > cfg.reach + 0.84 ||
      !clear(e, p, undefined, s)
    )
      continue
    hurt(s, p, cfg.damage)
  }
  for (const b of s.defenses) {
    if (
      !b.hp ||
      b.kind === 'trap' ||
      dist(b, e.attackPos) > cfg.radius ||
      !clear(e, b, undefined, s, b.id)
    )
      continue
    b.hitAt = s.now
    b.hp = Math.max(0, b.hp - cfg.damage * (e.kind === 'santa' ? 2 : 1))
  }
  flash(s, 'hit', e.attackPos, e)
  e.attackAt = 0
  e.readyAt = s.now + cfg.recover
}

export class Battle {
  pursuit = new Pursuit()
  waveAt = 0

  update(s: World) {
    const elves = online(s).filter((q) => q.hp > 0)
    if (!elves.length) return
    for (const p of elves) {
      if (p.hp < 100 && s.now - Math.max(p.hitAt, p.healAt) > 12_000)
        p.hp = Math.min(100, p.hp + 2 / tune.hz)
    }
    defend(s)
    const siege = s.phase === 'siege'
    if (siege && s.now >= this.waveAt) {
      const count = s.enemies.filter((e) => e.kind === 'minion').length
      if (count < Math.ceil(elves.length * 1.35) + 1) {
        const at = Math.floor((s.now - s.started) / 1000) % 3 === 0 ? west : east
        spawnEnemy(s, 'minion', at)
      }
      this.waveAt = s.now + Math.round(25_000 / Math.max(1, elves.length) ** 0.64)
    }
    for (const e of s.enemies) {
      if (!e.hp || s.now < e.stunUntil || s.now < e.readyAt) continue
      const cfg = creature[e.kind]
      if (e.attackAt) {
        if (s.now >= e.attackAt) hit(s, e)
        continue
      }
      const target = elves.filter((q) => q.hp > 0).sort((a, b) => dist(a, e) - dist(b, e))[0]
      if (!target) break
      const d = dist(e, target)
      if (!siege && d > 25) continue
      const obstruction = s.defenses.find(
        (b) =>
          b.kind === 'barricade' &&
          b.hp > 0 &&
          barrierGap(e, b) < cfg.reach - 0.6 &&
          clear(e, b, undefined, s, b.id),
      )
      const defense =
        obstruction ??
        s.defenses.find(
          (b) =>
            b.kind === 'turret' &&
            b.hp > 0 &&
            dist(e, b) < cfg.reach &&
            clear(e, b, undefined, s, b.id),
        )
      const goal = defense ?? target
      e.yaw = bearing(e, goal)
      if (defense || (d <= cfg.reach && clear(e, target, undefined, s))) {
        e.attackAt = s.now + cfg.windup
        e.attackPos = { x: goal.x, z: goal.z }
        continue
      }
      const r = bodyRadius(e.kind)
      const next = this.pursuit.next(e, goal, r, s.now)
      e.yaw = bearing(e, next)
      const dir = forward(e.yaw)
      e.x += (dir.x * cfg.speed) / tune.hz
      e.z += (dir.z * cfg.speed) / tune.hz
      for (const q of s.enemies) {
        const gap = dist(e, q)
        if (!gap || gap >= bodyRadius(q.kind) + r) continue
        e.x += ((e.x - q.x) / gap) * 0.021
        e.z += ((e.z - q.z) / gap) * 0.021
      }
      resolve(e, r, s)
    }
    s.enemies = s.enemies.filter((e) => e.hp > 0)
    // Keep broken barricades as scenery. They are no longer solid.
    s.defenses = s.defenses.filter((b) => b.hp > 0 || b.kind === 'barricade')
  }
}
