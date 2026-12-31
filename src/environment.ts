import type { ChaseCamera } from './camera.ts'
import type * as T from 'three'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { snowCover, squall, weatherNow } from './game/snowpack.ts'
import { progress, starLit } from './game/orders.ts'
import type { Models } from './models.ts'
import { groundLight } from './groundlight.ts'
import { snow } from './snow.ts'
import { spindrift } from './spindrift.ts'
import { lighting } from './light.ts'
import { landscape, pickups } from './land.ts'
import { yule } from './yule.ts'
import { spruceAtlas } from './spruce-atlas.ts'
import { factory } from './factory.ts'
import { resources, landmarks } from './trails.ts'

export async function createEnvironment(
  scene: T.Scene,
  m: Models,
  renderer: T.WebGLRenderer,
  trackTexture: T.Texture,
  terrainReady: () => Promise<void>,
) {
  const illumination = lighting(scene, renderer, m)
  const contact = groundLight()
  const ground = snow(scene, trackTexture, m, contact.texture, m.shadows, m.mirror)
  await terrainReady()
  const blowing = spindrift(scene, m, ground.maps.layer)
  const atlas = spruceAtlas(m)
  const scenery = landscape(scene, m, atlas)
  const supplies = resources(scene, m)
  const valley = landmarks(scene, m, contact.texture, trackTexture)
  const workshop = factory(scene, m)
  const tree = yule(scene, m)
  const starter = pickups(scene, m)
  contact.paint(m)
  let fraction = 0
  return {
    dispose() {
      m.sunlight?.dispose()
      atlas.dispose()
      contact.texture.dispose()
      ground.maps.frost.dispose()
      ground.maps.layer.map.dispose()
    },
    prepare() {
      atlas.prepare(renderer)
      illumination.prepare()
      if (!m.low) m.sunlight?.prepare(renderer)
    },
    maps: ground.maps,
    iceTile: ground.iceTile,
    treeLight: tree.light,
    setLow(materials?: Parameters<typeof ground.setLow>[0]) {
      const low = !!materials
      ground.setLow(materials)
      scenery.setLow(low)
      tree.setLow(low)
    },
    shapeSnow: ground.shape,
    reset() {
      fraction = 0
      m.reeds.clear()
      ground.maps.layer.roll.value.set(0, 0, 0, 0)
    },
    update(s: World, people: Elf[], now: number, dt: number, camera: ChaseCamera) {
      const me = people[0]
      if (!me) return
      fraction += (progress(s) - fraction) * (1 - Math.exp(-5.6 * dt))
      m.daylight.value = 1 - illumination.update(s, me, now, camera)
      const intensity = squall(s, now)
      const weather = weatherNow(s, now)
      m.breeze.value.set(
        (now * 0.00053) % (2 * Math.PI),
        weather === 'storm' ? 0.025 + 0.016 * intensity : weather === 'snow' ? 0.025 : 0.014,
      )
      m.sceneryEye.set(camera.position.x, camera.position.z)
      m.powder.value = snowCover(s, now)
      m.reeds.update(people, dt)
      ground.maps.layer.advance(me, dt, !m.low && !!m.powder.value && !me.footwear)
      ground.update(camera, m.powder.value, me)
      blowing(now, dt, intensity)
      scenery(camera, me, now, s)
      supplies(s, me, now, camera.position)
      valley(now, me, camera.position, s)
      workshop(s, now, dt, camera, me)
      tree(camera, starLit(s), fraction, now, s.phase === 'siege' || s.phase === 'defeat')
      starter(s)
      if (!m.low) m.sunlight?.update(renderer, m.sun, s, now)
    },
  }
}

export type Environment = Awaited<ReturnType<typeof createEnvironment>>
