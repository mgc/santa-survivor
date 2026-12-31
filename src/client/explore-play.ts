import { Matrix4, Scene } from 'three'
import { Follow } from '../camera.ts'
import { finishWarmup, gameRenderer } from '../canvas.ts'
import { highPixelRatio, isSoftwareRenderer, rendererName } from '../graphics.ts'
import { build, loadModels } from '../scene.ts'
import { clamp, diff } from '../game/geometry.ts'
import { horsePress, target, toolSite } from '../game/interaction.ts'
import type { Action } from '../game/player.ts'
import { tune } from '../game/rules.ts'
import type { Shift } from '../game/shift.ts'
import { valley } from '../game/terrain.ts'
import { wispSites } from '../game/wisps.ts'
import { movement } from './keys.ts'
import { listenerView } from './spatial.ts'
import { previousPose, tourFrame, visitor as id } from './tour-frame.ts'
import { arrive } from './tour-start.ts'

const tick = 1000 / tune.hz

export function createTour(canvas: HTMLCanvasElement) {
  const renderer = gameRenderer(canvas)
  if (import.meta.env.MODE === 'production') renderer.debug.checkShaderErrors = false
  const low =
    isSoftwareRenderer(rendererName(renderer.getContext())) ||
    matchMedia('(pointer: coarse)').matches
  const follow = new Follow(),
    camera = follow.camera,
    ears = new Matrix4()
  const keys = new Set<string>()
  let art: Awaited<ReturnType<typeof build>> | undefined
  let seed: number | undefined
  let game: Shift
  let previous: ReturnType<typeof previousPose>
  let active = false,
    dusk = false,
    seq = 1
  let last = 0,
    carry = 0,
    forward = 0,
    right = 0

  function resize() {
    renderer.setPixelRatio(
      low ? Math.min(1, 720 / Math.sqrt(innerWidth * innerHeight)) : highPixelRatio(),
    )
    renderer.setSize(innerWidth, innerHeight)
    follow.resize(innerWidth, innerHeight)
  }
  function press(key: Action['key'], choice?: string) {
    const s = game.s,
      yaw = follow.yaw
    game.press(
      id,
      { key, choice, round: s.round, seq: ++seq, yaw, ...(key === 'e' && horsePress(s, id, yaw)) },
      s.now,
    )
  }
  function clear() {
    keys.clear()
    forward = right = 0
  }
  function turn(yaw: number, pitch: number) {
    follow.yaw = diff(follow.yaw + yaw, 0)
    follow.pitch = clamp(follow.pitch + pitch, -0.28, 0.93)
  }
  addEventListener('resize', resize)
  addEventListener('blur', clear)
  addEventListener('keydown', (event) => {
    if (!active || event.altKey || event.ctrlKey || event.metaKey) return
    keys.add(event.code)
    if (event.code === 'Space') event.preventDefault()
    if (event.repeat) return
    if (event.code === 'Space') press('jump')
    if (event.code === 'KeyE') press('e')
    if (event.code === 'KeyX') press('x')
    if (event.code === 'KeyF') press('snatch')
  })
  addEventListener('keyup', (e) => keys.delete(e.code))
  let drag = 0
  canvas.onpointerdown = (e) => {
    drag = 0
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    drag += Math.abs(e.movementX) + Math.abs(e.movementY)
    turn(e.movementX * 0.005, e.movementY * 0.005)
  }
  canvas.onclick = () => {
    if (!active || drag > 5 || game.s.players[id].hand?.kind !== 'axe') return
    const aim = { ...game.s.players[id], yaw: follow.yaw }
    const site = toolSite(aim, target(aim, game.s))
    if (site) press('click', site)
  }
  const pad = document.querySelector<HTMLElement>('#touch-move')!
  pad.onpointerdown = pad.onpointermove = (e) => {
    if (e.type === 'pointerdown') pad.setPointerCapture(e.pointerId)
    if (!pad.hasPointerCapture(e.pointerId)) return
    const box = pad.getBoundingClientRect()
    right = clamp((e.clientX - box.left - box.width / 2) / 38, -1, 1)
    forward = clamp((box.top + box.height / 2 - e.clientY) / 38, -1, 1)
  }
  pad.onlostpointercapture = clear
  document.querySelector<HTMLElement>('#touch-jump')!.onclick = () => press('jump')

  function axis(positive: string, negative: string) {
    return Number(keys.has(positive)) - Number(keys.has(negative))
  }
  function frame(time: number) {
    if (!active || !art) return
    const dt = Math.max(0, Math.min((time - last) * 0.001, 0.1))
    last = time
    const s = game.s,
      p = s.players[id]
    turn(2.45 * dt * axis('ArrowRight', 'ArrowLeft'), 1.3 * dt * axis('ArrowDown', 'ArrowUp'))
    carry += dt * 1000
    while (carry >= tick && p.hp && s.phase === 'working') {
      const control = movement(
        follow.yaw,
        forward + axis('KeyW', 'KeyS'),
        right + axis('KeyD', 'KeyA'),
        !!p.sled,
      )
      game.input(id, { ...control, round: s.round, seq: ++seq }, s.now)
      previous = previousPose(s)
      game.step(s.now + tick)
      carry -= tick
    }
    const frame = tourFrame(s, previous, Math.min(1, carry / tick))
    const now = s.now + carry
    const rider = frame.players[id]
    const people = [rider]
    follow.update(rider, dt, people, undefined, frame)
    listenerView(ears, rider, camera.matrixWorld)
    // Hold the lighting at the chosen time. The simulation stays at noon
    // so no wolves arrive and the order deadline never ends a tour.
    frame.deadline = now + (dusk ? 5000 : 180000)
    const view = art.update(frame, people, now, dt, camera, ears)
    s.deadline = s.now + 180000
    if (view) art.render(view, camera)
    canvas.classList.toggle('loading-view', view === undefined)
  }
  return {
    pause() {
      active = false
      renderer.setAnimationLoop(null)
      canvas.classList.remove('loading-view')
      art?.silence()
      clear()
    },
    lighting(value: boolean) {
      dusk = game.s.dusk = value
      for (const site of wispSites) game.s.patches[site.id] = dusk ? 1 : 0
    },
    async open(place: string, progress: (f: number) => void) {
      game = arrive(place)
      previous = previousPose(game.s)
      game.s.deadline = game.s.now + 180000
      const p = game.s.players[id]
      follow.reset(p)
      resize()
      follow.update(p, 0, [p], undefined, game.s)
      const target = valley.seed
      if (!art || target !== seed) {
        const release = art?.retire()
        try {
          const models = art ? art.models.forValley() : await loadModels((t) => progress(t * 0.27))
          art = undefined
          art = await build(
            new Scene(),
            renderer,
            camera,
            models,
            (t) => progress(0.27 + 0.64 * t),
            undefined,
            low,
          )
          if (low) await art.setLow(true)
          await art.prepare(camera)
          await finishWarmup(renderer)
          seed = target
        } finally {
          release?.()
        }
      }
      art.reset(true)
      active = true
      last = performance.now()
      carry = 0
      seq = 1
      renderer.setAnimationLoop(frame)
    },
  }
}
