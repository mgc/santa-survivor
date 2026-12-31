import * as T from 'three'
import { mapCenter } from './game/terrain.ts'
import type { Vec } from './game/geometry.ts'

type Tile = { base: T.BufferGeometry; mesh: T.Mesh; bounds: T.Box3 }

// The full snow surface uses 18 m tiles. Only subdivide the 3 × 3 blocks
// around the player. High refines 4.5 m blocks from 21 to 63 intervals.
// Low keeps a coarser outer surface and refines 9 m blocks from 7 to 21.
// A shift by one block reuses six of the nine meshes and their GPU buffers.
export function detailGrid(
  scene: T.Scene,
  rows: { tiles: Tile[] }[],
  indices: T.BufferAttribute,
  dense: number,
  side: number,
  skip = 1,
) {
  const west = mapCenter.x - 72,
    north = mapCenter.z - 72
  const divisions = skip === 1 ? 4 : 2
  // Three subdivisions per visible base interval in both modes.
  // On Low this samples alternate vertices in the full terrain grid.
  const rate = 3 / skip
  const stride = dense * rows.length + 1
  const steps = dense / divisions
  const width = side / divisions
  const n = steps * rate
  const span = n + 1
  const count = span * span

  // Collapse the outer edge vertices onto the surrounding base mesh.
  // Interior joins keep the full resolution of the patch, including
  // at the original tile edges, so cuts cross seams without a ridge.
  const topology = Array.from({ length: 9 }, (_, i) => {
    const triangles = new Uint16Array(n * n * 6)
    const edge = [0, -1, n]
    const endX = edge[i % 3]
    const endZ = edge[Math.floor(i / 3)]
    const join = skip * rate
    const index = (x: number, z: number) => {
      if (x === endX) z = join * Math.round(z / join)
      else if (z === endZ) x = join * Math.round(x / join)
      return x + z * span
    }
    let used = 0
    function face(a: number, b: number, c: number) {
      if (a === b || a === c || b === c) return
      triangles[used++] = a
      triangles[used++] = b
      triangles[used++] = c
    }
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const a = index(x, z),
          b = index(x + 1, z)
        const c = index(x, z + 1),
          d = index(x + 1, z + 1)
        face(a, c, b)
        face(c, d, b)
      }
    return new T.BufferAttribute(triangles.subarray(0, used), 1)
  })

  // Bake the barycentric weights once, then interpolate only newly
  // exposed blocks from the same attributes as the ordinary terrain.
  const corner = new Uint16Array(count),
    step = new Int8Array(count)
  const xWeight = new Float32Array(count),
    zWeight = new Float32Array(count)
  for (let k = 0; k < count; k++) {
    const x = (k % span) / rate,
      z = Math.floor(k / span) / rate
    const i = Math.min(steps - 1, Math.floor(x)),
      j = Math.min(steps - 1, Math.floor(z))
    const u = x - i,
      v = z - j
    const flip = u + v > 1
    corner[k] = j * stride + i + (flip ? stride + 1 : 0)
    step[k] = flip ? -1 : 1
    xWeight[k] = flip ? 1 - u : u
    zWeight[k] = flip ? 1 - v : v
  }

  const names = ['position', 'normal', 'color', 'margin']
  const blocks = Array.from({ length: 9 }, () => {
    const geometry = new T.BufferGeometry()
    const data = new Float32Array(count * 10)
    const attributes = new T.InterleavedBuffer(data, 10).setUsage(T.DynamicDrawUsage)
    for (const [i, name] of names.entries())
      geometry.setAttribute(
        name,
        new T.InterleavedBufferAttribute(attributes, i === 3 ? 1 : 3, 3 * i),
      )
    const mesh = new T.Mesh(geometry, rows[0].tiles[0].mesh.material)
    mesh.renderOrder = 3
    mesh.receiveShadow = true
    mesh.visible = false
    scene.add(mesh)
    const box = new T.Box3()
    geometry.boundingSphere = new T.Sphere()
    function fill(x: number, z: number) {
      const row = Math.floor(z / divisions)
      const tile = rows[row].tiles[Math.floor(x / divisions)]
      const origin = (x + (z % divisions) * stride) * steps
      mesh.material = tile.mesh.material
      const left = west + x * width,
        top = north + z * width
      box.min.set(left, tile.bounds.min.y, top)
      box.max.set(left + width, tile.bounds.max.y, top + width)
      box.getBoundingSphere(geometry.boundingSphere!)
      for (const [channel, name] of names.entries()) {
        if (!tile.base.hasAttribute(name)) continue
        const values = tile.base.attributes[name].array
        const size = channel === 3 ? 1 : 3
        for (let k = 0; k < count; k++) {
          const a = size * (origin + corner[k])
          const b = a + size * step[k],
            c = a + size * step[k] * stride
          const offset = k * 10 + 3 * channel
          const u = xWeight[k],
            v = zWeight[k]
          for (let j = 0; j < size; j++) {
            const h = values[a + j]
            data[offset + j] = h + u * (values[b + j] - h) + v * (values[c + j] - h)
          }
        }
      }
      attributes.needsUpdate = true
    }
    return { mesh, fill, x: -1, z: -1 }
  })

  // Up to four tiles meet the patch. Remove a rectangle from each
  // using contiguous rows of the existing index buffer. Never duplicate
  // or re-upload the large, immutable terrain strips.
  const base = dense / skip
  const cut = base / divisions
  const holes = Array.from({ length: 4 }, () => ({
    index: new T.BufferAttribute(new Uint16Array(base * base * 6), 1).setUsage(T.DynamicDrawUsage),
    length: 0,
    tile: undefined as Tile | undefined,
  }))
  function trim(hole: (typeof holes)[number], row: number, col: number, x: number, z: number) {
    hole.tile = rows[row].tiles[col]
    const start = (x - col * divisions) * cut
    const left = Math.max(0, start)
    const right = Math.min(base, start + 3 * cut)
    const top = (z - row * divisions) * cut
    const from = col * base * base
    let length = 0
    function append(a: number, b: number) {
      if (a === b) return
      hole.index.array.set(indices.array.subarray(6 * (from + a), 6 * (from + b)), length)
      length += (b - a) * 6
    }
    const first = Math.max(0, top)
    const last = Math.min(base, top + 3 * cut)
    append(0, first * base)
    for (let j = first; j < last; j++) {
      append(j * base, j * base + left)
      append(j * base + right, (j + 1) * base)
    }
    append(last * base, base * base)
    hole.length = length
    hole.index.needsUpdate = true
  }

  let left = -1,
    top = -1,
    enabled = false
  function origin(u: number, previous: number) {
    // Hysteresis prevents repeated uploads when straddling a block edge.
    if (previous >= 0 && Math.abs(u - previous - 1.5) < 0.59) return previous
    return T.MathUtils.clamp(Math.floor(u) - 1, 0, rows.length * divisions - 3)
  }
  return {
    update(focus: Vec, active: boolean) {
      if (active !== enabled) {
        enabled = active
        for (const block of blocks) block.mesh.visible = active
      }
      if (!enabled) return
      const x = origin((focus.x - west) / width, left)
      const z = origin((focus.z - north) / width, top)
      if (x === left && z === top) return
      left = x
      top = z
      for (let j = z; j < z + 3; j++)
        for (let i = x; i < x + 3; i++) {
          const slot = blocks[(i % 3) + (j % 3) * 3]
          slot.mesh.geometry.setIndex(topology[i - x + 3 * (j - z)])
          if (slot.x === i && slot.z === j) continue
          slot.fill(i, j)
          slot.x = i
          slot.z = j
        }
      let used = 0
      for (let j = Math.floor(z / divisions); j <= Math.floor((z + 2) / divisions); j++)
        for (let i = Math.floor(x / divisions); i <= Math.floor((x + 2) / divisions); i++)
          trim(holes[used++], j, i, x, z)
      for (; used < holes.length; used++) holes[used].tile = undefined
    },
    mask(tile: Tile) {
      if (!enabled) return
      for (const hole of holes) if (hole.tile === tile) return hole
    },
  }
}
