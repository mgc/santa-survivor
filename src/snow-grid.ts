import * as T from 'three'
import { mapCenter } from './game/terrain.ts'
import { nearIce } from './game/ice.ts'
import { maxDepth } from './game/snowpack.ts'
import type { Vec } from './game/geometry.ts'
import { detailGrid } from './snow-detail.ts'

// The horizon bake covers 8 × 8 squares of 18 metres. One strip has
// 673 × 85 vertices, small enough for a shared pair of 16-bit index buffers.
const across = 8
export const dense = 84
export const side = 18
export const stride = across * dense + 1
const count = stride * (dense + 1)

export const coarseStep = 6

// Put all triangles for one square together. Consecutive squares can
// then share a draw range, even when their neighbours use another LOD.
function topology(step: number) {
  // Write directly into the shared buffer. The dense grid alone has
  // 338,688 indices. A stitched cell fans out to four sides, with one
  // triangle per dense interval on the perimeter of the tile.
  const regular = step === 1 || step === coarseStep
  const n = dense / step
  const faces = regular ? 2 * n * n : 4 * n * (n + step - 1)
  const indices = new Uint16Array(across * faces * 3)
  let offset = 0
  function triangle(i: number, j: number, k: number) {
    indices[offset++] = i
    indices[offset++] = j
    indices[offset++] = k
  }
  for (let column = 0; column < across; column++) {
    const index = (x: number, z: number) => z * stride + column * dense + x
    for (let z = 0; z < dense; z += step)
      for (let x = 0; x < dense; x += step) {
        if (regular) {
          const i = index(x, z)
          const j = i + step * stride
          triangle(i, j, i + step)
          triangle(j, j + step, i + step)
          continue
        }
        // Keep all perimeter vertices, including at a coarse/fine join.
        const mid = index(x + step / 2, z + step / 2)
        const edge = (dx: number, dz: number, ix: number, iz: number, border: boolean) => {
          const skip = border ? 1 : step
          for (let j = 0; j < step; j += skip)
            triangle(
              mid,
              index(dx + ix * (j + skip), dz + iz * (j + skip)),
              index(dx + ix * j, dz + iz * j),
            )
        }
        edge(x, z, 1, 0, z === 0)
        edge(x + step, z, 0, 1, x + step === dense)
        edge(x + step, z + step, -1, 0, z + step === dense)
        edge(x, z + step, 0, -1, x === 0)
      }
  }
  return new T.BufferAttribute(indices, 1)
}

// The strip has tightly packed XYZ triples. Add the same area-weighted
// face normals in the same order as Three, without unpacking six vectors
// and updating three BufferAttributes for each of its 112,896 triangles.
function slopes(position: T.BufferAttribute, normal: T.BufferAttribute, index: T.BufferAttribute) {
  const p = position.array,
    n = normal.array,
    face = index.array
  n.fill(0)
  function add(k: number, x: number, y: number, z: number) {
    n[k] += x
    n[k + 1] += y
    n[k + 2] += z
  }
  for (let i = 0; i < face.length; i += 3) {
    const a = face[i] * 3,
      b = face[i + 1] * 3,
      c = face[i + 2] * 3
    const ux = p[c] - p[b],
      uy = p[c + 1] - p[b + 1],
      uz = p[c + 2] - p[b + 2]
    const vx = p[a] - p[b],
      vy = p[a + 1] - p[b + 1],
      vz = p[a + 2] - p[b + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    add(a, x, y, z)
    add(b, x, y, z)
    add(c, x, y, z)
  }
  for (let i = 0; i < n.length; i += 3) {
    const x = n[i],
      y = n[i + 1],
      z = n[i + 2]
    const length = Math.sqrt(x * x + y * y + z * z)
    if (length === 0) continue
    const k = 1 / length
    n[i] = x * k
    n[i + 1] = y * k
    n[i + 2] = z * k
  }
  normal.needsUpdate = true
}

export function snowGrid(scene: T.Scene, surface: T.Material, icy: T.Material) {
  const high = topology(1)
  const low = topology(4)
  const rows = Array.from({ length: across }, (_, row) => {
    const position = new T.BufferAttribute(new Float32Array(count * 3), 3)
    const normal = new T.BufferAttribute(new Float32Array(count * 3), 3)
    const color = new T.BufferAttribute(new Float32Array(count * 3), 3)
    const z = mapCenter.z + (row - 3.5) * side
    let margin: T.BufferAttribute | undefined
    const tiles = Array.from({ length: across }, (_, column) => {
      const x = mapCenter.x + (column - 3.5) * side
      const frozen = nearIce(x, z, side / 2)
      const g = new T.BufferGeometry()
      g.setAttribute('position', position)
      g.setAttribute('normal', normal)
      g.setAttribute('color', color)
      if (frozen) {
        margin ??= new T.BufferAttribute(new Float32Array(count), 1)
        g.setAttribute('margin', margin)
      }
      g.setIndex(high)
      const mesh = new T.Mesh(g, frozen ? icy : surface)
      mesh.renderOrder = 3
      mesh.receiveShadow = true
      mesh.frustumCulled = false // Test each square before joining runs.
      mesh.visible = false
      scene.add(mesh)
      return { mesh, base: g, x, z, column, bounds: new T.Box3() }
    })
    return { row, tiles, position, normal, color, margin }
  })

  function finish() {
    const a = new T.Vector3(),
      b = new T.Vector3()
    for (const { row, tiles, position, normal } of rows) {
      // Compute over the complete strip at full resolution. Share the
      // slope with the preceding strip too, so lighting has no tile seams.
      slopes(position, normal, high)
      if (row) {
        const prev = rows[row - 1].normal
        for (let i = 0; i < stride; i++) {
          const j = dense * stride + i
          a.fromBufferAttribute(prev, j).add(b.fromBufferAttribute(normal, i)).normalize()
          prev.setXYZ(j, a.x, a.y, a.z)
          normal.setXYZ(i, a.x, a.y, a.z)
        }
      }
      const strip = new T.Box3()
      for (const { bounds } of tiles) {
        // The moving crest and the lip can add another 24% of the local
        // depth, plus 4 cm of print relief. Include both at tile edges.
        bounds.min.y -= 0.088
        bounds.max.y += maxDepth * 1.25 + 0.04
        strip.union(bounds)
      }
      // The draw range can grow beyond its first tile. Give Three a
      // conservative sorting bound for the shared vertex buffer.
      const sphere = strip.getBoundingSphere(new T.Sphere())
      for (const { mesh } of tiles) mesh.geometry.boundingSphere = sphere
    }
  }

  // A single resolution can join adjacent squares directly. Keep the
  // same height and ice attributes so collisions and rendering agree.
  let coarse: T.BufferAttribute | undefined
  let simple = false
  function setLow(materials?: { snow: T.Material; ice: T.Material }) {
    simple = !!materials
    if (simple) coarse ??= topology(coarseStep)
    for (const { tiles } of rows) {
      for (const { mesh, base } of tiles) {
        mesh.material = base.hasAttribute('margin')
          ? (materials?.ice ?? icy)
          : (materials?.snow ?? surface)
      }
    }
  }

  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  let details: ReturnType<typeof detailGrid> | undefined
  let lowDetails: ReturnType<typeof detailGrid> | undefined
  function update(camera: T.Camera, cover = 0, focus: Vec = camera.position) {
    // Allocate and stitch the layouts during the first flurries. Filling
    // and uploading the nine visible blocks can then wait for deeper snow.
    const close = cover > 0.08
    if (cover > 0.04) {
      if (simple) lowDetails ??= detailGrid(scene, rows, coarse!, dense, side, coarseStep)
      else details ??= detailGrid(scene, rows, high, dense, side)
    }
    details?.update(focus, close && !simple)
    lowDetails?.update(focus, close && simple)
    const patch = simple ? lowDetails : details
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    for (const { tiles } of rows) {
      let run: T.Mesh | undefined
      for (const tile of tiles) {
        const { mesh, base, x, z, column, bounds } = tile
        mesh.visible = false
        mesh.geometry = base
        const distance = (x - camera.position.x) ** 2 + (z - camera.position.z) ** 2
        if (distance >= 153 ** 2 || !frustum.intersectsBox(bounds)) {
          run = undefined
          continue
        }
        const hole = patch?.mask(tile)
        if (hole) {
          base.setIndex(hole.index)
          base.setDrawRange(0, hole.length)
          mesh.visible = true
          run = undefined
          continue
        }
        const index = simple ? coarse! : distance < 27 ** 2 ? high : low
        const length = index.count / across
        if (run && run.material === mesh.material && run.geometry.index === index) {
          run.geometry.drawRange.count += length
        } else {
          run = mesh
          mesh.visible = true
          mesh.geometry.setIndex(index)
          mesh.geometry.setDrawRange(column * length, length)
        }
      }
    }
    return frustum
  }
  return { rows, finish, update, setLow }
}
