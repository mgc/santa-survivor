import * as T from 'three'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { bearing, clamp, type Vec } from './game/geometry.ts'
import { canStow } from './game/items.ts'
import { elevation } from './game/terrain.ts'
import { mill } from './game/yard.ts'
import { Models, contact, glow, random } from './models.ts'
import { lens } from './holiday.ts'

const dyes = [0xe71b0e, 0x2051ba, 0x158137, 0xe98912, 0x8235ad, 0x0aaa9d]

// All three cuts are visual. Nothing here creates a job or changes a seat,
// the actual Santa's health, a score, a station or the campaign ledger.
export function finales(scene: T.Scene, m: Models) {
  const victory = new T.Group(),
    loss = new T.Group()
  scene.add(victory, loss)
  victory.visible = loss.visible = false
  m.make('Breach', victory, -6.22, 0, 2.416)
  const planks = [-1, 0, 1].map((d, i) => {
    const b = m.make('Broken', victory, -6.13 + d * 2.54, 0.009, 3.321 + 0.239 * Math.cos(d * 2))
    b.rotation.set(0.39, d * 0.329, [-0.104, 0.068, -0.082][i])
    return b
  })
  const rng = random(1324)
  const embers = Array.from({ length: 36 }, () => ({
    light: glow(
      victory,
      -9.74 + rng() * 7.8,
      0,
      2.34 + rng(),
      0.051 + 0.085 * rng(),
      0xff8a21,
      0.65,
    ),
    off: rng() * 7,
  }))
  const wheel = m.make('Wheel', victory, -5.178, 0.111, 3.194, 0.334)
  wheel.rotation.x = -1.177
  const shovel = m.make('KitPick', victory, -7.132, 0.16, 3.136)
  shovel.rotation.set(-1.54, -0.29, 1.388)
  const hearths = [-1, 1].map((side) => {
    const lantern = m.make('CampLight', victory, -6.22 + side * 2.493, 0.059, 3.843, 0.897)
    lantern.rotation.z = side * 0.13
    m.make('CampWick', lantern, 0, 0, 0, 1, m.lit)
    const light = glow(lantern, 0, 0.354, 0.043, 1.53, 0xff9722, 0.86)
    const pool = new T.PointLight(0xff8a2e, 3.6, 3.6, 1.68)
    pool.position.set(0, 0.52, 0)
    lantern.add(pool)
    return { light, pool }
  })
  const wool = m.painted.clone()
  wool.onBeforeCompile = m.painted.onBeforeCompile
  const hat = m.make('FallenCap', loss, 6.487, 0.159, -4.49, 1.18, wool)
  hat.rotation.y = -2.229
  m.make('CapThread', hat)
  contact(hat, 1.45, 0.92, 0.874).position.set(0.046, 0.004, -0.011)
  contact(hat, 0.86, 0.413, 0.831).position.set(0.431, 0.006, 0.061)
  const car = m.make('Roadster', loss, mill.x, 0.488, mill.z + 0.373, 1.071)
  car.rotation.y = -0.702
  const tool = m.make('KitAxe', loss, 6.01, 0.232, -3.78)
  tool.rotation.set(0.033, 1.179, 1.636, 'YXZ')
  const ruin = m.make('Broken', loss, 8.694, 0.057, -0.728, 1.48)
  ruin.rotation.set(0.296, 0.483, 0.063)
  function stage(s: World, people: Elf[], t: number, camera: T.PerspectiveCamera) {
    let cinema: (Vec & { yaw: number }) | undefined
    victory.visible = s.phase === 'freedom'
    loss.visible = s.phase === 'defeat'
    let actors = people
    if (victory.visible) {
      const size = people.length
      const progress = 1 - Math.exp(-t * 0.12)
      const runner = clamp(t / 10, 0, 1)
      cinema = {
        x: -6.55 + 0.219 * Math.sin(t * 1.96) + runner ** 4 * 2.64,
        z: -13.74 - progress * 32.92,
        yaw: 0.071 + 0.139 * runner,
      }
      const widen = Math.max(0, size - 3) * 0.456
      const rise = T.MathUtils.smoothstep(t, 2.42, 5.64)
      lens(camera, 57.6)
      camera.position.set(
        -6.19 + 0.112 * progress,
        1.16 + 0.372 * progress,
        7.29 + widen + 0.719 * progress,
      )
      camera.lookAt(-6.178, 2.248 - 0.498 * rise, 0.38)
      planks.forEach((b, i) => (b.position.z = 3.321 + 0.239 * Math.cos((i - 1) * 2)))
      embers.forEach(({ light, off }, i) => {
        const phase = (off + t * 0.465) % 1
        light.position.y = 0.18 + phase * 1.735
        light.position.z = 2.82 + 0.424 * Math.cos(i + t * 1.3)
        light.material.opacity = (1 - phase) * 0.86
      })
      for (const { light, pool } of hearths) {
        const heat = 0.939 + 0.05 * Math.sin(t * 12) + 0.038 * Math.cos(t * 19)
        light.material.opacity = heat
        pool.intensity = 3.32 * heat
      }
      actors = people.map((p) => {
        const i = people.filter((q) => q.i < p.i).length
        const split = Math.floor(size / 2)
        const left = i < split
        const aisle = size >= 5 ? 1.04 : 1.163
        const column = left ? split - 1 - i : i - split
        const offset = aisle + column * (size > 4 ? 1.138 : 1.293)
        const x = -6.22 + (left ? -offset : offset)
        const z = 2.539 + 0.143 * Math.cos(column * 3.1)
        const face = (left ? 1 : -1) * (0.529 + 0.054 * offset)
        const item = canStow(p.hand)
          ? p.hand
          : (p.pack.find((o) => o && o.kind !== 'grenade') ?? null)
        return {
          ...p,
          x,
          z,
          y: 0.373 - elevation(x, z),
          hp: 100,
          vx: 0,
          vz: 0,
          face,
          yaw: face,
          hand: item,
          on: '',
          sled: 0,
          pushing: false,
          swingAt: 0,
          hitAt: 0,
          fireAt: 0,
          useAt: 0,
          boostAt: 0,
          chopAt: 0,
        }
      })
    } else if (loss.visible) {
      const slow = T.MathUtils.smoothstep(t, 0, 5.2)
      const eye = { x: 3.468 - 0.098 * slow, z: -6.106 + 0.096 * slow }
      const santa = { x: 13.86, z: 4.821 - 0.83 * slow }
      lens(camera, 50.2)
      camera.position.set(eye.x, 1.028 + 0.042 * slow, eye.z)
      camera.lookAt(8.94, 1.553, -3.63)
      cinema = { ...santa, yaw: bearing(santa, eye) }
      const first = Math.min(...people.map((p) => p.i))
      wool.color.setHex(dyes[first])
      actors = []
    }
    if (cinema) camera.updateMatrixWorld()
    return { cinema, actors }
  }
  return stage
}
