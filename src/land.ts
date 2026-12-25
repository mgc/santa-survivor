import * as T from 'three'
import { Models, random, glow, radial } from './models.ts'
import { dist } from './game/geometry.ts'
import { limits, stones, lanterns, tree, wood, berry } from './game/yard.ts'
import { type Elf } from './game/player.ts'
import { tune } from './game/rules.ts'
import { elevation, trail } from './snow.ts'
const white = 0xffffff
export function landscape(s: T.Scene, m: Models) {
  const r = random(442)
  const put = m.place.bind(m)
  function fence(x: number, z: number, b: number, d: number, scale = 1) {
    const n = Math.ceil(Math.hypot(x - b, z - d) / (2.1 * scale)),
      a = Math.atan2(z - d, b - x)
    let px = x,
      pz = z,
      py = elevation(x, z)
    for (let i = 0; i <= n; i++) {
      const f = i / n,
        x1 = x + (b - x) * f,
        z1 = z + (d - z) * f,
        y = elevation(x1, z1)
      put(
        'Post',
        x1,
        y - 0.048,
        z1,
        scale,
        a + r() * 0.3,
        white,
        scale >= 0.8,
        m.painted,
        (r() - 0.5) * 0.13,
      )
      if (i !== 0)
        put(
          'Rail',
          (x1 + px) / 2,
          (py + y) / 2,
          (z1 + pz) / 2,
          [Math.hypot(x1 - px, y - py, z1 - pz) / 2.03, scale, scale],
          a,
          white,
          scale >= 0.8,
          m.painted,
          Math.atan2(y - py, Math.hypot(x1 - px, z1 - pz)),
        )
      px = x1
      py = y
      pz = z1
    }
  }
  const { north, south, right, left } = limits
  fence(left - 0.35, north, left - 0.35, south + 0.47)
  fence(right + 0.4, north, right + 0.4, south + 0.42)
  fence(left - 0.22, south + 0.46, right + 0.39, south + 0.46)
  fence(-1.24, north - 0.43, -0.16, north - 0.43)
  fence(3.66, north - 0.5, right + 0.25, north - 0.5)
  for (let j = -13; j > -81; j -= 3.77) {
    for (const side of [-1, 1]) {
      const x = trail(j) + side * 3.15,
        z = j - 3.77,
        b = trail(z) + side * 3.15
      fence(x, j, b, z, 0.76)
    }
  }
  // Fir stands. The carved trail is open all the way to the high ridge.
  const distant = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  for (let i = 0; i < 3150; i++) {
    const a = r() * Math.PI * 2,
      d = 19 + Math.sqrt(r()) * 121
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d
    if (
      (x > left - 8 && x < right + 8 && z > north - 7 && z < south + 8) ||
      (z < -10 && Math.abs(x - trail(z)) < 4.92)
    )
      continue
    const h = 0.24 + r() * 0.79
    put(
      'Copse',
      x,
      elevation(x, z) - 0.19,
      z,
      [h, h * (0.94 + r() * 0.42), h],
      a,
      new T.Color().setScalar(0.65 + r() * 0.5),
      false,
      distant,
    )
  }
  for (let j = 0; j < 710; j++) {
    const x = r() * 146 - 73,
      z = -17 - r() * 84
    if (Math.abs(x - trail(z)) < 6.02 || (x < -20 && x > -49 && z > -48)) continue
    const h = 0.42 + 0.71 * r()
    put(
      'Copse',
      x,
      elevation(x, z) - 0.34,
      z,
      [h * 0.89, h * (0.7 + r() * 0.4), h * 0.89],
      j,
      0xe4eeff,
      false,
      distant,
    )
  }
  for (let j = 0; j < 152; j++) {
    const a = r() * Math.PI * 2,
      d = 22 + r() * 28
    const x = Math.sin(a) * d,
      z = Math.cos(a) * d
    if (
      (x > left - 9 && x < right + 9 && z > north - 13 && z < south + 9) ||
      (z < -10 && Math.abs(x - trail(z)) < 6.62)
    )
      continue
    const h = 0.52 + r() * 0.84
    put('Fir', x, elevation(x, z) - 0.24, z, h, a, white, false)
  }
  for (const [x, z, h] of [
    [-28, 5, 1.59],
    [26.86, -0.14, 1.48],
    [-28, -9, 1.8],
    [10, -21, 1.69],
    [6.84, -22, 1.25],
    [-5, -24, 1.62],
    [-16, 35, 1.81],
  ]) {
    put('Fir', x, elevation(x, z) - 0.14, z, h * 0.81, 1, white, false)
  }
  // Snow-capped granite, grass and smaller sprigs along the working routes.
  for (const [x, z, scale] of stones) put('Rune', x, 0, z, scale, -0.5 + r(), white)
  const patches = [
    [-11, 7.8],
    [10, 5.7],
    [-4.75, 11.94],
    [4.97, 11.74],
    [-14.51, -1],
    [13.8, 8.4],
    [3.75, -5.56],
    [11.73, 0.56],
    [-0.82, -8],
    [15, 22],
    [-12, 21.5],
    [3, 25.3],
  ]
  for (const [x, z] of [...patches, ...stones, ...lanterns]) {
    const side = x > 0 ? -1 : 1
    for (let i = 0; i < 4; i++) {
      const d = 0.16 + r() * 0.518
      put(
        'Stone',
        x + side * (0.39 + r() * 1.27),
        -0.13,
        z + 1.45 * r() - 0.74,
        [d, d * 0.9, d * 0.84],
        r() * 6,
      )
    }
    for (let i = 0; i < 4; i++)
      put('Tuft', x + (r() - 0.5) * 3.6, 0, z + (r() - 0.5) * 2.03, 0.56 + r() * 0.78, r() * 5)
  }
  for (const [x, z] of patches) {
    put('Twigs', x, 0, z, 0.39, 1)
    put('Fruit', x, 0, z, 0.39, 1)
  }
  for (const [x, z] of lanterns) {
    const a = x > 0 ? Math.PI : 0
    put('Hook', x, 0, z, 1, a)
    put('Flame', x, 0, z, 1, a, white, false, m.lit)
    glow(s, x + 0.615 * Math.cos(a), 1.18, z, 1.54)
  }
  // Drifts bank against the split rails around the clearing.
  for (let i = 0; i < 246; i++) {
    const side = i % 2 === 0 ? -1 : 1
    const x = i < 170 ? side * (19 + r() * 2.2) - 1 : r() * 40 - 20
    const z = i < 170 ? r() * 41 - 13 : 28 + r() * 1.4
    const d = 0.7 + r() * 2.25
    put(
      'Stone',
      x,
      elevation(x, z) - 0.426,
      z,
      [d, 0.64 + r() * 0.67, d * 0.81],
      r() * 6,
      0xf4f8ff,
      false,
    )
  }
  // Framing banners are visible from either resource corner.
  for (const side of [-1, 1]) {
    const x = -9 + side * 8.39,
      z = -5.25
    put('Hook', x, 0, z, 1.89, side < 0 ? 0 : Math.PI)
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 256
    const g = c.getContext('2d')!
    g.fillStyle = '#a92f21'
    g.fillRect(0, 0, 128, 256)
    g.lineWidth = 5
    g.strokeStyle = '#ffe2ad'
    g.beginPath()
    g.moveTo(64, 20)
    g.lineTo(64, 190)
    for (let j = 0; j < 3; j++) {
      const y = 38 + 36 * j
      g.moveTo(23, y + 45)
      g.lineTo(64, y)
      g.lineTo(105, y + 45)
    }
    g.stroke()
    g.clearRect(0, 245, 128, 11)
    const tex = new T.CanvasTexture(c)
    tex.colorSpace = T.SRGBColorSpace
    const banner = new T.Mesh(
      new T.PlaneGeometry(0.76, 1.65, 10, 9),
      new T.MeshLambertMaterial({ map: tex, side: T.DoubleSide, alphaTest: 0.3 }),
    )
    const v = banner.geometry.getAttribute('position')
    for (let k = 0; k < v.count; k++) {
      const f = v.getX(k),
        t = v.getY(k)
      v.setZ(k, 0.057 * Math.cos(f * 15) + 0.051 * Math.sin(t * 3))
      if (t < -0.8) v.setY(k, t + 0.273 - 0.73 * Math.abs(f))
    }
    banner.geometry.computeVertexNormals()
    banner.position.set(x - side * 0.747, 2.17, z + 0.18)
    banner.castShadow = true
    s.add(banner)
  }
}

export function pickups(s: T.Scene, m: Models) {
  const logs: T.Mesh[] = [],
    clusters: T.Mesh[] = []
  for (let i = 0; i < tune.patchSize; i++) {
    const row = i < 3 ? 0 : i < 5 ? 1 : 2,
      col = i < 3 ? i - 1 : i < 5 ? i - 3.5 : 0
    const l = m.make('Log', s, wood.x + col * 0.497, 0.249 + row * 0.429, wood.z + 0.024 * i, 1.27)
    l.rotation.y = 0.34
    logs.push(l)
    const a = (i * Math.PI) / 3,
      px = berry.x + 0.612 * Math.sin(a),
      pz = berry.z + 0.56 * Math.cos(a)
    m.place('Twigs', px, 0, pz, 0.86, a)
    const b = m.make('Fruit', s, px, 0, pz, 0.86)
    b.rotation.y = a
    clusters.push(b)
  }
  return (w: number, b: number) => {
    logs.forEach((l, i) => {
      l.visible = i < tune.patchSize - w
    })
    clusters.forEach((l, i) => {
      l.visible = i < tune.patchSize - b
    })
  }
}
export function yule(scene: T.Scene, m: Models) {
  const root = new T.Group()
  root.position.set(tree.x, 0, tree.z)
  scene.add(root)
  m.make('Yule', root, 0, 0, 0, 1, m.canopy(m.painted))
  const cord = m.canopy(new T.MeshLambertMaterial({ color: 0x573e25 }))
  const gold = m.canopy(new T.MeshBasicMaterial({ color: 0xffe490 }))
  const bulbs: T.Vector3[] = []
  for (let k = 0; k < 5; k++) {
    const pts: T.Vector3[] = []
    for (let j = 0; j <= 90; j++) {
      const a = (j * Math.PI * 2) / 90
      const radius = 3.25 - 0.477 * k + 0.048 * Math.cos(7 * a)
      const h = 1.93 + k * 1.215 + 0.212 * Math.cos(4 * a + k * 1.8)
      const v = new T.Vector3(radius * Math.sin(a), h, radius * Math.cos(a))
      pts.push(v)
      if (j % (k < 3 ? 2 : 3) === 0 && j < 90) bulbs.push(v)
    }
    root.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 94, 0.014, 4, false), cord))
  }
  const beads = new T.InstancedMesh(new T.SphereGeometry(0.053, 7, 6), gold, bulbs.length)
  const lights = new T.BufferGeometry().setFromPoints(bulbs)
  const glints = new T.Points(
    lights,
    m.canopy(
      new T.PointsMaterial({
        map: radial(['#fff', '#ffffff87', '#ffffff1b', '#ffffff00']),
        color: 0xff8518,
        size: 0.65,
        blending: T.AdditiveBlending,
        depthWrite: false,
        transparent: true,
      }),
    ),
  )
  bulbs.forEach((v, i) => beads.setMatrixAt(i, new T.Matrix4().makeTranslation(v)))
  root.add(beads, glints)
  const star = new T.Group()
  star.position.y = 8.84
  const outline: T.Vector3[] = []
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.352 : 0.855,
      t = (i * Math.PI) / 5
    outline.push(new T.Vector3(r * Math.sin(t), r * Math.cos(t), 0))
  }
  const edge = new T.MeshBasicMaterial({ color: 0xffc354 })
  const geom = new T.BufferGeometry(),
    v: number[] = [],
    colors: number[] = []
  for (let i = 0; i < 10; i++) {
    const a = outline[i],
      b = outline[(i + 1) % 10]
    const rod = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, a.distanceTo(b) + 0.044, 8), edge)
    rod.position.copy(a).lerp(b, 0.5)
    rod.rotation.z = -Math.atan2(a.x - b.x, a.y - b.y)
    star.add(rod)
    v.push(0, 0, 0.26, a.x, a.y, 0, b.x, b.y, 0)
    const tint = new T.Color(i % 2 === 0 ? 0xffae24 : 0xffe661)
    colors.push(1, 0.932, 0.476, tint.r, tint.g, tint.b, tint.r, tint.g, tint.b)
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(v, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const core = new T.Mesh(
    geom,
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }),
  )
  const light = glow(star, 0, 0, -0.26, 6.23, 0xff9b18, 0.71)
  star.add(core)
  root.add(star)
  return (yaw: number, win: number, me: Elf) => {
    m.lift.value = 0.77 * (1 - win) * (1 - T.MathUtils.smoothstep(dist(me, tree), 2.48, 5.42))
    star.rotation.y = -yaw
    core.visible = light.visible = win > 0
    star.scale.setScalar(1 + win * 0.48)
    edge.color.setHex(win ? 0xffbd37 : 0xffc354)
    gold.color.setHex(win ? 0xfff3bd : 0xffed88)
    glints.material.opacity = 0.9 + win * 0.6
  }
}
