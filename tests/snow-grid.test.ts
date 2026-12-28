import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { dense, side, snowGrid, stride } from '../src/snow-grid.ts'
import { nearIce } from '../src/game/ice.ts'

const powder = new T.MeshLambertMaterial()
const ice = new T.MeshLambertMaterial()
const grid = snowGrid(new T.Scene(), powder, ice)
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
