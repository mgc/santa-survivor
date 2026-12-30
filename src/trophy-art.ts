import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Models } from './models.ts'
import { wolfskinFur } from './wolf-fur.ts'

const ivory = 0xffedc5,
  cream = 0xfff8de,
  gold = 0xffbd42,
  ribbon = 0xc62039

// Bake the animal parts and the new trim into one shared, painted mesh per
// item. A loose wolfskin and the one worn by an elf use the same geometry.
function painted(g: T.BufferGeometry, tint: number) {
  const c = new T.Color(tint)
  const colors = new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3)
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, c.r, c.g, c.b)
  g.deleteAttribute('uv')
  return g.setAttribute('color', colors)
}
function turned(tint: number, ...profile: [number, number][]) {
  return painted(
    new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      24,
    ),
    tint,
  )
}
function oval(tint: number, x: number, y: number, z: number) {
  return painted(new T.SphereGeometry(1, 12, 8).scale(x, y, z), tint)
}
function part(m: Models, name: string, transform?: T.Matrix4) {
  const source = m.geometry(name)
  const g = new T.BufferGeometry()
  // Expand the packed normals and vertex colours before joining them
  // with the turned pieces. Leave the living animal's buffers untouched.
  for (const name of ['position', 'normal', 'color']) {
    const src = source.getAttribute(name)
    const dst = new T.BufferAttribute(new Float32Array(src.count * 3), 3)
    for (let i = 0; i < src.count; i++) dst.setXYZ(i, src.getX(i), src.getY(i), src.getZ(i))
    g.setAttribute(name, dst)
  }
  const faces = source.index!.clone()
  if (transform) g.applyMatrix4(transform)
  if (transform && transform.determinant() < 0) {
    for (let i = 0; i < faces.count; i += 3) {
      const a = faces.getX(i)
      faces.setX(i, faces.getX(i + 1))
      faces.setX(i + 1, a)
    }
  }
  return g.setIndex(faces)
}

function knuckle(end: number) {
  return [-1, 1].map((side) =>
    oval(ivory, 0.093, 0.121, 0.103)
      .rotateZ(side * Math.sign(end) * 0.39)
      .translate(side * 0.067, end, 0),
  )
}

function bone() {
  const shaft = turned(
    ivory,
    [0, -0.33],
    [0.112, -0.3],
    [0.068, -0.17],
    [0.056, 0.02],
    [0.075, 0.25],
    [0.112, 0.38],
    [0, 0.41],
  )
  return mergeGeometries([shaft, ...knuckle(-0.32), ...knuckle(0.41)])
}

function knife() {
  const pieces = [
    ...knuckle(-0.247),
    turned(0x5b2930, [0.088, -0.24], [0.068, -0.09], [0.066, 0.21]),
    turned(gold, [0.09, -0.19], [0.092, -0.155], [0.075, -0.143]),
    turned(gold, [0.067, 0.147], [0.128, 0.175], [0.137, 0.213], [0.104, 0.23], [0, 0.23]).scale(
      0.73,
      1,
      1.35,
    ),
  ]
  // Red bindings, then a long honed edge curling away from the grip.
  for (let i = 0; i < 6; i++) {
    const wrap = new T.CylinderGeometry(0.074, 0.078, 0.041, 12).rotateZ(0.31)
    pieces.push(painted(wrap.translate(0, -0.117 + 0.049 * i, 0), ribbon))
  }
  const blade = turned(
    ivory,
    [0.089, 0.202],
    [0.136, 0.269],
    [0.117, 0.421],
    [0.088, 0.613],
    [0.057, 0.748],
    [0, 0.902],
  )
  const { position, color } = blade.attributes
  const edge = new T.Color(cream),
    ridge = new T.Color(0xd2975b)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i),
      t = (position.getY(i) - 0.2) / 0.7
    position.setX(i, 0.43 * x * (z > 0 ? 1 : 0.65))
    position.setZ(i, z - 0.14 * t ** 3)
    const dye = z < -0.024 ? edge : z > 0.058 ? ridge : undefined
    if (dye) color.setXYZ(i, dye.r, dye.g, dye.b)
  }
  blade.computeVertexNormals()
  return mergeGeometries([...pieces, blade])
}

const skins = new WeakMap<T.BufferGeometry, ReturnType<typeof wolfskinFur>>()

// Bake the paint and seat the hair roots with the same transforms. The
// jaw belongs to the head only. On the hat the brush trails over the cape.
function wolfskin(m: Models, hat: boolean) {
  const mask = hat
    ? new T.Matrix4()
        .makeRotationX(0.12)
        .scale(new T.Vector3(0.93, 0.81, 0.79))
        .setPosition(0, 0.135, -0.07)
    : new T.Matrix4().makeRotationX(-0.15).scale(new T.Vector3(0.73, 0.73, 0.73))
  const pieces = [
    { name: 'WolfMask', matrix: mask },
    ...[-1, 1].map((side) => ({
      name: 'WolfEar',
      matrix: mask
        .clone()
        .multiply(new T.Matrix4().makeScale(side, 1, 1).setPosition(side * 0.196, 0.219, 0.002)),
    })),
    hat
      ? {
          name: 'WolfBrush',
          matrix: new T.Matrix4()
            .makeRotationZ(-0.23)
            .multiply(new T.Matrix4().makeRotationX(0.95))
            .scale(new T.Vector3(0.7, 0.66, 0.65))
            .setPosition(0, 0.125, 0.207),
        }
      : {
          name: 'WolfJaw',
          matrix: mask.clone().multiply(new T.Matrix4().makeTranslation(0, -0.109, -0.165)),
        },
  ]
  const parts = pieces.map(({ name, matrix }) => part(m, name, matrix))
  parts.push(part(m, 'WolfEyes', mask))
  if (hat) parts.push(...earFlaps())
  const geometry = mergeGeometries(parts)
  skins.set(geometry, wolfskinFur(m, pieces))
  return geometry
}

function wolfHead(m: Models) {
  return wolfskin(m, false)
}

function wolfHat(m: Models) {
  return wolfskin(m, true)
}

function earFlaps() {
  const parts = [oval(0x475271, 0.308, 0.21, 0.303).translate(0, 0.078, 0.005)]
  for (const side of [-1, 1]) {
    // Layer silver-tipped locks over the ear flaps.
    for (let i = 0; i < 3; i++) {
      parts.push(
        turned(
          i === 1 ? 0x899bb7 : 0xbecbe3,
          [0, -0.22 + 0.026 * i],
          [0.072, -0.06],
          [0.08, 0.055],
          [0, 0.155],
        )
          .rotateX(-0.34)
          .rotateZ(0.09 * side)
          .translate(side * (0.246 + 0.008 * i), 0.013, -0.065 + i * 0.084),
      )
    }
  }
  return parts
}

function crowHat(m: Models) {
  // An upswept velvet brim with two gold welts and a garnet hatband.
  const brim = turned(
    0x222744,
    [0.211, 0.011],
    [0.39, 0],
    [0.416, 0.022],
    [0.39, 0.046],
    [0.281, 0.054],
    [0.247, 0.196],
    [0.216, 0.212],
    [0, 0.214],
  )
  const rim = turned(gold, [0.407, 0.013], [0.42, 0.022], [0.408, 0.035])
  for (const g of [brim, rim]) {
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + 0.07 * (pos.getX(i) / 0.42) ** 4)
    g.computeVertexNormals()
  }
  const parts = [
    brim,
    rim,
    turned(ribbon, [0.283, 0.054], [0.283, 0.084], [0.264, 0.15]),
    turned(gold, [0.269, 0.139], [0.265, 0.156], [0.25, 0.157]),
    oval(gold, 0.067, 0.068, 0.027).translate(0, 0.104, -0.274),
    oval(0x1fc9bd, 0.041, 0.043, 0.021).translate(0, 0.105, -0.293),
  ]
  parts.push(crowModel(m, false).scale(0.7, 0.7, 0.7).translate(0, 0.31, 0))
  return mergeGeometries(parts)
}

function crowBody(m: Models) {
  return crowModel(m, true).scale(0.82, 0.82, 0.82).rotateZ(1.37)
}

// Fold the wings and tuck the beak for the bird in hand. The finished hat
// raises the primaries and turns the head to one side.
function crowModel(m: Models, folded: boolean) {
  const bird = [part(m, 'CrowBody'), part(m, 'CrowTail').rotateX(-0.18).translate(0, -0.063, 0.214)]
  const head = [
    part(m, 'CrowHead'),
    part(m, 'CrowEyes'),
    part(m, 'CrowJaw').translate(0, -0.063, -0.13),
  ]
  for (const g of head)
    bird.push(
      folded
        ? g.rotateX(-0.47).translate(0, 0.111, -0.223)
        : g.rotateY(0.55).translate(0, 0.218, -0.195),
    )
  for (const s of [-1, 1]) {
    const mirror = new T.Matrix4().makeScale(s, 1, 1)
    const arm = part(m, 'CrowWing', mirror)
    const fan = part(m, 'CrowFan', mirror)
      .scale(0.64, 1, 0.75)
      .rotateY(-0.4 * s)
      .translate(s * 0.302, 0.019, 0.018)
    for (const g of [arm, fan])
      bird.push(
        g
          .rotateX(folded ? 0.07 : -0.43)
          .rotateY((folded ? -1.31 : -0.92) * s)
          .rotateZ(s * (folded ? -0.35 : 0.47))
          .translate(s * 0.144, 0.077, -0.107),
      )
  }
  return mergeGeometries(bird)
}

const shapes = { wolfHead, crowBody, wolfHat, crowHat, bone, boneKnife: knife }
export function trophy(m: Models, parent: T.Object3D, kind: keyof typeof shapes) {
  const key = 'Trophy-' + kind
  if (!m.meshes.has(key)) m.meshes.set(key, shapes[kind](m))
  const item = m.make(key, parent)
  skins.get(item.geometry)?.(item)
  return item
}
