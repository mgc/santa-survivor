import { drawTime } from '../game/bow.ts'
import { keyName, layout } from './keys.ts'
import {
  mittenDamage,
  mittenDelay,
  dodgeDelay,
  guardDelay,
  guarding,
  dodging,
  locked,
  melee,
  quickBlade,
  recovery,
  crowTrial,
  practiceKits,
  trials,
  type PracticeKit,
  type Swing,
} from '../game/duel.ts'
import { beginSwing, readyAt, santaPracticeGoal, weaponStats } from '../game/damage.ts'
import { gearNames } from '../game/items.ts'
import { trapped, type Elf } from '../game/player.ts'
import { attackSpec } from '../game/combat.ts'
import { dist } from '../game/geometry.ts'
import { timber, inSquare } from '../game/yard.ts'
import { underWorkshop } from '../game/crow-flight.ts'
import type { World } from '../game/world.ts'
import { el, html, txt } from './signs.ts'
import { icon } from './icons.ts'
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
      trapped(p, now) ||
      p.slip ||
      p.impactAt ||
      !melee(k) ||
      (s.drill && s.drill !== 'live') ||
      now < readyAt(p, k) ||
      guarding(p, now) ||
      dodging(p, now) ||
      locked(p, now)
    )
      return
    this.previous = p.fireAt
    this.pose = beginSwing(s, { ...p, yaw }, k, now)
  }
  show(p: Elf, now: number) {
    const m = this.pose
    if (!m) return p
    const age = now - m.at
    if (
      !p.hp ||
      p.slip ||
      trapped(p, now) ||
      m.item !== p.hand?.id ||
      age > 320 ||
      (p.fireAt !== this.previous && !p.melee)
    ) {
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

function kitName(kit: PracticeKit) {
  return kit === 'mittens' ? 'Mittens' : kit === 'cane' ? 'Candy Cane' : gearNames[kit]
}
const names = {
  wolf: 'Wolf',
  bear: 'Bear',
  minion: 'Minion',
  santa: 'Santa',
  crows: 'Crows',
  yardCrows: 'Yard raid',
}
const titles = {
  wolf: 'One wolf in the yard',
  bear: 'The crowned bear',
  minion: 'The tin guard',
  santa: 'Stand up to Santa',
  crows: 'Crows at Timber Run',
  yardCrows: 'Crows in the yard',
}
const goals = {
  wolf: 'Wolf defeated',
  bear: 'Bear defeated',
  minion: 'Guard defeated',
  santa: 'Santa driven back',
  crows: 'Ridge cleared',
  yardCrows: 'Yard cleared',
}
const wolfHints = {
  axe: 'Watch the eyes. Tap right-click just before the bite, then chop.',
  pickaxe: 'The pick takes a long time to recover. Parry the bite, then strike.',
  sword: 'Chain three cuts for a heavy finish. Leave room to defend.',
  cane: 'Knock the wolf back. It resists repeated shoves.',
  mittens: 'Land two slaps together with a friend to interrupt a bite.',
}
function hint(kind: (typeof trials)[number], kit: PracticeKit) {
  if (kind === 'yardCrows')
    return 'Shoot crows or avoid three dives. Take cover under the workshop roof.'
  if (kind === 'crows' && kit === 'bow')
    return 'Hold to draw. Aim near a crow. A green ring leads its flight. Release to shoot, or dodge three dives.'
  if (kind === 'crows' && kit === 'shotgun')
    return 'Shoot crows or avoid their dives to score three points. Aim toward a bird and fire.'
  if (kind === 'crows')
    return melee(kit)
      ? 'Avoid three dives. When the wings fold, dodge, jump or raise your weapon.'
      : 'Avoid three dives. Watch for the wings to fold, then dodge or jump.'
  if (kind === 'santa' && kit === 'bow')
    return 'Land 20 fully drawn arrows to drive Santa back. Stay clear of the coal and move between shots.'
  if (kind === 'santa' && kit === 'shotgun')
    return 'Land 20 blasts to drive Santa back. Dodge his sweep and jump the stomp while reloading.'
  if (kit === 'bow')
    return layout === 'Controller'
      ? 'Hold RT to draw. Release when the ring turns gold for a hard hit. LT cancels.'
      : 'Hold left mouse or C to draw. Release when the ring turns gold for a hard hit. Right-click cancels.'
  if (kit === 'shotgun')
    return 'Get within 8.6 m. The spread hits everyone in front of you. Dodge while you reload.'
  if (kit === 'grenade')
    return 'Lead moving targets. Keep friends clear of the dashed circle. One throw per fight.'
  switch (kind) {
    case 'wolf':
      const tip = wolfHints[quickBlade(kit) ? 'cane' : kit]
      return layout === 'Controller' ? tip.replace('right-click', 'LT') : tip
    case 'bear':
      return kit === 'mittens'
        ? 'Thick fur absorbs most of a slap. Mittens deal just ' +
            mittenDamage('bear') +
            ' damage. Dodge as the paws drop.'
        : 'Watch the front paws. Dodge as they drop, then strike. At half health the bear bites faster.'
    case 'minion':
      return kit === 'mittens'
        ? 'Bait a swing, then dodge. Pair slaps with a friend to interrupt it.'
        : 'Watch the raised arm. Parry the downswing or dodge to the side, then counter.'
    case 'santa':
      return (
        'Deal ' +
        santaPracticeGoal +
        ' damage. Dodge the sweep, jump the stomp and run clear of flaming coal.'
      )
  }
}
export function practice(send: (msg: object) => void) {
  const pane = document.createElement('section')
  pane.id = 'practice'
  pane.hidden = true
  pane.innerHTML = `
    <div class="duel-vitals"><b></b><meter min="0" max="100"></meter><small></small></div>
    <div class="duel-vitals foe"><b></b><meter min="0" max="92"></meter><small></small><div class="duel-tell"></div></div>
    <div class="duel-cue" role="status"></div>
    <div class="duel-menu plaque">
      <small>COMBAT PRACTICE &nbsp; ◆ &nbsp; <span></span></small>
      <div class="duel-foes" role="group" aria-label="Choose encounter">${trials.map((k) => '<button data-foe="' + k + '">' + names[k] + '</button>').join('')}</div>
      <strong></strong>
      <p></p>
      <nav aria-label="Choose a weapon">${practiceKits.map((k, i) => '<button data-kit="' + k + '">' + icon(k) + kitName(k) + '<kbd>' + (i + 1) + '</kbd></button>').join('')}</nav>
      <button class="gold"><kbd>Enter</kbd> <span></span></button>
    </div>
    <div class="duel-actions"></div>`
  el('main').append(pane)
  const opponents = pane.querySelectorAll<HTMLButtonElement>('[data-foe]')
  opponents.forEach((b) => b.addEventListener('click', () => send({ foe: b.dataset.foe })))
  const tell = el('#practice .duel-tell')
  const buttons = Array.from(pane.querySelectorAll<HTMLButtonElement>('nav button'))
  buttons.forEach((b, i) => b.addEventListener('click', () => send({ kit: i })))
  pane.querySelector('.gold')!.addEventListener('click', () => send({ start: true }))
  const bars = pane.querySelectorAll('meter')
  const menu = el<HTMLElement>('#practice .duel-menu')
  const cue = el('#practice .duel-cue')
  const actions = el('#practice .duel-actions')
  let lastRound = -1,
    endAt = 0
  return (s: World, p: Elf, now: number) => {
    if (!s.drill || !s.trial) return
    const { kind, score, goal } = s.trial
    const active = s.drill === 'live',
      foe = s.enemies[0]
    document.body.classList.add('practicing')
    pane.hidden = false
    if (lastRound !== s.round) {
      endAt = 0
      lastRound = s.round
      opponents.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.foe === kind)))
      txt(el('#practice .duel-menu small span'), kind === 'crows' ? 'TIMBER RUN' : 'WORKSHOP YARD')
    }
    if (!active && s.drill !== 'ready' && !endAt) {
      const blast = s.flashes.some((f) => f.kind === 'blast' && now - f.at < 160)
      endAt = now + (blast ? 1150 : 620)
    }
    menu.hidden = active || now < endAt
    const selected = s.trial.kits[p.id] ?? practiceKits[0]
    const kit =
      active && p.hp ? (practiceKits.find((k) => k === p.hand?.kind) ?? 'mittens') : selected
    const ranged = kit === 'bow' || kit === 'shotgun'
    const reloading = active && ranged && readyAt(p, kit) > now
    const hp = foe?.hp ?? 0
    txt(el('#practice b'), p.name + '  ·  ' + kitName(kit) + '   ' + Math.ceil(p.hp))
    const progress = kind === 'santa' || crowTrial(kind)
    txt(el('#practice .foe b'), names[kind] + '   ' + (progress ? score + ' / ' + goal : hp))
    bars[0].value = p.hp
    bars[1].max = goal
    bars[1].value = progress ? score : hp
    bars[1].classList.toggle('progress', progress)
    const dive = s.crows.find((c) => c.mode === 'dive' && c.hitAt && c.hitAt > now)
    const impact = dive?.hitAt ?? foe?.attackAt ?? 0
    const left = impact - now
    const winding = active && left > 0
    let state = ''
    if (active) {
      if (crowTrial(kind)) {
        if (kind === 'yardCrows' && !inSquare(p)) state = 'Return to yard'
        else if (kind === 'yardCrows' && underWorkshop(p)) state = 'Under cover'
        else if (kind === 'crows' && (p.z > timber.z + 9 || dist(p, timber) > 13.7))
          state = 'Return to ridge'
        else if (!dive) state = 'Circling'
        else if (!dive.mark) state = 'Diving'
        else state = dive.targetId === p.id ? 'Dodge!' : 'Swoop'
      } else if (winding) {
        if (foe.attack === 'coal') state = 'Run!'
        else if (foe.attack === 'stomp') state = left <= 465 ? 'Jump!' : 'Stomp'
        else if (foe.attack === 'swing') state = 'Sweep'
        else if (kind === 'minion') state = 'Swing'
        else state = foe.quick ? 'Quick bite' : 'Bite'
      } else if (foe && (foe.opening ?? 0) > now) state = 'Exposed'
      else if (foe?.stunUntil > now) state = 'Staggered'
      else if (foe?.readyAt > now) state = 'Recovering'
      else state = 'Closing'
    }
    txt(el('#practice .foe small'), state)
    const duration = dive ? impact - dive.start : foe ? attackSpec(foe).windup : 1
    tell.style.transform = 'scaleX(' + (winding ? Math.max(0, 1 - left / duration) : 0) + ')'
    tell.classList.toggle('committed', !!dive?.mark || left < 215)
    let stance = ''
    if (active) {
      if (!p.hp) stance = 'Down'
      else if (p.slip) stance = p.slip.riseAt ? 'Getting up' : keyName('WASD') + ' to get up'
      else if (guarding(p, now)) stance = 'Guard'
      else if (dodging(p, now)) stance = 'Dodge'
      else if (p.swingAt && now - p.swingAt < mittenDelay) stance = 'Slap'
      else if (p.melee && now - p.fireAt < recovery(p.melee)) stance = 'Swing'
      else if (p.drawing) stance = now - p.drawing.at >= drawTime ? 'Full draw' : 'Drawing'
      else if (reloading) stance = kit === 'bow' ? 'Nocking' : 'Reloading'
      else stance = 'Ready'
    }
    txt(el('#practice .duel-vitals small'), stance)
    const event = s.flashes.findLast(
      (f) =>
        f.kind !== 'arrowHit' &&
        (f.victimId === p.id || f.kind === 'teamSlap') &&
        now - f.at < 365,
    )
    const words = {
      parry: 'Parry!',
      block: 'Blocked',
      counter: 'Counter!',
      glance: foe ? '−' + mittenDamage(foe.kind) : '',
      teamSlap: 'Team hit!',
      wolfBite: 'Bitten',
      bearBite: 'Bitten',
      guardHit: 'Struck',
      sweep: 'Swept',
      crowMiss: 'Clear!',
      crowHit: 'Pecked',
      crowDown: 'Crow down!',
      cut: 'Hit',
      chop: 'Hit',
    }
    const label =
      event && Object.hasOwn(words, event.kind) ? words[event.kind as keyof typeof words] : ''
    cue.classList.toggle('hurt', ['Bitten', 'Struck', 'Swept', 'Pecked'].includes(label))
    txt(cue, active ? label : '')
    if (!active) {
      txt(
        el('#practice strong'),
        s.drill === 'won' ? goals[kind] : s.drill === 'lost' ? 'Down in the snow' : titles[kind],
      )
      txt(el('#practice p'), hint(kind, kit))
      buttons.forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.kit === kit))
        b.querySelector('kbd')!.hidden = layout === 'Controller'
      })
      txt(el('#practice .gold kbd'), layout === 'Controller' ? 'A' : 'Enter')
      txt(el('#practice .gold span'), s.drill === 'ready' ? 'Start fight' : 'Fight again')
    }
    const cooldown = (at: number, delay: number) =>
      at && at + delay > now ? ' ' + ((at + delay - now) / 1000).toFixed(1) + 's' : ''
    let attack = ''
    if (!crowTrial(kind) || ranged) {
      if (kit === 'mittens')
        attack = `<kbd>${keyName('F')}</kbd> Slap` + cooldown(p.swingAt, mittenDelay)
      else {
        const action =
          kit === 'bow'
            ? p.drawing
              ? 'Release to shoot'
              : 'Hold to draw'
            : ranged
              ? 'Shoot'
              : kit === 'grenade'
                ? 'Throw'
                : 'Strike'
        attack =
          (layout === 'Controller' ? '' : '<kbd>Click</kbd> / ') +
          `<kbd>${keyName('C')}</kbd> ` +
          action
        if (reloading) attack += cooldown(p.fireAt, weaponStats[kit].cooldown)
      }
    }
    html(
      actions,
      [
        `<kbd>${keyName('WASD')}</kbd> Move`,
        attack,
        kit === 'bow'
          ? `<kbd>${keyName('RMB')}</kbd> Cancel`
          : melee(kit)
            ? `<kbd>${keyName('RMB')}</kbd> Guard` + cooldown(p.guardAt, guardDelay)
            : '',
        `<kbd>${keyName('Shift')}</kbd> Dodge` + cooldown(p.dodgeAt, dodgeDelay),
        progress ? `<kbd>${keyName('Space')}</kbd> Jump` : '',
        layout === 'Controller'
          ? active
            ? '<kbd>View</kbd> Reset'
            : '<kbd>D-pad</kbd> Move · <kbd>A</kbd> Select'
          : active
            ? '<kbd>R</kbd> Reset'
            : '<kbd>←</kbd> <kbd>→</kbd> Encounter',
        `<kbd>${keyName('H')}</kbd> Controls`,
      ]
        .filter(Boolean)
        .join(' &nbsp; '),
    )
  }
}
