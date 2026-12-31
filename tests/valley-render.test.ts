import assert from 'node:assert/strict'
import test from 'node:test'
import { Frustum, Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { winterSun } from '../src/air.ts'
import { alpine, summits } from '../src/alpine.ts'
import { icePatches } from '../src/game/ice.ts'
import { creek, elevation, groundElevation, onBridge, valley } from '../src/game/terrain.ts'
import { selectValley } from '../src/game/yard.ts'
import { valleyHorizon } from '../src/horizon.ts'
import { reflectionGap } from '../src/ice-mirror.ts'
import { riverSheet } from '../src/river.ts'
import { stride } from '../src/snow-grid.ts'
import { foothills, snowHeight } from '../src/snow.ts'

test('the rendered river follows the banks and level through every bend', (t) => {
  t.after(() => selectValley(0))
  // Flattening the pond or an icy meadow beside the river used to cut
  // through the bank and expose the edge of the higher water surface.
  const meadows = [1153, 2891, 4881, 6401, 6800, 9303]
  for (const seed of [0, 1, 7, 11, 22, 42, 186, 374, 491, ...meadows, 3871873900, 0xffff_ffff]) {
    selectValley(seed)
    const { river } = valley
    const mesh = riverSheet()
    const { position, uv } = mesh.attributes
    // The XY strip is pitched -90 degrees before placement.
    for (let i = 0; i < position.count; i += 2) {
      const z = creek.z - position.getY(i)
      const x0 = creek.x + position.getX(i),
        x1 = creek.x + position.getX(i + 1)
      const y = creek.h + position.getZ(i)
      assert(Math.abs((x0 + x1) / 2 - river.center(z)) < 1e-5)
      assert.equal(y, creek.h)
      assert.equal(position.getZ(i + 1), 0)
      assert(x0 < river.center(z) - river.width(z) && x1 > river.center(z) + river.width(z))
      assert(uv.getX(i) < 0 && uv.getX(i) === -uv.getX(i + 1))
      for (const x of [x0, x1]) {
        if (!onBridge(x, z))
          assert(groundElevation(x, z) > y + 0.2, `Thin river bank on seed ${seed} at ${x}, ${z}`)
      }
      if (i === 0 || i === position.count - 2) assert(groundElevation(river.center(z), z) > y + 0.2)
      const x = river.center(z)
      if (river.bank(x, z) <= 0 && !onBridge(x, z)) {
        // The underwater bed eases into the bank at the tapered tips.
        // The ice stays level even there and under full snow cover.
        if (river.bank(x, z) <= -0.65) assert.equal(groundElevation(x, z), creek.h - 0.65)
        assert.equal(elevation(x, z), creek.h)
        assert.equal(snowHeight(x, z, 1), creek.h)
      }
    }
    mesh.dispose()
  }
})

test('both shores and the land beyond the ends of a frozen river rise out of the valley', (t) => {
  t.after(() => selectValley(0))
  // Include a fen just over the west bank, inland outlets near the
  // square, frozen meadows and a river under the sled launch.
  for (const seed of [3871873900, 2888529120, 0, 1, 25, 157, 231, 324, 430, 739, 931, 1364, 2733]) {
    selectValley(seed)
    const { river, hills } = valley
    const { north, south, center, width, bridge } = river
    const above = (x: number, z: number) =>
      assert(hills(x, z) > creek.h + 0.55, 'raised river on seed ' + seed + ' at ' + x + ', ' + z)
    for (const sign of [-1, 1]) {
      assert(Math.abs(hills(bridge.x + sign * bridge.w, bridge.z) - bridge.h) < 1e-5)
      for (let z = north; z < south; z++)
        for (const d of [4, 8, 12]) above(center(z) + sign * (width(z) + d), z)
      const end = sign < 0 ? north : south
      if (width(end)) continue // Open water continues beyond the playable map.
      for (let i = -4; i <= 4; i++) {
        const a = (i * Math.PI) / 8
        for (const d of [4, 8, 12])
          above(center(end) + d * Math.sin(a), end + sign * d * Math.cos(a))
      }
    }
  }
})

test('rerolling replaces the light, skyline and terrain shade and keeps reflections in the square', (t) => {
  t.after(() => selectValley(0))
  const original = { sky: winterSun(), summits }
  function sample(seed: number) {
    selectValley(seed)
    const shade = valleyHorizon()
    assert.equal(shade.length, stride * stride)
    assert.deepEqual(winterSun().toArray(), valley.sun)
    // The ring starts on the shifted snow grid, never on a courtyard edge.
    const { x: cx, z: cz } = valley.frame
    for (const [x, z] of summits) assert(Math.hypot(x - cx, z - cz) > 72 * Math.SQRT2)
    for (const x of [cx - 72, cx + 72])
      for (const z of [cz - 72, cz + 72]) assert.equal(alpine(x, z), elevation(x, z))
    assert(icePatches.length > 2)
    for (const [i, { x, z }] of icePatches.entries()) {
      const y = elevation(x, z)
      assert.equal(snowHeight(x, z, 1), y)
      const feet = new Vector3(x, y, z)
      const eye = new Vector3(x, y + 4, z)
      assert.equal(reflectionGap(eye, feet, 2) < 1, i < 2)
    }
    return { summits, shade }
  }
  const a = sample(1),
    b = sample(7)
  assert.notDeepEqual(a.summits, b.summits)
  assert.notDeepEqual(a.shade, b.shade)
  assert.deepEqual(sample(1), a)
  selectValley(0)
  assert.deepEqual({ sky: winterSun(), summits }, original)
  assert.equal(icePatches.length, valley.pools.length)
  const mesh = riverSheet()
  assert(mesh.attributes.position.count > 4)
  mesh.dispose()
})

test('visible mountain faces stay inside a single draw across all four corners', (t) => {
  t.after(() => selectValley(0))
  const eye = new PerspectiveCamera(54, 16 / 9, 0.05, 240)
  const view = new Frustum()
  const matrix = new Matrix4()
  const point = new Vector3()
  for (const low of [false, true]) {
    selectValley(low ? 0 : 1)
    const { geometry, update } = foothills(low)
    const { position } = geometry.attributes
    const triangles = geometry.index!.array
    const size = geometry.drawRange.count
    assert.equal(size % 3, 0)
    const used = new Uint8Array(position.count)
    for (let i = 0; i < 12; i++) {
      const angle = (i * Math.PI) / 6
      eye.position.set(37, 6, -14)
      eye.lookAt(37 + Math.sin(angle), 6.08, -14 + Math.cos(angle))
      eye.updateMatrixWorld()
      view.setFromProjectionMatrix(
        matrix.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse),
      )
      update(view)
      const { start, count } = geometry.drawRange
      assert(count > 0 && count < size)
      assert(start + count <= triangles.length)
      used.fill(0)
      for (let k = start; k < start + count; k++) used[triangles[k]] = 1
      for (let k = 0; k < position.count; k++) {
        if (used[k]) continue
        assert(!view.containsPoint(point.fromBufferAttribute(position, k)))
      }
    }
    geometry.dispose()
  }
})
