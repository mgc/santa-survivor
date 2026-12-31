import { exportClip } from './export.js'
import { stock, studio } from './studio.js'
import { duration, expressions } from './acting.js'
import { names } from '../src/game/player.ts'

const $ = (id) => document.getElementById(id)
const canvas = $('stage3d')
const state = {
  seat: 0,
  reference: 'Original',
  time: 0,
  expression: 'Sequence',
  action: 'Idle',
  view: 'Portrait',
  angle: 0.158,
  tilt: 0,
  zoom: 1,
  solo: false,
}
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches
let lab,
  dirty = true
function pause(value) {
  playing = !value
  const label = playing ? 'Pause' : 'Play'
  $('play').setAttribute('aria-label', label)
  $('play')
    .querySelector('path')
    .setAttribute('d', playing ? 'M3 2h3v12H3zm7 0h3v12h-3z' : 'M3 1v14L15 8Z')
}
function update(changes) {
  Object.assign(state, changes)
  dirty = true
  $('stage').classList.toggle('solo', state.solo)
  $('reference').value = state.reference
  $('solo').setAttribute('aria-pressed', state.solo)
  for (const group of ['view', 'action', 'expression', 'seats']) {
    for (const [i, button] of [...$(group).children].entries()) {
      button.setAttribute(
        'aria-pressed',
        group === 'seats' ? state.seat === i : state[group] === button.textContent,
      )
    }
  }
}
function cameraReset() {
  update({ angle: state.view === 'Chase' ? 0 : 0.158, tilt: 0, zoom: 1 })
}
function buttons(id, options) {
  for (const [i, name] of options.entries()) {
    const b = document.createElement('button')
    b.textContent = name
    if (id === 'seats') {
      b.title = name
      b.style.setProperty(
        '--dye',
        ['#ed3c35', '#3895ff', '#4ebe69', '#ffaf22', '#bc72fb', '#25d6c7'][i],
      )
    }
    b.onclick = () => {
      update(id === 'seats' ? { seat: i } : { [id]: name })
      if (id === 'view') cameraReset()
      if (id === 'action' && name !== 'Idle' && state.view === 'Portrait') {
        update({ view: 'Full body' })
        cameraReset()
      }
    }
    $(id).append(b)
  }
}
buttons('seats', names)
buttons('view', ['Portrait', 'Full body', 'Chase'])
buttons('action', ['Idle', 'Run', 'Carry', 'Cheer'])
buttons('expression', expressions)
$('reference').onchange = (e) => update({ reference: e.target.value })
$('solo').onclick = () => update({ solo: !state.solo })
$('reset').onclick = cameraReset
$('play').onclick = () => pause(playing)
$('time').oninput = () => {
  pause(true)
  update({ time: Number($('time').value) })
}
let drag
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  drag = [e.clientX, e.clientY, state.angle, state.tilt]
}
canvas.onpointermove = (e) => {
  if (!drag) return
  update({
    angle: drag[2] + (e.clientX - drag[0]) * 0.011,
    tilt: Math.min(0.95, Math.max(-0.75, drag[3] + (e.clientY - drag[1]) * 0.006)),
  })
}
canvas.onlostpointercapture = () => {
  drag = null
}
canvas.onwheel = (e) => {
  e.preventDefault()
  update({ zoom: Math.min(3, Math.max(0.53, state.zoom * Math.exp(-e.deltaY * 0.001))) })
}
canvas.ondblclick = cameraReset
window.onkeydown = (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.tagName === 'SELECT') return
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
    e.preventDefault()
    pause(playing)
  }
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    if (e.target.tagName === 'INPUT') return
    update({ angle: state.angle + (e.key === 'ArrowRight' ? 1 : -1) * 0.17 })
  }
  if (/^[1-6]$/.test(e.key)) update({ seat: Number(e.key) - 1 })
}
$('save').onclick = async () => {
  if (!lab) return
  $('save').disabled = true
  const { seat, expression, action } = state
  try {
    const bytes = await exportClip(lab.pair(seat)[1], expression, action)
    const link = document.createElement('a')
    const url = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }))
    link.href = url
    link.download = [names[seat], action, expression].join('-') + '.glb'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  } finally {
    $('save').disabled = false
    dirty = true
  }
}
function resize() {
  const dpr = Math.min(devicePixelRatio, 2)
  lab.renderer.setSize(
    2 * Math.round((canvas.clientWidth * dpr) / 2),
    Math.round(canvas.clientHeight * dpr),
    false,
  )
  dirty = true
}
function render() {
  lab.draw(state)
  $('clock').textContent = state.time.toFixed(2) + ' / ' + duration + 's'
  $('time').value = state.time
  dirty = false
}
let last
function frame(now) {
  if (playing && last != null)
    state.time = (state.time + Math.min((now - last) / 1000, 0.1)) % duration
  last = now
  if (playing || dirty) render()
  requestAnimationFrame(frame)
}
async function open() {
  const data = $('cast')
  const packs = JSON.parse(data.textContent).map(
    (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer,
  )
  data.remove()
  lab = studio(canvas, await stock(packs, 'data:image/webp;base64,' + $('paint').textContent))
  $('paint').remove()
  $('reference').disabled = !lab.hasPrevious
  new ResizeObserver(resize).observe(canvas)
  pause(!playing)
  update({})
  resize()
  render()
  $('message').hidden = true
  // Fixed simulation times for local comparisons and recording.
  window.study = {
    show(options) {
      pause(true)
      update(options)
      render()
    },
    state,
    lab,
  }
  requestAnimationFrame(frame)
}
open().catch((error) => {
  $('message').textContent = 'WebGL 2 is required. ' + error.message
  console.error(error)
})
