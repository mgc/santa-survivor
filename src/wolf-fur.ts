import * as T from 'three'
import type { Model, Models } from './models.ts'
import { coat, groom, movingCoat, type HairRoot } from './hair-cards.ts'

// The blunt ends of the carved haunch locks need their own coat.
function haunch(z: number, nz: number) {
  return z > 0.26 && z < 0.36 && nz < -0.7
}

// Combing follows the original tuft shapes in art/beasts.py. Coordinates
// are in the owning joint's frame, +Z from the bridge of the nose to the tail.
function comb(name: string, { p, n, color, flow }: HairRoot) {
  const { x, y, z } = p
  const side = Math.sign(x)
  const ax = Math.abs(x)
  if (name === 'WolfTorso') {
    if (haunch(z, n.z)) {
      n.set(0.52 * side, 0.19, -0.7).normalize()
      flow.set(1.08 * side, -0.05, 0.87)
      return 0.163
    }
    // Discard inward-facing surfaces of the overlapping shoulder locks.
    if (x * n.x + (y - 0.11) * n.y < -0.035 || (ax < 0.206 && y > -0.07 && y < 0.28 && z < -0.13))
      return 0
    if (z < -0.52 && y < 0.16 && color.z > 0.24) {
      flow.set(0.29 * side, -1, 0.31)
      return 0.143
    }
    flow.set((z > 0.16 && z < 0.34 ? 0.56 : 0.23) * side, 0.88 * (y - 0.33), 1)
    return z > 0.45 ? 0.142 : 0.175
  }
  if (name === 'WolfBrush') {
    if ((x - 0.065 * z) * n.x + (y + 0.35 * z) * n.y < -0.015) return 0
    flow.set(0.18 + 0.36 * side, -0.65 + 0.38 * z, 1)
    return 0.172
  }
  // Keep the dark fur on the outer rim of the eye, clear of the pupil.
  if (name === 'WolfMask' && ax > 0.211 && z < -0.18 && y > 0 && color.z < 0.03) {
    flow.set(side, 2.4 * y - 0.16, 0.51)
    return 0.047
  }
  // The warm ear lining only has wisps at its base. Leave nose leather,
  // lips, teeth, tongue and claws clean.
  if (name === 'WolfEar') {
    if (color.x > color.z && y > 0.117) return 0
    flow.set(0.32, 1, 0.45)
    return color.x > color.z ? 0.039 : 0.062
  }
  if (color.z < 0.041 || color.x > color.z) return 0
  if (name === 'WolfMask') {
    if (z < -0.595 || (z < -0.25 && y < -0.096)) return 0
    if (x * n.x + (y - 0.045) * n.y < -0.029) return 0
    if (ax > 0.19 && z > -0.26) {
      flow.set(0.86 * side, 2.12 * y - 0.26, 0.87)
      return 0.133
    }
    if (y < 0.097 && z < -0.27) {
      if (color.z < 0.156 && y < -0.03) return 0
      if (ax > 0.087 && y > 0.005 && z > -0.36) return 0
      flow.set(x * 3, 0.215, 1)
      return z < -0.4 ? 0.054 : 0.039
    }
    flow.set(4.4 * x, 0.51, 0.85)
    return 0.084
  }
  if (name === 'WolfJaw') {
    if (y > (z < -0.418 ? -0.101 : -0.072) || n.y > 0.15) return 0
    if (n.z < -0.72) {
      flow.set(0.4 * side, -0.75, 0.21)
      return 0.028
    }
    flow.set(0.14 * side, -0.24, 1)
    return z < -0.29 ? 0.043 : 0.059
  }
  if (name === 'WolfPaw') {
    if (y < -0.018) return 0
    flow.set(0.3 * side, -0.48, -1)
    return 0.059
  }
  flow.set(0.09 * side, -1, 0.21 + z)
  return name === 'WolfThigh' ? 0.101 : 0.072
}

// Short hair needs more roots per square metre to cover the skin.
const densities: Record<string, number> = {
  WolfTorso: 412,
  WolfBrush: 420,
  WolfMask: 1700,
  WolfEar: 1790,
  WolfPaw: 1120,
  WolfJaw: 3960,
}

function winterCoat(parts: Pick<Model, 'name' | 'geometry'>[]) {
  return groom(
    parts,
    ({ name, geometry }, face, a) => {
      const cap = name === 'WolfTorso' && haunch(face.a.z, geometry.attributes.normal.getZ(a))
      return cap ? 2100 : (densities[name] ?? 635)
    },
    comb,
  )
}

const cache = new WeakMap<Models, ReturnType<typeof winterCoat>>()

export function wolfFur(m: Models, parent: T.Group, parts: Model[]) {
  const data = cache.get(m) ?? winterCoat(parts)
  cache.set(m, data)
  const { pose } = movingCoat(m, parent, parts, data, {
    name: 'WolfFur',
    height: 0.8,
    radius: 2.47,
    mask: parts.findIndex((p) => p.name === 'WolfMask'),
    torso: parts.findIndex((p) => p.name === 'WolfTorso'),
  })
  return (crouch: number, beat: number) => {
    pose.x = crouch
    pose.y = beat
  }
}

// Comb in the animal's original coordinates, before mirroring either ear
// or fitting the mask to the elf. Only the four fur-bearing parts are needed.
export function wolfskinFur(m: Models, parts: { name: string; matrix: T.Matrix4 }[]) {
  const data = winterCoat(parts.map(({ name }) => ({ name, geometry: m.geometry(name) })))
  const { g, mat, detail } = coat(
    m,
    data,
    parts.map((p) => p.matrix),
    { rigid: true, mask: parts.findIndex((p) => p.name === 'WolfMask') },
  )
  g.boundingSphere = new T.Sphere(new T.Vector3(), 1.1)
  return (item: Model) => {
    const mesh = new T.Mesh(g, mat)
    mesh.name = 'WolfskinFur'
    mesh.receiveShadow = true
    mesh.intersectsFrustum = (f) => !m.low && f.intersectsObject(mesh)
    const center = new T.Vector3()
    mesh.onBeforeRender = (_, __, camera) =>
      detail(center.setFromMatrixPosition(mesh.matrixWorld).distanceTo(camera.position))
    item.add(mesh)
  }
}
