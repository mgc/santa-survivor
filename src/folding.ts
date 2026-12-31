import * as T from 'three'
import { clamp, type Vec } from './game/geometry.ts'
import { hasBow, type Finish, type Toy } from './game/items.ts'
import type { TableJob, World } from './game/world.ts'
import { bowMat, deck, paperMat, tableHeight } from './game/yard.ts'
import { contact, glow, mix, type Models } from './models.ts'

// Same paper and lid dyes as the finished models in art/kit.py.
const dyes = {
  basic: [0xce2924, 0xf13824],
  fancy: [0x1959aa, 0x227ed2],
  ribbon: [0x0f6c58, 0x1f9571],
  bag: [0xb7793e, 0x963f29],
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
  return a
}

function ribbonTexture() {
  // A satin highlight running the length of the ribbon, with a
  // contrasting selvedge that stays visible when it turns edge-on.
  const strip = document.createElement('canvas')
  strip.width = 64
  strip.height = 8
  const b = strip.getContext('2d')!
  b.fillStyle = '#ffae19'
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
  return ribbon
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
  // Compile with the normals that computeVertexNormals updates on first use.
  geo.setAttribute('normal', pos.clone())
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
    // A finished gift can wait on its mat for the rest of the shift.
    stars.visible = t < 1 || burst * 0.79 < 1
    if (!stars.visible) return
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

function mat(scene: T.Scene, spot: Vec) {
  const bench = new T.Group()
  bench.position.set(spot.x, deck.h + tableHeight + 0.008, spot.z)
  bench.visible = false
  scene.add(bench)
  const mote = flurry(bench)
  const shadow = contact(bench, 1.72, 1.44, 0.84)
  shadow.position.y = 0.001
  const halo = glow(bench, 0, 0.43, 0, 2.3)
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
  // Pose from the shared job clock. Snipping, walking away and reconnecting
  // midway all land on the same creases, without queuing local animations.
  function update(s: World, now: number, job: TableJob | null, ready: boolean) {
    // On pickup finish the short arc in the carrier's moving frame.
    if (s.round !== lastRound) {
      waiting = collecting = undefined
      until = 0
      lastRound = s.round
    }
    if (waiting && waiting !== job?.toy.id) {
      collecting = waiting
      catchTime = now
    }
    handoff = ease(now - catchTime, 0, 279)
    waiting = job?.toy.id
    if (job && s.phase === 'working' && !ready) until = job.finish + 339
    if (!job && now >= until) return 1
    const clock = s.phase === 'working' ? now : s.phase === 'clearing' ? s.deadline : s.started
    const t = !job || ready ? 1 : clamp(1 - (job.finish - clock) / job.duration, 0, 1)
    const burst = 1 + (clock - until) / 656
    bench.visible = true
    shadow.visible = !!job
    mote(t, burst)
    halo.material.opacity = 0.2 * Math.sin(pi * t) + 0.99 * Math.sin(pi * clamp(burst, 0, 1)) ** 2
    return t
  }
  return { bench, update, receive }
}

// Use the same knot and crossed straps for the final animation pose, the
// carrier, loose gifts and deliveries. A bag ties just below its handles.
export function addBow(m: Models, parent: T.Object3D, bag: boolean) {
  if (!bag) m.make('GiftSash', parent)
  const knot = m.make('GiftBow', parent, 0, bag ? 0.653 : 0.514, bag ? 0.182 : 0)
  if (bag) {
    knot.rotation.x = 1.14
    knot.scale.setScalar(0.83)
  }
  return knot
}

export function folding(scene: T.Scene, show: Show, m: Models) {
  const left = mat(scene, paperMat)
  const right = mat(scene, bowMat)
  const bench = left.bench
  const paper = strips(bench, 5, 6, 12)
  const prints = new Map<Finish, T.CanvasTexture>()
  function fold(s: World, now: number) {
    const f = s.fold
    const t = left.update(s, now, f, !!f?.toy.wrap)
    paper.mesh.visible = false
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
    if (t >= 0.786) return

    const crease = ease(t, 0.24, 0.568)
    const w = mix(0.482, bag ? 0.302 : 0.354, crease),
      d = mix(0.341, bag ? 0.199 : 0.285, crease)
    if (!prints.has(f.wrap)) prints.set(f.wrap, stationery(f.wrap))
    const sheet = paper.mesh
    sheet.material.map = prints.get(f.wrap)!
    sheet.material.emissive.setHex(dyes[f.wrap][0]).multiplyScalar(0.21)
    sheet.position.y = h
    sheet.rotation.y = yaw
    sheet.scale.setScalar(ease(t, 0, 0.125) * (1 - ease(t, 0.714, 0.786)))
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
  }

  const satin = strips(right.bench, 2, 2, 36)
  const band = satin.mesh.material
  band.emissive.setScalar(0.34)
  const tips = [0, 1].map(() => glow(right.bench, 0, 0, 0, 0.47, 0xffed8d))
  const arrival = new T.Vector3()
  const turn = new T.Quaternion()
  let placed: number | undefined
  function tie(s: World, now: number, previous?: T.Group) {
    const job = s.tying
    const done = !!job && hasBow(job.toy)
    const t = right.update(s, now, job, done)
    satin.mesh.visible = false
    for (const tip of tips) tip.visible = false
    if (!job) {
      placed = undefined
      return
    }
    // Start at the mittens when we saw the handoff. A late joiner sees
    // the same job already in flight, without replaying that first arc.
    if (placed !== job.toy.id) {
      placed = job.toy.id
      arrival.set(0, 0, 0)
      turn.identity()
      if (previous) {
        previous.getWorldPosition(arrival).sub(right.bench.position)
        if (arrival.length() < 3.51) previous.getWorldQuaternion(turn)
        else arrival.set(0, 0, 0)
      }
    }
    const bag = job.toy.wrap === 'bag'
    const drop = ease(t, 0, 0.125)
    const lift = ease(t, 0.14, 0.33) * (1 - ease(t, 0.81, 1))
    const reveal = Math.sin(pi * ease(t, 0.68, 1))
    const h = 0.21 * Math.sin(pi * drop) + 0.18 * lift + 0.16 * reveal
    const yaw = 2 * pi * ease(t, 0.17, 0.73) + 0.29 * reveal
    const scale = 1 + 0.09 * lift + 0.21 * reveal
    const gift = show(job.toy, right.bench, 0, h, 0, scale, yaw)
    if (drop < 1) {
      gift.position.addScaledVector(arrival, 1 - drop)
      gift.quaternion.slerp(turn, 1 - drop)
    }
    if (done || t < 0.13) return
    if (t >= 0.63) {
      // The loops open outwards from the knot, then bounce as it cinches.
      const open = ease(t, 0.63, 0.82)
      const spring = Math.sin(pi * ease(t, 0.71, 0.95))
      const knot = (gift.userData.knot ??= addBow(m, gift, bag))
      knot.scale.set(open * (1 + 0.19 * spring), Math.sqrt(open) * (1 + 0.32 * spring), open)
      if (bag) knot.scale.multiplyScalar(0.83)
    }
    if (t >= 0.81) return
    if (!band.map) band.map = band.emissiveMap = ribbonTexture()
    const tighten = ease(t, 0.39, 0.71)
    const width = ease(t, 0.13, 0.31) * (1 - ease(t, 0.68, 0.81))
    satin.shape((k, u, v, at) => {
      // Two free ends spiral up, brush the corners and cross at the knot.
      const a = pi * (k + 5.4 * t - 1.17 * v)
      const edge = Math.min(0.34 / Math.abs(Math.cos(a + yaw)), 0.27 / Math.abs(Math.sin(a + yaw)))
      const toKnot = 1 - 0.972 * ease(v, 0.664, 1)
      const radius = mix(0.88 - 0.15 * v, (edge + 0.064) * toKnot * scale, tighten)
      const twist = u * width * (0.076 - 0.014 * v)
      const r = radius + twist * Math.sin(a * 1.34)
      const height = mix(
        0.112 + 0.864 * v + 0.088 * Math.sin(a),
        (bag ? 0.727 : 0.605) * scale * (0.255 + 0.745 * ease(v, 0, 0.671)),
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
  return {
    hide() {
      left.bench.visible = right.bench.visible = false
    },
    update(s: World, now: number, previous?: T.Group) {
      fold(s, now)
      tie(s, now, previous)
    },
    receive(item: Toy, gift: T.Group, grip: T.Group) {
      const origin = hasBow(item) ? right : left
      origin.receive(item, gift, grip)
    },
  }
}
