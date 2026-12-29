import * as T from 'three'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { clamp, type Vec } from './game/geometry.ts'
import { canStow } from './game/items.ts'
import { elevation } from './game/terrain.ts'
import { aftermath } from './aftermath.ts'
import type { ChaseCamera } from './camera.ts'
import { Models, glow, random } from './models.ts'
import { lens } from './holiday.ts'

// All three cuts are visual. Nothing here creates a job or changes a seat,
// the actual Santa's health, a score, a station or the campaign ledger.
export function finales(scene: T.Scene, m: Models, yardLights: [T.PointLight, T.PointLight]) {
  const defeat = aftermath()
  const victory = new T.Group()
  scene.add(victory)
  victory.visible = false
  const beam = m.make('Breach', victory, -6.22, 0, 2.416)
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
  function stage(s: World, people: Elf[], t: number, camera: ChaseCamera) {
    let cinema: (Vec & { yaw: number }) | undefined
    victory.visible = s.phase === 'freedom'
    // Three keys programs by light count. Trade the off-camera tree and
    // idle attack flash for the two lanterns without recompiling the yard.
    for (const light of yardLights) light.visible = !victory.visible
    let actors = people
    if (victory.visible) {
      const size = people.length
      // The fallen gate seats three per side. Extend the timber under
      // each extra column, leaving the central gap for Santa's retreat.
      beam.scale.x = 1 + Math.max(0, Math.ceil(size / 2) - 3) * 0.32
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
    } else if (s.phase === 'defeat') {
      actors = defeat(s, people[0], t, camera)
    }
    if (cinema) camera.updateMatrixWorld()
    return { cinema, actors }
  }
  return stage
}
