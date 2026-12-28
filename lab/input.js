const $ = (id) => document.getElementById(id)

export function inputs(turn, zoom, change) {
  const held = new Set()
  const pad = { x: 0, y: 0 }
  const world = $('world'),
    stick = $('stick')
  // Pointer events handle the scene gestures. Cancel the browser's fling
  // on these two surfaces so a fast drag cannot swallow the next button tap.
  for (const surface of [world, stick])
    surface.addEventListener('touchstart', (event) => event.preventDefault(), {
      passive: false,
    })
  const pointers = new Map()
  const gap = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }
  world.onpointerdown = (e) => {
    world.setPointerCapture(e.pointerId)
    world.classList.add('drag')
    pointers.set(e.pointerId, e)
  }
  world.onpointermove = (e) => {
    const last = pointers.get(e.pointerId)
    if (!last) return
    const previous = pointers.size === 2 ? gap() : 0
    pointers.set(e.pointerId, e)
    if (previous) zoom(gap() / previous)
    else turn(e.clientX - last.clientX, e.clientY - last.clientY)
  }
  world.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
    if (!pointers.size) world.classList.remove('drag')
  }
  world.onwheel = (e) => {
    if (e.ctrlKey || e.metaKey) return
    e.preventDefault()
    zoom(Math.exp(-0.0012 * e.deltaY * (e.deltaMode ? 16 : 1)))
  }
  if (navigator.maxTouchPoints > 0) {
    stick.hidden = false
    $('helptext').textContent = 'Drag to look · Pinch to zoom · Use the thumbstick to walk'
  }
  function move(x = 0, y = 0) {
    const size = Math.max(1, Math.hypot(x, y))
    pad.x = x / size
    pad.y = y / size
    stick.firstElementChild.style.transform =
      'translate(' + pad.x * 68 + '%,' + pad.y * 68 + '%)'
  }
  stick.onpointerdown = (e) => {
    stick.setPointerCapture(e.pointerId)
    stick.onpointermove(e)
  }
  stick.onpointermove = (e) => {
    if (!stick.hasPointerCapture(e.pointerId)) return
    const box = stick.getBoundingClientRect()
    move((e.clientX - box.x - box.width / 2) / 30, (e.clientY - box.y - box.height / 2) / 30)
  }
  stick.onlostpointercapture = () => move()
  function clear() {
    held.clear()
    move()
    pointers.clear()
    world.classList.remove('drag')
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)
  window.onkeyup = (e) => held.delete(e.code)
  window.onkeydown = (e) => {
    if ($('about').open || e.ctrlKey || e.metaKey || e.altKey) return
    if (
      e.target instanceof HTMLSelectElement &&
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)
    )
      return
    if (e.target instanceof HTMLButtonElement && e.code === 'Space') return
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) {
      held.add(e.code)
      return
    }
    const action = {
      Digit1: 'original',
      Digit2: 'lab',
      ArrowLeft: 'prev',
      ArrowRight: 'next',
      Space: 'pause',
      Period: 'step',
      KeyR: 'reset',
      KeyH: 'hide',
      Slash: 'guide',
      KeyQ: 'toggle',
      KeyJ: 'jump',
      KeyF: 'fire',
      KeyT: 'slow',
      KeyC: 'portrait',
    }[e.code]
    if (!action) return
    e.preventDefault()
    if (!e.repeat) change(action)
  }
  return {
    clear,
    direction(yaw) {
      const f = Number(held.has('KeyW')) - Number(held.has('KeyS')) - pad.y
      const r = Number(held.has('KeyD')) - Number(held.has('KeyA')) + pad.x
      const s = Math.sin(yaw),
        c = Math.cos(yaw)
      return { x: f * s + r * c, z: r * s - f * c, yaw }
    },
  }
}
