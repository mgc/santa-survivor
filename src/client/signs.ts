import { consoleDay, duskDuration, december, robotDay } from '../game/campaign.ts'
import { keyName, layout } from './keys.ts'
import type { Elf, Action } from '../game/player.ts'
import { type World, type Order, online } from '../game/world.ts'
import { attackSpec, coalImpact, lungeReach } from '../game/combat.ts'
import { benchCrow, ridgeOrbit, timberRadius, underWorkshop } from '../game/crow-flight.ts'
import { inSquare } from '../game/yard.ts'
import { inBlast } from '../game/damage.ts'
import { dist } from '../game/geometry.ts'
import { tune } from '../game/rules.ts'
import {
  qualityBonus,
  gearNames,
  products,
  type BenchMaterial,
  type Wearable,
  type Toy,
} from '../game/items.ts'
import { designs } from '../game/designs.ts'
import { benchDesign } from '../game/recipes.ts'
import { match } from '../game/orders.ts'
import { icon } from './icons.ts'

export type Send = (press: Omit<Action, 'round' | 'seq' | 'yaw'>) => void
export const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!
export const colors = [
  '#ef3e32',
  '#499af4',
  '#5ab66a',
  '#eabe33',
  '#b781dd',
  '#22c8bd',
  '#ff71ac',
  '#b4dc39',
  '#62d7ff',
  '#58566c',
]
export const swatch = (p: Elf) => '<span class="swatch" style="--elf:' + colors[p.profile?.color ?? p.i] + '"></span>'
export const count = (n: number, one: string, more = one + 's') => n + ' ' + (n === 1 ? one : more)
export const points = (n: number) => count(n, 'point')
export function closeKey(button: HTMLElement) {
  button.setAttribute('aria-keyshortcuts', layout === 'Numpad' ? '.' : 'X')
  txt(button.querySelector('kbd')!, keyName('X'))
}
export function clock(ms: number) {
  const n = Math.ceil(Math.max(ms, 0) / 1000)
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}
export const duskTime = (s: World) => clock(duskDuration(s.days, s))
export const toySchedule =
  `At least 1 robot daily from day ${robotDay}.<br>` +
  `At least 1 console daily from day ${consoleDay}.`
export function wispHint(n: number) {
  return 'Requires ' + (n === 1 ? 'a wisp' : count(n, 'wisp')) + ' · Wisp Fen at dusk'
}
export const cocktailBonus = '+' + Math.round(tune.cocktailGain * 100) + '%'
export const popsicleBonus = '+' + Math.round(tune.popsicleGain * 100) + '%'
export const wearBonus: Record<Wearable, string> = {
  armor: `${tune.armorReduction * 100}% less damage from enemies`,
  bearCrown: `+${tune.crownCapacity} carry capacity`,
  wolfHat: `${tune.wolfHealth}× max health`,
  crowHat: 'Jump for pinecones',
  shoes: `+${tune.snowGain * 100}% on snow · Ice grip`,
  skis: `+${tune.snowGain * 100}% on snow · Glide downhill`,
}
// The pickup prompt, waypoint and toast use the same recipe and unlock.
export function huntingTip(s: World, material: BenchMaterial) {
  const result = material === 'bone' ? 'boneKnife' : material === 'wolfHead' ? 'wolfHat' : 'crowHat'
  const design = benchDesign(result)!
  if (s.owned.includes(design))
    return { ready: true, tip: 'Craft a ' + gearNames[result].toLowerCase() + ' at the Workbench.' }
  const name = designs[design].name
  return {
    ready: false,
    tip:
      s.day < s.days
        ? 'Save it in the chest. Dream of ' + name + ' tonight.'
        : 'Requires ' + name + ' in Dream Upgrades.',
  }
}
export const foodEffect = {
  popsicle: `${popsicleBonus} speed · ${tune.popsicleMs / 1000} seconds`,
  iceCream: `2× toy making and wrapping · ${tune.iceCreamMs / 1000} seconds`,
  hotdog: `Jump for mid-height pinecones · ${tune.hotdogMs / 1000} seconds`,
  bearrito: `Carry ${tune.strongCapacity} materials · ${tune.bearritoMs / 1000} seconds`,
  cocktail: `${cocktailBonus} weapon damage · ${tune.cocktailMs / 1000} seconds`,
  handJam: `Restore ${tune.handJamHeal * 100}% health to yourself or a friend you face`,
}
export const hostile = { wolf: 'Wolf', bear: 'Bear', minion: 'Minion', santa: 'Santa', crow: 'Crow' }

// Help and the map do not pause the room. Use the same warning whether
// the player is reading a recipe or running through the woods.
export function threat(s: World, p: Elf) {
  const powder = s.barrels.find((b) => b.explodeAt && inBlast(s, b, p))
  if (powder?.explodeAt)
    return (
      'Run! · Barrel in ' +
      (Math.max(0, Math.ceil((powder.explodeAt - s.now) / 100)) / 10).toFixed(1) +
      ' s'
    )
  let text = '',
    urgency = Infinity
  for (const e of s.enemies) {
    if (e.hp <= 0) continue
    const d = dist(p, e)
    const left = e.attackAt - s.now
    const danger =
      left > 0 &&
      (e.kind === 'santa' || e.kind === 'minion') &&
      (e.attack !== 'swing' || d <= attackSpec(e).reach + lungeReach) &&
      dist(p, e.attack === 'coal' ? coalImpact(s, e) : e.attackPos) < attackSpec(e).radius + 0.29
    // A distant throw can be aimed right at this elf. Ground marks warn
    // the crew even if Santa is behind the camera or a menu is open.
    if (danger && e.kind === 'santa') {
      if (e.attack === 'swing') return 'Santa · Back away!'
      if (e.attack === 'coal') return 'Flaming coal · Run out of the ring!'
      if (e.attack === 'stomp') {
        if (p.on || p.sled) return 'Stomp · Get clear!'
        if (left <= 468) return 'Stomp · Jump now! [' + keyName('Space') + ']'
        return 'Stomp · Jump in ' + (Math.ceil((left - 468) / 100) / 10).toFixed(1) + ' s'
      }
    }
    const rank = danger ? d - 10 : d
    if ((danger || d < 4.5) && rank < urgency) {
      text = hostile[e.kind] + (danger ? ' · Dodge!' : ' nearby')
      urgency = rank
    }
  }
  // A non-directional flock alarm also works with sound muted. Leave the
  // location and exact timing of the next pass to the birds' movement.
  if (
    !text &&
    s.crows.some(
      (c) =>
        c.mode !== 'perch' &&
        c.mode !== 'return' &&
        (benchCrow(c) ? inSquare(p) && !underWorkshop(p) : dist(p, ridgeOrbit) <= timberRadius),
    )
  )
    return 'Angry crows'
  return text
}

// Avoid touching DOM when a newly received snapshot is visually identical.
// Caching the source (not browser-reserialized HTML) keeps SVGs stable.
const shown = new WeakMap<Element, string>()
export function html(node: Element, content: string) {
  if (shown.get(node) === content) return
  shown.set(node, content)
  node.innerHTML = content
}
export function txt(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value
}
export function toyCount(kind: Order['kind'], n: number) {
  return count(n, products[kind].short.toLowerCase())
}
export function names(orders: Order[]) {
  const result = new Map<Order['kind'], number>()
  for (const o of orders)
    if (o.qty > o.done) result.set(o.kind, (result.get(o.kind) ?? 0) + o.qty - o.done)
  return [...result].map(([kind, n]) => toyCount(kind, n)).join(' · ')
}

export function preview(s: World, t: Toy): string {
  if (s.phase !== 'working') return 'Collection closed'
  if (!t.wrap) return 'Loose toy · Visit the wrapping table first'
  const line = match(s, t.kind)
  const due =
    s.orders.find((o) => o.done < o.qty && o.day === s.day) ?? s.orders.find((o) => o.done < o.qty)
  const matchType = !line
    ? 'Extra +1'
    : line.day === s.day
      ? 'Today'
      : 'Make up · Dec ' + december(s, line.day)
  const left = !line && due ? ' · Still need ' + toyCount(due.kind, due.qty - due.done) : ''
  const credit = line ? ' · ' + (line.done + 1) + ' / ' + line.qty : ''
  const bonus = products[t.kind].deliveryBonus
  const gift = bonus ? ' · ' + products[t.kind].short + ' +' + bonus : ''
  const quality = qualityBonus(t)
  return matchType + credit + gift + (quality ? ' · Fancy +' + quality : '') + left
}

export function readyCountdown(s: World) {
  const left = s.readyDeadline - s.now
  if (!s.readyDeadline || left > tune.dawnCountdown) return ''
  const seconds = Math.max(0, Math.ceil(left / 1000))
  return (s.phase === 'waiting' ? 'Starting in ' : 'Lobby in ') + seconds + 's'
}

export function votes(s: World) {
  const crew = online(s)
  const countdown = readyCountdown(s)
  return (
    '<span>' +
    crew.filter((q) => q.ready).length +
    ' / ' +
    crew.length +
    ' ready</span> ' +
    (countdown ? '<span class="ready-clock" role="timer">' + countdown + '</span>' : '') +
    crew
      .sort((a, b) => a.i - b.i)
      .map(
        (q) =>
          '<span class="vote ' +
          (q.ready ? 'yes' : '') +
          '" title="' +
          q.name +
          (q.ready ? ' · Ready' : ' · Waiting') +
          '">' +
          swatch(q) +
          (q.ready ? icon('tick') : '') +
          '</span>',
      )
      .join('')
  )
}
