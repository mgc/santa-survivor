import { tune } from '../game/rules.ts'
import type { World } from '../game/world.ts'

// Give A/D a finer angle with W or S on a sled. Normalize before
// sending so the worker's per-axis clamp never changes the trim angle.
export function movement(yaw: number, f: number, r: number, sled: boolean, coast = false) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  if (sled && f && r) {
    r *= tune.sledTrim
    const length = Math.hypot(f, r)
    f /= length
    r /= length
  }
  const input = { x: f * s + r * c, z: r * s - f * c, yaw }
  return sled && coast ? { ...input, coast: true } : input
}

// Use physical keys. With Num Lock off the same keys report names such
// as End, Clear or Delete, but their KeyboardEvent.code stays the same.
const pad = new Map<string, string>([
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
const replaced = new Set([...pad.values(), 'ShiftRight'])
const preference = 'santa-survivor:left-handed-numpad'
export let numpad = false
try {
  numpad = localStorage.getItem(preference) === 'true'
} catch {
  // Storage may be disabled. The switch still works for this page.
}

export function setNumpad(enabled: boolean) {
  numpad = enabled
  try {
    localStorage.setItem(preference, String(enabled))
  } catch {
    // Keep the in-memory preference.
  }
}

export function inputCode(physical: string, drill?: World['drill']) {
  if (!numpad) return physical
  // Practice uses arrows to browse enemies, digits for kits and R to retry.
  if (drill) {
    if (physical === 'NumpadEnter') return 'Enter'
    if (drill !== 'live' && /^Numpad[1-9]$/.test(physical)) return 'Digit' + physical.slice(-1)
    if (physical === 'KeyR' || physical.startsWith('Digit')) return physical
    if (drill !== 'live' && physical.startsWith('Arrow')) return physical
  }
  const code = physical === 'NumpadComma' ? 'NumpadDecimal' : physical
  return pad.get(code) ?? shortcuts.get(code) ?? (replaced.has(code) ? '' : code)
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
for (const [physical, action] of [...pad, ...shortcuts]) {
  const name = action === 'ShiftLeft' ? 'Shift' : action.replace(/^(Key|Digit)/, '')
  const symbol = symbols[physical] ?? physical.slice(-1)
  labels.set(name, physical.startsWith('Numpad') ? 'Num ' + symbol : symbol)
}
labels.set('WASD', 'Num 5/1/2/3')
labels.set('1–3', 'Num 7–9')

export const keyName = (name: string) => (numpad ? (labels.get(name) ?? name) : name)
export const beltNumber = (slot: number) => slot + (numpad ? 7 : 1)

// Only for plain-text instructions. Counts, item names and markup are
// independent of the selected layout.
export function keyHint(text: string) {
  return numpad ? text.replace(/\b(WASD|Shift|Space|Tab|[EXFQRGVJM])\b/g, keyName) : text
}
