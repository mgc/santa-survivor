import type { ChaseCamera } from './camera.ts'
import { clear } from './game/movement.ts'
import { blastPreview, grenades } from './blast.ts'
import { assault } from './coal.ts'
import { powder } from './powder.ts'
import { visibility } from './visibility.ts'
import { crows } from './crows.ts'
import { visitor } from './visitor.ts'
import * as T from 'three'
import { spawn } from './game/yard.ts'
import { live, type World } from './game/world.ts'
import type { Vec } from './game/geometry.ts'
import type { Elf } from './game/player.ts'
import { elevation } from './game/terrain.ts'
import { Models } from './models.ts'
import { createEnvironment } from './environment.ts'
import { effects } from './effects.ts'
import { tracks } from './tracks.ts'
import { goods, marker } from './goods.ts'
import { elf } from './elf.ts'
import { holiday } from './holiday.ts'
import { finales } from './endings.ts'

export async function build(
  scene: T.Scene,
  renderer: T.WebGLRenderer,
  progress: (fraction: number) => void,
) {
  renderer.localClippingEnabled = true
  const m = new Models()
  const fx = effects(scene)
  await m.load(['kit', 'beasts', 'shore'], progress)
  const trail = tracks(renderer, scene, fx.step)
  const environment = createEnvironment(scene, m, renderer, trail.texture)
  m.flush(scene)
  const avatars = spawn.map((_, i) => elf(scene, m, i))
  const outlines = avatars.map((a) => visibility(m, a.root))
  const props = goods(scene, m),
    ring = marker(scene)
  const hand = new T.Vector3()
  const enemies = visitor(scene, m, hand)
  const flock = crows(scene, m)
  const assaultFX = assault(scene)
  const blast = blastPreview(scene)
  const inFlight = grenades(scene, m)
  const powderFX = powder(scene)
  const endings = finales(scene, m)
  const vacation = holiday(m)
  return {
    // Some drivers defer pipeline setup until the first actual draw, even
    // after compileAsync. Pay that cost during loading on one hidden pixel.
    prepare(camera: T.Camera) {
      trail.prepare()
      powderFX.prepare(camera)
      assaultFX.prepare(camera)
      const previous = renderer.getScissor(new T.Vector4())
      const scissor = renderer.getScissorTest()
      try {
        renderer.setScissor(0, 0, 1, 1)
        renderer.setScissorTest(true)
        renderer.render(scene, camera)
      } finally {
        renderer.setScissor(previous)
        renderer.setScissorTest(scissor)
        powderFX.reset()
        assaultFX.reset()
        trail.reset()
      }
    },
    silence: fx.silence,
    reset(dawn: boolean) {
      if (dawn) {
        avatars.forEach((a) => a.reset())
        trail.reset()
        environment.reset()
      }
      fx.reset(dawn)
      assaultFX.reset()
      powderFX.reset()
    },
    update(s: World, people: Elf[], now: number, dt: number, camera: ChaseCamera, guide?: Vec) {
      const age = Math.max(0, now - s.started) / 1000
      fx.update(s, people, now, dt, camera)
      powderFX.update(s, now, camera)
      // The cabin fills the screen. Keep its sounds, votes and frost moving
      // without rendering the entire hidden valley behind it.
      if (s.phase === 'snowflake') return null
      if (s.phase === 'vacation') return vacation(people, age, camera)
      const { cinema, actors } = endings(s, people, age, camera)
      const me = s.phase === 'defeat' ? actors[0] : people[0]
      if (cinema) m.eyeTarget.value.set(0, 0, -4.11)
      else
        m.eyeTarget.value
          .set(me.x, elevation(me.x, me.z) + me.y + 1, me.z)
          .applyMatrix4(camera.matrixWorldInverse)
      if (cinema) {
        m.wall.normal.set(0, 1, 0)
        m.wall.constant = camera.far
      } else m.wall.copy(camera.wall)
      environment.update(s, actors, now, dt, camera)
      m.shadows.begin(camera.position.x, camera.position.z)
      enemies(s, now, dt, me, cinema)
      flock(cinema ? [] : s.crows, now, me)
      blast(s, me)
      inFlight(s, now)
      const boss = s.phase === 'siege' ? s.enemies.find((e) => e.kind === 'santa') : undefined
      assaultFX.update(s, now, boss, hand, camera)
      const danger = boss && Math.hypot(me.x - boss.x, me.z - boss.z) < 12.58
      avatars.forEach((a, i) => {
        a.root.visible = false
        outlines[i](i === me.i && !!danger)
      })
      props.begin()
      props.update(s, me, now, dt, fx.delivered)
      for (const p of actors) {
        const rig = avatars[p.i]
        if (!cinema && p.i !== me.i && m.hidden(p) && !clear(me, p, undefined, s)) continue
        // The simulation puts the axe away on a successful chop. Let the
        // stroke connect first, then lift the actual logs into both hands.
        const tool =
          p.hand?.kind === 'bundle' && now - p.chopAt < 293
            ? p.pack.find(
                (t) =>
                  t?.kind ===
                  (p.hand?.kind === 'bundle' && p.hand.items[0] === 'wood' ? 'axe' : 'pickaxe'),
              )
            : undefined
        const toss = s.grenades.find((g) => g.owner === p.id)
        const item =
          toss && now < toss.releaseAt && p.hp
            ? { kind: 'grenade' as const, id: toss.id }
            : (tool ?? p.hand)
        rig.update(
          p,
          now,
          dt,
          actors,
          item,
          s.phase === 'freedom' ? age : null,
          live(s) ? trail.stamp : undefined,
          s.owned.includes('shoes'),
          p.sled ? props.runner(p.sled) : undefined,
          s.phase === 'defeat' ? age : undefined,
          s.phase === 'working' && s.fold?.owner === p.id ? s.fold : undefined,
          toss?.releaseAt,
        )
        if (item) props.inHand(item, rig.load)
      }
      if (live(s) || s.blood.length) trail.update(s, now, dt)
      props.finish()
      m.shadows.render(renderer)
      ring(now, live(s) ? guide : undefined)
      return scene
    },
  }
}
