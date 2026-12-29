import * as T from 'three'
import { clamp } from './game/geometry.ts'
import type { Finish, Toy } from './game/items.ts'
import type { World } from './game/world.ts'
import { wrap } from './game/yard.ts'
import { contact, glow, mix } from './models.ts'

// Same paper, lid and ribbon dyes as the finished models in art/kit.py.
const dyes = {
  basic: [0xce2924, 0xf13824, 0xffb638],
  fancy: [0x1959aa, 0x227ed2, 0xffe08a],
  ribbon: [0x0f6c58, 0x1f9571, 0xf42f27],
  bag: [0xb7793e, 0x963f29, 0xce171d],
}
const ease = T.MathUtils.smoothstep
const pi = Math.PI

// Print little sprigs of frost and a gold foil border on the cut edge.
// Creases pick up light on both sides as the sheet turns over.
function stationery(finish: Finish) {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const [paper, lid] = dyes[finish]
  const ink = g.createLinearGradient(0, 0, 0, 256)
  ink.addColorStop(0, '#' + lid.toString(16).padStart(6, '0'))
  ink.addColorStop(1, '#' + paper.toString(16).padStart(6, '0'))
  g.fillStyle = ink
  g.fillRect(0, 0, 256, 256)
  g.fillStyle = '#ffdb70'
  for (const x of [5, 248]) g.fillRect(x, 0, 3, 256)
  for (const y of [5, 20]) g.fillRect(0, y, 256, y === 5 ? 8 : 3)
  g.strokeStyle = '#fff1bf'
  g.lineCap = 'round'
  g.lineWidth = 4
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) {
      g.save()
      g.translate(46 + 82 * i, 61 + 73 * j)
      if ((i + j) % 2) g.scale(0.52, 0.52)
      g.beginPath()
      for (let k = 0; k < 6; k++) {
        g.rotate(pi / 3)
        g.moveTo(0, 0)
        g.lineTo(0, 25)
        g.moveTo(-6, 17)
        g.lineTo(0, 12)
        g.lineTo(6, 17)
      }
      g.stroke()
      g.restore()
    }
  }
  const a = new T.CanvasTexture(c)
  a.colorSpace = T.SRGBColorSpace
  // A satin highlight running the length of the ribbon, with a
  // contrasting selvedge that stays visible when it turns edge-on.
  const strip = document.createElement('canvas')
  strip.width = 64
  strip.height = 8
  const b = strip.getContext('2d')!
  b.fillStyle = '#' + dyes[finish][2].toString(16)
  b.fillRect(0, 0, 64, 8)
  const sheen = b.createLinearGradient(0, 0, 64, 0)
  sheen.addColorStop(0, '#79211f90')
  sheen.addColorStop(0.39, '#ffffdb10')
  sheen.addColorStop(0.75, '#fffaad8a')
  sheen.addColorStop(1, '#80241a75')
  b.fillStyle = sheen
  b.fillRect(0, 0, 64, 8)
  b.fillStyle = '#ffeb91'
  for (const x of [3, 57]) b.fillRect(x, 0, 4, 8)
  const ribbon = new T.CanvasTexture(strip)
  ribbon.colorSpace = T.SRGBColorSpace
  return { card: a, ribbon }
}

// Subdivide across a flap as well as along it so the corners can lag the
// centre. All four flaps share one surface, both lengths of satin a second.
function strips(parent: T.Group, count: number, wide: number, long: number) {
  const vertices = (wide + 1) * (long + 1) * count
  const pos = new T.Float32BufferAttribute(new Float32Array(vertices * 3), 3)
  const uv = new T.Float32BufferAttribute(new Float32Array(vertices * 2), 2)
  const idx = []
  for (let i = 0; i < vertices; i++) {
    const x = i % (wide + 1)
    const y = Math.floor(i / (wide + 1)) % (long + 1)
    uv.setXY(i, x / wide, y / long)
    if (x && y) idx.push(i - wide - 2, i - 1, i, i - wide - 2, i, i - wide - 1)
  }
  const geo = new T.BufferGeometry()
  geo.setIndex(idx)
  geo.setAttribute('position', pos.setUsage(T.DynamicDrawUsage))
  geo.setAttribute('uv', uv)
  const mesh = new T.Mesh(geo, new T.MeshLambertMaterial({ side: T.DoubleSide }))
  mesh.frustumCulled = false
  parent.add(mesh)
  function shape(plot: (k: number, u: number, v: number, at: T.Vector3) => void) {
    mesh.visible = true
    const at = new T.Vector3()
    for (let i = 0; i < vertices; i++) {
      plot(Math.floor(i / ((wide + 1) * (long + 1))), uv.getX(i) * 2 - 1, uv.getY(i), at)
      pos.setXYZ(i, at.x, at.y, at.z)
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
  return { mesh, shape }
}

// Stars are double-sided cutouts. Turning edge-on gives them a glint
// without depending on point sizes, screen resolution or post-processing.
function flurry(parent: T.Group) {
  const points = [0, 0, 0],
    faces = []
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 0.27 : 1
    points.push(Math.cos((i * pi) / 4) * r * 0.81, Math.sin((i * pi) / 4) * r, 0)
    faces.push(0, i + 1, 1 + ((i + 1) % 8))
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setIndex(faces)
  const stars = new T.InstancedMesh(geo, new T.MeshBasicMaterial({ side: T.DoubleSide }), 60)
  const o = new T.Object3D()
  for (let i = 0; i < stars.count; i++)
    stars.setColorAt(i, new T.Color([0xffde73, 0xfff5c9, 0xffb433, 0xfffcf2, 0x93fffe][i % 5]))
  stars.instanceMatrix.setUsage(T.DynamicDrawUsage)
  stars.frustumCulled = false
  parent.add(stars)
  return (t: number, burst: number) => {
    for (let i = 0; i < stars.count; i++) {
      const pop = i >= 36
      const p = pop ? clamp(burst * (1 + 0.21 * Math.sin(i)), 0, 1) : (t * 2 + i * 0.311) % 1
      const a = i * 2.407 + (pop ? 0.29 * p : p * 4.71 + t * 2.47)
      const r = pop ? 0.18 + (1 - (1 - p) ** 3) * (1.126 + 0.22 * Math.cos(i)) : 1.02 - p * 0.598
      const h = pop ? 0.8 + p * (2.1 + 0.85 * Math.sin(i * 27)) - p * p * 1.91 : 0.08 + p * 1.05
      const strength = pop ? 1 : ease(t, 0, 0.23) * (1 - ease(t, 0.66, 0.88))
      const size = strength * Math.sin(p * pi) * (pop ? 0.082 : 0.049)
      o.position.set(r * Math.cos(a), h, r * Math.sin(a))
      o.rotation.set(-0.38, a * 2.2 + i, p * 1.64)
      o.scale.setScalar(size)
      o.updateMatrix()
      stars.setMatrixAt(i, o.matrix)
    }
    stars.instanceMatrix.needsUpdate = true
  }
}

type Show = (
  item: Toy,
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  size: number,
  yaw: number,
) => T.Group

export function folding(scene: T.Scene, show: Show) {
  const bench = new T.Group()
  bench.position.set(wrap.x, 1.302, wrap.z + 0.14)
  bench.visible = false
  scene.add(bench)
  const mote = flurry(bench)
  const shadow = contact(bench, 1.72, 1.44, 0.84)
  shadow.position.y = 0.001
  const halo = glow(bench, 0, 0.43, 0, 2.3)
  const paper = strips(bench, 5, 6, 12)
  const satin = strips(bench, 2, 2, 28)
  const prints = new Map<Finish, ReturnType<typeof stationery>>()
  const tips = [0, 1].map(() => glow(bench, 0, 0, 0, 0.47, 0xffed8d))
  let waiting: number | undefined
  let collecting: number | undefined
  let handoff = 0
  let catchTime = 0
  function receive(item: Toy, gift: T.Group, grip: T.Group) {
    if (item.id !== collecting || handoff >= 1) return
    const offset = bench.position.clone()
    offset.y += 0.19 * Math.sin(pi * handoff)
    grip.worldToLocal(offset)
    if (offset.length() > 3.51) return
    gift.position.lerp(offset, 1 - handoff)
    gift.quaternion.slerp(grip.getWorldQuaternion(new T.Quaternion()).invert(), 1 - handoff)
  }
  let lastRound = -1,
    until = 0
  function hide() {
    bench.visible = false
  }
  // Pose from the shared job clock. Snipping, walking away and reconnecting
  // midway all land on the same creases, without queuing local animations.
  function update(s: World, now: number) {
    const f = s.fold
    // The serial moves into the carrier's grip in the same snapshot as
    // completion. Finish the short arc in that grip's own moving frame.
    if (s.round !== lastRound) {
      waiting = collecting = undefined
      until = 0
      lastRound = s.round
    }
    if (waiting && waiting !== f?.toy.id) {
      collecting = waiting
      catchTime = now
    }
    handoff = ease(now - catchTime, 0, 279)
    waiting = f?.toy.id
    if (f && s.phase === 'working' && !f.toy.wrap) until = f.finish + 339
    if (!f && now >= until) return
    const clock = s.phase === 'working' ? now : s.phase === 'clearing' ? s.deadline : s.started
    const t = !f || f.toy.wrap ? 1 : clamp(1 - (f.finish - clock) / f.duration, 0, 1)
    const burst = 1 + (clock - until) / 656
    bench.visible = true
    paper.mesh.visible = satin.mesh.visible = false
    shadow.visible = !!f
    tips.forEach((o) => (o.visible = false))
    mote(t, burst)
    halo.material.opacity = 0.2 * Math.sin(pi * t) + 0.99 * Math.sin(pi * clamp(burst, 0, 1)) ** 2
    if (!f) return

    const bag = f.wrap === 'bag'
    const lift = ease(t, 0, 0.19) * (1 - ease(t, 0.83, 1))
    const reveal = Math.sin(pi * ease(t, 0.7, 1))
    const h =
      lift * 0.167 + 0.122 * reveal + 0.157 * ease(t, 0, 0.108) * (1 - ease(t, 0.188, 0.381))
    const yaw = lift * Math.sin(2 * pi * t) * 0.347 + 0.413 * reveal
    const finished = t >= 0.703
    const item = finished ? { ...f.toy, wrap: f.wrap } : f.toy
    const tall = item.kind === 'robot' || item.kind === 'walkieTalkie'
    const scale = finished
      ? 0.57 + 0.43 * ease(t, 0.701, 0.789) + 0.27 * reveal
      : 1 + (tall ? -0.059 : 0.105) * lift - 0.674 * ease(t, 0.216, 0.617)
    const toyLift = finished ? 0 : 0.079 * lift + 0.036 * Math.sin(t * 13) * lift
    show(item, bench, 0, h + toyLift, 0, scale, yaw)
    if (t >= 0.91) return

    const crease = ease(t, 0.24, 0.568)
    const w = mix(0.482, bag ? 0.302 : 0.354, crease),
      d = mix(0.341, bag ? 0.199 : 0.285, crease)
    if (!prints.has(f.wrap)) prints.set(f.wrap, stationery(f.wrap))
    const sheet = paper.mesh
    const print = prints.get(f.wrap)!
    sheet.material.map = print.card
    sheet.material.emissive.setHex(dyes[f.wrap][0]).multiplyScalar(0.21)
    sheet.position.y = h
    sheet.rotation.y = yaw
    sheet.scale.setScalar(ease(t, 0, 0.125) * (1 - ease(t, 0.714, 0.786)))
    if (t < 0.786)
      paper.shape((k, u, v, at) => {
        if (k === 4) {
          at.set(w * u, 0, d * (v * 2 - 1))
          return
        }
        // The two long edges rise first. Bend the lip over a second crease
        // only as the wall below it reaches vertical. Tuck the ears in last.
        const start = 0.086 + 0.093 * k
        const p = t - start - 0.027 * u * u - 0.021 * u
        const side = k < 2
        const width = side ? d : w
        const depth = side ? w : d
        const sign = k % 2 ? 1 : -1
        const wall = ease(p, 0, 0.255)
        const edge = ease(p, 0.165, 0.345)
        const curl = v * v * (1 - edge)
        const a = pi * 0.5 * wall + 0.473 * curl + 0.075 * curl * Math.sin(22 * t + k + u * 2)
        const b = a + pi * 0.5 * edge
        const y = mix(0.732, bag ? 0.677 : 0.519, crease) + 0.009 * k
        const base = y * Math.min(1, v * 1.5)
        const lip = (depth + 0.024) * Math.max(0, 3 * v - 2)
        const span = (width + 0.123 * v * (1 - wall)) * (1 - 0.24 * ease(v, 0.79, 1))
        const r = sign * (depth + base * Math.cos(a) + lip * Math.cos(b))
        at.set(side ? r : span * u, base * Math.sin(a) + lip * Math.sin(b), side ? span * u : r)
      })

    if (t < 0.25) return
    const band = satin.mesh.material
    band.map = band.emissiveMap = print.ribbon
    band.emissive.setScalar(0.344)
    const tighten = ease(t, 0.573, 0.857)
    const width = ease(t, 0.25, 0.47) * (1 - ease(t, 0.815, 0.91))
    satin.shape((k, u, v, at) => {
      // Counterpart tails spiral up from the worktop, then cross over
      // one another at the knot on the finished parcel.
      const a = pi * (k + 4.5 * t - 0.92 * v)
      const edge = Math.min(w / Math.abs(Math.cos(a + yaw)), d / Math.abs(Math.sin(a + yaw)))
      const toKnot = 1 - 0.972 * ease(v, 0.664, 1)
      const radius = mix(1.021 - 0.218 * v, (edge + 0.064) * toKnot * Math.max(1, scale), tighten)
      const twist = u * width * (0.057 - 0.014 * v)
      const r = radius + twist * Math.sin(a * 1.34)
      const height = mix(
        0.137 + 0.735 * v + 0.088 * Math.sin(a),
        (bag ? 0.727 : 0.605) * Math.max(1, scale) * (0.255 + 0.745 * ease(v, 0, 0.671)),
        tighten,
      )
      at.set(r * Math.cos(a), h + height + twist * Math.cos(a * 1.34), r * Math.sin(a))
      if (u === 0 && v === 1) {
        const tip = tips[k]
        tip.position.copy(at)
        tip.visible = true
        tip.material.opacity = 1.59 * width
      }
    })
  }
  return { hide, update, receive }
}
