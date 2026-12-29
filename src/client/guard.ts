import { attackSpec, lungeReach } from '../game/combat.ts'
import { crowRadius } from '../game/crows.ts'
import { combatNear, dodging, guardDelay, guarding, guardTime, locked, melee } from '../game/duel.ts'
import { dist } from '../game/geometry.ts'
import { clear } from '../game/movement.ts'
import { trapped, type Elf } from '../game/player.ts'
import { tune } from '../game/rules.ts'
import type { World } from '../game/world.ts'
import { icon } from './icons.ts'
import { layout } from './keys.ts'
import { el, html } from './signs.ts'

// Wait until a block now would cover the impact. Check the same ground
// footprint and cover as a hit, even when the attacker aimed at a friend.
export function blockThreat(s: World, p: Elf) {
  if (
    !p.hp ||
    !melee(p.hand?.kind) ||
    p.slip ||
    p.sled ||
    p.on ||
    p.y ||
    p.vy ||
    p.impactAt ||
    trapped(p, s.now) ||
    (p.knock && s.now < p.knock.at + tune.knockTime) ||
    dodging(p, s.now) ||
    locked(p, s.now) ||
    (p.guardAt && s.now - p.guardAt < guardDelay) ||
    !combatNear(s, p)
  )
    return
  const imminent = (at: number) => at > s.now && at - s.now < guardTime
  for (const e of s.enemies) {
    if (!e.hp || !imminent(e.attackAt) || e.attack === 'coal' || e.attack === 'stomp') continue
    const spec = attackSpec(e)
    if (
      dist(p, e.attackPos) <= spec.radius &&
      dist(p, e) <= spec.reach + lungeReach &&
      clear(e, p, undefined, s)
    )
      return 'ground'
  }
  if (
    s.crows.some(
      (c) =>
        c.mode === 'dive' &&
        c.mark &&
        c.hitAt &&
        imminent(c.hitAt) &&
        c.targetId === p.id &&
        dist(p, c.mark) <= crowRadius,
    )
  )
    return 'crow'
}

const preference = 'santa-survivor:block-tip'

export function guardView() {
  const node = el('#guard')
  let seen = false
  let tip: ReturnType<typeof blockThreat>
  let round: number | undefined
  let until = 0
  try {
    seen = localStorage.getItem(preference) === 'seen'
  } catch {
    // The in-memory flag also works when storage is disabled.
  }
  return (s: World, p: Elf, now: number) => {
    const active = p.hp && guarding(p, now)
    if (active || !p.hp || !melee(p.hand?.kind) || now >= until || round !== s.round)
      tip = undefined
    if (!seen && !document.hidden && document.hasFocus() && (!s.drill || s.drill === 'live')) {
      tip = blockThreat(s, p)
      if (tip) {
        round = s.round
        until = now + 4000
        seen = true
        try {
          localStorage.setItem(preference, 'seen')
        } catch {
          // Show it only once this visit.
        }
      }
    }
    // Practice has its own impact captions. The shield and timer work in both modes.
    const hit =
      !s.drill &&
      s.flashes.findLast(
        (f) =>
          f.victimId === p.id && (f.kind === 'block' || f.kind === 'parry') && now - f.at < 680,
      )
    if (!active && !hit && !tip) {
      node.hidden = true
      return
    }
    const key = layout === 'Controller' ? 'LT' : 'Right-click'
    const text = hit
      ? hit.kind === 'parry'
        ? 'Parried!'
        : 'Blocked'
      : active
        ? 'Blocking'
        : (tip === 'ground' ? 'Face the attacker · ' : '') + '<kbd>' + key + '</kbd> to block'
    html(node, icon('shield') + text)
    node.className = hit ? hit.kind : active ? 'active' : 'tip'
    node.style.setProperty('--left', active ? String(1 - (now - p.guardAt) / guardTime) : '0')
    return node
  }
}
