import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Models } from './models.ts'

const red = 0xc32030,
  ash = 0xf2af55,
  cream = 0xffedba,
  leather = 0x512636,
  brass = 0xffbc38

// One mesh per runner and pole, shared by loose pairs and the whole crew.
function finish(g: T.BufferGeometry, tint: number) {
  const c = new T.Color(tint)
  // Match the RGBA layout of boots. Otherwise the loose and instanced
  // skis each require their own copy of the entire lighting program.
  const color = new T.BufferAttribute(new Uint16Array(g.attributes.position.count * 4), 4, true)
  const surface = color.clone()
  for (let i = 0; i < color.count; i++) {
    color.setXYZW(i, c.r, c.g, c.b, 1)
    surface.setXYZ(i, 1, tint === brass ? 0.32 : 0.56, tint === brass ? 0.78 : 0)
  }
  g.deleteAttribute('uv')
  return g.setAttribute('color', color).setAttribute('_surface', surface)
}

function runner() {
  // The boot pivot is 13.5 cm above the snow. Bend the laminations and
  // painted pinstripe together, narrowing the shovel as it curls upward.
  function strip(tint: number, w: number, y: number, h: number) {
    const g = new T.BoxGeometry(w, h, 2, 1, 1, 36).translate(0, y, -0.13)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i)
      const tip = Math.max(0, (-z - 0.8) / 0.33)
      const tail = Math.max(0, (z - 0.77) / 0.1)
      p.setX(i, p.getX(i) * (0.9 + 0.11 * z * z - 0.86 * tip ** 4 - 0.16 * tail ** 2))
      p.setY(i, p.getY(i) + 0.196 * tip ** 2.6 + 0.018 * tail ** 2)
    }
    g.computeVertexNormals()
    return finish(g, tint)
  }
  const parts = [
    strip(0x261c29, 0.149, -0.13, 0.01),
    strip(ash, 0.15, -0.115, 0.02),
    strip(red, 0.142, -0.098, 0.014),
    strip(cream, 0.016, -0.09, 0.003),
  ]
  for (const z of [-0.72, -0.66, 0.6, 0.66])
    parts.push(finish(new T.BoxGeometry(0.138, 0.006, 0.032).translate(0, -0.088, z), cream))
  // Toe binding with a leather loop and brass clasp, free heel behind it.
  const strap = new T.TorusGeometry(0.1, 0.018, 6, 14, Math.PI)
  parts.push(
    finish(strap.scale(1.05, 1.34, 1.53).translate(0, -0.079, -0.12), leather),
    finish(new T.BoxGeometry(0.236, 0.032, 0.087).translate(0, -0.082, -0.12), leather),
    finish(new T.BoxGeometry(0.067, 0.018, 0.064).translate(0, 0.075, -0.12), brass),
    finish(new T.BoxGeometry(0.13, 0.02, 0.12).translate(0, -0.078, 0.021), leather),
  )
  return mergeGeometries(parts)
}

function pole() {
  const shaft = (r: number, y: number, h: number, tint: number) =>
    finish(new T.CylinderGeometry(r, r * 0.91, h, 8).translate(0, y, 0), tint)
  return mergeGeometries([
    shaft(0.017, -0.537, 1.12, ash),
    shaft(0.032, 0.012, 0.237, leather),
    shaft(0.034, 0.123, 0.038, brass),
    shaft(0.023, -0.141, 0.069, red),
    shaft(0.019, -1.059, 0.094, brass),
    finish(new T.TorusGeometry(0.071, 0.012, 5, 12).rotateX(Math.PI / 2).translate(0, -1, 0), red),
    ...[0, Math.PI / 2].map((a) =>
      finish(new T.BoxGeometry(0.142, 0.014, 0.015).rotateY(a).translate(0, -1, 0), brass),
    ),
  ])
}

export function skiPart(m: Models, parent: T.Object3D, name: 'Ski' | 'SkiPole') {
  if (!m.meshes.has(name)) {
    const g = name === 'Ski' ? runner() : pole()
    // Match the four-component packed normals of the other instanced limbs.
    const n = g.attributes.normal
    const packed = new T.BufferAttribute(new Int16Array(n.count * 4), 4, true)
    for (let i = 0; i < n.count; i++) packed.setXYZ(i, n.getX(i), n.getY(i), n.getZ(i))
    m.meshes.set(name, g.setAttribute('normal', packed))
  }
  return m.make(name, parent)
}
