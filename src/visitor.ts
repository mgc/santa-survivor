import * as T from 'three'
import { clear } from './game/movement.ts'
import { type Enemy, type EnemyKind, type Corpse, type World } from './game/world.ts'
import { clamp, diff, dist, type Vec } from './game/geometry.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import { tune } from './game/rules.ts'
import { snowHeight } from './snow.ts'
import { attackSpec, coalFlight, lungeReach, santaTempo } from './game/combat.ts'
import { contact, glow, Models, mix } from './models.ts'

const smooth = T.MathUtils.smoothstep

type SantaMove = {
  kind?: 'stomp' | 'coal'
  impact: number
  windup: number
  cancelled: number
}

const shoulder = new T.Vector3(1.347, 5.023, -0.275)
const grip = new T.Vector3(0.258, -3.531, -0.981)
const pivot = new T.Vector3()
const hips = 1.31
function turn(part: T.Object3D, weight: number, x: number, y: number, z: number) {
  const r = part.rotation
  r.set(mix(r.x, x, weight), mix(r.y, y, weight), mix(r.z, z, weight))
}

// Rotate the mantle from the hips so the boots can stay planted.
function lean(
  body: T.Object3D,
  weight: number,
  x: number,
  y: number,
  pitch: number,
  yaw: number,
  roll: number,
) {
  turn(body, weight, pitch, yaw, roll)
  pivot.set(0, -hips, 0).applyEuler(body.rotation)
  pivot.x += x
  pivot.y += hips + y
  body.position.lerp(pivot, weight)
}

// Throw with the arm opposite the sack. Collect the coal out wide,
// lift it overhead, twist away, then whip the whole shoulder through.
function cast(body: T.Object3D, arm: T.Object3D, p: number, ms: number, weight: number) {
  const reach = smooth(p, 0, 0.238)
  const high = smooth(p, 0.129, 0.649)
  const cock = smooth(p, 0.497, 0.824)
  const whip = smooth(ms, -196, 196)
  lean(
    body,
    weight,
    0.155 * high - 0.327 * whip,
    -0.138 * reach + 0.287 * high - 0.396 * whip,
    -0.091 * reach + 0.288 * high - 0.492 * whip,
    0.318 * high - 0.706 * whip,
    -0.094 * high + 0.227 * whip,
  )
  turn(
    arm,
    weight,
    0.163 + 0.279 * reach + 2.16 * high + 0.246 * cock - 2.321 * whip,
    0.103 * high - 0.313 * whip,
    -0.154 - 0.708 * reach + 0.518 * high + 0.324 * whip,
  )
  return whip
}

// Derive the flight origin once from the same release pose on every
// client, including those that missed or culled the charging animation.
export const coalRelease = (() => {
  const torso = new T.Group()
  const arm = new T.Group()
  arm.position.copy(shoulder)
  arm.position.x *= -1
  arm.scale.x = -1
  torso.add(arm)
  cast(torso, arm, 1, 0, 1)
  return arm.localToWorld(grip.clone())
})()

function twoFeet(m: Models, parent: T.Group, boss: boolean, hand?: T.Vector3) {
  const body = new T.Group()
  parent.add(body)
  m.make(boss ? 'YuleMantle' : 'Guard', body)
  const hood = boss ? m.make('YuleHood', body, 0, 5.519, -0.612) : undefined
  if (hood) m.make('YuleEyes', hood, 0, 0, 0, 1, m.lit)
  const limbs = [-1, 1].map((side) => {
    const arm = m.make(
      boss ? 'YuleArm' : 'GuardArm',
      body,
      side * (boss ? shoulder.x : 0.293),
      boss ? shoulder.y : 0.928,
      boss ? shoulder.z : 0,
    )
    arm.scale.x = side
    const leg = m.make(
      boss ? 'YuleBoot' : 'GuardBoot',
      parent,
      side * (boss ? 0.561 : 0.119),
      boss ? 1.822 : 0.437,
    )
    const eye = glow(
      hood ?? body,
      side * (boss ? 0.311 : 0.103),
      boss ? 0.254 : 1.242,
      boss ? -1.417 : -0.27,
      boss ? 0.626 : 0.23,
      0xff742d,
      0.49,
    )
    return { arm, leg, side, eye }
  })
  return (
    t: number,
    phase: number,
    run: number,
    wind: number,
    lunge: number,
    stagger: number,
    move?: SantaMove,
    down = 0,
    sideways = 1,
  ) => {
    const walk = Math.sin(phase) * run
    body.position.x = body.position.z = 0
    body.position.y =
      (boss ? 0.096 : 0.031) * (Math.sin(t * 2.129) * 0.37 + Math.cos(phase * 2) * run)
    body.rotation.set(0.054 * wind - 0.149 * lunge + 0.067 * stagger, 0.11 * walk, -0.064 * stagger)
    // Pull back one shoulder, then carry the striking arm across the
    // target. The other arm stays low so the sweep differs from a stomp.
    body.rotation.y += 0.34 * wind - 0.48 * lunge
    if (hood) {
      hood.rotation.z = 0
      hood.rotation.x = 0.064 * Math.sin(t * 2.77) + 0.247 * lunge - 0.181 * wind
      hood.rotation.y = 0.078 * Math.sin(t * 1.59) - 0.162 * walk
    }
    for (const { arm, leg, side, eye } of limbs) {
      arm.rotation.y = 0
      leg.position.x = side * (boss ? 0.561 : 0.119)
      leg.position.z = leg.rotation.z = leg.rotation.y = 0
      eye.material.opacity = 0.57 + 0.42 * wind
      arm.rotation.x = (boss ? 0.173 : 0.56) * walk * side + 0.163 + 1.965 * wind + 0.56 * lunge
      arm.rotation.z = side * ((boss ? 0.154 : 0.36) + 0.377 * wind + 0.032 * Math.sin(t * 2.7))
      if (side === -1) {
        arm.rotation.x += 0.31 * wind + (boss ? 0.2 : 0.66) * lunge
        arm.rotation.z += side * (0.44 * wind - 0.53 * lunge)
        arm.rotation.y = 0.29 * wind - 0.48 * lunge
      } else {
        arm.rotation.x -= 1.46 * wind + 0.56 * lunge
        arm.rotation.z -= 0.22 * wind
      }
      leg.rotation.x = -walk * side * (boss ? 0.356 : 0.665)
      const lift = Math.max(0, Math.cos(phase) * side) * run
      // Shorten the standing leg at the forward and aft ends of its arc.
      const angle = leg.rotation.x
      leg.position.y =
        (boss ? 1.551 : 0.35) * Math.cos(angle) -
        (boss ? 0.19 : 0.041) * Math.sin(angle) +
        (boss ? 0.223 : 0.08) +
        (boss ? 0.206 : 0.091) * lift
    }

    if (!hood) {
      // Tin guards lose the glow in their eyes. Let the arms swing
      // wide as the body falls back, then let the heavy boots splay.
      const out = smooth(down, 12, 325)
      const rest = smooth(down, 214, 608)
      for (const { side, arm, leg, eye } of limbs) {
        eye.visible = down < 87
        arm.rotation.order = 'ZXY'
        const near = side === sideways
        turn(arm, out, -0.063, -side * 1.544 * rest, side * (near ? 0.92 : 1.39))
        turn(leg, rest, near ? -0.245 : -0.32, 0.46 * side, side * (near ? 0.32 : 0.14))
      }
      return
    }
    if (!move?.kind) return
    const [left, right] = limbs
    // Freeze a cancelled gesture where it was interrupted, then settle
    // back into the base animation without completing a phantom hit.
    const now = t * 1000
    const flight = move.kind === 'coal' ? coalFlight : 0
    // Anchor the keyframes to release (throw) or contact (boot). Interrupts
    // use the same tempo without changing the duration of a trap stun.
    const elapsed = (move.cancelled || now) - (move.impact - flight)
    const p = clamp(1 + elapsed / (move.windup - flight), 0, 1)
    const ms = elapsed * santaTempo
    const interrupted = move.cancelled ? smooth((now - move.cancelled) * santaTempo, 0, 278) : 0
    const weight = smooth(p, 0, 0.189) * (1 - smooth(ms, 277, 774)) * (1 - interrupted)
    const boot = right.leg
    if (move.kind === 'coal') {
      const whip = cast(body, left.arm, p, ms, weight)
      const high = smooth(p, 0.086, 0.704)
      turn(
        right.arm,
        weight,
        0.163 + 0.977 * high - 1.162 * whip,
        -0.133 * high,
        0.154 + 0.58 * high - 0.383 * whip,
      )
      turn(
        hood,
        weight,
        -0.067 - 0.241 * high + 0.392 * whip,
        -0.279 * high + 0.586 * whip,
        0.093 * high - 0.271 * whip,
      )
      const plant = smooth(p, 0.164, 0.486)
      const back = smooth(ms, 299, 682)
      boot.position.z += 0.074 * (plant - back) * weight
      boot.rotation.x += 0.122 * (plant - back) * weight
      boot.position.y += 0.201 * Math.sin((plant - back) * Math.PI) * weight
      if (hand && !move.cancelled && ms < 0.001) left.arm.localToWorld(hand.copy(grip))
    } else {
      // Shift onto the support leg. Keep the heavy boot suspended,
      // accelerate down to contact, then let the coat, arms and hood lag.
      const load = smooth(p, 0, 0.19) * (1 - smooth(p, 0.191, 0.448))
      const high = smooth(p, 0.176, 0.669)
      const heave = smooth(p, 0.39, 0.89)
      const brace = high * (1 - smooth(ms, -217, 71))
      const raised = high * (1 - clamp(1 + ms / 213, 0, 1) ** 2)
      const drive = smooth(ms, -164, 67)
      const recoil = smooth(ms, 76, 251)
      const down = drive - 0.413 * recoil
      lean(
        body,
        weight,
        -0.227 * brace + 0.106 * drive,
        -0.213 * load + (0.107 + 0.067 * heave) * brace - 0.381 * down,
        -0.078 * load + (0.139 + 0.054 * heave) * brace - 0.246 * down,
        -0.209 * brace + 0.164 * drive,
        0.136 * brace - 0.067 * down,
      )
      const flare = high * (1 - smooth(ms, -92, 157))
      turn(
        left.arm,
        weight,
        0.163 + (0.638 - 0.377 * heave) * flare + 0.384 * down,
        0.056 * brace,
        -0.154 - (0.813 - 0.161 * heave) * flare - 0.21 * drive,
      )
      turn(
        right.arm,
        weight,
        0.163 + (1.097 + 0.476 * heave) * flare + 0.687 * down,
        -0.202 * brace,
        0.154 + 0.809 * flare + 0.187 * drive,
      )
      turn(
        hood,
        weight,
        -0.316 * brace - 0.207 * drive + 0.297 * recoil,
        0.183 * brace - 0.158 * drive,
        -0.141 * brace + 0.184 * drive,
      )
      const back = smooth(ms, 310, 691)
      boot.position.x -= 0.247 * raised * weight
      boot.rotation.z = 0.31 * raised * weight
      boot.rotation.y = -0.187 * raised * weight
      boot.rotation.x += (0.716 + 0.072 * heave) * raised * weight
      boot.position.y +=
        ((1.041 + 0.124 * heave) * raised + 0.183 * Math.sin(back * Math.PI)) * weight
      boot.position.z -= (-0.129 * raised + 0.121 * (1 - back) * smooth(ms, -164, 0)) * weight
    }
    const c = Math.cos(parent.rotation.y),
      s = Math.sin(parent.rotation.y)
    for (const { leg, eye } of limbs) {
      eye.material.opacity += 0.412 * weight * smooth(p, 0.163, 0.699)
      const z = leg.position.z - 0.252
      const px = parent.position.x + c * leg.position.x + s * z
      const pz = parent.position.z + c * z - s * leg.position.x
      const gap = Math.max(0, leg.position.y - 1.822)
      leg.position.y += weight * clamp(elevation(px, pz) - parent.position.y, -0.18, 0.18)
      m.shadows.cast(
        px,
        pz,
        0.924,
        1.455,
        0.863 * weight * (1 - smooth(gap, 0.02, 0.64)),
        -parent.rotation.y,
      )
    }
  }
}
function bear(m: Models, parent: T.Group) {
  const torso = m.make('BearTorso', parent, 0, 0.799, 0)
  const mask = m.make('BearMask', torso, 0, 0.242, -0.831)
  // A crooked paper hat. Let its folded points bob behind each stride.
  const crown = m.make('BearCrown', mask, -0.041, 0.261, -0.073, 1, m.lit)
  crown.castShadow = true
  const stride = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => {
      const hip = m.make('BearThigh', parent, side * 0.281, 0.849, end * 0.517)
      const paw = m.make('BearPaw', hip, 0, -0.4, 0)
      return { side, end, hip, paw }
    }),
  )
  parent.scale.setScalar(1.419)
  return (
    t: number,
    phase: number,
    run: number,
    wind: number,
    lunge: number,
    stagger: number,
    _move?: SantaMove,
    down = 0,
    sideways = 1,
  ) => {
    // The bear plants its back feet and lifts both forepaws. The paws
    // come down with the jaw, then the weight settles over the front legs.
    const rear = smooth(wind, 0.08, 0.71)
    const slump = smooth(down, 108, 566)
    torso.rotation.set(
      0.265 * rear - 0.235 * lunge + 0.1 * stagger,
      0.071 * run * Math.sin(phase),
      0.035 * Math.sin(t * 3),
    )
    torso.position.y =
      0.804 + 0.035 * run * Math.cos(phase * 2) + 0.013 * Math.sin(t * 4.1) + 0.14 * rear
    torso.position.z = 0.084 * rear - 0.19 * lunge + 0.095 * stagger
    mask.rotation.x = -0.08 + 0.108 * Math.sin(phase * 2) * run + 0.421 * wind - 0.112 * lunge
    mask.rotation.y = 0.087 * Math.sin(t * 2.813)
    crown.rotation.set(
      -0.044 + 0.106 * run * Math.cos(phase * 2 - 0.4) - 0.143 * lunge,
      -0.061,
      0.243 + 0.069 * run * Math.sin(phase - 0.54) + 0.061 * wind + 0.145 * stagger,
    )
    if (down) {
      turn(mask, slump, -0.41, 0.142 * sideways, 0.267 * sideways)
      crown.rotation.z +=
        sideways * (0.182 * slump + 0.27 * Math.sin(Math.PI * clamp(down / 363, 0, 1)))
    }
    for (const { side, end, hip, paw } of stride) {
      const angle = phase + side * end * Math.PI * 0.5 + end * 0.209
      const step = Math.sin(angle) * run
      const air = Math.max(0, -Math.cos(angle)) * run
      const kneeBias = end * (0.113 + 0.477 * air)
      const lift = end === -1 ? rear : 0
      hip.rotation.x = step * 0.498 + kneeBias + lift * 0.82
      hip.rotation.x += slump * (side === sideways ? 0.5 : 0.24) * end
      paw.rotation.x = -2 * kneeBias - 0.55 * lift - slump * 0.428 * end
      hip.position.y = 0.85 - 0.073 * step ** 2 + 0.047 * air + 0.25 * lift
      hip.position.z = end * 0.517 - (end === -1 ? 0.14 * lunge : 0)
    }
  }
}

// Drive the gait by metres travelled. The leading and trailing feet land
// a fraction of a stride apart. Each then travels backwards through the
// body by exactly the distance the wolf covers while bearing its weight.
const strideLength = 2.23
const fallTime = 824
function wolf(m: Models, parent: T.Group) {
  const roll = new T.Group(),
    body = new T.Group()
  parent.add(roll)
  roll.add(body)
  body.position.y = -0.781
  const torso = m.make('WolfTorso', body)
  const tail = m.make('WolfBrush', torso, 0, 0.09, 0.678)
  const mask = m.make('WolfMask', torso, 0, 0.212, -0.916, 1, m.wool)
  const jaw = m.make('WolfJaw', mask, 0, -0.109, -0.165)
  const eyes = m.make('WolfEyes', mask, 0, 0, 0, 1, m.lit)
  const ears = [-1, 1].map((side) => {
    const ear = m.make('WolfEar', mask, 0.196 * side, 0.219, 0.002)
    ear.scale.x = side
    const light = glow(mask, 0.163 * side, 0.071, -0.374, 0.295, 0xff7516)
    return { ear, light, side }
  })
  const legs = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => {
      const hip = m.make('WolfThigh', body)
      const shin = m.make('WolfShin', hip, 0, -0.412, 0)
      const paw = m.make('WolfPaw', shin, 0, -0.412, 0)
      return { hip, shin, paw, end, side }
    }),
  )
  return (
    t: number,
    phase: number,
    run: number,
    wind: number,
    lunge: number,
    stagger: number,
    bite: number,
    down = 0,
    sideways = 1,
  ) => {
    const collapse = smooth(down, 64, 381)
    const settle = smooth(down, 374, 583)
    const rise = Math.sin(Math.PI * clamp(down / 264, 0, 1))
    roll.rotation.z =
      sideways * (collapse * 1.571 + 0.156 * Math.sin(Math.PI * clamp((down - 243) / 209, 0, 1)))
    roll.position.set(
      -0.185 * sideways * collapse,
      0.781 - 0.311 * collapse + 0.155 * rise - 0.055 * settle,
      0,
    )
    const breath = Math.sin(t * 4.39)
    const beat = Math.cos(phase * 2 - 0.61 * Math.PI) * run
    const pitch = Math.cos(phase - 0.31 * Math.PI) * run
    const crouch = smooth(wind, 0.036, 0.735) * (1 - lunge)
    const shift = 0.149 * crouch - 0.226 * lunge + 0.109 * stagger
    const lift =
      0.781 +
      0.016 * breath -
      0.046 * beat -
      0.041 * run -
      0.147 * crouch +
      0.081 * lunge +
      0.076 * stagger
    torso.position.set(0, lift, shift)
    torso.rotation.set(
      -0.101 * pitch - 0.109 * crouch + 0.092 * lunge + 0.161 * stagger,
      0.044 * run * Math.sin(phase),
      0.024 * breath,
    )
    mask.position.z = -0.916 - 0.061 * lunge + 0.059 * crouch
    mask.rotation.set(
      0.058 +
        0.036 * breath +
        0.049 * beat +
        0.251 * crouch -
        0.174 * lunge +
        0.186 * stagger -
        0.217 * collapse,
      0.064 * Math.sin(t * 2.15) * (1 - run) - 0.191 * stagger,
      0.045 * Math.sin(t * 3.671) - 0.122 * crouch - 0.268 * stagger,
    )
    tail.rotation.set(
      0.081 + 0.112 * beat + 0.206 * pitch - 0.335 * crouch + 0.271 * lunge,
      0.17 * Math.sin(t * 3.13) + 0.113 * run * Math.sin(phase),
      0.088 * breath,
    )
    jaw.rotation.x =
      -0.113 - 0.056 * breath - 0.153 * run - 0.119 * stagger - 0.627 * bite + 0.081 * lunge
    jaw.rotation.x -= 0.164 * collapse
    tail.rotation.y += sideways * 0.283 * collapse
    eyes.visible = down < 91
    for (const { ear, light, side } of ears) {
      ear.rotation.set(
        0.117 +
          0.143 * run +
          0.355 * crouch +
          0.183 * lunge +
          0.236 * stagger +
          0.059 * Math.sin(t * 4.61 + side),
        side * 0.16,
        -side * (0.094 + 0.237 * crouch + 0.136 * run + 0.453 * collapse),
      )
      light.visible = eyes.visible
      const glint = smooth(wind, 0.37, 0.57) * (1 - smooth(wind, 0.62, 0.87))
      light.scale.setScalar(0.295 + 0.29 * glint)
      light.material.opacity = 0.431 + 0.429 * bite + 0.109 * run + 0.35 * glint
    }
    const c = Math.cos(parent.rotation.y),
      s = Math.sin(parent.rotation.y)
    for (const { hip, shin, paw, end, side } of legs) {
      const u = (phase / (2 * Math.PI) + 1 + 0.066 * side + (end === 1 ? 0.5 : 0)) % 1
      const stance = 0.336
      const swing = clamp((u - stance) / (1 - stance), 0, 1)
      const step =
        strideLength *
        run *
        (u < stance ? u - stance / 2 : stance * 0.5 * Math.cos(swing * Math.PI))
      const air = 0.231 * Math.sin(swing * Math.PI) ** 2 * run
      const x = side * (0.218 + 0.061 * crouch)
      const z = end * 0.502 + step + 0.079 * end * crouch - (end < 0 ? 0.284 : 0) * lunge
      const px = parent.position.x + c * x + s * z
      const pz = parent.position.z + c * z - s * x
      const ground =
        Math.abs(px - m.shadows.center.x) + Math.abs(pz - m.shadows.center.y) < 30
          ? snowHeight(px, pz)
          : elevation(px, pz)
      const grade = clamp(ground - parent.position.y, -0.32, 0.32)
      const height =
        0.071 + grade * (1 - collapse) + air + (end < 0 ? 0.09 * lunge : 0) + 0.163 * collapse
      if (!collapse)
        m.shadows.cast(
          px - 0.068 * s,
          pz - 0.068 * c,
          0.242,
          0.324,
          0.944 * (1 - air / 0.232),
          -parent.rotation.y,
        )
      const dz = z - (end * 0.502 + shift)
      // Solve two equal links. The elbows fold backwards, the hind
      // knees forwards. Keep the toes horizontal on the support phase.
      const reach = Math.sqrt(Math.max(0.01, 0.824 ** 2 - dz ** 2))
      const dy = clamp(lift + 0.037 - height - end * torso.rotation.x * 0.494, 0.11, reach)
      const angle = Math.atan2(-dz, dy)
      const bend = end * Math.acos(Math.min(1, Math.hypot(dy, dz) / 0.824))
      hip.position.set(x, height + dy, z - dz)
      hip.rotation.z = -sideways * 0.116 * collapse
      hip.rotation.x = angle + bend
      shin.rotation.x = -2 * bend
      paw.rotation.x = bend - angle - 0.85 * air - 0.376 * collapse
    }
  }
}

// A sweep only hits the part of its mark that the claw can reach. Cast
// rays from the mark to the nearer edge of those two overlapping discs.
function sweepRing(ring: T.RingGeometry, boss: Enemy, ground: number, progress: number) {
  const { x, z } = boss.attackPos
  const dx = boss.x - x,
    dz = boss.z - z
  const spec = attackSpec(boss)
  const span = (spec.reach + lungeReach) ** 2 - dx * dx - dz * dz
  const { thetaSegments: n, innerRadius } = ring.parameters
  const points = ring.attributes.position
  for (let i = 0; i <= n; i++) {
    const a = (i * 2 * Math.PI) / n
    const u = Math.cos(a),
      v = -Math.sin(a)
    const dot = u * dx + v * dz
    const edge = dot + Math.sqrt(Math.max(0, span + dot * dot))
    const r = progress * clamp(edge, 0, spec.radius)
    const px = u * r,
      pz = v * r
    const height = Math.max(elevation(x + px, z + pz), snowHeight(x + px, z + pz)) - ground
    points.setXYZ(i, px * innerRadius, -pz * innerRadius, height)
    points.setXYZ(i + n + 1, px, -pz, height)
  }
  points.needsUpdate = true
  ring.computeBoundingSphere()
}

export function visitor(scene: T.Scene, m: Models, hand?: T.Vector3) {
  const ringGeo = new T.RingGeometry(0.926, 1, 48)
  const timerGeo = new T.RingGeometry(0.72, 0.793, 44)
  const red = new T.MeshBasicMaterial({
    color: 0xff7137,
    transparent: true,
    opacity: 0.84,
    side: T.DoubleSide,
    depthWrite: false,
  })
  const white = new T.MeshBasicMaterial({
    color: 0xffe59b,
    transparent: true,
    opacity: 0.94,
    side: T.DoubleSide,
    depthWrite: false,
  })
  function swingMarker(santa: boolean) {
    const target = new T.Group()
    const circle = new T.Mesh(santa ? ringGeo.clone() : ringGeo, red),
      timer = new T.Mesh(santa ? ringGeo.clone() : timerGeo, white)
    circle.rotation.x = timer.rotation.x = -Math.PI / 2
    target.add(circle, timer)
    target.visible = false
    scene.add(target)
    return { target, circle, timer }
  }
  function rig(kind: EnemyKind, template = false) {
    const root = new T.Group()
    const shade = contact(root, kind === 'santa' ? 6.72 : 3.15, kind === 'santa' ? 5.9 : 2.75, 0.78)
    // Tilt the animal or guard independently of its contact shadow.
    const model = kind === 'bear' || kind === 'minion' ? new T.Group() : root
    if (model !== root) root.add(model)
    const animal = kind === 'wolf' ? wolf(m, root) : undefined
    const update =
      kind === 'santa' || kind === 'minion'
        ? twoFeet(m, model, kind === 'santa', hand)
        : kind === 'bear'
          ? bear(m, model)
          : undefined
    // A bear rears up and a wolf bares its teeth. Only the visitors
    // on Christmas Eve mark a target on the snow.
    const marker =
      !template && (kind === 'santa' || kind === 'minion')
        ? swingMarker(kind === 'santa')
        : undefined
    if (!template) scene.add(root)
    let phase = 0,
      run = 0,
      id = 0,
      lastSeen = 0,
      settled = false,
      lastStrike = 0
    const gesture: SantaMove | undefined =
      kind === 'santa' ? { impact: 0, windup: 0, cancelled: 0 } : undefined
    function animate(e: Enemy, now: number, dt: number, cinema: boolean) {
      const cfg = attackSpec(e)
      const move = dist(root.position, e)
      const snap = id !== e.id || move > 2.74 || now - lastSeen > 315
      const f = snap ? 1 : 1 - Math.exp(-dt * 20)
      if (snap) {
        settled = false
        root.rotation.set(0, -e.yaw, 0, 'YXZ')
        if (model !== root) {
          model.rotation.set(0, 0, 0)
          model.position.set(0, 0, 0)
        }
        lastStrike = 0
        phase = run = 0
      }
      id = e.id
      lastSeen = now
      const h = elevation(e.x, e.z)
      const stunned = e.stunUntil > now
      const attacking = !!e.attackAt && e.attackAt > now
      // Keep the action through recovery, after the server clears attackAt.
      if (gesture) {
        if (snap || cinema) gesture.kind = undefined
        if (e.attackAt && !stunned && !cinema && (e.attack === 'stomp' || e.attack === 'coal')) {
          gesture.kind = e.attack
          gesture.impact = e.attackAt
          gesture.windup = cfg.windup
          gesture.cancelled = 0
        } else if (gesture.kind) {
          if (
            e.attackAt ||
            now > gesture.impact + 780 / santaTempo ||
            (gesture.cancelled && now > gesture.cancelled + 280 / santaTempo)
          )
            gesture.kind = undefined
          else if (now < gesture.impact && !gesture.cancelled) gesture.cancelled = now
        }
      }
      const swinging = attacking && !gesture?.kind
      const newStrike = lastStrike !== e.attackAt
      if (swinging) lastStrike = e.attackAt
      else if (stunned || gesture?.kind) lastStrike = 0
      const wind = swinging ? clamp(1 - (e.attackAt - now) / cfg.windup, 0, 1) : 0
      const lungeTime = kind === 'santa' ? 264 / santaTempo : 264
      const lunge = clamp(1 - Math.abs(now - lastStrike) / lungeTime, 0, 1)
      const hit =
        (animal
          ? smooth(now - e.hitAt, 0, 42) * (1 - smooth(now - e.hitAt, 56, 270))
          : Math.sin(Math.PI * clamp((now - e.hitAt) / 380, 0, 1))) +
        0.26 * Math.sin(Math.PI * clamp((now - (e.mitten?.at ?? 0)) / 170, 0, 1))
      if (marker && swinging && !cinema && !stunned) {
        const { target, circle, timer } = marker
        target.visible = true
        const x = e.attackPos.x,
          z = e.attackPos.z
        const ground = elevation(x, z)
        target.position.set(x, ground + 0.103, z)
        if (kind === 'santa') {
          if (newStrike) sweepRing(circle.geometry, e, ground, 1)
          sweepRing(timer.geometry, e, ground, 0.13 + 0.87 * wind)
        } else {
          target.scale.setScalar(cfg.radius)
          timer.scale.setScalar(0.17 + 1.04 * wind)
          target.rotation.z = Math.atan((elevation(x + 0.3, z) - elevation(x - 0.3, z)) / 0.6)
          target.rotation.x = -Math.atan((elevation(x, z + 0.3) - elevation(x, z - 0.3)) / 0.6)
        }
      }
      root.position.x = mix(root.position.x, e.x, f)
      root.position.z = mix(root.position.z, e.z, f)
      root.position.y = mix(root.position.y, h, f)
      root.rotation.y += diff(-e.yaw, root.rotation.y) * f
      const { x, z } = root.position
      shade.visible = onDeck(x, z) || onBridge(x, z)
      shade.material.opacity = 0.78
      const size =
        kind === 'santa' ? 2.24 : kind === 'minion' ? 0.82 : kind === 'bear' ? 1.51 : 1.04
      m.shadows.cast(x, z, size, 0.63 + size * 0.82, 0.813, -root.rotation.y)
      root.rotation.z =
        animal && hit ? hit * 0.19 * (e.recoil ?? 1) : stunned ? 0.128 * Math.sin(now * 0.024) : 0
      if (animal) {
        const step = snap || stunned ? 0 : Math.min(move * f, dt * cfg.speed * 1.7)
        phase = (phase + (step * 2 * Math.PI) / strideLength) % (2 * Math.PI)
        run = mix(
          run,
          smooth(step / (Math.max(dt, 0.001) * cfg.speed), 0.126, 0.782),
          1 - Math.exp(-dt * 16),
        )
        // Crouch and snarl, then thrust and close the jaw on the
        // telegraphed strike even if the player dodges it.
        const since = now - lastStrike
        const rush = smooth(since, -155, 8) * (1 - smooth(since, 48, 364))
        const bite = smooth(since, -593, -188) * (1 - smooth(since, -58, 39))
        animal(now * 0.001, phase, run, wind, rush, hit, bite)
        return
      }
      run = mix(
        run,
        snap || attacking || stunned ? 0 : clamp((move * 16) / cfg.speed, 0, 1),
        1 - Math.exp(-dt * 11),
      )
      phase += dt * (kind === 'santa' ? 3.74 : kind === 'bear' ? 6.97 : 12.9) * run
      update?.(now * 0.001, phase, run, wind * (1 - lunge), lunge, hit, gesture)
    }
    function fall(v: Corpse, age: number, x: number, z: number) {
      if (id === -v.id && settled) return
      if (id !== v.id && id !== -v.id) run = phase = 0
      id = -v.id
      settled = age >= fallTime
      const { side, yaw } = v
      const lean = smooth(age, 65, 415)
      // Fit the body to the drift in its own forward and lateral axes.
      // Late joiners reconstruct this same resting pose from the room clock.
      const c = Math.cos(yaw) * 0.5,
        s = Math.sin(yaw) * 0.5
      const pitch = Math.atan(snowHeight(x + s, z - c) - snowHeight(x - s, z + c))
      const tilt = Math.atan(snowHeight(x + c, z + s) - snowHeight(x - c, z - s))
      shade.visible = onDeck(x, z) || onBridge(x, z)
      root.position.set(x, mix(elevation(x, z), snowHeight(x, z), lean), z)
      root.rotation.set(lean * pitch, -yaw, lean * tilt, 'YXZ')
      const stagger = Math.sin(Math.PI * clamp(age / 247, 0, 1))
      const speed = run * (1 - smooth(age, 0, 172))
      const t = (v.at + age) * 0.001
      if (animal) {
        animal(t, phase, speed, 0, 0, stagger, 0, age, side)
        return
      }
      const bear = v.kind === 'bear'
      const roll = smooth(age, 50, bear ? 547 : 440)
      const impact = bear ? 498 : 396
      const bounce = Math.sin(Math.PI * clamp((age - impact) / 207, 0, 1))
      if (bear) {
        // Roll about the centre of the chest, letting the heavy shoulder
        // meet the snow first. The paper crown stays attached to the mask.
        const angle = 1.522 * roll + 0.085 * bounce
        model.rotation.z = side * angle
        const chest = 0.804 * model.scale.y
        model.position.set(
          side * (chest * Math.sin(angle) - 0.277 * roll),
          chest * (1 - Math.cos(angle)) - 0.478 * roll + 0.041 * bounce,
          0,
        )
      } else {
        const angle = 1.548 * roll + 0.078 * bounce
        model.rotation.set(angle, side * 0.19 * roll, side * 0.043 * roll, 'YXZ')
        model.position.set(0, 0.276 * Math.sin(angle) + 0.058 * bounce, -0.363 * roll)
      }
      update?.(t, phase, speed, 0, 0, stagger, undefined, age, side)
    }
    return { root, target: marker?.target, animate, fall, kind }
  }
  // After the bounce, every guard uses the same five meshes. Sample the
  // final pose once per body, including the slope, then submit one draw
  // per part for the whole field. Late arrivals need just one spare rig.
  function restingGuards() {
    const sample = rig('minion', true)
    const parts: { source: T.Mesh; batch: T.InstancedMesh }[] = []
    const mirror = new T.Matrix4().makeScale(-1, 1, 1)
    sample.root.traverse((source) => {
      if (!(source instanceof T.Mesh)) return
      const batch = new T.InstancedMesh(source.geometry, source.material, tune.maxCorpses)
      batch.castShadow = source.castShadow
      batch.receiveShadow = source.receiveShadow
      // Put the mirrored arm's reflection on the mesh. Individual
      // instances must have a positive determinant for backface culling.
      if (source.scale.x < 0) batch.scale.x = -1
      batch.frustumCulled = false
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batch.count = 0
      scene.add(batch)
      parts.push({ source, batch })
    })
    const poses = new WeakMap<Corpse, (T.Matrix4 | null)[]>()
    return {
      begin() {
        for (const { batch } of parts) batch.count = 0
      },
      add(v: Corpse) {
        let pose = poses.get(v)
        if (!pose) {
          sample.fall(v, fallTime, v.x, v.z)
          sample.root.updateMatrixWorld()
          pose = parts.map(({ source, batch }) => {
            if (!source.visible) return null
            const matrix = source.matrixWorld.clone()
            return batch.scale.x < 0 ? matrix.premultiply(mirror) : matrix
          })
          poses.set(v, pose)
        }
        for (let i = 0; i < pose.length; i++) {
          const matrix = pose[i]
          const { batch } = parts[i]
          if (matrix) batch.setMatrixAt(batch.count++, matrix)
        }
      },
      finish() {
        for (const { batch } of parts) {
          batch.visible = batch.count > 0
          if (batch.visible) batch.instanceMatrix.needsUpdate = true
        }
      },
    }
  }
  let guards: ReturnType<typeof restingGuards> | undefined
  // Keep the same skeleton through a fatal hit, even if a whole pack
  // falls in one blast. Recycle it once the guard has come to rest.
  type Rig = ReturnType<typeof rig>
  const assigned = new Map<number, Rig>()
  const spare: Record<EnemyKind, Rig[]> = { wolf: [], bear: [], minion: [], santa: [] }
  function show(e: Enemy | Corpse) {
    let current = assigned.get(e.id)
    if (current && current.kind !== e.kind) {
      spare[current.kind].push(current)
      current = undefined
    }
    if (!current) {
      current = spare[e.kind].pop() ?? rig(e.kind)
      assigned.set(e.id, current)
    }
    current.root.visible = true
    return current
  }
  const tracers = new T.BufferGeometry()
  const vertices = new Float32Array(tune.maxFlashes * 6)
  tracers.setAttribute('position', new T.BufferAttribute(vertices, 3))
  const lines = new T.LineSegments(
    tracers,
    new T.LineBasicMaterial({
      color: 0xffcf69,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
  )
  lines.frustumCulled = false
  scene.add(lines)
  return (s: World, now: number, dt: number, me: Vec, cinema?: Vec & { yaw: number }) => {
    hand?.set(NaN, NaN, NaN)
    for (const r of assigned.values()) {
      r.root.visible = false
      if (r.target) r.target.visible = false
    }
    guards?.begin()
    if (!cinema)
      for (const v of s.corpses) {
        if (dist(v, me) > 62 || (m.hidden(v) && !clear(me, v, undefined, s))) continue
        const age = clamp(now - v.at, 0, fallTime)
        const slide = 1 - smooth(age, 0, v.kind === 'bear' ? 478 : 340)
        const x = v.x - v.dx * slide,
          z = v.z - v.dz * slide
        const size = v.kind === 'bear' ? 1.72 : v.kind === 'wolf' ? 1.19 : 0.87
        m.shadows.cast(x, z, size, size * 1.57, 0.876, v.yaw)
        if (v.kind === 'minion' && age === fallTime) {
          guards ??= restingGuards()
          guards.add(v)
        } else show(v).fall(v, age, x, z)
      }
    guards?.finish()
    for (const entry of s.enemies) {
      if (!entry.hp || (cinema && entry.kind !== 'santa')) continue
      const e = cinema ? { ...entry, ...cinema, attackAt: 0, hitAt: 0, stunUntil: 0 } : entry
      if (!cinema && m.hidden(e) && !clear(me, e, undefined, s)) continue
      show(e).animate(e, now, dt, !!cinema)
    }
    for (const [id, r] of assigned) {
      if (r.root.visible) continue
      spare[r.kind].push(r)
      assigned.delete(id)
    }
    let n = 0
    for (const v of s.flashes) {
      if (n * 3 + 6 > vertices.length) break
      const time = now - v.at
      if (time > 163 || !['turret', 'bow', 'shotgun'].includes(v.kind)) continue
      const f = clamp(time / 163, 0, 1)
      const start = v.from
      const end = v
      const point = (k: number) => {
        const x = mix(start.x, end.x, k),
          z = mix(start.z, end.z, k)
        vertices.set([x, elevation(x, z) + 1.04 + Math.sin(Math.PI * k) * 0.21, z], n++ * 3)
      }
      if (v.kind === 'bow') {
        point(f)
        point(Math.min(1, f + 0.172))
      } else {
        point(f)
        point(1)
      }
    }
    lines.visible = !!n
    tracers.setDrawRange(0, n)
    tracers.attributes.position.needsUpdate = true
  }
}
