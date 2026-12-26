import * as T from 'three'
import type { Room } from '@colyseus/sdk'
import './hud.css'
import { clamp, diff } from './game/geometry.ts'
import { live, ended, type World } from './game/world.ts'
import type { Action } from './game/player.ts'
import { tune } from './game/rules.ts'
import { spawn } from './game/yard.ts'
import { createHud, el } from './client/hud.ts'
import { copyInvite, enterRoom, inviteError, saveSeat } from './client/invite.ts'
import { Prediction } from './client/prediction.ts'
import { Lifts } from './client/lifts.ts'
import { receive, type Patch } from './wire.ts'
import { Follow } from './camera.ts'
import { build } from './scene.ts'
import { frameCheck } from './frame-check.ts'
import { graphicsWarning, isSoftwareRenderer, rendererName } from './graphics.ts'

const canvas = el<HTMLCanvasElement>('#yard'),
  dialog = el<HTMLDialogElement>('dialog'),
  invite = el<HTMLButtonElement>('#invite'),
  retry = el<HTMLButtonElement>('#retry'),
  interruption = el('#interrupted')
const scene = new T.Scene(),
  follow = new Follow(),
  camera = follow.camera
const hud = createHud(camera, press, clear)
const { toast } = hud
let renderer: T.WebGLRenderer
let check: ReturnType<typeof frameCheck> | undefined
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.35))
  renderer.setSize(innerWidth, innerHeight)
  follow.resize(innerWidth, innerHeight)
}
let room: Room | undefined, state: World | undefined, art: Awaited<ReturnType<typeof build>>
let last = performance.now(),
  received = 0,
  seq = 0,
  sent = 0,
  connected = false,
  round = -1
let prediction: Prediction
let lifts: Lifts
const keys = new Set<string>()
let drag = false,
  moved = 0,
  dragX = 0,
  dragY = 0
const down = (code: string) => Number(keys.has('Key' + code))

function control() {
  const s = Math.sin(follow.yaw),
    c = Math.cos(follow.yaw)
  const f = down('W') - down('S'),
    r = down('D') - down('A')
  return { x: f * s + r * c, z: r * s - f * c, yaw: follow.yaw }
}
function send() {
  if (!room || !state || !connected || !live(state)) return
  const msg = { ...control(), round, seq: ++seq }
  room.send('input', msg)
  sent = performance.now()
  prediction.sent(msg)
}
function clear() {
  drag = false
  keys.clear()
  send()
}
type Press = Omit<Action, 'round' | 'seq' | 'yaw'>
function press(action: Press) {
  if (!room || !state || !connected || !interruption.hidden) return
  room.send('press', { ...action, round, seq: ++seq, yaw: follow.yaw })
}
function stroke() {
  if (!room || !state || !live(state) || hud.modal || dialog.open) return
  const p = state.players[room.sessionId]
  const id = p.hand?.kind === 'scissors' ? state.fold?.toy.id : state.mill.running?.id
  press(id === undefined ? { key: 'click' } : { key: 'click', id })
}
const bindings: Record<string, Action['key']> = {
  KeyE: 'e',
  KeyF: 'f',
  KeyX: 'x',
  Space: 'jump',
  KeyR: 'snatch',
  KeyQ: 'lift',
  KeyV: 'ride',
  KeyG: 'push',
}
// Pasting a different room's link in this tab can be a fragment-only
// navigation. Never keep playing in a room the address bar no longer names.
addEventListener('hashchange', () => location.reload())
invite.onclick = () => {
  if (!room || !connected || dialog.open || location.hash !== '#' + room.roomId) return
  if (document.pointerLockElement) document.exitPointerLock()
  clear()
  const full = !!state && Object.keys(state.players).length >= spawn.length
  void copyInvite(room, full, toast)
}
addEventListener('keydown', (e) => {
  if (
    !interruption.hidden ||
    dialog.open ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey ||
    e.repeat ||
    !connected
  )
    return
  const code = e.code
  if (code === 'KeyI') {
    e.preventDefault()
    invite.click()
    return
  }
  if (code === 'Escape' && document.pointerLockElement) {
    document.exitPointerLock()
    return
  }
  if (hud.key(code, state)) {
    e.preventDefault()
    return
  }
  if (hud.modal || !state || !live(state) || keys.has(code)) return
  if (code === 'KeyC') {
    // Drag-only play and browsers without pointer lock can still fire or help.
    e.preventDefault()
    stroke()
    return
  }
  if (!/^Key[WASD]$/.test(code) && !bindings[code] && !/^Digit[1-3]$/.test(code)) return
  e.preventDefault()
  keys.add(code)
  if (bindings[code]) press({ key: bindings[code] })
  else if (code.startsWith('Digit')) press({ key: 'equip', qty: Number(code.slice(-1)) })
  else send()
})
addEventListener('keyup', (e) => {
  if (keys.delete(e.code) && /^Key[WASD]$/.test(e.code)) send()
})
addEventListener('blur', clear)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clear()
})

function aiming() {
  return (
    interruption.hidden &&
    connected &&
    state &&
    (live(state) || state.phase === 'waiting') &&
    !hud.modal &&
    !dialog.open
  )
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || !aiming()) return
  if (document.pointerLockElement === canvas) {
    stroke()
  } else {
    drag = true
    dragX = e.clientX
    dragY = e.clientY
    moved = 0
    canvas.setPointerCapture(e.pointerId)
  }
}
canvas.onpointermove = (e) => {
  if (!aiming() || (!drag && document.pointerLockElement !== canvas)) return
  // Absolute pointer coordinates stay on the canvas through a captured
  // drag, even when a window switch resets the OS relative-mouse origin.
  const locked = document.pointerLockElement === canvas
  const dx = locked ? e.movementX : e.clientX - dragX
  const dy = locked ? e.movementY : e.clientY - dragY
  dragX = e.clientX
  dragY = e.clientY
  moved += Math.abs(dx) + Math.abs(dy)
  follow.yaw = diff(follow.yaw + dx * 0.004, 0)
  follow.pitch = clamp(follow.pitch + dy * 0.003, -0.18, 0.94)
}
canvas.onpointerup = () => {
  if (drag && moved < 4 && !document.pointerLockElement && aiming() && state && live(state)) {
    try {
      canvas.requestPointerLock()?.catch(() => toast('Drag to look around'))
    } catch {
      toast('Drag to look around')
    }
  }
  drag = false
}
canvas.onpointercancel = clear
document.addEventListener('pointerlockchange', () => {
  drag = false
  if (!document.pointerLockElement) clear()
})

function snapshot(s: World) {
  const me = s.players[room!.sessionId]
  if (!me?.connected) return
  received = performance.now()
  check?.packet(received, s.now)
  const prev = state
  state = s
  if (s.round !== round) {
    round = s.round
    keys.clear()
    drag = false
    if (!live(s) && document.pointerLockElement) document.exitPointerLock()
    follow.reset(me)
    follow.resize(innerWidth, innerHeight)
    prediction = new Prediction(me)
    lifts = new Lifts()
    art.reset(!prev || s.phase === 'working')
    hud.reset(received)
  }
  prediction.reconcile(me, s)
}

function frame(time: number) {
  const s = state
  if (!room || !s || !connected || !interruption.hidden) return
  const before = check ? performance.now() : 0
  const dt = clamp((time - last) * 0.001, 0, 0.075)
  last = time
  const now = s.now + clamp(time - received, 0, 500)
  if (live(s) && time - sent >= 1000 / tune.hz - 1) send()
  const people = lifts.update(prediction.advance(control(), dt), dt)
  const local = prediction.local
  if (!ended(s))
    follow.update(
      people[0],
      dt,
      people,
      s.phase === 'siege' ? s.enemies.find((e) => e.kind === 'santa') : undefined,
    )
  hud.update(s, local, people.slice(1), now, time)
  const active = art.update(s, people, now, dt, camera, hud.guide)
  if (active) renderer.render(active, camera)
  check?.frame(time, performance.now() - before)
}
function fail(title: string, hint: string, button?: string) {
  art?.silence()
  connected = false
  clear()
  if (document.pointerLockElement) document.exitPointerLock()
  if (dialog.open) dialog.close()
  el('#room').hidden = true
  el('#error').hidden = false
  el('#error p').textContent = title
  el('#error small').textContent = hint
  retry.hidden = !button
  retry.disabled = false
  retry.textContent = button ?? ''
}
retry.onclick = () => {
  if (room || !art) return location.reload()
  // A refused invite has no socket, so retry it without reloading the yard.
  retry.disabled = true
  retry.textContent = 'Joining…'
  void connect()
}
async function connect() {
  const id = location.hash.slice(1)
  if (id && !/^[a-zA-Z0-9_-]{1,64}$/.test(id))
    return fail('This invite is invalid', 'Ask your friend to send the full invite link.')
  try {
    room = await enterRoom(id)
  } catch (e) {
    const { title, hint, retry } = inviteError(e)
    return fail(title, hint, retry)
  }
  Object.assign(room.reconnection, {
    minUptime: 0,
    maxRetries: 26,
    maxDelay: 2400,
    maxEnqueuedMessages: 0,
  })
  history.replaceState(
    { session: room.sessionId },
    '',
    import.meta.env.BASE_URL + '#' + room.roomId,
  )
  connected = true
  saveSeat(room)
  room.onMessage('blocked', toast)
  room.onMessage('snap', snapshot)
  room.onMessage('patch', (patch: Patch) => {
    if (state) snapshot(receive(state, patch))
  })
  room.onDrop(() => {
    state = undefined
    prediction?.suspend()
    fail(
      'Disconnected · Reconnecting to your crew…',
      'Your seat is held for 60 seconds. Anything you carried drops nearby.',
    )
  })
  room.onReconnect(() => {
    connected = true
    queueMicrotask(() => saveSeat(room!))
    el('#room').hidden = false
    el('#error').hidden = true
    toast('Reconnected · Back in the workshop')
  })
  room.onLeave(() =>
    fail(
      'Disconnected',
      'Rejoin this room to return to your crew if a seat is still available.',
      'Rejoin room',
    ),
  )
  el('#error').hidden = true
  invite.hidden = false
  renderer.setAnimationLoop(frame)
}
async function boot() {
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      stencil: true,
      powerPreference: 'high-performance',
    })
  } catch (error) {
    console.error(error)
    el('main').hidden = true
    document.body.append(graphicsWarning('unavailable'))
    return
  }
  // Keep consuming authoritative snapshots while the GPU is unavailable.
  // Release held controls immediately so a walker can't run off blind.
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    clear()
    if (document.pointerLockElement) document.exitPointerLock()
    if (dialog.open) dialog.close()
    el('main').inert = true
    art?.silence()
    interruption.hidden = false
  })
  el('#interrupted button').onclick = () => location.reload()
  // Three restores its context first. Our footprints are a separate GPU
  // target, so clear and bind it again before sampling the snow shader.
  canvas.addEventListener('webglcontextrestored', () => {
    resize()
    art?.prepare(camera)
    last = performance.now()
    el('main').inert = false
    interruption.hidden = true
    if (connected) toast('Workshop restored')
  })
  resize()
  window.addEventListener('resize', resize)
  const gpu = rendererName(renderer.getContext())
  if (import.meta.env.MODE === 'check') check = frameCheck(renderer, gpu)
  if (isSoftwareRenderer(gpu)) {
    const warning = graphicsWarning('software')
    if (check) check.panel.prepend(warning)
    else document.body.append(warning)
  }
  art = await build(scene, renderer)
  follow.reset(spawn[0])
  follow.update(spawn[0], 0)
  art.prepare(camera)
  renderer.render(scene, camera)
  await connect()
}
boot().catch((error) => {
  console.error(error)
  fail('Unable to open the yard', 'Reload this tab to try again.', 'Reload')
})
