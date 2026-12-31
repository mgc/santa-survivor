import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { coarseStep, dense, side, snowGrid, stride } from '../src/snow-grid.ts'
import { icePatches, nearIce } from '../src/game/ice.ts'
import { mapCenter } from '../src/game/terrain.ts'
import { selectValley } from '../src/game/yard.ts'

const powder = new T.MeshLambertMaterial()
const ice = new T.MeshLambertMaterial()
function landscape() {
  const scene = new T.Scene()
  const grid = snowGrid(scene, powder, ice)
  for (const { tiles, position } of grid.rows) {
    for (const { x, z, column, bounds } of tiles) {
      bounds.min.set(x - side / 2, -1, z - side / 2)
      bounds.max.set(x + side / 2, 1, z + side / 2)
      for (let j = 0; j <= dense; j++)
        for (let i = 0; i <= dense; i++) {
          const u = x + (i / dense - 0.5) * side
          const v = z + (j / dense - 0.5) * side
          position.setXYZ(j * stride + column * dense + i, u, Math.sin(v * 1.4) * Math.cos(u), v)
        }
    }
  }
  grid.finish()
  return { grid, scene }
}
const { grid, scene } = landscape()

test('the fine patch follows boots into the shifted valley on both graphics settings', (t) => {
  t.after(() => selectValley(0))
  const camera = new T.PerspectiveCamera()
  for (const seed of [38, 180]) {
    selectValley(seed)
    const { grid, scene } = landscape()
    const { x, z } = mapCenter
    const tiles = grid.rows.flatMap((row) => row.tiles)
    assert.equal(tiles[0].bounds.min.x, x - 72)
    assert.equal(tiles.at(-1)!.bounds.max.z, z + 72)
    for (const p of icePatches) {
      const tile = tiles.find(
        (t) => Math.abs(t.x - p.x) <= side / 2 && Math.abs(t.z - p.z) <= side / 2,
      )
      assert.equal(tile?.mesh.material, ice)
    }
    const focus = new T.Vector3(x + Math.sign(x) * 62, 0, z + 61)
    for (const low of [false, true]) {
      grid.setLow(low ? { snow: powder, ice } : undefined)
      grid.update(camera, 1, focus)
      const region = new T.Box3()
      for (const o of scene.children.slice(tiles.length)) {
        if (!o.visible || !(o instanceof T.Mesh)) continue
        const g: T.BufferGeometry = o.geometry
        g.computeBoundingBox()
        const box = g.boundingBox!
        const center = box.getCenter(new T.Vector3())
        assert.equal(center.x, g.boundingSphere!.center.x)
        assert.equal(center.z, g.boundingSphere!.center.z)
        region.union(box)
      }
      assert(region.containsPoint(focus))
    }
  }
})

test('the fast slope pass matches Three before smoothing the seam between strips', () => {
  const { position, normal, tiles } = grid.rows[0]
  const reference = new T.BufferGeometry().setAttribute('position', position)
  reference.setIndex(tiles[0].base.index)
  reference.computeVertexNormals()
  const seam = dense * stride * 3
  assert.deepEqual(
    normal.array.subarray(0, seam),
    reference.attributes.normal.array.subarray(0, seam),
  )
})

test('snow shares its normals across strips and reserves headroom for both parts of a print', () => {
  for (const { row, tiles, normal, position } of grid.rows) {
    assert.equal(position.count, stride * (dense + 1))
    assert(position.count < 65536)
    for (const { bounds, mesh } of tiles) {
      assert(bounds.min.y <= -1.088 && bounds.max.y >= 1.039)
      assert.equal(mesh.geometry.attributes.position, position)
      assert.equal(mesh.geometry.attributes.normal, normal)
      assert.equal(mesh.geometry.hasAttribute('margin'), mesh.material === ice)
    }
    if (!row) continue
    const above = grid.rows[row - 1]
    const last = dense * stride * 3
    assert.deepEqual(normal.array.slice(0, stride * 3), above.normal.array.slice(last))
    for (let i = 0; i < stride; i++) assert(normal.getY(i) > 0)
  }
})

test('a turn, zoom or long move draws each visible square once with the right ice and detail', () => {
  const camera = new T.PerspectiveCamera(57, 16 / 9, 0.055, 295)
  const indices = new Set<T.BufferAttribute>()
  let runs = 0,
    squares = 0
  for (const [x, z, yaw] of [
    [0, 12, 0],
    [40, -81, 1.5],
    [-9, -9, -2.2],
    [-36, 44, 0],
    [0, 12, 0],
  ]) {
    camera.position.set(x, 5, z)
    camera.rotation.set(-0.33, yaw, 0, 'YXZ')
    camera.aspect = z < 0 ? 0.67 : 16 / 9
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    grid.update(camera)
    const v = new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    )
    const frustum = new T.Frustum().setFromProjectionMatrix(v)
    for (const { tiles } of grid.rows) {
      const drawn = tiles.map(() => 0)
      for (const { column, mesh } of tiles) {
        if (!mesh.visible) continue
        runs++
        const index = mesh.geometry.index!
        indices.add(index)
        const { start, count } = mesh.geometry.drawRange
        const length = index.count / tiles.length
        assert.equal(start, column * length)
        assert.equal(count % length, 0)
        for (let i = column; i < column + count / length; i++) {
          const p = tiles[i]
          drawn[i]++
          assert.equal(mesh.material, nearIce(p.x, p.z, side / 2) ? ice : powder)
          assert.equal(length / 3, Math.hypot(p.x - x, p.z - z) < 27 ? 14112 : 2016)
        }
      }
      for (const p of tiles) {
        const visible = Math.hypot(p.x - x, p.z - z) < 153 && frustum.intersectsBox(p.bounds)
        assert.equal(drawn[p.column], Number(visible))
        squares += drawn[p.column]
      }
    }
  }
  assert(runs < squares)
  assert.equal(indices.size, 2)
  // Check winding, area and every edge sample on both sides of a LOD join.
  for (const index of indices) {
    assert(index.array instanceof Uint16Array)
    const perTile = index.count / grid.rows[0].tiles.length
    for (let start = 0; start < index.count; start += perTile) {
      const rim = new Set<number>()
      const left = (start / perTile) * dense
      let area = 0
      for (let i = start; i < start + perTile; i += 3) {
        const a = index.getX(i),
          b = index.getX(i + 1),
          c = index.getX(i + 2)
        for (const j of [a, b, c]) {
          const x = (j % stride) - left,
            z = Math.floor(j / stride)
          assert(x >= 0 && z >= 0 && x <= dense && z <= dense)
          if (!x || !z || x === dense || z === dense) rim.add(j)
        }
        const dz = (n: number) => Math.floor(n / stride) - Math.floor(a / stride)
        const twice =
          dz(b) * ((c % stride) - (a % stride)) - dz(c) * ((b % stride) - (a % stride))
        assert(twice > 0)
        area += twice / 2
      }
      assert.equal(area, dense * dense)
      assert.equal(rim.size, 4 * dense)
    }
  }
})

test('Low joins uniformly sampled tiles and restores both ice and fine snow on the same view', () => {
  const camera = new T.PerspectiveCamera(57, 16 / 9, 0.055, 44)
  camera.position.set(0, 4, 18)
  camera.rotation.x = -0.3
  camera.updateMatrixWorld()
  const visible = () => {
    grid.update(camera)
    return grid.rows.flatMap(({ tiles }) =>
      tiles
        .filter((t) => t.mesh.visible)
        .map(({ mesh }) => [
          mesh.material.id,
          mesh.geometry.index!.id,
          mesh.geometry.drawRange.start,
          mesh.geometry.drawRange.count,
        ]),
    )
  }
  const high = visible()
  const snow = new T.MeshLambertMaterial()
  const puddle = new T.MeshLambertMaterial()
  grid.setLow({ snow, ice: puddle })
  const low = visible()
  assert.deepEqual(new Set(low.map((v) => v[0])), new Set([snow.id, puddle.id]))
  assert.equal(new Set(low.map((v) => v[1])).size, 1)
  const cost = (runs: number[][]) => runs.reduce((sum, v) => sum + v[3], 0)
  assert(cost(low) < cost(high) / 5)
  grid.setLow()
  assert.deepEqual(visible(), high)
})

test('flurries prepare the detail buffers before cutting into the visible snow', () => {
  const scene = new T.Scene()
  const grid = snowGrid(scene, powder, ice)
  for (const { tiles } of grid.rows)
    for (const { x, z, bounds } of tiles) {
      bounds.min.set(x - side / 2, -1, z - side / 2)
      bounds.max.set(x + side / 2, 3, z + side / 2)
    }
  const camera = new T.PerspectiveCamera(57, 16 / 9, 0.055, 295)
  camera.position.set(0, 4, 18)
  camera.rotation.x = -0.3
  camera.updateMatrixWorld()
  const visible = () =>
    grid.rows.flatMap(({ tiles }) =>
      tiles
        .filter(({ mesh }) => mesh.visible)
        .map(({ mesh }) => [mesh.geometry.index!.id, { ...mesh.geometry.drawRange }]),
    )
  grid.update(camera)
  const base = visible()
  const count = scene.children.length
  grid.update(camera, 0.05)
  const blocks = scene.children.slice(count)
  assert.equal(blocks.length, 9)
  assert(blocks.every((b) => !b.visible))
  assert.deepEqual(visible(), base)
  grid.update(camera, 0.09)
  assert(blocks.every((b) => b.visible))
  assert.notDeepEqual(visible(), base)
  grid.update(camera, 0)
  assert(blocks.every((b) => !b.visible))
  assert.deepEqual(visible(), base)
})

test('the moving 7 cm patch mates with the base across tiles and reuses six blocks per step', () => {
  const camera = new T.OrthographicCamera(-80, 80, 80, -80, 0.01, 90)
  camera.position.set(mapCenter.x, 45, mapCenter.z)
  camera.up.set(0, 0, -1)
  camera.lookAt(mapCenter.x, 0, mapCenter.z)
  camera.updateMatrixWorld()
  const blocks = () =>
    scene.children
      .filter(
        (mesh) =>
          mesh.visible &&
          mesh instanceof T.Mesh &&
          mesh.geometry.attributes.position.isInterleavedBufferAttribute,
      )
      .map(
        (mesh) =>
          ((mesh as T.Mesh).geometry.attributes.position as T.InterleavedBufferAttribute).data
            .version,
      )

  function check(x: number, z: number, skip = 1) {
    grid.update(camera, 1, { x, z })
    const edges = new Set<number>()
    // Encode the regular 21 cm grid and each third into exact integers.
    // Interior edges, even across resolution changes, must pair perfectly.
    const width = (stride - 1) * 3
    const span = width + 1
    const cells = span * span
    function edge(a: number, b: number) {
      if (!edges.delete(b * cells + a)) edges.add(a * cells + b)
    }
    let area = 0
    for (const mesh of scene.children) {
      if (!(mesh instanceof T.Mesh) || !mesh.visible) continue
      const g = mesh.geometry as T.BufferGeometry
      const { start, count } = g.drawRange
      const pos = g.attributes.position
      const index = g.index!
      function point(j: number) {
        const v = index.getX(j)
        const u = pos.getX(v) - mapCenter.x + 72
        const w = pos.getZ(v) - mapCenter.z + 72
        return Math.round(w * 14) * span + Math.round(u * 14)
      }
      for (let i = start; i < Math.min(index.count, start + count); i += 3) {
        const a = point(i),
          b = point(i + 1),
          c = point(i + 2)
        const dz = (v: number) => Math.floor(v / span) - Math.floor(a / span)
        const twice = dz(b) * ((c % span) - (a % span)) - dz(c) * ((b % span) - (a % span))
        assert(twice > 0)
        area += twice
        edge(a, b)
        edge(b, c)
        edge(c, a)
      }
    }
    assert.equal(area, 2 * width * width)
    assert.equal(edges.size, (4 * (stride - 1)) / skip)
    assert.equal(blocks().length, 9)
  }
  const { x, z } = mapCenter
  check(x - 0.02, z + 0.01)
  const first = blocks()
  grid.update(camera, 1, { x: x + 0.12, z: z - 0.07 })
  assert.deepEqual(blocks(), first)
  check(x + 1, z)
  assert.equal(blocks().filter((version, i) => version === first[i]).length, 6)
  check(x - 69.8, z - 63)
  check(x + 69.9, z + 62.5)
  grid.setLow({ snow: powder, ice })
  check(x, z + 0.1, coarseStep)
  check(x + 63, z + 61, coarseStep)
  check(x - 52, z - 35, coarseStep)
  grid.setLow()
  check(13.5, -50.5)
  grid.update(camera, 0)
  assert.deepEqual(blocks(), [])
})
