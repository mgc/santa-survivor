import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp, dist, forward, type Vec } from './game/geometry.ts'
import {
  liftAmount,
  liftHeight,
  offset,
  ropeSide,
  sawSlots,
  station,
  type Saw,
} from './game/cannon-body.ts'
import { pullingSide, sawDelay, sawTarget, sawWork } from './game/saw.ts'
import type { Elf } from './game/player.ts'
import { elfSupport, snowDepth } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import { cutHeight, logRise } from './game/timber.ts'
import type { World } from './game/world.ts'
import type { Handhold } from './cannon-view.ts'
import { glow, type Models } from './models.ts'

// At full extension the inside grip still clears the middle of a redwood.
const handleX = 1.46
const travel = 0.27

// One draw for the tool, including the bevels on the teeth, blued steel,
// brass sockets and lacquered grips. Share the workshop's surface shader.
export function sawGeometry() {
  const parts: T.BufferGeometry[] = []
  const gold = 0xffb734,
    steel = 0xa9cee0,
    dark = 0x314765
  function add(mesh: T.BufferGeometry, color: number, metal = 0.68) {
    const g = mesh.index ? mesh.toNonIndexed() : mesh
    const n = g.attributes.position.count
    const colors = new T.BufferAttribute(new Float32Array(n * 3), 3)
    const finish = new T.BufferAttribute(new Float32Array(n * 4), 4)
    const c = new T.Color(color)
    for (let i = 0; i < n; i++) {
      colors.setXYZ(i, c.r, c.g, c.b)
      finish.setXYZW(i, 0.96, metal ? 0.32 : 0.56, metal, 1)
    }
    parts.push(g.setAttribute('color', colors).setAttribute('_surface', finish))
  }
  function plate(outline: T.Shape, y: number, depth: number, color: number) {
    const g = new T.ExtrudeGeometry(outline, {
      depth,
      bevelSize: 0.006,
      bevelThickness: 0.006,
      bevelSegments: 1,
      curveSegments: 12,
    })
    add(g.rotateX(-Math.PI / 2).translate(0, y, 0), color)
  }
  const blade = new T.Shape()
  blade.moveTo(-handleX, -0.108)
  blade.quadraticCurveTo(0, -0.32, handleX, -0.108)
  blade.lineTo(handleX, 0.096)
  for (let i = 0; i < 20; i++) {
    const x = 1.24 - i * 0.124
    const z = 0.19 - x * x * 0.058
    blade.lineTo(x, z)
    blade.lineTo(x - 0.062, z + 0.118)
  }
  blade.lineTo(-1.24, 0.105)
  blade.lineTo(-handleX, 0.096)
  plate(blade, -0.03, 0.055, steel)
  const spine = new T.Shape()
  const end = handleX - 0.1
  spine.moveTo(-end, -0.1)
  spine.quadraticCurveTo(0, -0.29, end, -0.1)
  spine.lineTo(end, 0.054)
  spine.quadraticCurveTo(0, 0.245, -end, 0.054)
  plate(spine, 0.029, 0.008, dark)
  for (const side of [-1, 1]) {
    const x = handleX * side
    function turn(color: number, ...profile: [number, number][]) {
      const g = new T.LatheGeometry(
        profile.map(([r, h]) => new T.Vector2(r, h)),
        16,
      )
      add(g.translate(x, 0, 0), color, color === gold ? 0.57 : 0)
    }
    add(new T.BoxGeometry(0.27, 0.105, 0.235).translate(x - 0.065 * side, 0, 0), 0x582533, 0.18)
    turn(gold, [0, -0.065], [0.112, -0.065], [0.118, 0.067], [0.09, 0.105], [0.081, 0.144])
    turn(
      0xb92120,
      [0.078, 0.133],
      [0.085, 0.15],
      [0.066, 0.25],
      [0.068, 0.42],
      [0.086, 0.51],
      [0.1, 0.558],
      [0.088, 0.587],
      [0, 0.6],
    )
    turn(gold, [0.084, 0.48], [0.092, 0.5], [0.09, 0.519])
    turn(gold, [0.062, 0.585], [0.053, 0.602], [0, 0.612])
    for (const dx of [0.26, 0.95, 1.125])
      add(new T.SphereGeometry(0.034, 10, 6).translate(dx * side, 0.048, 0), gold)
    add(new T.BoxGeometry(0.49, 0.012, 0.019).translate(side * 0.6, 0.048, 0), gold)
  }
  const star = new T.Shape()
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 0.042 : i % 4 ? 0.075 : 0.124
    const a = (i * Math.PI) / 8
    const x = r * Math.cos(a),
      y = r * Math.sin(a)
    if (!i) star.moveTo(x, y)
    else star.lineTo(x, y)
  }
  star.closePath()
  plate(star, 0.041, 0.009, gold)
  return mergeGeometries(parts)
}

function build(scene: T.Scene, m: Models, geometry: T.BufferGeometry) {
  const root = new T.Mesh(geometry, m.finished)
  root.name = 'CrosscutSaw'
  root.castShadow = root.receiveShadow = true
  m.view.filterCasters(root)
  scene.add(root)
  const ends = sawSlots.map((slot) => {
    const side = ropeSide(slot)
    const loop = new T.Object3D()
    loop.position.set(side * handleX, 0.32, 0)
    root.add(loop)
    const hint = glow(loop, 0, 0.1, 0, 0.87, 0xffbe32)
    return { slot, loop, hint, side, saw: { pull: 0, stance: 0 }, effort: 0 }
  })
  return { root, ends, reach: 0, cutting: 0, id: 0, last: 0, from: 0, to: 0, pull: 0, nudge: 0 }
}

// Use the latest unpaired tap from this lift. A confirmed stroke
// supersedes both gestures, even if a pose arrives after the cut.
function bladeNudge(s: World, saw: Saw, site: string | undefined, now: number) {
  if (!site || saw.liftedAt === null) return 0
  let last = saw.stroke?.pairedAt ?? saw.stroke?.at ?? -Infinity
  let tug = 0
  for (const id in saw.grips) {
    const tap = s.players[id]?.activity
    if (tap?.kind !== 'saw' || tap.site !== site) continue
    if (tap.at < saw.liftedAt || tap.at <= last) continue
    last = tap.at
    // At full extension, kick back slightly to keep the grip clear of the trunk.
    const atStop = saw.stroke?.site === site && saw.stroke.direction === tap.direction
    tug = pullingSide(tap.direction) * (atStop ? -0.13 : 0.22)
  }
  const ms = now - last
  const pulse = T.MathUtils.smoothstep(ms, 0, 85) - T.MathUtils.smoothstep(ms, 85, 270)
  return tug * pulse
}

export function sawView(scene: T.Scene, models: Models) {
  const pool: ReturnType<typeof build>[] = []
  const handles = new Map<string, Handhold>()
  let geometry: T.BufferGeometry | undefined
  function pose(s: World, saw: Saw, rig: ReturnType<typeof build>, now: number, dt: number) {
    const { root, ends } = rig
    const m = saw.motion
    const crew = Object.entries(saw.grips)
    const first = crew[0]?.[1]
    const raised = clamp(liftAmount(saw, now) / liftHeight, 0, 1)
    const tip = first && saw.liftedAt === null ? ropeSide(first.slot) * 0.14 * raised * 4 : 0
    const work = sawWork(s, saw)
    const patch = work && work.kind !== 'mill' ? work.patch : undefined
    const f = forward(m.yaw)
    const ahead = patch ? (patch.x - m.x) * f.x + (patch.z - m.z) * f.z : 0
    const gap = patch ? Math.abs(ahead) - (patch.radius ?? 0.68) : 0
    const reach = patch ? Math.sign(ahead) * clamp(gap - 0.19, 0, 0.48) : 0
    if (rig.id !== saw.id) {
      rig.id = saw.id
      rig.reach = rig.cutting = rig.last = rig.to = rig.pull = rig.nudge = 0
    }
    const blend = 1 - Math.exp(-dt * 18)
    rig.cutting += (Number(!!work) - rig.cutting) * blend
    rig.reach += (reach - rig.reach) * blend
    // Start a matched draw from the visible blade, even mid-tug.
    const stroke = saw.stroke
    const embedded = stroke?.release && patch
    if (stroke && rig.last !== stroke.at) {
      rig.last = stroke.at
      rig.from = rig.pull + rig.nudge
      rig.to = pullingSide(stroke.direction)
    }
    const age = (now - rig.last) / sawDelay
    if (!stroke || (age >= 0.8 && stroke.site !== work?.site)) rig.to = 0
    rig.pull = rig.to
      ? T.MathUtils.lerp(rig.from, rig.to, T.MathUtils.smoothstep(age, 0, 0.74))
      : rig.pull * Math.exp(-dt * 10)
    rig.nudge = bladeNudge(s, saw, work?.site, now)
    const pull = rig.pull + rig.nudge
    const speed = clamp(Math.hypot(m.vx, m.vz) / 3, 0, 1)
    const bob = 0.021 * speed * Math.sin(now * 0.015) + 0.034 * m.tension * Math.sin(now * 0.035)
    // A carrier can stand on the log while their partner stands in the
    // snow. Fit the raised blade to the boots, even if the middle of the
    // log is higher than both handles. A parked saw rests on the wood.
    const cover = models.powder.value
    function ground(v: Vec, carrier?: string) {
      const { x, z } = v
      const remaining = models.powder.remaining(x, z)
      const shoes = !!(carrier && s.players[carrier]?.footwear)
      const pad = cover * elfSupport(shoes)
      const layer = carrier ? (shoes ? Math.min(pad, remaining) : pad) : remaining
      return elevation(x, z) + Math.max(logRise(s, v), snowDepth(x, z, layer))
    }
    function support(slot: number) {
      if (embedded) return elevation(embedded.x, embedded.z)
      const carrier = crew.find(([, grip]) => grip.slot === slot)
      const boot = carrier && ground(station(m, slot, m.pulls[carrier[0]]), carrier[0])
      if (boot !== undefined && raised === 1) return boot
      const rest = ground(offset(m, ropeSide(slot) * handleX, 0))
      return T.MathUtils.lerp(rest, boot ?? rest, raised)
    }
    const l = support(sawSlots[0]),
      r = support(sawSlots[1])
    let level = (l + r) / 2
    if (raised < 1 && !embedded) level += Math.max(0, ground(m) - 0.04 - level) * (1 - raised)
    const lift = 0.102 + (0.68 - (0.782 - cutHeight) * rig.cutting) * raised
    const at = offset(m, travel * pull, rig.reach)
    // Lift a carried blade over the crest between two deep boot tracks.
    if (cover && raised && !embedded) {
      const depth = snowDepth(at.x, at.z, models.powder.remaining(at.x, at.z))
      level = Math.max(level, elevation(at.x, at.z) + depth + 0.06 - lift)
    }
    root.visible = true
    root.position.set(at.x, level + lift + bob, at.z)
    root.rotation.set(
      0.33 * raised * (1 - rig.cutting),
      -m.yaw,
      Math.atan2(r - l, 2 * handleX) + tip + bob * 0.5,
      'YXZ',
    )
    models.shadows.cast(at.x, at.z, 1.73, 0.36, 0.74 - 0.39 * raised, m.yaw)
    for (const [id, { slot }] of crew) {
      const grip = ends[slot === sawSlots[0] ? 0 : 1]
      handles.set(id, grip)
      grip.effort = saw.liftedAt === null ? 1 : clamp(0.2 + 0.34 * speed + m.tension, 0, 1)
      grip.saw.pull = grip.side * pull
      grip.saw.stance = Math.max(rig.cutting, Math.abs(rig.pull)) * (1 - speed)
    }
  }
  return {
    update(s: World, me: Elf, now: number, dt: number) {
      handles.clear()
      let i = 0
      const target = !me.hand && sawTarget(s, me)
      for (const id in s.saws) {
        const saw = s.saws[id]
        if (dist(me, saw.motion) > 75 && !Object.keys(saw.grips).length) continue
        const rig = (pool[i++] ??= build(scene, models, (geometry ??= sawGeometry())))
        pose(s, saw, rig, now, dt)
        for (const { hint, slot } of rig.ends) {
          hint.visible = !!target && target.saw === saw && target.slot === slot && !target.blocked
          hint.material.opacity = 0.5 + 0.19 * Math.sin(now * 0.008)
        }
      }
      while (i < pool.length) pool[i++].root.visible = false
    },
    grip: (p: Elf) => handles.get(p.id),
  }
}
