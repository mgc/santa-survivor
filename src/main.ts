import * as T from 'three'
import { Client, type Room } from '@colyseus/sdk'
import './hud.css'
import {
  type World,
  type Elf,
  type Input,
  tune,
  walk,
  dist,
  clamp,
  target,
  shortage,
  mill,
  diff,
  bearing,
  canSlap,
} from './yard.ts'
import { Follow } from './camera.ts'
import { build } from './scene.ts'
import { frameCheck } from './frame-check.ts'
import { graphicsWarning, isSoftwareRenderer, rendererName } from './graphics.ts'

const el = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector<E>(s)!
const canvas = el<HTMLCanvasElement>('canvas'),
  dialog = el<HTMLDialogElement>('dialog')
const scene = new T.Scene(),
  follow = new Follow(),
  camera = follow.camera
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
  round = -1,
  started = 0,
  notice = 0
let local: Elf, remote: Elf | undefined
const keys = new Set<string>()
let pending: Input[] = []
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
  pending.push(msg)
  if (pending.length > 18) pending.shift()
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
function toast(msg: string) {
  el('#note').textContent = msg
  notice = performance.now() + 1650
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
    started = received
    pending = []
    keys.clear()
    follow.reset(me)
    art.reset()
    local = { ...me }
    remote = undefined
    notice = 0
    el('#outcome').hidden = true
  }
  if (!other) remote = undefined
  else if (!remote) remote = { ...other }
  pending = pending.filter((u) => u.seq > me.ack)
  const corrected = { ...me }
  if (s.phase === 'working') for (const u of pending) walk(corrected, u, 1 / tune.hz, other)
  const error = dist(local, corrected)
  const blend = error > 1 ? 1 : 0.28
  Object.assign(local, me, {
    x: T.MathUtils.lerp(local.x, corrected.x, blend),
    z: T.MathUtils.lerp(local.z, corrected.z, blend),
    vx: corrected.vx,
    vz: corrected.vz,
  })
}
const proj = new T.Vector3()
function anchor(element: HTMLElement, pos: { x: number; z: number }, y: number, offset: number) {
  proj.set(pos.x, y, pos.z).project(camera)
  element.style.left = clamp(((1 + proj.x) * innerWidth) / 2, 100, innerWidth - 100) + 'px'
  // When the target lines up with the elf, slide the cue below the boots.
  const clearance =
    offset > 0
      ? innerHeight * 0.835 * (1 - T.MathUtils.smoothstep(Math.abs(proj.x), 0.147, 0.246))
      : 0
  element.style.top =
    clamp(Math.max(((1 - proj.y) * innerHeight) / 2 + offset, clearance), 64, innerHeight * 0.868) +
    'px'
}
function clock(ms: number) {
  const n = Math.ceil(Math.max(0, ms) / 1000)
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')
}
let bag = ''
function hud(s: World, p: Elf, now: number, time: number) {
  const waiting = s.phase === 'waiting',
    playing = s.phase === 'working'
  const remain = waiting ? tune.duration : s.deadline - (s.ended || now)
  el('#time').textContent = clock(remain)
  el('#clock').classList.toggle('urgent', remain < 20000)
  el('#count').textContent = s.parked.length + ' / ' + tune.quota
  el('#status').textContent = waiting
    ? s.round
      ? 'Your partner left · Waiting for an elf'
      : 'Waiting for an elf'
    : ''
  const items = p.car ? ['car'] : p.bag
  if (bag !== items.join()) {
    bag = items.join()
    el('#slots').classList.toggle('loaded', !!p.car)
    document
      .querySelectorAll('#slots i')
      .forEach(
        (i, n) =>
          (i.innerHTML = items[n]
            ? '<img src="/' + items[n] + '.svg" alt="' + items[n] + '">'
            : ''),
      )
  }
  const q = target(p, s),
    prompt = el('#prompt')
  prompt.hidden = !q || !!q.blocked
  if (playing && prompt.hidden && remote && canSlap(p, remote, now)) {
    prompt.hidden = false
    el('#prompt kbd').textContent = 'F'
    el('#prompt span').textContent = 'Slap'
    anchor(prompt, remote, 2.15, -32)
  }
  if (q && !q.blocked) {
    el('#prompt kbd').textContent = 'E'
    el('#prompt span').textContent = q.label
    anchor(prompt, q.pos, 0.14, 18)
  }
  const bin = el('#mill')
  bin.hidden = !playing || dist(p, mill) > 7.8 || Math.abs(diff(bearing(p, mill), follow.yaw)) > 1.7
  if (!bin.hidden) {
    const [w, b] = shortage(s)
    const demand = [w ? w + ' wood' : '', b ? b + ' berry' : ''].filter(Boolean).join(' + ')
    const line = s.output
      ? 'Car ready'
      : s.finish
        ? 'Making · ' + Math.max(1, Math.ceil((s.finish - now) / 1000)) + 's'
        : 'Needs ' + demand
    const content =
      '<strong>' +
      line +
      '</strong><span>Bin · ' +
      s.stock[0] +
      ' wood · ' +
      s.stock[1] +
      (s.stock[1] === 1 ? ' berry' : ' berries') +
      '</span>'
    if (bin.innerHTML !== content) bin.innerHTML = content
    anchor(bin, { x: mill.x, z: mill.z - 1.1 }, 3.6, 0)
  }
  el('#note').hidden = time > notice
  const won = s.phase === 'won',
    ended = won || s.phase === 'lost'
  el('#dot').hidden = ended
  el('#belt').hidden = ended
  if (ended && el('#outcome').hidden && now - s.ended > (won ? 990 : 1930)) {
    if (document.pointerLockElement) document.exitPointerLock()
    const missing = tune.quota - s.parked.length
    el('#outcome').hidden = false
    el('#outcome small').textContent = won ? 'Santa’s order · complete' : 'Time’s up'
    el('#outcome h1').textContent = won
      ? 'Six cars before dark'
      : missing + ' car' + (missing === 1 ? '' : 's') + ' short'
  }
  el('#controls').style.opacity = waiting || (playing && time - started < 8000) ? '1' : '0'
  el('#controls').textContent = document.pointerLockElement
    ? 'WASD move  ·  Esc release  ·  E use  ·  F slap'
    : 'WASD move  ·  Click to look  ·  E use  ·  F slap'
}
function frame(time: number) {
  const s = state
  if (!room || !s || !connected) return
  const before = check ? performance.now() : 0
  const dt = clamp((time - last) * 0.001, 0, 0.075)
  last = time
  const now = s.now + Math.max(0, time - received)
  if (time - sent >= 1000 / tune.hz - 1 && s.phase !== 'lost' && s.phase !== 'won') send()
  if (s.phase === 'working') walk(local, control(), dt, remote)
  local.yaw = follow.yaw
  const people = [local]
  const other = Object.values(s.players).find((p) => p.i !== local.i)
  if (other && remote) {
    const k = 1 - Math.exp(-dt * 17)
    Object.assign(remote, other, {
      x: T.MathUtils.lerp(remote.x, other.x, k),
      z: T.MathUtils.lerp(remote.z, other.z, k),
    })
    people.push(remote)
  }
  follow.update(local, dt, s.ended ? now - s.ended : 0, s.phase === 'won')
  art.update(s, people, now, dt, follow.yaw, camera)
  hud(s, local, now, time)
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
  follow.reset({ x: 0, z: 23 })
  follow.update({ x: 0, z: 23 }, 0)
  renderer.render(scene, camera)
  await connect()
}
boot().catch((error) => {
  console.error(error)
  fail('Unable to open the yard')
})
