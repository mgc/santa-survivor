import { drawTime } from './bow.ts'
import { bearing, clamp, diff, dist, forward, type Vec } from './geometry.ts'
import { mittenDelay } from './duel.ts'
import { tune } from './rules.ts'
import { iceEdge } from './ice.ts'
import { attackSpec, lungeReach } from './combat.ts'
import { weaponStats } from './damage.ts'
import { weapons } from './items.ts'
import { clear } from './movement.ts'
import { walkingDrag } from './snowpack.ts'
import { slapTarget } from './slap.ts'
import { online, type Enemy, type World } from './world.ts'
import type { Action, Elf } from './player.ts'
import type { Shift } from './shift.ts'

// Used by both the Workbench and the input-driven balance tests. The
// pilot has only the controls available to a crew in an ordinary siege.
export type FightControls = {
  game: Shift
  readonly s: World
  sequence: number
  send(id: string, key: Action['key'], args: Pick<Action, 'choice' | 'angle'>, yaw: number): void
  step(): void
}

// Draw the guards into the snow before committing to a close fight.
// Leave space to dodge, crawl or help a partner between the patches.
export function rallyOnSnow(goal: Vec) {
  return iceEdge(goal.x, goal.z) < 1 ? { x: Math.sign(goal.x) * 4, z: goal.z } : goal
}

// The hand can only reach so far past Santa. When he swipes, backing up
// out of reach can be quicker than crossing his entire ground mark.
function clearance(pos: Vec, e: Enemy) {
  const spec = attackSpec(e)
  const ring = dist(pos, e.attackPos) - spec.radius
  return e.attack === 'swing' ? Math.max(ring, dist(pos, e) - spec.reach - lungeReach) : ring
}

// Consider the snow an elf can reach before the nearest warning ends.
// A sidestep can clear two overlapping marks and still be in slap range.
export function evade(p: Elf, s: World, threat: Enemy, target: Enemy, spacing = 1.8) {
  const heading =
    threat.attack === 'swing' || dist(p, threat.attackPos) < 0.19
      ? bearing(threat, p)
      : bearing(threat.attackPos, p)
  let best = -Infinity,
    goal: Vec = p
  // Plan a reachable sidestep even when there is no packed path out.
  const pace = p.footwear ? 1 : walkingDrag(s, p)
  const reach = Math.min(4.35, Math.max(1, (threat.attackAt - s.now) * 0.0051 * pace))
  for (let i = 0; i < 12; i++) {
    const f = forward(heading + (Math.PI * i) / 6)
    const end = { x: p.x + reach * f.x, z: p.z + reach * f.z }
    if (!clear(p, end, undefined, s, undefined, 0.3)) continue
    let score =
      Math.min(0, clearance(end, threat) - 0.46) * 6 - Math.abs(dist(end, target) - spacing) * 0.5
    score -= Math.max(0, 0.8 - iceEdge(end.x, end.z)) * 6
    for (const e of s.enemies) {
      if (e !== threat && e.attackAt > s.now && e.attack !== 'stomp')
        score += Math.min(0, clearance(end, e) - 0.48) * 2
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
export function fight(t: FightControls, limit = 750, hold = 0, nextInput = () => 3) {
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
  let next = Math.ceil((hold * tune.hz) / 3) * 3
  for (let step = 0; step < limit * tune.hz && s.phase === 'siege'; step++) {
    const players = online(s)
    const hp = players.map((p) => p.hp)
    if (santa.attackAt && santa.attackAt !== lastTell) {
      tells[santa.attack ?? 'swing']++
      lastTell = santa.attackAt
    }
    if (step >= next) {
      next += nextInput()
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
        const friend = players
          .filter((q) => !q.hp && q.id !== p.id)
          .sort((a, b) => dist(p, a) - dist(p, b))[0]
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
            : 2.48
        // Circle back onto the line after a throw. Running straight across
        // the middle leaves no space to dodge the following sweep. Flank
        // him on either side of the lane when defending a turret.
        const flank = s.defenses.some((v) => v.kind === 'turret') ? 0.5 : 0.75
        const desired = Math.PI * (flank + (2 * p.i) / players.length)
        const angle = bearing(target, p)
        const formation = forward(angle + clamp(diff(desired, angle), -0.5, 0.5))
        let goal: Vec = { x: target.x + radius * formation.x, z: target.z + radius * formation.z }
        if (nearest) {
          const a = forward(bearing(target, p))
          goal.x = target.x + radius * a.x
          goal.z = target.z + radius * a.z
        } else if (santa.z < 0.5 && !s.defenses.some((v) => v.kind === 'barricade' && !v.hp)) {
          // Draw him down the open lane, closing in as the wall falls.
          goal = { x: -6.5 + (p.i % 2 ? -1.72 : 1.72), z: 5.6 + Math.floor(p.i / 2) }
        }
        goal = rallyOnSnow(goal)
        if (!p.hp) {
          goal = players.filter((q) => q.hp > 0).sort((a, b) => dist(a, p) - dist(b, p))[0] ?? p
        }
        if (rescue) {
          // Hold E from the bank when possible. Running all the way to
          // a downed ally can send the rescuer sliding past them.
          goal = friend
          if (
            !p.revive &&
            dist(p, friend) < tune.reach.elf &&
            clear(p, friend, undefined, s) &&
            !p.impactAt
          ) {
            t.send(p.id, 'e', {}, bearing(p, friend))
          }
          if (p.revive && dist(p, friend) < 1.62) goal = p
        }
        if (threat && p.hp) {
          goal = evade(p, s, threat, target, radius)
          dodges++
        }
        // Aim within half a key direction of the target. The intended
        // movement is now a cardinal or diagonal WASD input at this yaw.
        const aim = bearing(p, target)
        const d = dist(p, goal)
        const heading = bearing(p, goal),
          octant = Math.PI / 4
        const yaw =
          d > 0.26 ? diff(heading - Math.round(diff(heading, aim) / octant) * octant, 0) : aim
        const control = { x: 0, z: 0, yaw }
        if (d > 0.26) {
          control.x = (goal.x - p.x) / d
          control.z = (goal.z - p.z) / d
        }
        t.game.input(
          p.id,
          { ...control, seq: ++t.sequence, round: s.round, useHeld: !!p.revive },
          s.now,
        )
        // Keep the final part of a sweep free for a dodge, including
        // when another guard has cut off the walk out of the ring.
        if (p.hp && threat?.attack === 'swing' && left > 0 && left <= 325) {
          if (left <= 160) t.send(p.id, 'dodge', {}, yaw)
          continue
        }
        if (!p.hp || rescue || (jump && !p.y && !p.vy)) continue
        if (weapon) {
          if (
            dist(p, target) < weaponStats[weapon].range &&
            s.now - p.fireAt >= weaponStats[weapon].cooldown
          ) {
            if (weapon === 'bow') {
              if (!p.drawing) t.send(p.id, 'draw', {}, yaw)
              else if (s.now - p.drawing.at >= drawTime) t.send(p.id, 'loose', {}, aim)
              else continue
            } else t.send(p.id, 'click', {}, yaw)
            presses++
          }
        } else if (s.now - p.swingAt >= mittenDelay) {
          const aim = slapTarget({ ...p, yaw }, s)
          if (aim && 'kind' in aim) {
            t.send(p.id, 'f', {}, yaw)
            presses++
          }
        }
      }
    }
    t.step()
    revives += players.filter((p, i) => !hp[i] && p.hp).length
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
