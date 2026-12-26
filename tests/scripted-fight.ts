import { bearing, dist, forward, type Vec } from '../src/game/geometry.ts'
import { tune } from '../src/game/rules.ts'
import { attackSpec } from '../src/game/combat.ts'
import { weaponStats } from '../src/game/damage.ts'
import { weapons } from '../src/game/items.ts'
import { clear } from '../src/game/movement.ts'
import { slapTarget } from '../src/game/slap.ts'
import { online, type Enemy, type World } from '../src/game/world.ts'
import type { Trial } from './simulation.ts'

// Consider the snow an elf can reach before the nearest warning ends.
// A sidestep can clear two overlapping marks and still be in slap range.
export function evade(p: Vec, s: World, threat: Enemy, target: Enemy, spacing = 1.8) {
  const heading =
    dist(p, threat.attackPos) < 0.19 ? bearing(threat, p) : bearing(threat.attackPos, p)
  let best = -Infinity,
    goal = p
  const reach = Math.min(4.35, Math.max(1, (threat.attackAt - s.now) * 0.0051))
  for (let i = 0; i < 12; i++) {
    const f = forward(heading + (Math.PI * i) / 6)
    const end = { x: p.x + reach * f.x, z: p.z + reach * f.z }
    if (!clear(p, end, undefined, s, undefined, 0.3)) continue
    let score =
      Math.min(0, dist(end, threat.attackPos) - attackSpec(threat).radius - 0.46) * 6 -
      Math.abs(dist(end, target) - spacing) * 0.5
    for (const e of s.enemies) {
      if (e !== threat && e.attackAt > s.now && e.attack !== 'stomp')
        score += Math.min(0, dist(end, e.attackPos) - attackSpec(e).radius - 0.48) * 2
    }
    if (score > best) {
      best = score
      goal = end
    }
  }
  return goal
}

// Clocked control script for pacing, not a human estimate. Each actor sees
// the same strike telegraphs as the HUD. They prioritize revives and nearby
// minions, spread around Santa, jump his stomp and leave the other marks.
export function fight(t: Trial, limit = 750, hold = 0) {
  const { s } = t
  let revives = 0,
    damageTaken = 0,
    presses = 0,
    jumps = 0,
    lastTell = 0,
    dodges = 0
  const begin = s.now
  const tells = { swing: 0, stomp: 0, coal: 0 }
  const santa = s.enemies.find((e) => e.kind === 'santa')!
  const shots = new Set<number>()
  const sprung = new Set<string>()
  for (let step = 0; step < limit * tune.hz && s.phase === 'siege'; step++) {
    const players = online(s)
    const hp = players.map((p) => p.hp)
    if (santa.attackAt && santa.attackAt !== lastTell) {
      tells[santa.attack ?? 'swing']++
      lastTell = santa.attackAt
    }
    if (step % 3 === 0 && step >= hold * tune.hz) {
      for (const p of players) {
        // Leave room for an in-progress slap to land, then press Space
        // about a third of a second before the boot hits the snow.
        const left = santa.attackAt - s.now
        const jump =
          santa.attack === 'stomp' &&
          left > 0 &&
          left < 580 &&
          dist(p, santa.attackPos) < attackSpec(santa).radius + 0.4
        if (jump && p.hp && left < 400 && !p.y && !p.vy && !p.impactAt) {
          t.send(p.id, 'jump', {}, p.yaw)
          if (p.vy > 0) jumps++
        }
        const friend = players.find((q) => !q.hp && q.id !== p.id)
        const rescue = friend && p.hp > 0
        const threat = s.enemies
          .filter(
            (e) =>
              e.attack !== 'stomp' &&
              e.attackAt > s.now &&
              e.attackAt - s.now < 1050 &&
              dist(p, e.attackPos) < attackSpec(e).radius + 0.4,
          )
          .sort((a, b) => a.attackAt - b.attackAt)[0]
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
        let goal: Vec = { x: target.x + radius * formation.x, z: target.z + radius * formation.z }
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
          goal = evade(p, s, threat, target)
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
        if (!p.hp || rescue || (jump && !p.y && !p.vy)) continue
        if (weapon) {
          if (
            dist(p, target) < weaponStats[weapon].range &&
            s.now - p.fireAt >= weaponStats[weapon].cooldown
          ) {
            t.send(p.id, 'click', {}, yaw)
            presses++
          }
        } else if (s.now - p.swingAt >= tune.cooldown) {
          const aim = slapTarget({ ...p, yaw }, s)
          if (aim && 'kind' in aim) {
            t.send(p.id, 'f', {}, yaw)
            presses++
          }
        }
      }
    }
    t.step()
    for (const flash of s.flashes) if (flash.kind === 'turret') shots.add(flash.id)
    for (const v of s.defenses) if (v.kind === 'trap' && v.fireAt) sprung.add(v.id + '/' + v.fireAt)
    damageTaken += players.reduce((n, p, i) => n + Math.max(0, hp[i] - p.hp), 0)
  }
  return {
    outcome: s.phase,
    seconds: Number(((s.now - begin) / 1000).toFixed(2)),
    initial: santa.maxHp,
    remaining: santa.hp,
    retreat: s.retreat,
    tells,
    jumps,
    presses,
    dodges,
    revives,
    turretShots: shots.size,
    trapsSprung: sprung.size,
    damageTaken: Math.round(damageTaken),
  }
}
