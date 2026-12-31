import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { cabinOffset } from '../src/game/outpost.ts'
import { mapCenter } from '../src/game/terrain.ts'
import { selectValley, tree } from '../src/game/yard.ts'
import { groundLight } from '../src/groundlight.ts'
import { trailLamps, trailLight } from '../src/lamp-light.ts'
import { snowFrame } from '../src/snow-frame.ts'

test('contact shadows, trail lamps and the cabin window stay over their world positions after rerolls', (t) => {
  t.after(() => selectValley(0))
  const original = snowFrame()
  const originalCenter = [mapCenter.x, mapCenter.z]
  for (const seed of [38, 180, 0]) {
    selectValley(seed)
    assert.deepEqual(original.value.toArray(), originalCenter)
    const { x, z } = mapCenter
    assert.deepEqual(snowFrame().value.toArray(), [x, z])
    const light = groundLight()
    light.paint({ batches: new Map() })
    const trail = trailLight()
    function texel(texture: T.DataTexture, u: number, v: number) {
      const { width: w } = texture.image
      return Math.floor(((u - x + 72) * w) / 144) + w * Math.floor(((v - z + 72) * w) / 144)
    }
    const { data } = light.texture.image
    assert(data && trail.image.data)
    assert(data[2 * texel(light.texture, tree.x, tree.z)] > 200)
    for (const p of trailLamps) {
      const nearest = new T.Vector3().fromArray(trail.image.data, 4 * texel(trail, p.x, p.z))
      assert(nearest.distanceTo(p) < 1e-4)
      assert(data[2 * texel(light.texture, p.x, p.z) + 1] > 200)
    }
    // Two lit diamonds straddle the dark central mullion of the window.
    const glow = (u: number) => data[2 * texel(light.texture, cabinOffset + u, -0.43) + 1]
    const center = glow(-15.65)
    assert(glow(-16.4) > center + 25 && glow(-14.87) > center + 25)
    light.texture.dispose()
    trail.dispose()
  }
})
