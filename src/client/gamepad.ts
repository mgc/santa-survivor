// Physical positions in the browser's "standard" mapping, in button index order.
const buttons = [
  'A',
  'B',
  'X',
  'Y',
  'LB',
  'RB',
  'LT',
  'RT',
  'View',
  'Menu',
  'L3',
  'R3',
  '↑',
  '↓',
  '←',
  '→',
] as const
type PadButton = (typeof buttons)[number]

// Reuse the same actions as the keyboard, including the context-sensitive ones.
export const padBindings: Partial<Record<PadButton, string>> = {
  A: 'Space',
  B: 'KeyX',
  X: 'KeyE',
  Y: 'Tab',
  LB: 'ShiftLeft',
  RB: 'KeyF',
  LT: 'Guard',
  RT: 'KeyC',
  View: 'KeyM',
  Menu: 'KeyH',
  L3: 'KeyQ',
  R3: 'KeyR',
  '←': 'Digit1',
  '↑': 'Digit2',
  '→': 'Digit3',
}
export const withDown: Partial<Record<PadButton, string>> = {
  A: 'KeyJ',
  B: 'KeyI',
  X: 'KeyG',
  Y: 'KeyV',
  RB: 'KeyB',
}

// A radial dead zone preserves diagonal directions. Ease the camera response
// near the centre for small adjustments with the bow.
export function stick(axes: readonly number[], offset: 0 | 2) {
  const x = axes[offset] ?? 0,
    y = axes[offset + 1] ?? 0
  const length = Math.hypot(x, y)
  const dead = 0.17
  if (length <= dead) return { x: 0, y: 0 }
  const amount = (Math.min(1, length) - dead) / (1 - dead)
  const scale = (offset ? amount * amount : amount) / length
  return { x: x * scale, y: y * scale }
}

const waiting = 'Press a button on your controller to connect.'
const blocked = 'Controller access blocked by the browser.'
function device(index?: number) {
  if (!navigator.getGamepads)
    return window.isSecureContext
      ? 'Gamepad API unavailable in this browser.'
      : 'Use HTTPS or localhost for controller support.'
  try {
    const pads = navigator.getGamepads()
    const current = index === undefined ? null : pads[index]
    if (current?.connected && current.mapping === 'standard') return current
    let other = false
    for (const pad of pads) {
      if (!pad?.connected) continue
      if (pad.mapping === 'standard') return pad
      other = true
    }
    return other ? 'This device has no standard gamepad mapping.' : waiting
  } catch {
    // A Permissions Policy can expose getGamepads but block access to it.
    return blocked
  }
}

class Controller {
  status = waiting
  private index?: number
  private id?: string
  private previous = new Set<PadButton>()
  private sync = true
  private center = true
  private retryAt = 0

  reset() {
    this.sync = this.center = true
    this.previous.clear()
  }

  poll(time: number) {
    // Avoid throwing a permission error every frame on a restricted host.
    if (time < this.retryAt) return
    const pad = device(this.index)
    if (pad === blocked) this.retryAt = time + 1000
    const index = typeof pad === 'string' ? undefined : pad.index
    const id = typeof pad === 'string' ? undefined : pad.id
    const changed = this.index !== index || this.id !== id
    this.index = index
    this.id = id
    if (changed) this.reset()
    this.status = typeof pad === 'string' ? pad : 'Controller connected'
    if (typeof pad === 'string') return

    // Browsers may mutate a Gamepad object in place. Keep our own button
    // history, and never turn a held button into a press after a focus change.
    const held = new Set<PadButton>()
    buttons.forEach((name, i) => {
      const button = pad.buttons[i]
      // Give the triggers a lower release threshold to avoid repeated
      // strokes when a trigger rests around halfway.
      const threshold = (name === 'LT' || name === 'RT') && this.previous.has(name) ? 0.25 : 0.5
      if (button?.pressed || button?.value >= threshold) held.add(name)
    })
    const pressed = this.sync ? [] : [...held].filter((name) => !this.previous.has(name))
    const released = this.sync ? [] : [...this.previous].filter((name) => !held.has(name))
    this.sync = false
    this.previous = held
    const move = stick(pad.axes, 0),
      look = stick(pad.axes, 2)
    if (this.center) {
      if (!move.x && !move.y && !look.x && !look.y) this.center = false
      else move.x = move.y = look.x = look.y = 0
    }
    return { changed, move, look, held, pressed, released }
  }
}

export type PadFrame = NonNullable<ReturnType<Controller['poll']>>
export const controller = new Controller()
