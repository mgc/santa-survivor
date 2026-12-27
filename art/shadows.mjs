import { Matrix4, Vector3 } from 'three'
import sun from './sun.json' with { type: 'json' }

// Only for rigid meshes that never turn relative to the winter sun. Work on
// each separately so hiding the cabin or roof cannot uncover missing faces.
const casters = new Set(['SleepingCabin', 'Eaves', 'Yule', 'Garland', 'Deck', 'MagicMill'])
const light = new Vector3().fromArray(sun.direction).normalize()
const right = new Vector3(0, 1, 0).cross(light).normalize()
const up = new Vector3().crossVectors(light, right)

// Sample more finely than the 15–20 mm shadow texels. Keep a depth margin
// and check all four neighbors at each vertex to protect fine silhouettes.
const step = 0.004
const margin = 0.02

function visibleFaces(primitive, matrix, architecture) {
  const positions = primitive.getAttribute('POSITION')
  const sprays = architecture ? undefined : primitive.getAttribute('TEXCOORD_0')
  const indices = primitive.getIndices().getArray()
  const model = new Matrix4().fromArray(matrix)
  const point = new Vector3()
  const xyz = []
  const x = new Float64Array(positions.getCount())
  const y = new Float64Array(x.length)
  const z = new Float64Array(x.length)
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity
  for (let i = 0; i < x.length; i++) {
    point.fromArray(positions.getElement(i, xyz)).applyMatrix4(model)
    x[i] = point.dot(right) / step
    y[i] = point.dot(up) / step
    z[i] = point.dot(light)
    minX = Math.min(minX, x[i])
    minY = Math.min(minY, y[i])
    maxX = Math.max(maxX, x[i])
    maxY = Math.max(maxY, y[i])
  }
  const width = Math.ceil(maxX - minX) + 3
  const height = Math.ceil(maxY - minY) + 3
  const depth = new Float32Array(width * height).fill(-Infinity)
  for (let i = 0; i < x.length; i++) {
    x[i] += 1 - minX
    y[i] += 1 - minY
  }

  function exposed(i) {
    const k = Math.floor(y[i]) * width + Math.floor(x[i])
    return (
      z[i] + margin >= Math.min(depth[k], depth[k + 1], depth[k + width], depth[k + width + 1])
    )
  }

  // First rasterize the nearest surface seen from the light. Then test
  // against that depth image, retaining a face if any sample can contribute.
  function rasterize(a, b, c, test) {
    // Masked needles transmit light. Retain cards that can cast on the
    // snow but never use a whole rectangle to remove an occluder behind it.
    if (!test && sprays && sprays.getElement(a, [])[0] > 0) return false
    if (test && (exposed(a) || exposed(b) || exposed(c))) return true
    const dx = x[b] - x[a],
      dy = y[b] - y[a]
    const ux = x[c] - x[a],
      uy = y[c] - y[a]
    const det = dx * uy - dy * ux
    if (!det) return false
    const left = Math.ceil(Math.min(x[a], x[b], x[c]))
    const right = Math.max(x[a], x[b], x[c])
    const bottom = Math.ceil(Math.min(y[a], y[b], y[c]))
    const top = Math.max(y[a], y[b], y[c])
    for (let j = bottom; j <= top; j++) {
      for (let i = left; i <= right; i++) {
        const s = ((i - x[a]) * uy - (j - y[a]) * ux) / det
        const t = ((j - y[a]) * dx - (i - x[a]) * dy) / det
        if (s < 0 || t < 0 || s + t > 1) continue
        const d = z[a] + s * (z[b] - z[a]) + t * (z[c] - z[a])
        const k = j * width + i
        if (!test) depth[k] = Math.max(depth[k], d)
        else if (d + margin >= depth[k]) return true
      }
    }
    return false
  }

  for (let j = 0; j < indices.length; j += 3)
    rasterize(indices[j], indices[j + 1], indices[j + 2], false)
  const kept = []
  for (let j = 0; j < indices.length; j += 3) {
    const a = indices[j],
      b = indices[j + 1],
      c = indices[j + 2]
    // Keep broad panels beneath the roof seams. A gap between boards
    // can be narrower than one sample but still admit a sliver of light.
    const panel =
      architecture &&
      (Math.max(x[a], x[b], x[c]) - Math.min(x[a], x[b], x[c]) >= 0.5 / step ||
        Math.max(y[a], y[b], y[c]) - Math.min(y[a], y[b], y[c]) >= 0.5 / step)
    if (panel || rasterize(a, b, c, true)) kept.push(a, b, c)
  }
  return new indices.constructor(kept)
}

export function bakeShadows(doc) {
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName()
    if (!casters.has(name)) continue
    const [original, extra] = node.getMesh().listPrimitives()
    if (extra || !original.getIndices()) throw Error(name + ' needs one indexed mesh')
    const matrix = node.getWorldMatrix()
    const faces = visibleFaces(original, matrix, name !== 'Yule')
    // Share the packed vertex accessors. Only the smaller index list is new.
    const indices = original.getIndices().clone().setArray(faces)
    const mesh = doc
      .createMesh(name + 'Shadow')
      .addPrimitive(original.clone().setIndices(indices))
    const proxy = doc
      .createNode(name + 'Shadow')
      .setMesh(mesh)
      .setMatrix(matrix)
      .setExtras({ castsFor: name })
    doc.getRoot().listScenes()[0].addChild(proxy)
    console.log(
      name,
      original.getIndices().getCount() / 3,
      'triangles,',
      faces.length / 3,
      'casting shadows',
    )
  }
}
