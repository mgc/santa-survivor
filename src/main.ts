import * as T from 'three'
import { Client, type Room } from '@colyseus/sdk'
import './hud.css'
import { clamp, diff } from './game/geometry.ts'
import type { World } from './game/world.ts'
import { tune } from './game/rules.ts'
import { spawn } from './game/yard.ts'
import { createHud, el } from './client/hud.ts'
import { Prediction } from './client/prediction.ts'
import { Follow } from './camera.ts'
import { build } from './scene.ts'
import { frameCheck } from './frame-check.ts'
import { graphicsWarning, isSoftwareRenderer, rendererName } from './graphics.ts'

const canvas = el<HTMLCanvasElement>('canvas'),
  dialog = el<HTMLDialogElement>('dialog')
const scene = new T.Scene(),
  follow = new Follow(),
  camera = follow.camera
const hud = createHud(camera)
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
const keys = new Set<string>()
let drag = false,
  moved = 0
const down = (code: string) => Number(keys.has('Key' + code))

function control() {
  const s = Math.sin(follow.yaw),
    c = Math.cos(follow.yaw),
    f = down('W') - down('S'),
    r = down('D') - down('A')
  return { x: f * s + r * c, z: r * s - f * c, yaw: follow.yaw }
}
function send() {
  if (!room || !state || !connected) return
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
function press(key: 'e' | 'f' | 'again') {
  if (!room || !state || !connected) return
  room.send('press', { key, round, seq: ++seq, yaw: follow.yaw })
}
el('#invite').onclick = async () => {
  if (!room) return
  clear()
  const link = location.origin + '/#' + room.roomId
  try {
    await navigator.clipboard.writeText(link)
    toast(
      location.hostname === '127.0.0.1' || location.hostname === 'localhost'
        ? 'Invite copied · Works on this computer'
        : 'Invite copied',
    )
  } catch {
    const input = el<HTMLInputElement>('#link')
    input.value = link
    el('dialog small').textContent =
      location.hostname === '127.0.0.1' || location.hostname === 'localhost'
        ? 'Copy this link on the same computer.'
        : 'Select and copy this link.'
    dialog.showModal()
    input.select()
  }
}
el('#again').onclick = () => press('again')
addEventListener('keydown', (e) => {
  if (dialog.open || e.ctrlKey || e.altKey || e.metaKey || e.repeat || keys.has(e.code)) return
  if (e.code === 'Escape' && document.pointerLockElement) {
    document.exitPointerLock()
    return
  }
  keys.add(e.code)
  if (e.code === 'KeyE') press(state?.phase === 'won' || state?.phase === 'lost' ? 'again' : 'e')
  if (e.code === 'KeyF') press('f')
  if (/^Key[WASD]$/.test(e.code)) send()
})
addEventListener('keyup', (e) => {
  if (keys.delete(e.code) && /^Key[WASD]$/.test(e.code)) send()
})
addEventListener('blur', clear)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clear()
})
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || dialog.open) return
  drag = true
  moved = 0
  if (!document.pointerLockElement) canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  if (!drag && document.pointerLockElement !== canvas) return
  moved += Math.abs(e.movementX) + Math.abs(e.movementY)
  follow.yaw = diff(follow.yaw + e.movementX * 0.004, 0)
  follow.pitch = clamp(follow.pitch + e.movementY * 0.003, -0.18, 0.94)
}
canvas.onpointerup = () => {
  if (drag && moved < 4 && !document.pointerLockElement && connected && el('#outcome').hidden) {
    try {
      canvas.requestPointerLock()?.catch(() => toast('Drag to look around'))
    } catch {
      toast('Drag to look around')
    }
  }
  drag = false
}
document.addEventListener('pointerlockchange', () => {
  drag = false
  if (!document.pointerLockElement) clear()
})

function snapshot(s: World) {
  const me = s.players[room!.sessionId]
  if (!me) return
  received = performance.now()
  check?.packet(received, s.now)
  state = s
  const other = Object.values(s.players).find((p) => p !== me)
  if (s.round !== round) {
    round = s.round
    keys.clear()
    follow.reset(me)
    art.reset()
    hud.reset(received)
    prediction = new Prediction(me)
  }
  prediction.reconcile(me, other, s.phase === 'working')
}

function frame(time: number) {
  const s = state
  if (!room || !s || !connected) return
  const before = check ? performance.now() : 0
  const dt = clamp((time - last) * 0.001, 0, 0.075)
  last = time
  const now = s.now + Math.max(0, time - received)
  if (time - sent >= 1000 / tune.hz - 1 && s.phase !== 'lost' && s.phase !== 'won') send()
  const people = prediction.advance(control(), s.phase === 'working', dt)
  const { local, remote } = prediction
  follow.update(local, dt, s.ended ? now - s.ended : 0, s.phase === 'won')
  art.update(s, people, now, dt, follow.yaw, camera)
  hud.update(s, local, remote, now, time)
  renderer.render(scene, camera)
  check?.frame(time, performance.now() - before)
}
function fail(message: string) {
  connected = false
  document.exitPointerLock()
  el('#room').hidden = true
  el('#error').hidden = false
  el('#error p').textContent = message
}
async function connect() {
  const client = new Client(location.origin.replace(/^http/, 'ws'))
  const id = location.hash.slice(1)
  if (id && !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return fail('This invite is invalid')
  try {
    room = id ? await client.joinById(id) : await client.create('workshop')
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return fail(
      /locked|full|seat/i.test(msg)
        ? 'Room full · Two elves already here'
        : id
          ? 'This invite has expired'
          : 'Workshop unavailable',
    )
  }
  room.reconnection.enabled = false
  history.replaceState(null, '', import.meta.env.BASE_URL + '#' + room.roomId)
  connected = true
  room.onMessage('blocked', toast)
  room.onMessage('snap', snapshot)
  room.onLeave(() => fail('Disconnected · Reopen your invite'))
  el('#invite').hidden = false
  renderer.setAnimationLoop(frame)
  room.send('ready')
}
async function boot() {
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  } catch (error) {
    console.error(error)
    el('main').hidden = true
    document.body.append(graphicsWarning('unavailable'))
    return
  }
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
  renderer.render(scene, camera)
  await connect()
}
boot().catch((error) => {
  console.error(error)
  fail('Unable to open the yard')
})
