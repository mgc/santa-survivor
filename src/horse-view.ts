import * as T from 'three'
import { bearing, clamp, diff, dist, forward, type Vec } from './game/geometry.ts'
import { gallop, horseName, saddleHeight, seatOffset, type HorseMotion } from './game/horse.ts'
import { onIce } from './game/ice.ts'
import type { HorseSlot } from './game/mounts.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import { live, type World } from './game/world.ts'
import { contact, glow, mix, type Models, type Model } from './models.ts'
import { snowHeight } from './snow.ts'
import { snowDepth, support } from './game/snowpack.ts'
import { horseHair } from './horse-hair.ts'
import { traces } from './traces.ts'

const V = T.Vector3
const down = new V(0, -1, 0)
const tau = 2 * Math.PI
const smooth = T.MathUtils.smoothstep

function hearts(root: T.Group) {
  const shape = new T.Shape()
  shape.moveTo(0, -0.49)
  shape.bezierCurveTo(-1, 0.19, -0.28, 0.8, 0, 0.24)
  shape.bezierCurveTo(0.28, 0.8, 1, 0.19, 0, -0.49)
  const geo = new T.ShapeGeometry(shape, 14)
  const icons = [-1, 1, 0].map((side) => {
    const frame = new T.Group()
    root.add(frame)
    const edge = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xffd177 }))
    const enamel = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xf42427 }))
    enamel.scale.setScalar(0.84)
    enamel.position.z = 0.01
    frame.add(edge, enamel)
    glow(frame, 0, 0, -0.025, 2.75, 0xff4312, 0.74)
    glow(frame, -0.228, 0.206, 0.03, 0.28, 0xffeb98, 1)
    return { frame, side }
  })
  return (age: number, camera: T.Camera) => {
    for (const [i, { frame, side }] of icons.entries()) {
      const t = (age - 225 - i * 132) / 1590
      frame.visible = t >= 0 && t < 1
      if (!frame.visible) continue
      frame.quaternion.copy(root.quaternion).invert().multiply(camera.quaternion)
      const right = new V(1, 0, 0).applyQuaternion(frame.quaternion)
      frame.position.set(0, 2.85 + t * 1.16, -1.39)
      frame.position.addScaledVector(right, side * (0.25 + t * 0.35) + 0.053 * Math.sin(t * 9))
      frame.scale.setScalar((side ? 0.33 : 0.46) * smooth(t, 0, 0.15) * (1 - smooth(t, 0.65, 1)))
      frame.rotateZ(0.13 * Math.sin(8 * t + i))
    }
  }
}

// The bit ring moves with the poll, while the free end either lies
// across the saddle or moves up to the front elf's mitten.
function reins(body: T.Group, head: T.Object3D) {
  const mat = new T.MeshLambertMaterial({ color: 0x6c3524, side: T.DoubleSide })
  const straps = [-1, 1].map((side) => {
    const geometry = new T.PlaneGeometry(1, 1, 1, 14)
    const strap = new T.Mesh(geometry, mat)
    strap.name = 'HorseRein'
    strap.frustumCulled = false
    body.add(strap)
    return { side, vertices: geometry.getAttribute('position'), geometry }
  })
  return (ridden: boolean) => {
    for (const { side, vertices, geometry } of straps) {
      const from = body.worldToLocal(head.localToWorld(new V(side * 0.209, -0.472, -0.504)))
      const to = ridden
        ? new V(side * 0.218, saddleHeight + 0.381, -seatOffset(false) - 0.426)
        : new V(side * 0.3, 1.835, -0.458)
      for (let i = 0; i <= 14; i++) {
        const t = i / 14
        const arc = 4 * t * (1 - t)
        const x = mix(from.x, to.x, t) + side * 0.209 * arc
        const y = mix(from.y, to.y, t) - arc * (ridden ? 0.131 : 0.292)
        const z = mix(from.z, to.z, t)
        vertices.setXYZ(2 * i, x, y - 0.019, z)
        vertices.setXYZ(2 * i + 1, x, y + 0.019, z)
      }
      vertices.needsUpdate = true
      geometry.computeVertexNormals()
    }
  }
}

function bone(mesh: Model, a: T.Vector3, b: T.Vector3, length: number) {
  const axis = b.clone().sub(a)
  mesh.position.copy(a)
  mesh.scale.y = axis.length() / length
  mesh.quaternion.setFromUnitVectors(down, axis.normalize())
}

// Front knees flex forward, hocks flex back. Keep the hoof at the
// sampled snow height even when opposite ends straddle a bank.
function bend(a: T.Vector3, b: T.Vector3, hind: boolean) {
  const upper = 0.753,
    lower = 0.477
  const direction = b.clone().sub(a)
  const length = direction.length()
  const along = (length * length + upper * upper - lower * lower) / (2 * length)
  direction.normalize()
  const pole = new V(0, 0, hind ? 1 : -1)
  pole.addScaledVector(direction, -pole.dot(direction)).normalize()
  return a
    .clone()
    .addScaledVector(direction, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0.001, upper * upper - along * along)))
}

export function horseView(
  scene: T.Scene,
  models: Models,
  print: (x: number, z: number, m: HorseMotion) => void,
  sound: (p: Vec, hind: boolean, riders: string[]) => void,
  slot: HorseSlot = 'horse',
) {
  const dark = slot === 'secondHorse'
  const root = new T.Group()
  scene.add(root)
  root.visible = false
  const body = new T.Group()
  root.add(body)
  const torso = models.make('HorseBody', body)
  const neck = models.make('HorseNeck', body, 0, 1.49, -0.68)
  const head = models.make('HorseHead', neck, 0, 0.94, -0.68)
  const bell = models.make('HorseBell', neck, 0, -0.113, -0.556)
  const tail = models.make('HorseTail', body, 0, 1.602, 1.197)
  const ears = [-1, 1].map((d) => {
    const ear = models.make('HorseEar', head, 0.14 * d, 0.185, -0.016)
    ear.scale.x = d
    return ear
  })
  const legs = [false, true].flatMap((hind) =>
    [-1, 1].map((side) => ({
      side,
      hind,
      upper: models.make(hind ? 'HorseHaunch' : 'HorseShoulder', root),
      lower: models.make('HorseSock', root),
      hoof: models.make('HorseHoof', root),
      phase: 0,
    })),
  )
  const hair = horseHair(
    models,
    root,
    [torso, neck, head, tail, ...ears, ...legs.flatMap((l) => [l.upper, l.lower])],
    dark,
  )
  const tack = reins(body, head)
  const harness = traces(body, models)
  const love = hearts(root)
  const berry = models.make('Holly', scene)
  berry.visible = false
  const shade = contact(root, 2.2, 3.59, 0.82)
  let phase = dark ? 0.37 : 0,
    graze = 0,
    skid = 0,
    gait = 0,
    lastRound = -1
  return {
    root,
    body,
    update(s: World, now: number, dt: number, camera: T.Camera, sled?: T.Group) {
      const h = s[slot]
      berry.visible = false
      root.visible = !!h && live(s)
      if (!h || !root.visible) return
      root.name = horseName(h)
      const m = h.motion
      const fresh = s.round !== lastRound || dist(m, root.position) > 3.5
      lastRound = s.round
      const travel = fresh ? 0 : dist(m, root.position)
      const speed = Math.hypot(m.vx, m.vz)
      const cover = models.powder.value * support.horse
      const ground = (x: number, z: number) => elevation(x, z) + snowDepth(x, z, cover)
      const base = ground(m.x, m.z)
      root.position.set(m.x, base, m.z)
      root.rotation.y = -m.yaw
      const f = forward(m.yaw)
      const pitch = Math.atan((ground(m.x + f.x, m.z + f.z) - ground(m.x - f.x, m.z - f.z)) / 2)
      const bank = Math.atan((ground(m.x - f.z, m.z + f.x) - ground(m.x + f.z, m.z - f.x)) / 2)
      // Offset the ear flicks and idle breaths even while parked side by side.
      const t = now * 0.001 + (dark ? 1.37 : 0)
      const age = h.tamedAt === null ? Infinity : now - h.tamedAt
      const nibble = m.mode === 'graze' ? 1 : age < 610 && !h.riders.length ? 0.46 : 0
      graze = fresh ? nibble : mix(graze, nibble, 1 - Math.exp(-dt * (nibble > graze ? 3.1 : 6.15)))
      const bounce =
        m.mode === 'bounce' ? Math.sin(Math.PI * clamp((m.until - now) / 430, 0, 1)) : 0
      // Brace low and wide on ice. Sliding distance shouldn't drive a full gallop cycle.
      const slip = onIce(m.x, m.z) ? smooth(speed, 0.8, 4) : 0
      const response = 1 - Math.exp(-dt * 13)
      skid = fresh ? slip : mix(skid, slip, response)
      const strideSpeed = speed * (1 - 0.8 * slip)
      gait = fresh ? strideSpeed : mix(gait, strideSpeed, response)
      const galloping = smooth(gait, 5.4, 9.9)
      const moving = smooth(gait, 0, 1.16) * (1 - 0.68 * skid)
      const length = 1.59 + 0.264 * gait
      phase = (phase + (travel * (1 - 0.8 * skid)) / length) % 1
      const cycle = phase * tau
      const thrust = 0.083 * galloping * Math.sin(cycle + 2.2)
      const rise = -0.034 * Math.cos(cycle * 2 - 0.42) * (1 - galloping) + thrust
      body.position.y = 0.013 * Math.sin(2.78 * t) + rise * moving + 0.066 * bounce - 0.09 * skid
      body.rotation.set(
        pitch + 0.049 * galloping * Math.sin(cycle) + 0.182 * bounce,
        0,
        bank - 0.083 * m.turnRate * smooth(speed, 1, gallop) + 0.019 * moving * Math.sin(cycle),
      )
      neck.rotation.x =
        -graze * (1.579 + 0.019 * Math.sin(5.86 * t)) +
        0.028 * Math.sin(2.67 * t) +
        0.055 * moving * Math.cos(cycle + 0.4) +
        0.172 * bounce
      neck.rotation.y =
        0.058 * Math.sin(1.68 * t) + 0.122 * graze * Math.sin(t * 0.96) - m.turnRate * 0.066
      if (h.offering && age < 1150 && !h.riders.length) {
        const toward = clamp(diff(bearing(m, h.offering), m.yaw), -0.68, 0.68)
        neck.rotation.y -= toward * smooth(age, 0, 315) * (1 - smooth(age, 500, 1150))
      }
      head.rotation.x =
        1.291 * graze + 0.039 * Math.cos(3.3 * t) + 0.045 * moving * Math.cos(cycle) - 0.13 * bounce
      head.rotation.z = 0.031 * Math.sin(t * 2)
      bell.rotation.x = -neck.rotation.x + 0.197 * moving * Math.sin(cycle + 0.7)
      ears[0].rotation.z = -0.063 + 0.431 * Math.pow(Math.max(0, Math.sin(t * 2.3)), 17)
      ears[1].rotation.z = 0.052 - 0.314 * Math.pow(Math.max(0, Math.cos(t * 1.72)), 23)
      tail.rotation.x = -0.22 * moving - 0.273 * galloping - 0.052 * Math.sin(3.4 * t)
      tail.rotation.z = 0.193 * Math.sin(3.36 * t) + 0.088 * Math.cos(cycle) * moving
      tail.rotation.y = 0.13 * Math.sin(1.67 * t)
      hair(dt, fresh, gait, graze, cycle, m.turnRate, camera)
      love(age, camera)
      if (h.offering && age >= 0 && age < 510) {
        // The berry has already left inventory. Show the brief trip to
        // the muzzle even when the player immediately steps back.
        const { x, z } = h.offering
        const u = smooth(age, 0, 510)
        const nose = head.localToWorld(new V(0, -0.615, -0.75))
        berry.visible = true
        berry.position.set(x, ground(x, z) + 1.02, z).lerp(nose, u)
        berry.position.y += 0.48 * Math.sin(Math.PI * u)
        berry.scale.setScalar(1.11 * (1 - smooth(u, 0.77, 1)))
      }
      tack(!!h.riders.length)
      harness(sled, now, speed)
      shade.visible = onDeck(m.x, m.z) || onBridge(m.x, m.z)
      shade.rotation.order = 'YXZ'
      shade.rotation.x = pitch - Math.PI / 2
      models.shadows.cast(m.x, m.z, 2.38, 3.97, 0.6, m.yaw)

      // Four beats at a walk, paired diagonals at a trot, then a
      // leading forefoot and a short suspended phase at the gallop.
      const trot = smooth(gait, 1.62, 4.67)
      const stance = mix(0.567, 0.237, galloping) - 0.104 * trot * (1 - galloping)
      const sign = m.vx * f.x + m.vz * f.z < 0 ? -1 : 1
      for (const leg of legs) {
        const { side, hind, upper, lower, hoof } = leg
        const lead = hind ? 0 : mix(0.254, 0.5, trot)
        const delay = mix(
          lead + (side > 0 ? 0.5 : 0),
          (hind ? 0 : 0.42) + (side > 0 ? 0.153 : 0),
          galloping,
        )
        const u = (phase + 1 - delay) % 1
        const swing = clamp((u - stance) / (1 - stance), 0, 1)
        const air = moving * Math.sin(Math.PI * swing) ** 1.34
        const span = Math.min(length * stance * 0.5, 0.617)
        const stride = u < stance ? length * (u - 0.5 * stance) : span * Math.cos(swing * Math.PI)
        const hip = new V(side * 0.268, hind ? 1.324 : 1.345, hind ? 0.793 : -0.764)
          .applyQuaternion(body.quaternion)
          .add(body.position)
        const z =
          (hind ? 0.868 + 0.13 * skid : -0.813 - 0.19 * skid) +
          0.084 * side * (1 - moving) +
          sign * stride * moving
        const x = side * (0.294 + 0.048 * air + 0.125 * skid)
        const wx = m.x - f.z * x - f.x * z,
          wz = m.z + f.x * x - f.z * z
        const y =
          snowHeight(wx, wz, cover) -
          base -
          0.021 +
          air * (0.232 + 0.196 * galloping) +
          (hind ? 0 : bounce * 0.34)
        const foot = new V(x, y + 0.137, z)
        const knee = bend(hip, foot, hind)
        bone(upper, hip, knee, 0.756)
        bone(lower, knee, foot, 0.483)
        hoof.position.copy(foot)
        hoof.rotation.x = pitch + air * (hind ? 0.63 : 0.99) * Math.cos(swing * Math.PI)
        models.shadows.cast(wx, wz, 0.5, 0.633, 0.84 * (1 - air), m.yaw)
        if (!fresh && moving > 0.3 && u < leg.phase && leg.phase - u > 0.5 && travel > 0.001) {
          print(wx, wz, m)
          if (!onIce(wx, wz)) sound(m, hind, h.riders)
        }
        leg.phase = u
      }
    },
  }
}
