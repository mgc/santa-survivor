import * as T from 'three'
import { tree, mill, bays, spawn } from './game/yard.ts'
import { tune } from './game/rules.ts'
import { clamp } from './game/geometry.ts'
import { type Elf } from './game/player.ts'
import { type World } from './game/world.ts'
import { Models, contact } from './models.ts'
import { lighting } from './light.ts'
import { snow } from './snow.ts'
import { tracks } from './tracks.ts'
import { factory } from './factory.ts'
import { landscape, pickups, yule } from './land.ts'
import { effects } from './effects.ts'
import { visitor } from './visitor.ts'
import { elf } from './elf.ts'

export async function build(scene: T.Scene, renderer: T.WebGLRenderer) {
  const m = new Models()
  await m.load()
  const light = lighting(scene, renderer)
  const fx = effects(scene)
  const trail = tracks(renderer, scene, fx.step)
  snow(scene, trail.texture, m.paint)
  landscape(scene, m)
  const shop = factory(scene, m)
  const shadow = visitor(scene, m, renderer)
  const star = yule(scene, m)
  const supplies = pickups(scene, m)
  m.flush(scene)
  const avatars = spawn.map((_, i) => elf(scene, m, i))
  const toys = new Map<number, T.Mesh>()
  const shades = new Map<number, ReturnType<typeof contact>>()
  function shade(id: number) {
    if (!shades.has(id)) shades.set(id, contact(scene, 1.92, 1.07, 0.9))
    return shades.get(id)!
  }
  function car(
    id: number,
    parent: T.Object3D,
    x: number,
    y: number,
    z: number,
    scale: number,
    angle: number,
  ) {
    let toy = toys.get(id)
    if (!toy) {
      toy = m.make('Roadster', parent)
      toys.set(id, toy)
    }
    if (toy.parent !== parent) parent.add(toy)
    toy.visible = true
    toy.position.set(x, y, z)
    toy.scale.setScalar(scale)
    toy.rotation.set(0, angle, 0)
    return toy
  }
  return {
    reset() {
      avatars.forEach((a) => a.reset())
      trail.reset()
      fx.reset()
      for (const o of toys.values()) o.removeFromParent()
      toys.clear()
      for (const o of shades.values()) {
        o.removeFromParent()
        o.geometry.dispose()
        o.material.dispose()
      }
      shades.clear()
    },
    update(s: World, people: Elf[], now: number, dt: number, yaw: number, camera: T.Camera) {
      const animationTime = s.ended || now
      const { win, night } = light(s, now)
      m.daylight.value = Math.max(win, 1 - night)
      m.eyeTarget.value.set(people[0].x, 1, people[0].z).applyMatrix4(camera.matrixWorldInverse)
      fx.update(s, people, now, dt)
      shadow(s, now)
      trail.update(people, dt)
      avatars.forEach((a) => (a.root.visible = false))
      for (const o of toys.values()) o.visible = false
      shades.forEach((o) => (o.visible = false))
      for (const p of people) {
        const avatar = avatars[p.i]
        avatar.update(
          p,
          now,
          dt,
          people.find((q) => q !== p),
        )
        if (p.toy) car(p.toy.id, avatar.load, 0, 0.038, 0, 0.891, 0)
      }
      const machine = s.machines.mill
      if (machine.output) car(machine.output.id, scene, mill.x, 0.334, mill.z + 0.373, 1.12, 0)
      if (machine.finish && animationTime > machine.finish - 900) {
        const f = clamp(1 - (machine.finish - animationTime) / 900, 0, 1)
        car(s.total + 1, scene, mill.x, 0.566 - 0.232 * f, mill.z - 0.426 + 0.799 * f, 1.12, 0)
      }
      for (const drop of s.dropped) {
        const f = clamp((now - drop.at) / tune.flight, 0, 1)
        const x = T.MathUtils.lerp(drop.from.x, drop.x, f),
          z = T.MathUtils.lerp(drop.from.z, drop.z, f)
        const mark = shade(drop.toy.id)
        mark.visible = true
        mark.position.set(x, 0.052, z)
        mark.material.opacity = 0.34 + f * 0.5
        const toy = car(
          drop.toy.id,
          scene,
          x,
          (1 - f) * 1.14 + Math.sin(f * Math.PI) * 0.781 + 0.028,
          z,
          1.22,
          0.78 * f,
        )
        toy.rotation.z = 0.61 * Math.sin(f * Math.PI * 2)
      }
      s.parked.forEach(({ id }, i) => {
        const [x, z, yaw] = bays[i]
        const toy = car(id, scene, tree.x + x, 0.025, tree.z + z, 1.58, yaw)
        fx.delivered(id, toy.position)
        const mark = shade(id)
        mark.visible = true
        mark.position.copy(toy.position)
        mark.position.y = 0.047
        mark.material.opacity = 0.84
      })
      star(yaw, win, people[0])
      supplies(s.patches.wood.length, s.patches.berry.length)
      shop(machine, s.total, animationTime, s.ended ? 0 : dt)
    },
  }
}
