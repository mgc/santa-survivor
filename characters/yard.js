// Renderer study only. Use the regular game scene, including IK, instancing,
// shadow passes and the chase camera, with six staged players in the clearing.
import * as T from 'three'
import { loadModels, build } from '../src/scene.ts'
import { Shift } from '../src/game/shift.ts'
import { Follow } from '../src/camera.ts'
import { gameRenderer } from '../src/canvas.ts'
import { alibi } from './alibi.js'
import { events } from './events.js'
import { acting } from './acting.js'

async function start() {
  if (location.search.includes('events')) {
    // Fixed blink timing for repeated camera passes.
    let seed = 1093
    Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  }
  const follow = new Follow()
  const camera = follow.camera
  const scene = new T.Scene()
  const canvas = document.body.appendChild(document.createElement('canvas'))
  const renderer = gameRenderer(canvas)
  renderer.setSize(innerWidth, innerHeight)
  follow.resize(innerWidth, innerHeight)
  const models = await loadModels(() => {})
  const light = location.search.includes('light')
  const trial = light || location.search.includes('study')
  const art = await build(
    scene,
    renderer,
    camera,
    models,
    () => {},
    light ? 'light' : trial ? 'portrait' : 'original',
  )
  const faces = trial ? art.avatars.map((a) => a.face) : []
  await art.prepare(camera)
  const game = new Shift(8127)
  const time = 1734999236000
  const ids = Array.from({ length: 6 }, (_, i) => 'player' + i)
  for (const id of ids) game.join(id, time)
  for (const id of ids) game.press(id, { round: 0, key: 'ready', seq: 1, yaw: 0 }, time)
  const world = game.s
  const people = Object.values(world.players)
  if (people.length !== 6 || world.phase !== 'working')
    throw Error('Yard setup failed: ' + world.phase)
  Object.assign(world, { started: time - 60000, weather: 'sun', round: 201 })
  if (location.search.includes('events')) {
    window.frame = events({ art, people, camera, world, renderer, time })
    return
  }
  if (location.search.includes('alibi')) {
    window.frame = alibi({ art, people, faces, camera, world, renderer, time })
    return
  }
  const group = [
    [2.51, 16.46, 0],
    [-0.6, 14.77, 2.77],
    [5.51, 14.99, -2.76],
    [-2.85, 15.24, 1.24],
    [7.46, 15.48, -1.11],
    [1.01, 17.48, 2.85],
  ]
  const row = [
    [2.1, 10, Math.PI],
    [0.89, 9.8, 2.99],
    [3.34, 9.82, -2.94],
    [4.62, 9.43, -2.82],
    [-0.36, 9.48, 2.81],
    [5.84, 9.12, -2.74],
  ]
  renderer.info.autoReset = false
  window.frame = (view, seconds = 0) => {
    const chase = view === 'chase'
    const near = view === 'close'
    const dusk = view === 'dusk'
    const placement = chase ? group : row
    for (const [i, p] of people.entries()) {
      const [x, z, yaw] = placement[i]
      Object.assign(p, { x, z, face: yaw, yaw, aim: yaw })
    }
    world.now = time + seconds * 1000
    world.deadline = world.now + (dusk ? 42000 : 240000)
    follow.reset(people[0])
    follow.update(people[0], 0, people, undefined, world)
    if (!chase) {
      camera.position.set(near ? 2.23 : 2.63, near ? 1.39 : 1.61, near ? 11.17 : 14.16)
      camera.lookAt(near ? 2.13 : 2.68, near ? 1.422 : 1.03, 10)
      camera.updateMatrixWorld()
    }
    // Settle the heading filter before recording. Counters cover only the
    // final world draw and its directional shadow pass.
    for (let i = 0; i < 6; i++) art.update(world, people, world.now, 0.18, camera)
    const current = art.update(world, people, world.now, 1 / 60, camera)
    for (let i = 0; i < faces.length; i++) faces[i].apply(acting(seconds + i * 1.37))
    renderer.info.reset()
    renderer.render(current, camera)
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
  }
}
start().catch((e) => console.error(e.message, e.stack))
