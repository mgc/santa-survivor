import type { PadFrame } from './gamepad.ts'

function directionOf({ held, move }: PadFrame) {
  const button = (['↑', '↓', '←', '→', 'LB', 'RB'] as const).find((b) => held.has(b))
  if (button) return button
  if (Math.max(Math.abs(move.x), Math.abs(move.y)) < 0.45) return ''
  if (Math.abs(move.x) > Math.abs(move.y)) return move.x > 0 ? '→' : '←'
  return move.y > 0 ? '↓' : '↑'
}

// Buttons occur in grids, long scrolling lists and on the upgrade snowflake.
// Prefer a neighbour in the same row/column. The bumpers also give every
// enabled button a predictable place in a linear traversal.
function neighbour(buttons: HTMLButtonElement[], from: HTMLButtonElement, dx: number, dy: number) {
  // The two campaign buttons straddle the middle difficulty. Keep a
  // vertical press in the next row instead of skipping to the elf editor.
  if (dy < 0 && from.dataset.difficulty) {
    const selected = buttons.find((b) => b.dataset.days && b.ariaPressed === 'true')
    if (selected) return selected
  }
  if (dy > 0 && from.dataset.days) {
    const selected = buttons.find((b) => b.dataset.difficulty && b.ariaPressed === 'true')
    if (selected) return selected
  }
  const origin = from.getBoundingClientRect()
  let best = from,
    distance = Infinity
  for (const button of buttons) {
    const box = button.getBoundingClientRect()
    const x = (box.left + box.right - origin.left - origin.right) / 2
    const y = (box.top + box.bottom - origin.top - origin.bottom) / 2
    const forward = x * dx + y * dy
    if (forward < 1) continue
    const side = Math.abs(x * dy - y * dx)
    const score = forward + side * 2 + (side * side) / forward
    if (score < distance) {
      distance = score
      best = button
    }
  }
  return best
}

export class PadMenu {
  private root?: HTMLElement
  private focus?: HTMLButtonElement
  private direction = ''
  private repeat = 0

  active(root: HTMLElement) {
    return this.root === root && !!this.focus
  }

  clear() {
    this.focus?.removeAttribute('data-pad-focus')
    this.focus = this.root = undefined
    this.direction = ''
  }

  update(root: HTMLElement, pad: PadFrame, now: number) {
    if (root !== this.root) {
      this.clear()
      this.root = root
    }
    const direction = directionOf(pad)
    const start = direction !== this.direction
    this.direction = direction
    const step = direction && (start || now >= this.repeat)
    const select = pad.pressed.includes('A')
    if (!step && !select && this.focus?.isConnected && !this.focus.disabled && !this.focus.hidden)
      return
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(
      (b) => !b.closest('[inert]') && b.getClientRects().length,
    )
    if (!buttons.length) return
    // Live recipes, stock and costs can redraw the focused button. Recover
    // the same action, even when its text (e.g. the batch size) has changed.
    const old = this.focus
    let next = old && buttons.includes(old) ? old : undefined
    if (old && !next) {
      const action = Object.entries(old.dataset).find(([name]) => name !== 'padFocus')
      if (action) next = buttons.find((b) => b.dataset[action[0]] === action[1])
    }
    const lost = old && !next
    next ??=
      buttons.find((b) =>
        b.matches(
          '#ready, #elf-save, #solo-continue, #again, .duel-menu .gold, [data-node].selected, [data-craft], [data-queue], [data-take], [data-store], [data-wrap], [data-guide], [data-clear]',
        ),
      ) ??
      buttons.find((b) => b.hasAttribute('data-close')) ??
      buttons[0]
    if (step) {
      this.repeat = now + (start ? 360 : 125)
      if (direction === 'LB' || direction === 'RB') {
        const i = buttons.indexOf(next) + (direction === 'LB' ? -1 : 1)
        next = buttons[(i + buttons.length) % buttons.length]
      } else {
        const dx = direction === '←' ? -1 : direction === '→' ? 1 : 0
        const dy = direction === '↑' ? -1 : direction === '↓' ? 1 : 0
        next = neighbour(buttons, next, dx, dy)
      }
    }
    if (old !== next || step) {
      old?.removeAttribute('data-pad-focus')
      this.focus = next
      next.dataset.padFocus = ''
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    // A disappearing recipe or item must not spend the press on its neighbour.
    if (select && !lost) next.click()
  }
}
