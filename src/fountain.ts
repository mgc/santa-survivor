import * as T from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { forInstances } from './scene-draw.ts'
import type { Models } from './models.ts'
import { tune } from './game/rules.ts'

const gold = 0xffb632,
  cream = 0xffefc2,
  red = 0xd51d2c,
  cocoa = 0x6e2911
const tau = 2 * Math.PI

// Merge the painted parts once. The loose kit, preview and every placed
// fountain share the same turned profiles and enamel decorations.
function painted() {
  const parts: T.BufferGeometry[] = []
  function add(color: number, g: T.BufferGeometry) {
    const c = new T.Color(color)
    const n = g.attributes.position.count
    const colors = new T.BufferAttribute(new Float32Array(n * 3), 3)
    for (let i = 0; i < n; i++) colors.setXYZ(i, c.r, c.g, c.b)
    parts.push(g.setAttribute('color', colors))
  }
  function turn(color: number, ...profile: [number, number][]) {
    add(
      color,
      new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        32,
      ),
    )
  }
  return { add, turn, join: () => mergeGeometries(parts) }
}

function stand() {
  const { add, turn, join } = painted()
  turn(gold, [0, -0.09], [0.57, -0.09], [0.62, 0.05], [0.59, 0.12], [0.46, 0.13])
  turn(red, [0.56, 0.11], [0.49, 0.19], [0.36, 0.23], [0.32, 0.39])
  turn(gold, [0.34, 0.22], [0.41, 0.26], [0.4, 0.3], [0.33, 0.32], [0.36, 0.39], [0.63, 0.46])
  turn(red, [0.51, 0.4], [0.68, 0.45], [0.8, 0.56], [0.83, 0.69])
  turn(gold, [0.8, 0.63], [0.875, 0.67], [0.875, 0.73], [0.85, 0.76], [0.78, 0.76], [0.75, 0.64])
  for (let i = 0; i < 16; i++) {
    const a = (i * tau) / 16
    add(
      i % 2 ? cream : gold,
      new T.BoxGeometry(0.09, 0.09, 0.035)
        .rotateZ(Math.PI / 4)
        .rotateX(0.53)
        .translate(0, 0.562, 0.805)
        .rotateY(a),
    )
    if (i % 2) {
      // Marshmallows sit just above the surface of the pool.
      add(
        cream,
        new T.CylinderGeometry(0.06, 0.06, 0.098, 9)
          .rotateZ(Math.sin(i) * 0.6)
          .translate(0, 0.739, 0.685)
          .rotateY(a),
      )
    }
  }
  for (const [r, y, below] of tiers) {
    turn(
      gold,
      [0.086, below],
      [0.086, y - 0.18],
      [r * 0.85, y - 0.11],
      [r, y - 0.036],
      [r, y],
      [0, y],
    )
    turn(red, [0.087, y - 0.28], [0.096, y - 0.257], [0.096, y - 0.22], [0.087, y - 0.2])
  }
  turn(gold, [0.042, 2.04], [0.033, 2.2])
  return join()
}

const tiers = [
  [0.48, 1.2, 0.71],
  [0.3, 1.66, 1.22],
  [0.155, 2.01, 1.68],
] as const

// The handle sits at the origin so the elf can tip the cup without
// moving the mitten off it. No inventory item is created for a sip.
let cup: T.BufferGeometry | undefined
export function cocoaMug() {
  if (!cup) {
    const { add, turn, join } = painted()
    turn(red, [0, -0.126], [0.08, -0.126], [0.105, -0.082], [0.12, 0.116])
    turn(cream, [0.118, 0.092], [0.128, 0.12], [0.12, 0.134], [0.11, 0.134], [0.108, 0.099])
    turn(cocoa, [0.11, 0.112], [0, 0.108])
    turn(gold, [0.108, -0.071], [0.111, -0.048])
    add(gold, new T.TorusGeometry(0.077, 0.021, 6, 14).translate(-0.115, 0, 0))
    cup = join().translate(0.175, 0, 0)
  }
  return cup
}

function chocolate() {
  const { turn, join } = painted()
  turn(cocoa, [0.79, 0.706], [0.735, 0.724], [0.56, 0.711], [0, 0.725])
  for (const [r, y] of tiers)
    turn(
      cocoa,
      [r, y - 0.026],
      [r + 0.015, y],
      [r * 0.9, y + 0.034],
      [r * 0.55, y + 0.055],
      [0, y + 0.064],
    )
  return join()
}

function heart() {
  const shape = new T.Shape()
  shape.moveTo(0, -0.15)
  shape.bezierCurveTo(0.035, -0.1, 0.16, -0.034, 0.16, 0.05)
  shape.bezierCurveTo(0.16, 0.155, 0.042, 0.169, 0, 0.083)
  shape.bezierCurveTo(-0.042, 0.169, -0.16, 0.155, -0.16, 0.05)
  shape.bezierCurveTo(-0.16, -0.034, -0.035, -0.1, 0, -0.15)
  const { add, join } = painted()
  function badge(size: number, depth: number) {
    return mergeVertices(
      new T.ExtrudeGeometry(shape, {
        depth,
        curveSegments: 6,
        bevelSize: 0.015,
        bevelThickness: 0.015,
        bevelSegments: 2,
      }),
    )
      .scale(size, size, 1)
      .translate(0, 0, -depth / 2)
  }
  add(gold, badge(1.16, 0.059))
  add(red, badge(0.94, 0.086))
  return join()
}

// The rolling lip spills into long curtains at the low spots of each tier.
function cascades() {
  const { add, join } = painted()
  for (const [r, y, below] of tiers) {
    const g = new T.LatheGeometry(
      [
        new T.Vector2(r + 0.012, below),
        new T.Vector2(r + 0.057, below - 0.01),
        new T.Vector2(r + 0.076, below + 0.031),
        new T.Vector2(r + 0.072, y - 0.135),
        new T.Vector2(r + 0.052, y - 0.032),
        new T.Vector2(r + 0.018, y + 0.018),
        new T.Vector2(r * 0.8, y + 0.043),
      ],
      112,
    )
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const angle = g.attributes.uv.getX(i) * tau
      const wave = 0.5 + 0.5 * Math.cos(angle * (r > 0.4 ? 7 : 5) + y + 0.6 * Math.sin(3 * angle))
      const lift =
        (y - below - 0.1) *
        T.MathUtils.smoothstep(wave, 0.17, 1) *
        (0.8 + 0.2 * Math.sin(4 * angle))
      const t = Math.max(0, (y - pos.getY(i)) / (y - below))
      const bulge = 1 + t * (0.065 * Math.sin(7 * angle + y) + 0.022 * Math.cos(14 * angle))
      pos.setXYZ(i, pos.getX(i) * bulge, pos.getY(i) + t * lift, pos.getZ(i) * bulge)
    }
    g.computeVertexNormals()
    add(cocoa, g)
  }
  return join()
}

export function fountainArt(m: Models) {
  const body = stand(),
    pools = chocolate(),
    flow = cascades(),
    jewel = heart()
  const gloss = m.jam.clone()
  gloss.emissive.setHex(0x260b03)
  gloss.specular.setHex(0xffd39b)
  gloss.onBeforeCompile = m.jam.onBeforeCompile
  const spray = forInstances(gloss)
  const empty = m.painted.clone()
  empty.color.setHex(0x766c85)
  const drops = painted()
  drops.add(cocoa, new T.SphereGeometry(1, 8, 6))
  const bead = drops.join()
  const matrix = new T.Matrix4()
  function kit(group: T.Group, ghost?: T.Material) {
    const part = (geometry: T.BufferGeometry, material: T.Material) => {
      const mesh = new T.Mesh(geometry, ghost ?? material)
      mesh.castShadow = mesh.receiveShadow = !ghost
      group.add(mesh)
      return mesh
    }
    part(body, m.painted)
    part(pools, gloss)
    const falls = part(flow, gloss)
    const heart = part(jewel, m.lit)
    heart.position.y = 2.23
    return { falls, heart }
  }
  function place(group: T.Group) {
    const { falls, heart } = kit(group)
    const jets = 6,
      beads = 10
    const rain = new T.InstancedMesh(bead, spray, jets * beads)
    rain.boundingSphere = new T.Sphere(new T.Vector3(0, 1.75, 0), 3.9)
    rain.instanceMatrix.setUsage(T.DynamicDrawUsage)
    group.add(rain)
    group.addEventListener('removed', () => rain.dispose())
    return (now: number, at: number, facing: number) => {
      const age = at ? now - at : Infinity
      const ready = age >= tune.fountainReset
      rain.visible = ready || age < 1400
      falls.visible = ready
      heart.material = ready ? m.lit : empty
      heart.scale.setScalar(ready ? 1 + 0.061 * Math.sin(now * 0.005) : 0.71)
      heart.rotation.y = facing
      if (!rain.visible) return
      falls.rotation.y = 0.058 * Math.sin(now * 0.0024)
      // Six jets land inside the rim. The last pulse sends a much wider
      // shower over the drinker. Only the time of the sip travels over the wire.
      let count = 0
      for (let j = 0; j < jets; j++) {
        const launch = j % 2 ? 4.53 : 3.65
        const travel = (launch + Math.sqrt(launch ** 2 + 2 * tune.gravity * 1.33)) / tune.gravity
        for (let i = 0; i < beads; i++) {
          const phase = i * 9 + j
          const angle = (j * tau) / jets + (ready ? 0.23 : i * 2.4)
          const t = ready
            ? (now / 1000 + ((i + j * 0.39) * travel) / beads) % travel
            : age / 1000 - i * 0.032
          if (t < 0) continue
          const speed = ready ? launch : 4.35 + 1.25 * Math.cos(phase)
          const r = 0.145 + t * (ready ? 0.56 / travel : 2.3 + 0.64 * Math.sin(phase))
          const y = 2.05 + t * (speed - 0.5 * tune.gravity * t)
          if (y < 0) continue
          const size = (ready ? 0.038 : 0.057) + 0.014 * Math.cos(phase)
          matrix.makeScale(size, size * (1 + 0.12 * Math.abs(speed - tune.gravity * t)), size)
          matrix.setPosition(r * Math.cos(angle), y, r * Math.sin(angle))
          rain.setMatrixAt(count++, matrix)
        }
      }
      rain.count = count
      rain.instanceMatrix.needsUpdate = true
    }
  }
  function warm(ghost: T.Material) {
    // Load the shared buffers and draw each shader variant on the loading
    // pixel. The jets use an instanced program distinct from the pools.
    kit(m.warmup)
    m.warmup.add(
      new T.Mesh(body, ghost),
      new T.InstancedMesh(bead, spray, 1),
      new T.Mesh(jewel, empty),
    )
  }
  return { kit, place, warm }
}
