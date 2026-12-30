import * as T from 'three'

// Split close triangles three ways along each axis. Keep the original
// 21 cm spacing on the very outside ring, so a patch can meet either
// neighbouring LOD without a skirt or a crack. 253² fits a 16-bit index.
export function detailGrid(steps: number, stride: number) {
  const n = steps * 3
  const span = n + 1
  const triangles: number[] = []
  const index = (x: number, z: number) => {
    if (!x || x === n) z = 3 * Math.round(z / 3)
    else if (!z || z === n) x = 3 * Math.round(x / 3)
    return x + z * span
  }
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const a = index(x, z),
        b = index(x + 1, z)
      const c = index(x, z + 1),
        d = index(x + 1, z + 1)
      if (a !== b && a !== c && b !== c) triangles.push(a, c, b)
      if (d !== b && d !== c && b !== c) triangles.push(c, d, b)
    }
  const topology = new T.Uint16BufferAttribute(triangles, 1)
  // Bake the barycentric weights once. On entering a new tile the
  // static surface is interpolated from the original shared strip.
  const count = span * span
  const corner = new Uint16Array(count),
    step = new Int8Array(count)
  const xWeight = new Float32Array(count),
    zWeight = new Float32Array(count)
  for (let k = 0; k < count; k++) {
    const x = k % span,
      z = Math.floor(k / span)
    const i = Math.min(steps - 1, Math.floor(x / 3)),
      j = Math.min(steps - 1, Math.floor(z / 3))
    const u = x / 3 - i,
      v = z / 3 - j
    const flip = u + v > 1
    corner[k] = j * stride + i + (flip ? stride + 1 : 0)
    step[k] = flip ? -1 : 1
    xWeight[k] = flip ? 1 - u : u
    zWeight[k] = flip ? 1 - v : v
  }

  function patch() {
    const geometry = new T.BufferGeometry()
    const data = new Float32Array(count * 10)
    const attributes = new T.InterleavedBuffer(data, 10).setUsage(T.DynamicDrawUsage)
    geometry.setIndex(topology)
    for (const [i, name] of ['position', 'normal', 'color', 'margin'].entries())
      geometry.setAttribute(
        name,
        new T.InterleavedBufferAttribute(attributes, i === 3 ? 1 : 3, 3 * i),
      )
    function copy(source: T.BufferGeometry, column: number) {
      for (const [channel, name] of ['position', 'normal', 'color', 'margin'].entries()) {
        if (!source.hasAttribute(name)) continue
        const values = source.attributes[name].array
        const size = channel === 3 ? 1 : 3
        for (let k = 0; k < count; k++) {
          const a = size * (column * steps + corner[k])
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
      geometry.boundingSphere = source.boundingSphere
      attributes.needsUpdate = true
    }
    return {
      geometry,
      copy,
      source: null as T.BufferGeometry | null,
      used: false,
    }
  }
  // No allocations for a room that never sees a storm. Within seven
  // metres of the elf at most four 18 m tiles can meet.
  const pool: ReturnType<typeof patch>[] = []
  return {
    begin() {
      for (const slot of pool) slot.used = false
    },
    select(source: T.BufferGeometry, column: number) {
      let slot = pool.find((p) => p.source === source)
      if (!slot) {
        slot = pool.find((p) => !p.used && !p.source)
        if (!slot) pool.push((slot = patch()))
        slot.source = source
        slot.copy(source, column)
      }
      slot.used = true
      return slot.geometry
    },
    finish() {
      for (const slot of pool) if (!slot.used) slot.source = null
    },
  }
}
