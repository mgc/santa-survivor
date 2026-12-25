import * as T from 'three'
import { Models, contact, type Model, mix } from './models.ts'
import { clamp, diff } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import { type Elf } from './game/player.ts'
const V = T.Vector3
const down = new V(0, -1, 0)
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed)

function segment(mesh: Model, a: T.Vector3, b: T.Vector3, length: number) {
  const dir = b.clone().sub(a)
  mesh.position.copy(a)
  mesh.scale.y = dir.length() / length
  mesh.quaternion.setFromUnitVectors(down, dir.normalize())
}
// Two segment IK with a preferred bend plane. Feet end exactly at the snow
// and the hand goals are attached to the load rather than to the stride.
function joint(a: T.Vector3, b: T.Vector3, pole: T.Vector3, len: number) {
  const d = b.clone().sub(a),
    h = Math.sqrt(Math.max(0.0007, len * len - d.lengthSq() * 0.25))
  d.normalize()
  const u = pole.addScaledVector(d, -pole.dot(d)).normalize()
  return a.clone().lerp(b, 0.5).addScaledVector(u, h)
}
function cloth(mesh: Model, hat: boolean) {
  const geometry = (mesh.geometry = mesh.geometry.clone())
  const a = geometry.getAttribute('position') as T.BufferAttribute
  const base = a.array.slice()
  a.setUsage(T.DynamicDrawUsage)
  return (swing: number, run: number, time: number) => {
    for (let j = 0; j < a.count; j++) {
      const x = base[3 * j],
        y = base[3 * j + 1],
        z = base[3 * j + 2]
      if (hat) {
        const t = clamp((-x - 0.14) * 1.45, 0, 1)
        a.setXYZ(
          j,
          x + t * (swing * 0.16 - 0.039 * run),
          y +
            t *
              (0.15 * run +
                0.059 * Math.sin(time * 4 + t * 4) +
                0.036 * run * Math.cos(time * 17 - 4 * t)),
          z + t * (run * 0.22 + 0.043 * Math.sin(time * 2.6 - t * 3)),
        )
      } else {
        const t = clamp((1.143 - y) * 1.19, 0, 1)
        const ripple = t * t * (0.328 * run + 0.044 * Math.sin(time * 5 - 3 * t + x * 10))
        a.setXYZ(
          j,
          x + t * (0.31 * swing + 0.039 * Math.sin(time * 3 - t * 3)),
          y + 0.079 * t + ripple + 0.056 * t * run * Math.sin(time * 18 - t * 5),
          z + t * (0.395 * run + 0.079 * Math.sin(time * 3 + x * 7 - t * 4)),
        )
      }
    }
    a.needsUpdate = true
  }
}
export function elf(scene: T.Scene, m: Models, index: number) {
  const root = new T.Group(),
    torso = new T.Group()
  scene.add(root)
  root.add(torso)
  m.make('Coat' + index, torso)
  const head = m.make('Head' + index, torso)
  const cap = cloth(m.make('Cap' + index, torso), true)
  const cape = cloth(m.make('Cape' + index, torso), false)
  const shade = contact(root, 1.44, 1.02, 0.79)
  const sides = [-1, 1].map((side) => ({
    side,
    thigh: m.make('Thigh', root),
    shin: m.make('Shin', root),
    boot: m.make('Boot', root),
    arm: m.make('Sleeve', root),
    fore: m.make('Forearm', root),
    mitt: m.make('Mitten', root),
  }))
  const load = new T.Group()
  root.add(load)
  const items = Array.from({ length: tune.capacity }, (_, i) => {
    const x = i === 0 ? -0.118 : i === 1 ? 0.118 : 0,
      y = i < 2 ? 0 : 0.177
    const log = m.make('Log', load, x, y, 0, 0.65)
    log.rotation.y = -0.06
    const fruit = m.make('Fruit', load, x, y - 0.148, 0, 0.21)
    return { log, fruit }
  })
  let run = 0,
    phase = 0,
    yaw = 0,
    turn = 0,
    lag = 0
  root.visible = false
  function reset() {
    root.visible = false
    run = phase = yaw = turn = lag = 0
  }
  return {
    root,
    load,
    reset,
    update(p: Elf, now: number, dt: number, partner?: Elf) {
      root.visible = true
      root.position.set(p.x, 0, p.z)
      const time = (now * 0.001) % 1000
      const speed = Math.min(1, Math.hypot(p.vx, p.vz) / tune.speed)
      run = mix(run, speed, ease(dt, 16))
      const since = now - p.swingAt,
        hs = now - p.hitAt,
        used = now - p.useAt
      const swing = since < 480 ? Math.sin(Math.PI * clamp(since / 480, 0, 1)) : 0
      const hit = hs < 390 ? Math.sin((Math.PI * hs) / 390) : 0
      const reach = used < 395 ? Math.sin((Math.PI * used) / 395) : 0
      const target = since < 380 || used < 245 ? p.aim : p.face
      const error = diff(target, yaw)
      yaw += error * ease(dt, since < 330 ? 28 : 16)
      turn = mix(turn, clamp(error * 0.93, -1, 1), ease(dt, 9))
      lag = mix(lag, turn, ease(dt, 7))
      root.rotation.y = -yaw
      phase += (speed * tune.speed * dt * Math.PI) / 0.818
      const bob = run * (0.018 + 0.045 * Math.cos(2 * phase)) + 0.009 * Math.sin(time * 3.1)
      const lunge = swing * T.MathUtils.smoothstep(since, 66, 150)
      const lean = 0.195 * run + 0.256 * reach + 0.37 * lunge - 0.32 * hit
      torso.rotation.set(
        -lean,
        0.11 * run * Math.sin(phase) - 0.49 * swing,
        -turn * 0.265 + 0.13 * hit,
        'YXZ',
      )
      // Pivot the upper body around the hips.
      torso.position
        .set(0, 0.72 + bob - 0.095 * lunge, -0.218 * lunge)
        .sub(new V(0, 0.72, 0).applyQuaternion(torso.quaternion))
      head.rotation.y = -0.042 * Math.sin(time * 2.12 + index)
      const body = (x: number, y: number, z: number) =>
        new V(x, y, z).applyQuaternion(torso.quaternion).add(torso.position)
      cap(lag, run, time)
      cape(lag, run, time)
      const carrying = !!p.toy || p.bag.length > 0
      const armSide = index === 1 ? -1 : 1
      load.position.set(
        p.toy ? 0.316 : 0.352 * armSide,
        0.974 + bob + 0.046 * reach,
        -0.399 - 0.076 * run - 0.081 * reach,
      )
      load.rotation.set(
        0.041 * run * Math.cos(phase),
        p.toy ? 0.084 : -0.788 * armSide,
        -0.048 + turn * 0.084,
      )
      items.forEach(({ fruit, log }, i) => {
        log.visible = p.bag[i] === 'wood'
        fruit.visible = p.bag[i] === 'berry'
        if (i === 0) log.position.x = fruit.position.x = p.bag.length === 1 ? 0 : -0.118
      })
      for (const { side: d, thigh, shin, boot, arm, fore, mitt } of sides) {
        const stride = phase + (d === 1 ? Math.PI : 0)
        const step = Math.cos(stride) * run
        const air = Math.pow(Math.max(0, -Math.sin(stride)), 1.43) * run
        const hip = body(d * 0.104, 0.699, 0.018)
        const f = (stride / (2 * Math.PI)) % 1
        // Constant ground speed on the stance half, relaxed swing on return.
        const sole = f < 0.5 ? 0.818 * (f * 2 - 0.5) : 0.409 * Math.cos((f - 0.5) * Math.PI * 2)
        const ankle = new V(
          d * (0.108 + 0.023 * run),
          0.112 + air * 0.279,
          sole * run + 0.073 * air,
        )
        const knee = joint(hip, ankle, new V(d * 0.145, 0, -1), 0.326)
        segment(thigh, hip, knee, 0.32)
        segment(shin, knee, ankle, 0.306)
        boot.position.copy(ankle)
        boot.rotation.set(-0.99 * air, -d * 0.087, 0.01)
        const shoulder = body(d * 0.178, 1.072, 0)
        const hand = new V(
          0.264 * d + turn * 0.03,
          0.646 + bob + 0.078 * run + 0.149 * step * step,
          0.375 * step - 0.076,
        )
        if (carrying) {
          const target = new V(
            d * (p.toy ? 0.219 : 0.177),
            p.toy ? 0.024 : -0.034,
            p.toy ? 0.046 : 0.077,
          )
          hand.copy(target.applyQuaternion(load.quaternion).add(load.position))
        } else if (reach > 0) {
          hand.lerp(new V(d * 0.117, 0.694, -0.588), reach)
        }
        if (d === 1 && since < 422) {
          const wind = clamp(since / 98, 0, 1),
            punch = T.MathUtils.smoothstep(since, 92, tune.windup)
          hand.lerp(new V(0.64, 1.32, 0.08), wind)
          const span = partner ? Math.hypot(p.x - partner.x, p.z - partner.z) : 1.1
          hand.lerp(new V(0.05, 1.207, -clamp(span - 0.19, 0.44, 1.52)), punch)
          hand.lerp(
            new V(0.246, 0.665, -0.12),
            T.MathUtils.smoothstep(since, tune.windup + 33, 422),
          )
        }
        if (hit) hand.y += hit * 0.27
        const elbow = joint(shoulder, hand, new V(0.63 * d, -1, 0.47), 0.275)
        segment(arm, shoulder, elbow, 0.26)
        segment(fore, elbow, hand, 0.259)
        mitt.position.copy(hand)
        mitt.rotation.x = -0.54 * step
        mitt.scale.x = d
      }
      shade.material.opacity = 0.72 - 0.19 * run
    },
  }
}
