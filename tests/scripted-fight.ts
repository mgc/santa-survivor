import { bearing, dist, forward, type Vec } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { creature } from '../src/game/combat.ts'
import { weaponStats } from '../src/game/damage.ts'
import { weapons } from '../src/game/items.ts'
import { clear } from '../src/game/movement.ts'
import { online } from '../src/game/world.ts'
import type { Trial } from './simulation.ts'

// Clocked control script for pacing, not a human estimate. Each actor sees
// the same strike telegraphs as the HUD. They prioritize revives and nearby
// minions, spread around the boss, and back away from marked ground.
export function fight(t: Trial, limit = 750, hold = 0) {
  const { s } = t
  let revives = 0,
    damageTaken = 0,
    presses = 0,
    dodges = 0
  const begin = s.now
  const shots = new Set<number>()
  const sprung = new Set<string>()
  for (let step = 0; step < limit * tune.hz && s.phase === 'siege'; step++) {
    const players = online(s)
    const hp = players.map((p) => p.hp)
    if (step % 3 === 0 && step >= hold * tune.hz) {
      const santa = s.enemies.find((e) => e.kind === 'santa')!
      for (const p of players) {
        const friend = players.find((q) => !q.hp && q.id !== p.id)
        const rescue = friend && p.hp > 0
        const threat = s.enemies.find(
          (e) =>
            e.attackAt > s.now &&
            e.attackAt - s.now < 1050 &&
            dist(p, e.attackPos) < creature[e.kind].radius + 0.4,
        )
        const nearest = s.enemies
          .filter((q) => q.kind !== 'santa' && q.hp > 0 && dist(p, q) < 4)
          .sort((a, b) => dist(p, a) - dist(p, b))[0]
        const target = nearest ?? santa
        const weapon = weapons.find((k) => k === p.hand?.kind)
        const radius = weapon
          ? Math.min(6.2, weaponStats[weapon].range - 0.2)
          : nearest
            ? 1.22
            : 1.82
        const formation = forward(Math.PI * (0.74 + (1.8 * p.i) / players.length))
        const goal: Vec = { x: target.x + radius * formation.x, z: target.z + radius * formation.z }
        if (nearest) {
          const a = forward(bearing(target, p))
          goal.x = target.x + radius * a.x
          goal.z = target.z + radius * a.z
        }
        if (rescue) {
          goal.x = friend.x
          goal.z = friend.z
          if (dist(p, friend) < tune.reach.elf && clear(p, friend, undefined, s) && !p.impactAt) {
            t.send(p.id, 'e', {}, bearing(p, friend))
            if (friend.hp > 0) revives++
          }
        } else if (threat && p.hp) {
          const a = forward(
            dist(p, threat.attackPos) < 0.1 ? bearing(threat, p) : bearing(threat.attackPos, p),
          )
          goal.x = p.x + a.x * 5
          goal.z = p.z + a.z * 5
          dodges++
        }
        const yaw = bearing(p, target)
        const d = dist(p, goal)
        const control = { x: 0, z: 0, yaw }
        if (d > 0.26) {
          control.x = (goal.x - p.x) / d
          control.z = (goal.z - p.z) / d
        }
        t.game.input(p.id, { ...control, seq: ++t.sequence, round: s.round }, s.now)
        if (!p.hp || rescue) continue
        if (weapon) {
          if (
            dist(p, target) < weaponStats[weapon].range &&
            s.now - p.fireAt >= weaponStats[weapon].cooldown
          ) {
            t.send(p.id, 'click', {}, yaw)
            presses++
          }
        } else if (dist(p, target) < (nearest ? 2.1 : 2.7) && s.now - p.swingAt >= tune.cooldown) {
          t.send(p.id, 'f', {}, yaw)
          presses++
        }
      }
    }
    t.step()
    for (const flash of s.flashes) if (flash.kind === 'turret') shots.add(flash.id)
    for (const v of s.defenses) if (v.kind === 'trap' && v.fireAt) sprung.add(v.id + '/' + v.fireAt)
    damageTaken += players.reduce((n, p, i) => n + Math.max(0, hp[i] - p.hp), 0)
  }
  const santa = s.enemies.find((e) => e.kind === 'santa')!
  return {
    outcome: s.phase,
    seconds: Number(((s.now - begin) / 1000).toFixed(2)),
    initial: santa.maxHp,
    remaining: santa.hp,
    retreat: s.retreat,
    presses,
    dodges,
    revives,
    turretShots: shots.size,
    trapsSprung: sprung.size,
    damageTaken: Math.round(damageTaken),
  }
}
