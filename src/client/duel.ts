import {
  mittenDamage,
  mittenDelay,
  dodgeDelay,
  guardDelay,
  guarding,
  dodging,
  locked,
  melee,
  recovery,
  windup,
  wolfNear,
  type Swing,
} from '../game/duel.ts'
import { readyAt } from '../game/damage.ts'
import type { Elf } from '../game/player.ts'
import type { World } from '../game/world.ts'
import { el, html, txt } from './signs.ts'
import './duel.css'

// The local blade can start lifting straight away. Hold just before
// contact until the room confirms the swing. Only the room awards hits.
export class Anticipation {
  private pose?: Swing
  private previous = 0
  begin(s: World, p: Elf, now: number, yaw: number) {
    const k = p.hand?.kind
    if (
      this.pose ||
      !p.hp ||
      p.impactAt ||
      !melee(k) ||
      !wolfNear(s, p) ||
      (s.drill && s.drill !== 'live') ||
      now < readyAt(p, k) ||
      guarding(p, now) ||
      dodging(p, now) ||
      locked(p, now)
    )
      return
    this.previous = p.fireAt
    this.pose = windup(p, k, now, yaw)
  }
  show(p: Elf, now: number) {
    const m = this.pose
    if (!m) return p
    const age = now - m.at
    if (!p.hp || m.item !== p.hand?.id || age > 320 || (p.fireAt !== this.previous && !p.melee)) {
      this.pose = undefined
      return p
    }
    if (p.fireAt !== this.previous) {
      // Blend away the local head start before contact, with no replay.
      const lead = Math.max(0, Math.min(70, p.fireAt - m.at))
      const elapsed = now - p.fireAt
      const offset = lead * Math.max(0, 1 - elapsed / 110)
      if (!offset || !p.melee) {
        this.pose = undefined
        return p
      }
      return { ...p, melee: { ...p.melee, at: p.fireAt - offset } }
    }
    return { ...p, aim: m.aim, melee: { ...m, at: now - Math.min(82, age) } }
  }
}

const kits = ['Axe', 'Sword', 'Candy cane', 'Mittens']
export function practice(send: (msg: object) => void) {
  const pane = document.createElement('section')
  pane.id = 'practice'
  pane.hidden = true
  pane.innerHTML = `
    <div class="duel-vitals"><b></b><meter min="0" max="100"></meter><small></small></div>
    <div class="duel-vitals foe"><b></b><meter min="0" max="92"></meter><small></small></div>
    <div class="duel-cue" role="status"></div>
    <div class="duel-menu plaque">
      <small>WOLF TRIAL &nbsp; ◆ &nbsp; WORKSHOP YARD</small>
      <strong></strong>
      <p></p>
      <nav>${kits.map((k, i) => '<button><kbd>' + (i + 1) + '</kbd> ' + k + '</button>').join('')}</nav>
      <button class="gold"><kbd>Enter</kbd> <span></span></button>
    </div>
    <div class="duel-actions"></div>`
  el('main').append(pane)
  const buttons = Array.from(pane.querySelectorAll('nav button'))
  buttons.forEach((b, i) => b.addEventListener('click', () => send({ kit: i })))
  pane.querySelector('.gold')!.addEventListener('click', () => send({ start: true }))
  const bars = pane.querySelectorAll('meter')
  const menu = el<HTMLElement>('#practice .duel-menu')
  const cue = el('#practice .duel-cue')
  const actions = el('#practice .duel-actions')
  let index = 0,
    lastRound = -1,
    endAt = 0
  return (s: World, p: Elf, now: number) => {
    if (!s.drill) return
    const active = s.drill === 'live',
      foe = s.enemies[0]
    document.body.classList.add('practicing')
    pane.hidden = false
    if (lastRound !== s.round) {
      endAt = 0
      lastRound = s.round
    }
    if (!active && s.drill !== 'ready' && !endAt) endAt = now
    menu.hidden = active || (!!endAt && now - endAt < 620)
    if (p.hp || s.drill === 'ready')
      index =
        p.hand?.kind === 'axe' ? 0 : p.hand?.kind === 'sword' ? 1 : p.hand?.kind === 'cane' ? 2 : 3
    const hp = foe?.hp ?? 0
    txt(el('#practice b'), p.name + '  ·  ' + kits[index] + '   ' + Math.ceil(p.hp))
    txt(el('#practice .foe b'), 'Wolf   ' + hp)
    bars[0].value = p.hp
    bars[1].value = hp
    const opening = foe && (foe.opening ?? 0) > now
    const winding = foe && foe.attackAt > now
    txt(
      el('#practice .foe small'),
      !active
        ? ''
        : opening
          ? 'Exposed'
          : winding
            ? 'Bite'
            : foe?.readyAt > now
              ? 'Recovering'
              : 'Hunting',
    )
    txt(
      el('#practice .duel-vitals small'),
      !active
        ? ''
        : !p.hp
          ? 'Down'
          : guarding(p, now)
            ? 'Guard'
            : dodging(p, now)
              ? 'Dodge'
              : p.swingAt && now - p.swingAt < mittenDelay
                ? 'Slap'
                : p.melee && now - p.fireAt < recovery(p.melee)
                  ? 'Swing'
                  : 'Ready',
    )
    const event = s.flashes.findLast((f) => f.victimId === p.id && now - f.at < 365)
    const words = {
      parry: 'Parry!',
      block: 'Blocked',
      counter: 'Counter!',
      glance: '−' + mittenDamage,
      wolfBite: 'Bitten',
      cut: 'Hit',
      chop: 'Hit',
    }
    const label =
      event && Object.hasOwn(words, event.kind) ? words[event.kind as keyof typeof words] : ''
    cue.classList.toggle('hurt', label === 'Bitten')
    txt(cue, active ? label : '')
    if (!active) {
      txt(
        el('#practice strong'),
        s.drill === 'won'
          ? 'Wolf defeated'
          : s.drill === 'lost'
            ? 'The wolf got you'
            : 'One wolf in the yard',
      )
      txt(
        el('#practice p'),
        [
          'Watch the eyes. Tap right-click just before the bite, then chop.',
          'Chain three cuts for a heavy finish. Leave room to defend.',
          'Knock the wolf back. It resists repeated shoves.',
          'Land two slaps together with a friend to interrupt a bite.',
        ][index],
      )
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
      txt(el('#practice .gold span'), s.drill === 'ready' ? 'Start fight' : 'Fight again')
    }
    const cooldown = (at: number, delay: number) =>
      at && at + delay > now ? ' ' + ((at + delay - now) / 1000).toFixed(1) + 's' : ''
    html(
      actions,
      '<kbd>WASD</kbd> Move &nbsp; ' +
        (index === 3
          ? '<kbd>F</kbd> Slap' + cooldown(p.swingAt, mittenDelay)
          : '<kbd>Click</kbd> / <kbd>C</kbd> Strike &nbsp; <kbd>RMB</kbd> Guard' +
            cooldown(p.guardAt, guardDelay)) +
        ' &nbsp; <kbd>Shift</kbd> Dodge' +
        cooldown(p.dodgeAt, dodgeDelay) +
        (active ? ' &nbsp; <kbd>R</kbd> Reset' : ''),
    )
  }
}
