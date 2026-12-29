import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  bedding,
  halfWidth,
  liftAmount,
  liftHeight,
  presentCapacity,
  presentDepth,
  presentSlots,
  ropeSide,
} from './game/cannon-body.ts'
import { presentTarget } from './game/big-present.ts'
import { clamp, diff } from './game/geometry.ts'
import { tree } from './game/yard.ts'
import { snowHeight } from './snow.ts'
import { glow, type Models } from './models.ts'
import type { Handhold } from './cannon-view.ts'
import type { Toy } from './game/items.ts'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'

const crimson = 0xc02122,
  scarlet = 0xe33227,
  lining = 0x661928
const honey = 0xffb631,
  light = 0xffda6b,
  print = 0xffdd9f
const w = halfWidth - 0.055,
  d = presentDepth - 0.055

// Normal parcels reach about 2.55 m from the trunk, including their tags.
// Leave 10 cm of snow between them and the inside face of each big box.
// Start on the Workbench side and skip the porch post and east fence.
const outerRing = [-70, -23, 24, 71, 155, 202].map((degrees) => {
  const yaw = T.MathUtils.degToRad(degrees)
  const radius = 2.55 + 0.1 + presentDepth
  const x = tree.x + radius * Math.sin(yaw)
  const z = tree.z + radius * Math.cos(yaw)
  return { x, y: snowHeight(x, z) + 0.02, z, yaw }
})

// Two shared meshes. Keep the printed sprigs matte and the satin bands
// reflective under the same lanterns and winter sky as the workshop.
function wrapping() {
  const parts: T.BufferGeometry[] = []
  function paint(geometry: T.BufferGeometry, tint: number) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    const rgb = new T.BufferAttribute(new Float32Array(n * 3), 3)
    const finish = new T.BufferAttribute(new Float32Array(n * 4), 4)
    const c = new T.Color(tint)
    const satin = tint === honey || tint === light
    for (let i = 0; i < n; i++) {
      rgb.setXYZ(i, c.r, c.g, c.b)
      finish.setXYZW(i, tint === lining ? 0.52 : 1, satin ? 0.34 : 0.72, satin ? 0.52 : 0, 0)
    }
    parts.push(g.setAttribute('color', rgb).setAttribute('_surface', finish))
  }
  function panel(
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    tint: number,
    edge = 0,
  ) {
    const part = edge ? new RoundedBoxGeometry(a, b, c, 1, edge) : new T.BoxGeometry(a, b, c)
    paint(part.translate(x, y, z), tint)
  }
  function faces(lid: boolean) {
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const width = i % 2 ? d : w,
        depth = i % 2 ? w : d
      const start = parts.length
      if (lid) {
        panel(0, 1.36, depth + 0.057, 0.31, 0.262, 0.028, honey, 0.009)
        panel(0, 1.26, depth + 0.054, 2 * width + 0.08, 0.017, 0.008, light)
      } else {
        panel(0, 0.66, depth - 0.04, 2 * width, 1.3, 0.08, crimson, 0.021)
        panel(0, 1.269, depth - 0.035, 2 * width, 0.073, 0.085, scarlet, 0.012)
        panel(0, 0.66, depth + 0.009, 0.31, 1.32, 0.028, honey, 0.008)
        for (const side of [-1, 1]) {
          const x = side * (width * 0.53 + 0.05)
          panel(0.121 * side, 0.66, depth + 0.025, 0.014, 1.3, 0.005, light)
          panel(x, 0.61, depth + 0.004, 0.033, 0.59, 0.009, print)
          for (const sign of [-1, 1])
            for (const y of [0.455, 0.63, 0.805])
              paint(
                new T.BoxGeometry(0.247, 0.032, 0.009)
                  .rotateZ(-sign * 0.78)
                  .translate(x + sign * 0.085, y, depth + 0.006),
                print,
              )
          for (const y of [0.235, 0.99])
            paint(
              new T.BoxGeometry(0.072, 0.072, 0.01)
                .rotateZ(Math.PI / 4)
                .translate(x, y, depth + 0.005),
              print,
            )
        }
        panel(0, 0.078, depth + 0.005, 2 * width - 0.05, 0.018, 0.01, honey)
      }
      for (let j = start; j < parts.length; j++) parts[j].rotateY(a)
    }
  }
  faces(false)
  panel(0, 0.51, 0, 2 * w - 0.09, 1, 2 * d - 0.09, lining)
  const body = mergeGeometries(parts)
  parts.length = 0
  panel(0, 1.36, 0, 2 * halfWidth, 0.25, 2 * presentDepth, scarlet, 0.026)
  faces(true)
  panel(0, 1.489, 0, 0.31, 0.034, 2 * presentDepth + 0.016, honey, 0.01)
  panel(0, 1.494, 0, 2 * halfWidth + 0.016, 0.035, 0.31, honey, 0.01)
  // Broad ribbon loops, pinched at the knot and curled back underneath.
  for (const side of [-1, 1]) {
    const loop = new T.CatmullRomCurve3(
      [
        [0, 1.59],
        [0.24, 1.86],
        [0.48, 1.92],
        [0.64, 1.78],
        [0.61, 1.63],
        [0.37, 1.56],
        [0, 1.59],
      ].map(([x, y]) => new T.Vector3(side * x, y, side * x * 0.17)),
    )
    const band = new T.PlaneGeometry(1, 1, 32, 4)
    const pos = band.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getX(i) + 0.5,
        v = pos.getY(i)
      const at = loop.getPoint(t)
      const normal = loop.getTangent(t).cross(new T.Vector3(0, 0, 1))
      at.addScaledVector(normal, side * (0.035 - 0.14 * v * v))
      pos.setXYZ(i, at.x, at.y, at.z + v * (0.14 + 0.21 * Math.sin(t * Math.PI)))
    }
    band.computeVertexNormals()
    paint(band, honey)
    for (const row of [0, 4]) {
      const points = Array.from({ length: 33 }, (_, i) =>
        new T.Vector3().fromBufferAttribute(pos, row * 33 + i),
      )
      paint(new T.TubeGeometry(new T.CatmullRomCurve3(points), 24, 0.012, 5), light)
    }
  }
  panel(0, 1.635, 0, 0.266, 0.251, 0.36, honey, 0.077)
  return { body, lid: mergeGeometries(parts) }
}

export function presentView(scene: T.Scene, models: Models) {
  let mesh: ReturnType<typeof wrapping> | undefined
  function make() {
    mesh ??= wrapping()
    const root = new T.Group()
    root.name = 'BigPresent'
    scene.add(root)
    const body = new T.Mesh(mesh.body, models.finished)
    const lid = new T.Mesh(mesh.lid, models.finished)
    root.add(body, lid)
    body.castShadow = body.receiveShadow = lid.castShadow = lid.receiveShadow = true
    const handles = presentSlots.map((slot) => {
      const side = ropeSide(slot)
      const loop = models.make('HempGrip', root, side * w, 0.37, 0)
      const hint = glow(loop, 0, -0.304, 0, 0.84, 0xffbd25)
      return { side, slot, loop, hint, effort: 0 }
    })
    models.view.filterCasters(root)
    return { root, lid, handles, count: 0, closedAt: 0, fallSpeed: 0 }
  }
  const boxes = new Map<number, ReturnType<typeof make>>()
  const grips = new Map<string, Handhold>()
  function view(id: number) {
    let b = boxes.get(id)
    if (!b) boxes.set(id, (b = make()))
    b.root.visible = true
    return b
  }
  return {
    grip(id: string) {
      return grips.get(id)
    },
    update(
      s: World,
      me: Elf,
      now: number,
      dt: number,
      delivered: (id: number, pos: T.Vector3) => void,
      show: (
        t: Toy,
        parent: T.Group,
        x: number,
        y: number,
        z: number,
        scale: number,
        yaw: number,
      ) => void,
    ) {
      grips.clear()
      for (const b of boxes.values()) b.root.visible = false
      const target = !me.hand && presentTarget(s, me)
      for (const box of Object.values(s.presents)) {
        const b = view(box.id)
        const { root, lid, handles } = b
        const m = box.motion,
          bed = bedding(m)
        const lift = liftAmount(box, now) / liftHeight
        const first = Object.values(box.grips)[0]
        const tilt = first && box.liftedAt === null ? ropeSide(first.slot) * lift * 0.29 : 0
        const wobble = 0.017 * Math.sin(now * 0.01) * Math.min(1, Math.hypot(m.vx, m.vz) * 2)
        root.position.set(m.x, bed.y + lift * 0.58 + 0.018 + Math.abs(wobble), m.z)
        root.rotation.set(bed.pitch, -m.yaw, bed.roll + tilt + wobble, 'YXZ')
        models.shadows.cast(m.x, m.z, 1.52, 1.29, 0.93 - lift * 0.32, m.yaw)
        if (b.count !== box.toys.length) {
          b.count = box.toys.length
          b.closedAt = now
        }
        lid.visible = b.count === presentCapacity
        if (lid.visible) {
          const t = clamp((now - b.closedAt) / 330, 0, 1)
          lid.position.y = 0.56 * (1 - t) ** 3 + 0.065 * Math.sin(2 * Math.PI * t) * (1 - t)
          lid.rotation.z = 0.12 * (1 - t) ** 2
        }
        if (!lid.visible)
          box.toys.forEach((toy, i) => {
            const drop =
              i === b.count - 1 ? 0.58 * (1 - clamp((now - b.closedAt) / 285, 0, 1)) ** 2 : 0
            show(
              toy,
              root,
              i === 2 ? 0 : i === 0 ? -0.39 : 0.39,
              1.02 + drop,
              i === 2 ? 0.32 : -0.29,
              1.12,
              0.47 - i * 0.61,
            )
          })
        for (const handle of handles) {
          const id = Object.keys(box.grips).find((k) => box.grips[k].slot === handle.slot)
          handle.loop.position.y = 0.42 - 0.21 * lift
          handle.loop.rotation.z = handle.side * (id ? 1.58 : 0.21)
          handle.hint.visible =
            !!target &&
            target.box.id === box.id &&
            (target.slot === handle.slot || (target.slot < 0 && !id)) &&
            !box.grips[me.id]
          if (id) {
            handle.effort = box.liftedAt === null ? 1 : Math.max(0.35, m.tension)
            grips.set(id, handle)
          }
        }
      }
      // Keep a single red gift at the fir for each group of four serials.
      const parked = new Set(s.parked.flatMap((t) => (t.present ? [t.present] : [])))
      let i = 0
      for (const id of parked) {
        const fresh = !boxes.has(id)
        const b = view(id)
        const slot = outerRing[i % outerRing.length]
        const y = slot.y + 1.51 * Math.floor(i / outerRing.length)
        const { root, lid } = b
        const p = root.position
        // Slide the carried box into its space as it drops from the elves' hands.
        // A late joiner sees the same full-size gift already resting on the snow.
        const f = fresh ? 1 : 1 - Math.exp(-dt * 16)
        p.x = T.MathUtils.lerp(p.x, slot.x, f)
        p.z = T.MathUtils.lerp(p.z, slot.z, f)
        if (!fresh && p.y > y) {
          b.fallSpeed += 9.8 * dt
          p.y = Math.max(y, p.y - b.fallSpeed * dt)
        } else p.y = y
        root.rotation.set(0, root.rotation.y + diff(slot.yaw, root.rotation.y) * f, 0)
        lid.visible = true
        lid.position.y = lid.rotation.z = 0
        for (const h of b.handles) h.loop.visible = false
        models.shadows.cast(p.x, p.z, 1.52, 1.29, 0.93, -root.rotation.y)
        delivered(id, root.position)
        i++
      }
      for (const [id, b] of boxes)
        if (!b.root.visible) {
          b.root.removeFromParent()
          for (const h of b.handles) h.hint.material.dispose()
          boxes.delete(id)
        }
    },
  }
}
