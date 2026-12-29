import { tune } from '../game/rules.ts'
import { indoors } from '../game/interior.ts'
import type { Elf } from '../game/player.ts'
import type { World } from '../game/world.ts'
import { padBindings, withDown } from './gamepad.ts'

export function freeLookTarget(p: Elf) {
  if (!p.hp || p.slip || p.horse || indoors(p)) return
  if (p.sled && p.hand?.kind !== 'bow') return p.sled
  if (p.hand?.kind === 'sled' || p.hand?.kind === 'trap') return p.hand.id
}

// Give A/D a finer angle with W or S on a sled. Normalize before
// sending so the worker's per-axis clamp never changes the trim angle.
export function movement(yaw: number, f: number, r: number, sled: boolean, coast = false) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  if (sled && f && r) {
    const throttle = Math.min(1, Math.hypot(f, r))
    r *= tune.sledTrim
    const length = Math.hypot(f, r)
    f = (f * throttle) / length
    r = (r * throttle) / length
  }
  const input = { x: f * s + r * c, z: r * s - f * c, yaw }
  return sled && coast ? { ...input, coast: true } : input
}

// Use physical keys. With Num Lock off the same keys report names such
// as End, Clear or Delete, but their KeyboardEvent.code stays the same.
const keypad = new Map<string, string>([
  ['Numpad5', 'KeyW'],
  ['Numpad1', 'KeyA'],
  ['Numpad2', 'KeyS'],
  ['Numpad3', 'KeyD'],
  ['Numpad4', 'ShiftLeft'],
  ['Numpad6', 'KeyE'],
  ['Numpad0', 'Space'],
  ['NumpadDecimal', 'KeyX'],
  ['NumpadEnter', 'Tab'],
  ['Numpad7', 'Digit1'],
  ['Numpad8', 'Digit2'],
  ['Numpad9', 'Digit3'],
  ['NumpadAdd', 'KeyF'],
  ['NumpadSubtract', 'KeyQ'],
  ['NumpadDivide', 'KeyG'],
  ['NumpadMultiply', 'KeyV'],
  ['ArrowRight', 'KeyR'],
])
// Keep the usual menu and mouse alternatives, with shortcuts for the
// right thumb on the arrow cluster next to the keypad.
const shortcuts = new Map([
  ['ArrowUp', 'KeyM'],
  ['ArrowDown', 'KeyJ'],
  ['ArrowLeft', 'KeyC'],
])
const replaced = new Set([...keypad.values(), 'ShiftRight'])
const preference = 'santa-survivor:controls'
export const layouts = ['WASD', 'Numpad', 'Controller'] as const
type Layout = (typeof layouts)[number]
export let layout: Layout = 'WASD'
try {
  const saved = localStorage.getItem(preference)
  layout =
    layouts.find((name) => name === saved) ??
    (localStorage.getItem('santa-survivor:left-handed-numpad') === 'true' ? 'Numpad' : 'WASD')
} catch {
  // Storage may be disabled. The selector still works for this page.
}

export function setLayout(next: Layout) {
  layout = next
  try {
    localStorage.setItem(preference, next)
  } catch {
    // Keep the in-memory preference.
  }
}

export function inputCode(physical: string, drill?: World['drill']) {
  if (layout !== 'Numpad') return physical
  // Practice uses arrows to browse enemies, digits for kits and R to retry.
  if (drill) {
    if (physical === 'NumpadEnter') return 'Enter'
    if (drill !== 'live' && /^Numpad[1-9]$/.test(physical)) return 'Digit' + physical.slice(-1)
    if (physical === 'KeyR' || physical.startsWith('Digit')) return physical
    if (drill !== 'live' && physical.startsWith('Arrow')) return physical
  }
  const code = physical === 'NumpadComma' ? 'NumpadDecimal' : physical
  return keypad.get(code) ?? shortcuts.get(code) ?? (replaced.has(code) ? '' : code)
}

const symbols: Record<string, string> = {
  NumpadAdd: '+',
  NumpadSubtract: '−',
  NumpadMultiply: '*',
  NumpadDivide: '/',
  NumpadEnter: 'Enter',
  NumpadDecimal: '.',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
}
const labels = new Map<string, string>()
const actionName = (action: string) =>
  action === 'ShiftLeft' ? 'Shift' : action.replace(/^(Key|Digit)/, '')
for (const [physical, action] of [...keypad, ...shortcuts]) {
  const name = actionName(action)
  const symbol = symbols[physical] ?? physical.slice(-1)
  labels.set(name, physical.startsWith('Numpad') ? 'Num ' + symbol : symbol)
}
labels.set('WASD', 'Num 5/1/2/3')
labels.set('A/D', 'Num 1/3')
labels.set('1–3', 'Num 7–9')

const buttons = new Map([
  ['WASD', 'Left stick'],
  ['A/D', 'D-pad ←/→'],
  ['W', 'LS ↑'],
  ['A', 'LS ←'],
  ['S', 'LS ↓'],
  ['D', 'LS →'],
  ['1–3', '← ↑ →'],
])
for (const [button, code] of Object.entries(padBindings)) buttons.set(actionName(code), button)
for (const [button, code] of Object.entries(withDown))
  buttons.set(actionName(code), '↓ + ' + button)
buttons.set('RMB', buttons.get('Guard')!)
buttons.set('Click', buttons.get('C')!)

export function keyName(name: string) {
  if (layout === 'Controller') return buttons.get(name) ?? name
  if (layout === 'Numpad') return labels.get(name) ?? name
  return name
}
export const beltNumber = (slot: number) =>
  layout === 'Controller' ? keyName(String(slot + 1)) : slot + (layout === 'Numpad' ? 7 : 1)

// Only for plain-text instructions. Counts, item names and markup are
// independent of the selected layout.
export function keyHint(text: string) {
  if (layout === 'Controller')
    return text.replace(
      /\b(Click or press C|Click|a click|WASD|A\/D|Shift|Space|Tab|RMB|[CEXFQRGVJMI])\b/g,
      (name) => (name.includes('click') || name.startsWith('Click') ? keyName('C') : keyName(name)),
    )
  return layout === 'Numpad'
    ? text.replace(/\b(WASD|A\/D|Shift|Space|Tab|[CEXFQRGVJM])\b/g, keyName)
    : text
}
