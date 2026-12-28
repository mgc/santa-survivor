import { Follow } from '@lab/camera.ts'
import { walk } from '@lab/game/movement.ts'
import { clamp } from '@lab/game/geometry.ts'
import { encounter } from './encounter.js'
import { poses, remember, seek } from './poses.js'
import { inputs } from './input.js'
import { start, unpack } from './renderer.js'

const $ = (id) => document.getElementById(id)
const presets = unpack()
const names = {
  yard: 'Workshop yard',
  santa: 'Santa attacks',
  skate: 'Workshop ice',
  frost: 'Santa on ice',
  lantern: 'Lantern trail',
  cannon: 'Powder flash',
  mill: 'Aurora engine',
  hearth: 'The last lamp',
  forest: 'Under the firs',
  spruce: 'Spruce walk',
  christmas: 'Christmas tree',
  fen: 'Rune pool',
  bridge: 'Stone crossing',
  cabin: 'Morning shift',
  arch: 'The old arch',
  quarry: 'Powder run',
  summit: 'The high trail',
  dusk: 'Afterglow',
  night: 'Night shift',
  star: 'Last delivery',
  watch: 'The siege',
}
const keys = Object.keys(names)
const place = $('scene'),
  light = $('light'),
  weather = $('weather')
for (const name of keys) place.add(new Option(names[name], name))
const pose = $('pose')
for (const [frame, name] of Object.entries(poses)) pose.add(new Option(name, frame))

const follow = new Follow(),
  camera = follow.camera
const clients = {}
let world,
  people,
  me,
  remaining,
  active,
  selected,
  last = 0
let duel,
  leadIn,
  slow = false
let busy = true,
  dirty = true,
  paused = false,
  stepping = false,
  hidden = false

function resize(renderer) {
  const ratio = Math.min(devicePixelRatio, 1.35)
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio)
  const canvas = renderer.domElement
  if (
    canvas.width !== Math.floor(innerWidth * ratio) ||
    canvas.height !== Math.floor(innerHeight * ratio)
  )
    renderer.setSize(innerWidth, innerHeight)
  follow.resize(innerWidth, innerHeight)
  const { width, height } = renderer.domElement
  $('resolution').textContent = width + ' × ' + height
  dirty = true
}
window.onresize = () => {
  if (active) {
    resize(active.renderer)
    active.resetMeter()
  }
}
function look(dx, dy) {
  if (duel?.close) {
    duel.orbit(dx, dy)
    dirty = true
    return
  }
  follow.yaw += dx * 0.004
  follow.pitch = clamp(follow.pitch + dy * 0.003, -0.18, 0.94)
  dirty = true
}
function zoom(ratio) {
  camera.zoom = clamp(camera.zoom * ratio, 1, 2.75)
  camera.updateProjectionMatrix()
  dirty = true
}
const input = inputs(look, zoom, change)

function bookmark() {
  const hash = '#' + (pose.value ? 'duel-' + pose.value : place.value)
  if (location.hash !== hash) history.replaceState(null, '', hash)
}

function setPaused(value) {
  stepping = false
  paused = value
  if (!paused) {
    leadIn = undefined
    pose.value = ''
  }
  bookmark()
  $('jump').hidden = !duel || paused
  $('step').hidden = !paused
  $('pause').setAttribute('aria-pressed', String(paused))
  $('pause').setAttribute('aria-label', paused ? 'Resume' : 'Pause')
  $('pause').title = paused ? 'Resume (Space)' : 'Pause (Space)'
  $('pause').firstElementChild.firstElementChild.setAttribute(
    'href',
    paused ? '#play' : '#stop',
  )
  active?.resetMeter()
  last = 0
  dirty = true
}

function resetView() {
  active.art.reset(true)
  if (leadIn) {
    for (const s of leadIn) active.art.update(s, people, s.now, 1 / 60, camera)
  }
}

function select(name, marker = '') {
  input.clear()
  place.value = name
  world = structuredClone(presets[name].s)
  me = world.players.me
  people = Object.values(world.players)
  duel = name === 'santa' || name === 'frost' ? encounter(world, me) : undefined
  $('duel').hidden = !duel && name !== 'cannon'
  $('helptext').hidden = !$('duel').hidden
  $('portrait').hidden = !duel
  pose.hidden = name !== 'santa'
  pose.value = marker
  leadIn = undefined
  $('fire').hidden = name !== 'cannon'
  slow = false
  $('portrait').setAttribute('aria-pressed', 'false')
  $('slow').setAttribute('aria-pressed', 'false')
  remaining = world.deadline - world.now
  weather.value = world.weather
  light.value =
    world.phase === 'siege'
      ? 'siege'
      : remaining > 85000
        ? 'day'
        : remaining < 26000
          ? 'night'
          : 'dusk'
  weather.options[0].textContent = world.phase === 'siege' ? 'Flurry' : 'Clear'
  follow.reset(me)
  if (name === 'santa' || name === 'spruce') follow.pitch = 0.045
  if (name === 'christmas') follow.pitch = -0.049
  follow.resize(innerWidth, innerHeight)
  zoom(0)
  follow.update(me, 0, people, undefined, world)
  if (marker) {
    leadIn = seek(world, duel, Number(marker), () => {
      follow.update(me, 1 / 60, people, duel.boss, world)
    })
  }
  setPaused(paused || !!marker)
  if (active) resetView()
}
function fail(error) {
  busy = true
  console.error(error)
  $('loading').hidden = false
  $('message').textContent = error.message || 'Unable to open the valley'
  $('progress').hidden = true
  $('controls').hidden = true
}
async function choose(side) {
  if (side === selected) return
  busy = true
  input.clear()
  const isNew = !clients[side]
  if (isNew) {
    $('message').textContent =
      side === 'lab' ? 'Opening the workshop…' : 'Loading the original valley…'
    $('progress').value = 0
    $('loading').hidden = false
    $('controls').hidden = true
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    clients[side] = await start(side, camera, resize)
  }
  if (active) active.canvas.hidden = true
  selected = side
  active = clients[side]
  active.canvas.hidden = false
  $('aa').textContent = active.multisamples > 1 ? active.multisamples + '× MSAA' : 'MSAA off'
  resize(active.renderer)
  resetView()
  if (isNew) {
    // The driver can still initialize a pipeline at the first full draw.
    // Finish that work under the loading screen, before accepting input.
    world.deadline = world.now + remaining
    await active.prepare(world, people)
  }
  active.resetMeter()
  for (const button of $('versions').children)
    button.setAttribute('aria-pressed', String(button.id === side))
  last = 0
  $('loading').hidden = true
  $('controls').hidden = hidden
  busy = false
  dirty = true
}
function change(action) {
  if (busy) return
  if (action === 'toggle') action = selected === 'lab' ? 'original' : 'lab'
  if (action === 'lab' || action === 'original') choose(action).catch(fail)
  if (action === 'reset') select(place.value)
  if (duel && action === 'jump' && !paused) duel.jump()
  if (duel && action === 'portrait') {
    duel.close = !duel.close
    $('portrait').setAttribute('aria-pressed', String(duel.close))
    zoom(0)
  }
  if (place.value === 'cannon' && action === 'fire') {
    world.cannon.shot.at = world.now
    dirty = true
  }
  if ((duel || place.value === 'cannon') && action === 'slow') {
    slow = !slow
    $('slow').setAttribute('aria-pressed', String(slow))
  }
  if (action === 'next' || action === 'prev')
    select(
      keys[(place.selectedIndex + keys.length + (action === 'next' ? 1 : -1)) % keys.length],
    )
  if (action === 'step' && paused) {
    stepping = dirty = true
  }
  if (action === 'pause') setPaused(!paused)
  if (action === 'hide' || action === 'restore') {
    hidden = !hidden
    $('controls').hidden = hidden
    $('restore').hidden = !hidden
  }
  if (action === 'guide') {
    input.clear()
    $('about').showModal()
  }
}

for (const button of document.querySelectorAll('#controls button,#restore')) {
  button.onclick = () => change(button.id)
}
$('about').onclose = () => {
  last = 0
  active.resetMeter()
}
$('licenses').onclick = () => {
  const text = $('notices').textContent
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = 'notices.txt'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
place.onchange = () => select(place.value)
pose.onchange = () => {
  const close = duel.close
  select('santa', pose.value)
  if (close) change('portrait')
  pose.blur()
}
light.onchange = () => {
  remaining = { day: 240000, dusk: 51500, night: 12000, siege: 12000 }[light.value]
  world.phase = light.value === 'siege' ? 'siege' : 'working'
  weather.options[0].textContent = world.phase === 'siege' ? 'Flurry' : 'Clear'
  dirty = true
}
weather.onchange = () => {
  world.weather = weather.value
  dirty = true
}
document.addEventListener('visibilitychange', () => {
  active?.resetMeter()
  last = 0
})

function frame(stamp) {
  if (!busy && !$('about').open && (!paused || dirty)) {
    const dt = stepping
      ? 1 / 60
      : (last ? clamp((stamp - last) / 1000, 0.0001, 0.075) : 1 / 60) * (slow ? 0.25 : 1)
    last = stamp
    const advance = !paused || stepping
    if (advance) {
      world.now += dt * 1000
      const u = input.direction(follow.yaw)
      if (u.x || u.z || me.vx || me.vz || me.vy || me.y) walk(me, u, dt, people, world)
      duel?.update()
    }
    world.deadline = world.now + remaining
    if (advance && leadIn) {
      remember(leadIn, world)
      pose.value = ''
      bookmark()
    }
    follow.update(me, advance || !leadIn ? dt : 0, people, duel?.boss, world)
    if (duel?.close) duel.portrait(camera)
    active.view(world, people, advance ? dt : 0, stamp)
    stepping = false
    dirty = false
  }
  requestAnimationFrame(frame)
}
function openLocation() {
  const id = location.hash.slice(1)
  const marker = /^duel-([0-9]+)$/.exec(id)?.[1]
  if (Object.hasOwn(poses, marker)) select('santa', marker)
  else select(Object.hasOwn(names, id) ? id : 'yard')
}
window.onhashchange = openLocation
openLocation()
choose('lab')
  .then(() => requestAnimationFrame(frame))
  .catch(fail)
