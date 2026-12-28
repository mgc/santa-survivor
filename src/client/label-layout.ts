import { clamp } from '../game/geometry.ts'
import { el } from './signs.ts'

type Bounds = { x: number; y: number; w: number; h: number }
type Size = { w: number; h: number }

// Keep the projected X so a name still points at its owner. Stack labels in
// clear vertical lanes. Fixed panels and the action prompt claim space first.
// ResizeObserver avoids forcing layout for each actor every rendered frame.
export function labelLayout() {
  // The Low indicator can sit beside or below Invite. Cache its actual
  // position when the room controls or the viewport change size.
  let indicator: Bounds | undefined
  const low = el('#low-graphics')
  const buttons = new ResizeObserver(() => {
    indicator = undefined
    if (low.hidden) return
    const { left, top, width: w, height: h } = low.getBoundingClientRect()
    if (w) indicator = { x: left + w / 2, y: top + h / 2, w, h }
  })
  buttons.observe(low)
  buttons.observe(el('#room'))
  buttons.observe(document.body)
  const sizes = new WeakMap<Element, Size>()
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const box = entry.borderBoxSize[0]
      if (!box?.inlineSize) continue
      sizes.set(entry.target, { w: box.inlineSize, h: box.blockSize })
    }
  })
  function watch(node: HTMLElement, w = 0, h = 0) {
    const size = sizes.get(node)
    if (size) return size
    observer.observe(node)
    const first = { w, h }
    sizes.set(node, first)
    return first
  }
  const fixed = ['#order', '#clock', '#belt', '#context', '#announcements'].map((id) => el(id))
  const boss = el('#boss')
  const prompt = el('#prompt'),
    meter = el('#mill'),
    marker = el('#guide')
  watch(prompt, 260, 46)
  watch(meter, 180, 86)
  watch(marker, 170, 54)
  for (const item of fixed) watch(item)
  const occupied: Bounds[] = []
  function reset() {
    const cx = innerWidth / 2,
      cy = innerHeight / 2,
      margin = innerWidth * 0.016
    occupied.length = 0
    occupied.push({ x: cx, y: cy, w: 16, h: 16 })
    if (indicator) occupied.push(indicator)
    for (const panel of fixed) {
      if (
        panel.hidden ||
        (panel.id === 'announcements' && !panel.querySelector(':scope > :not([hidden])'))
      )
        continue
      const { w, h } = watch(panel)
      const right = panel.id === 'clock' || panel.id === 'context'
      const bottom = panel.id === 'belt' || panel.id === 'context'
      const x =
        panel.id === 'announcements' && boss.hidden
          ? cx
          : right
            ? innerWidth - margin - w / 2
            : margin + w / 2
      const height = panel.id === 'clock' ? h * 1.53 : h
      const y = bottom ? innerHeight - margin - height / 2 : margin + height / 2
      occupied.push({ x, y, w, h: height })
    }
  }
  function put(node: HTMLElement, px: number, py: number, tag = false, offset = 0) {
    const { w, h } = watch(node, 100, 22)
    const x = clamp(px + offset + (Math.sign(offset) * w) / 2, w / 2 + 4, innerWidth - w / 2 - 4)
    const min = h / 2 + 4,
      max = innerHeight - min
    const target = clamp(py, min, max)
    let y = target
    // The nearest clear slot borders one of the occupied intervals. As the
    // camera moves, sweep in both directions and use the smaller displacement.
    let above = y,
      below = y
    for (let i = 0; i < occupied.length; i++) {
      const lastA = above,
        lastB = below
      for (const b of occupied) {
        if (Math.abs(x - b.x) >= (w + b.w) * 0.5 + 4) continue
        const gap = (h + b.h) * 0.5 + 4
        if (Math.abs(above - b.y) < gap) above = b.y - gap
        if (Math.abs(below - b.y) < gap) below = b.y + gap
      }
      if (lastA === above && lastB === below) break
    }
    if (above >= min && (below > max || target - above <= below - target)) y = above
    else if (below <= max) y = below
    // A distant label across a crowded screen identifies the wrong actor.
    if (tag && (Math.abs(y - target) > innerHeight * 0.17 || (above < min && below > max))) {
      node.hidden = true
      return
    }
    node.hidden = false
    occupied.push({ x, y, w, h })
    const transform =
      'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0) translate(-50%,-50%)'
    if (node.style.transform !== transform) node.style.transform = transform
  }
  function reserve(bounds: Bounds) {
    occupied.push(bounds)
  }
  return { put, reset, reserve }
}
