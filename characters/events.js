// Staged subjects and close cameras. No expression keys in the timeline.
// Sample what the normal game actually sends to the lightweight heads.
import { MathUtils } from 'three'
import { bearing } from '../src/game/geometry.ts'
import { fire } from '../src/game/damage.ts'
import { spawnEnemy } from '../src/game/combat.ts'
import { queue, start } from '../src/game/machine.ts'
import { use } from '../src/game/interaction.ts'
import { mill, tree } from '../src/game/yard.ts'
import { targets } from '../src/faces/head.ts'

export function events({ art, people, camera, world, renderer, time }) {
  const [red, blue] = people
  const base = structuredClone(world)
  const caption = document.createElement('div')
  caption.style.cssText =
    'position:fixed;bottom:4%;left:50%;transform:translateX(-50%);padding:12px 26px 14px;background:#111e2aed;border:2px solid #d49b5d;border-radius:10px;color:#fff5dc;box-shadow:0 3px 10px #32150944;font:bold 26px Georgia,serif;text-shadow:1px 2px 3px #161523'
  const label = document.createElement('span')
  label.style.cssText =
    'color:#ffd890;letter-spacing:2px;text-transform:uppercase;font:bold 16px system-ui;margin-right:20px;vertical-align:3px'
  const cue = document.createElement('span')
  caption.append(label, cue)
  document.body.append(caption)
  const rig = art.avatars[red.i].face
  const apply = rig.apply
  let mood
  rig.apply = (frame) => {
    mood = frame.eyes[targets.indexOf('Wink')] > 0.45 ? 'Wink' : frame.name
    apply(frame)
  }
  function place(p, x, z, yaw) {
    Object.assign(p, { x, z, yaw, aim: yaw, face: yaw })
  }
  function lens(x, y, z, tx, ty, tz, fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(x, y, z)
    camera.lookAt(tx, ty, tz)
    camera.updateMatrixWorld()
  }
  let shot = -1
  let wolf
  const cuts = [0, 90, 201, 303]
  return (frame) => {
    const index = cuts.findLast((f) => frame >= f)
    const t = frame - index
    const first = index !== shot
    if (first) {
      shot = index
      for (const p of [red, blue]) Object.assign(p, base.players[p.id])
      Object.assign(world, structuredClone(base), {
        players: index === 0 ? { [red.id]: red, [blue.id]: blue } : { [red.id]: red },
        enemies: [],
        crows: [],
        round: world.round + 1,
      })
      art.reset(true)
    }
    world.now = time + (frame * 1000) / 30
    world.deadline = world.now + 117000
    const actors = Object.values(world.players)
    const slide = MathUtils.smoothstep(t, 0, 82)
    if (index === 0) {
      place(red, 2, 10, Math.PI - 0.39)
      place(blue, 3.33, 11.03, -0.9)
      blue.yaw = bearing(blue, red) + 1.52 * (1 - MathUtils.smoothstep(t, 8, 20))
      blue.face = blue.yaw
      lens(
        2.35 + 0.23 * slide,
        1.418,
        13.32 - 0.78 * slide,
        2.784 - 0.289 * slide,
        1.336,
        10.41,
        29,
      )
      label.textContent = 'Eye contact'
      cue.textContent = t < 18 ? 'Blue looks away' : 'Blue looks back'
    } else if (index === 90) {
      place(red, 2.52, 10, Math.PI - 0.18)
      red.hand = { kind: 'bow', id: 202 }
      if (t === 13) {
        wolf = spawnEnemy(world, 'wolf', { x: 4.67, z: 14.22 })
        wolf.hp = 1
      }
      if (t === 65) {
        red.yaw = bearing(red, wolf)
        fire(world, red, 'bow')
        if (wolf.hp) throw Error('Missed the wolf')
      }
      lens(2.63, 1.347, 11.76 - 0.28 * slide, 2.52, 1.411, 10, 39)
      label.textContent = 'In the yard'
      cue.textContent =
        t < 13 ? 'On watch' : t < 65 ? 'A wolf comes into view' : 'The last arrow lands'
    } else if (index === 201) {
      place(red, mill.x, mill.z + 1.75, 0)
      if (t === 20) {
        world.stock.wood = 0
        queue(world, 'car', 1, red)
      }
      if (t === 63) {
        world.stock.wood = 2
        start(world)
        if (!world.mill.running) throw Error('Mill did not start')
      }
      lens(mill.x + 0.735 - 0.287 * slide, 1.32, mill.z + 0.44, mill.x, 1.429, red.z, 43)
      label.textContent = 'At the mill'
      cue.textContent = t < 20 ? 'Choosing a toy' : t < 63 ? 'Out of wood' : 'Back to work'
    } else {
      place(red, tree.x, tree.z + 2.5, 0)
      if (t === 0) red.hand = { kind: 'car', id: ++world.serial, wrap: 'ribbon' }
      if (t === 32) {
        use(red, world)
        if (red.activity?.kind !== 'deliver') throw Error('Delivery failed')
      }
      lens(
        tree.x - 1.06 + 0.59 * slide,
        1.207 + 0.195 * slide,
        tree.z + 0.53 + 0.693 * slide,
        tree.x,
        1.132 + 0.32 * slide,
        red.z,
        39,
      )
      label.textContent = 'Under the tree'
      cue.textContent = t < 32 ? 'One last present' : 'Delivered'
    }
    if (first) for (let i = 0; i < 7; i++) art.update(world, actors, world.now, 0.16, camera)
    renderer.render(art.update(world, actors, world.now, 1 / 30, camera), camera)
    return mood
  }
}
