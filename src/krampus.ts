import * as T from 'three'
import { attackSpec, coalFlight, santaTempo } from './game/combat.ts'
import type { Enemy } from './game/world.ts'
import { clamp, dist } from './game/geometry.ts'
import { elevation } from './game/terrain.ts'
import { glow, mix, type Models } from './models.ts'
import { winterBreath, clawWake } from './frost.ts'
import { tongue } from './tongue.ts'
import { costume, bendArm } from './mantle.ts'

const smooth = T.MathUtils.smoothstep
const stride = 3.06
const wrist = new T.Vector3(0.24, -2.482, -0.447)
const neutral = 0.2
// Express the original release socket in the new wrist frame.
const grip = new T.Vector3(0.258, -3.531, -0.981)
  .sub(wrist)
  .applyAxisAngle(new T.Vector3(1, 0, 0), -neutral)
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

function throwBend(p: number, whip: number) {
  return 0.33 + 0.278 * smooth(p, 0, 0.48) - 0.55 * whip
}

// Derive the flight origin once from the same release pose on every
// client, including those that missed or culled the charging animation.
export const coalRelease = (() => {
  const torso = new T.Group()
  const arm = new T.Group()
  torso.rotation.order = 'YXZ'
  arm.rotation.order = 'YZX'
  arm.scale.x = -1
  torso.add(arm)
  const whip = cast(torso, arm, 1, 0, 1)
  bendArm(arm, throwBend(1, whip))
  const glove = new T.Group()
  glove.position.copy(wrist)
  glove.rotation.x = neutral
  arm.add(glove)
  return glove.localToWorld(grip.clone())
})()

export function krampus(m: Models, parent: T.Group, hand?: T.Vector3) {
  const body = new T.Group()
  body.rotation.order = 'YXZ'
  parent.add(body)
  const { bind, sew } = costume(parent, m)
  const cape = bind(m.make('YuleMantle', body), 'coat')
  const hood = m.make('YuleHood', body, 0, 5.519, -0.612)
  const beard = bind(hood, 'beard')
  const jaw = m.make('YuleJaw', hood, 0, -0.191, -0.868)
  bind(jaw, 'jaw')
  const eyes = m.make('YuleEyes', hood, 0, 0, 0, 1, m.lit)
  const flick = tongue(m, hood)
  const vapor = winterBreath(parent, hood)
  const limbs = [-1, 1].map((side) => {
    const arm = m.make('YuleArm', body)
    arm.scale.x = side
    arm.rotation.order = 'YZX'
    const sleeve = bind(arm, 'arm')
    const glove = m.make('YuleGlove', arm)
    glove.position.copy(wrist)
    const fingers = bind(glove, 'glove')
    const leg = m.make('YuleBoot', parent)
    const shin = bind(leg, 'boot')
    const eye = glow(hood, side * 0.306, 0.254, -1.499, 0.683, 0xff511b, 0.58)
    return { arm, side, sleeve, glove, fingers, leg, shin, eye }
  })
  const suit = sew(m.finished)
  m.mirror.addSuit(suit)
  const [left, right] = limbs
  const trail = clawWake(parent, left.glove, left.fingers)
  let kind: Enemy['attack'],
    impact = 0,
    windup = 0,
    cancelled = 0
  let distance = 0,
    run = 0,
    stun = 0,
    mark = 3

  return (
    enemy: Enemy,
    now: number,
    dt: number,
    step: number,
    hit: number,
    snap: boolean,
    cinema: boolean,
  ) => {
    const t = (now * 0.001) % (Math.PI * 2000)
    const trapped = enemy.stunUntil > now
    const attack = enemy.attackAt && !trapped && !cinema ? enemy.attack : undefined
    if (snap || cinema) {
      kind = undefined
      run = distance = 0
      stun = Number(trapped)
    }
    // Preserve the recovery even after the authoritative hit has cleared
    // the attack. An interruption freezes its phase and fades it out.
    if (attack) {
      kind = attack
      impact = enemy.attackAt
      windup = attackSpec(enemy).windup
      cancelled = 0
      mark = dist(enemy.attackPos, enemy)
    } else if (kind) {
      if (now < impact && !cancelled) cancelled = now
      if (now > impact + 850 / santaTempo || (cancelled && now > cancelled + 280 / santaTempo))
        kind = undefined
    }

    // A stance foot moves back exactly the distance the root has moved.
    // Vary cadence with actual travel, including the difficulty modifier.
    const travel = snap || trapped || attack || cinema ? 0 : Math.min(step, dt * 4.6)
    run = mix(run, smooth(travel / Math.max(0.001, dt), 0.23, 2.1), 1 - Math.exp(-dt * 13))
    distance = (distance + travel) % stride
    const phase = distance / stride
    const sway = -Math.cos(phase * Math.PI * 2) * run
    const beat = Math.cos(phase * Math.PI * 4) * run
    stun = mix(stun, Number(trapped), 1 - Math.exp(-dt * 18))
    const breath = 0.63 * Math.sin(2.543 * t) + 0.37 * Math.sin(5.086 * t - 0.851)
    const anger = 1 - enemy.hp / enemy.maxHp
    const twitch = Math.sin(t * 17) * stun
    const hunch = 0.181 + 0.084 * run + 0.036 * anger - 0.036 * breath + 0.033 * beat
    lean(
      body,
      1,
      -0.147 * sway,
      -0.125 + 0.078 * breath + 0.067 * beat - 0.36 * stun,
      -hunch + 0.114 * hit - 0.166 * stun,
      0.134 * sway + 0.049 * Math.sin(t * 1.66) + 0.045 * twitch,
      -0.065 * sway + 0.062 * hit + 0.111 * stun,
    )
    hood.rotation.set(
      0.042 * Math.sin(t * 2.68 - 0.41) - 0.029 - 0.043 * run + 0.125 * hit - 0.178 * stun,
      -0.131 * sway + 0.091 * Math.sin(t * 1.32) + 0.101 * twitch,
      -0.074 + 0.065 * Math.cos(t * 1.34) - 0.105 * hit + 0.126 * stun,
    )
    for (const { arm, side, leg, shin, sleeve, glove, fingers } of limbs) {
      const w = (phase + 0.27 + (side < 0 ? 0.5 : 0)) % 1
      const lift = clamp((w - 0.54) / 0.46, 0, 1)
      const air = Math.sin(lift * Math.PI) ** 1.42
      const stepZ =
        w <= 0.54 ? stride * (w - 0.27) : stride * 0.27 * (1 - 2 * smooth(lift, 0, 1))
      const strideX = 0.083 * air * run + 0.013 * run
      // The sole translates without pitching on the snow. Bend the
      // shin back into the coat only above the ankle.
      leg.rotation.set(
        -0.179 * air * run * Math.cos(Math.PI * lift),
        -side * 0.131,
        side * 0.039,
      )
      leg.position.set(side * (0.714 + strideX), 1.825 + 0.363 * air * run, stepZ * run)
      shin.x = leg.position.z
      const swing = -side * Math.sin(phase * 2 * Math.PI + 0.231) * run
      arm.rotation.set(
        0.496 - 0.348 * swing + 0.049 * breath - 0.295 * stun,
        side * (0.139 - 0.14 * swing),
        side * (0.394 + 0.057 * breath + 0.089 * run + 0.053 * hit),
      )
      // Thumb leads. Let the palms face the thighs when the arms
      // hang, then pronate a little on the trailing arm.
      glove.rotation.set(
        neutral + 0.069 * swing,
        1.776 + 0.126 * swing + 0.064 * breath,
        -0.077 + 0.058 * swing,
      )
      sleeve.x = 0.563 + 0.093 * swing - 0.235 * stun
      fingers.x = 0.049 + 0.174 * breath
    }
    let gape = 0.189 + 0.133 * breath + 0.096 * run + 0.163 * hit + 0.122 * anger
    let shine = 0.056 * breath + 0.129 * anger
    let exhale =
      0.51 *
      smooth(-0.63 * Math.cos(t * 2.543) - 0.74 * Math.cos(t * 5.086 - 0.851), 0.42, 1.24)
    let twist = 0,
      toss = 0,
      knee = 0,
      streak = 0
    if (kind) {
      const flight = kind === 'coal' ? coalFlight : 0
      const elapsed = (cancelled || now) - (impact - flight)
      const ms = elapsed * santaTempo
      const p = clamp(1 + elapsed / (windup - flight), 0, 1)
      const interrupted = cancelled ? smooth((now - cancelled) * santaTempo, 0, 278) : 0
      const weight = smooth(p, 0, 0.178) * (1 - smooth(ms, 246, 803)) * (1 - interrupted)
      const tell = smooth(p, 0.07, 0.546)
      const roar = smooth(ms, -383, 64) * (1 - smooth(ms, 168, 590))
      const recoil = smooth(ms, 72, 263)
      gape = mix(gape, 0.095 + 0.38 * tell + 0.603 * roar, weight)
      shine += weight * (0.447 * tell + 0.137 * roar)
      exhale = mix(exhale, roar, weight)
      const arm = left.arm,
        boot = right.leg
      if (kind === 'swing') {
        // A low, wide hook. The shoulder winds up first, then the elbow
        // opens. The hand crosses the mark just as the timer closes.
        const load = smooth(p, 0, 0.452)
        const claw = smooth(p, 0.249, 0.693)
        const torso = smooth(ms, -358, 136)
        const rake = smooth(ms, -333, 224)
        const reach = smooth(ms, -253, -11) * (1 - smooth(ms, 4, 232))
        const settle = smooth(ms, 174, 461)
        const close = 1 - smooth(mark, 1.221, 3.21)
        lean(
          body,
          weight,
          0.241 * load - 0.524 * torso + 0.147 * settle,
          -0.166 * load - 0.172 * torso - 0.161 * reach + 0.126 * settle,
          -0.177 + 0.158 * load - 0.313 * torso + 0.121 * settle + 0.105 * close * reach,
          0.645 * load - 1.294 * torso + 0.337 * settle,
          0.121 * load - 0.246 * torso + 0.059 * settle,
        )
        body.position.z -= weight * reach * (0.129 - 0.38 * close)
        turn(
          hood,
          weight,
          -0.121 * load - 0.126 * claw + 0.439 * torso - 0.084 * settle,
          -0.53 * load + 1.053 * smooth(ms, -286, 128) - 0.298 * settle,
          0.144 * claw - 0.236 * torso + 0.083 * settle,
        )
        turn(
          arm,
          weight,
          0.481 +
            0.612 * load +
            0.257 * claw -
            0.698 * rake -
            0.185 * reach -
            0.183 * close * reach,
          0.72 * claw - 1.199 * rake + 0.146 * settle,
          -0.417 - 0.943 * claw + 2.341 * rake - 0.486 * settle,
        )
        turn(
          left.glove,
          weight,
          0.21 - 0.118 * claw + 0.179 * rake,
          1.637 - 0.966 * claw + 1.028 * rake + 0.332 * settle,
          -0.133 + 0.378 * rake,
        )
        turn(right.glove, weight, 0.137, 1.613 + 0.619 * torso, -0.176)
        left.sleeve.x = mix(
          left.sleeve.x,
          0.44 + 0.659 * claw - 0.972 * rake + 0.21 * settle,
          weight,
        )
        left.fingers.x = mix(left.fingers.x, 1.129 * claw - 1.478 * settle, weight)
        turn(
          right.arm,
          weight,
          0.62 + 0.257 * claw - 0.826 * torso,
          -0.209 * load,
          0.447 + 0.357 * load + 0.187 * torso - 0.248 * settle,
        )
        right.sleeve.x = mix(right.sleeve.x, 0.402 + 0.288 * load - 0.316 * torso, weight)
        boot.position.z -= 0.319 * torso * weight
        boot.position.y += 0.144 * Math.sin(Math.PI * torso) * weight
        twist = weight * (-0.383 * claw + 0.904 * smooth(ms, -92, 236) - 0.412 * settle)
        toss = weight * 0.581 * roar
        if (!cancelled) streak = weight * smooth(ms, -291, -102) * (1 - smooth(ms, 59, 196))
      } else if (kind === 'coal') {
        const whip = cast(body, arm, p, ms, weight)
        // Scoop palm up, cradle the coal, then roll the wrist over
        // after it clears the hand. At release the socket is neutral.
        const wind = smooth(p, 0, 0.69)
        const snapWrist = smooth(ms, 0, 208)
        turn(
          left.glove,
          weight,
          neutral - 0.297 * wind * (1 - smooth(ms, -140, 0)) - 0.179 * snapWrist,
          1.676 * (1 - wind) + 1.93 * snapWrist,
          0.112 * Math.sin(Math.PI * p) + 0.268 * snapWrist,
        )
        turn(right.glove, weight, 0.176, 1.784 - 0.676 * tell + 0.792 * whip, -0.092)
        left.sleeve.x = mix(left.sleeve.x, throwBend(p, whip), weight)
        left.fingers.x = mix(left.fingers.x, -0.283 * tell + 0.962 * whip, weight)
        turn(
          right.arm,
          weight,
          0.316 + 0.936 * tell - 1.165 * whip,
          -0.133 * tell,
          0.286 + 0.671 * tell - 0.38 * whip,
        )
        turn(
          hood,
          weight,
          -0.067 - 0.241 * tell + 0.39 * whip,
          -0.279 * tell + 0.586 * whip,
          0.093 * tell - 0.271 * whip,
        )
        const plant = smooth(p, 0.164, 0.486) - smooth(ms, 299, 682)
        boot.position.z += 0.075 * plant * weight
        boot.rotation.x += 0.122 * plant * weight
        boot.position.y += 0.201 * Math.sin(plant * Math.PI) * weight
        twist = weight * (-0.26 * tell + 0.557 * smooth(ms, -88, 346))
        toss = weight * (0.173 * tell + 0.473 * roar)
      } else {
        // The support knee takes his weight before the opposite boot
        // rises. It accelerates down to the exact stomp deadline.
        const load = smooth(p, 0, 0.19) * (1 - smooth(p, 0.191, 0.448))
        const high = smooth(p, 0.176, 0.669)
        const heave = smooth(p, 0.39, 0.89)
        const brace = high * (1 - smooth(ms, -217, 71))
        const raised = high * (1 - clamp(1 + ms / 213, 0, 1) ** 2)
        const drive = smooth(ms, -164, 67)
        const down = drive - 0.413 * recoil
        lean(
          body,
          weight,
          -0.295 * brace + 0.106 * drive,
          -0.213 * load + (0.107 + 0.067 * heave) * brace - 0.423 * down,
          -0.127 * load + (0.128 + 0.054 * heave) * brace - 0.293 * down,
          -0.229 * brace + 0.183 * drive,
          0.129 * brace - 0.084 * down,
        )
        const flare = high * (1 - smooth(ms, -92, 157))
        turn(
          left.arm,
          weight,
          0.163 + (0.861 - 0.401 * heave) * flare + 0.526 * down,
          0.157 * brace,
          -0.271 - (0.861 - 0.22 * heave) * flare - 0.21 * drive,
        )
        turn(
          right.arm,
          weight,
          0.163 + (1.038 + 0.46 * heave) * flare + 0.81 * down,
          -0.299 * brace,
          0.241 + 0.673 * flare + 0.187 * drive,
        )
        for (const { glove } of limbs)
          turn(
            glove,
            weight,
            0.166 - 0.162 * flare + 0.133 * down,
            1.783 - 0.603 * flare + 0.241 * drive,
            -0.136 + 0.199 * flare,
          )
        right.sleeve.x = mix(right.sleeve.x, 0.226 + 0.518 * heave - 0.437 * drive, weight)
        turn(
          hood,
          weight,
          -0.367 * brace - 0.219 * drive + 0.26 * recoil,
          0.183 * brace - 0.158 * drive,
          -0.141 * brace + 0.184 * drive,
        )
        const back = smooth(ms, 310, 691)
        boot.position.x -= 0.21 * raised * weight
        boot.rotation.z += 0.268 * raised * weight
        boot.rotation.y -= 0.137 * raised * weight
        boot.rotation.x += (0.716 + 0.072 * heave) * raised * weight
        boot.position.y +=
          ((1.14 + 0.124 * heave) * raised + 0.183 * Math.sin(back * Math.PI)) * weight
        boot.position.z -= (-0.129 * raised + 0.121 * (1 - back) * smooth(ms, -164, 0)) * weight
        knee = raised * weight
        twist = -weight * 0.206 * brace
        toss = weight * (0.36 * heave - 0.64 * drive + 0.604 * recoil)
      }
    }
    const c = Math.cos(parent.rotation.y),
      s = Math.sin(parent.rotation.y)
    for (const { arm, sleeve, leg, eye } of limbs) {
      bendArm(arm, sleeve.x)
      eye.material.opacity = clamp(0.54 + shine - 0.32 * stun, 0, 1)
      const z = leg.position.z - 0.27 - 1.6 * Math.sin(leg.rotation.x)
      const px = parent.position.x + c * leg.position.x + s * z
      const pz = parent.position.z + c * z - s * leg.position.x
      const gap = Math.max(0, leg.position.y - 1.825)
      leg.position.y += clamp(elevation(px, pz) - parent.position.y, -0.18, 0.18)
      m.shadows.cast(
        px,
        pz,
        0.924,
        1.455,
        0.812 * (1 - smooth(gap, 0.02, 0.42)),
        -parent.rotation.y,
      )
    }
    if (hand && kind === 'coal' && !cancelled && now <= impact - coalFlight) {
      left.glove.localToWorld(hand.copy(grip))
    }
    eyes.scale.y = 1 + 0.089 * shine
    const time = t % (Math.PI * 200)
    cape.set(0.249 * sway + twist, 0.316 * run + 0.075 * breath + toss, knee, time)
    beard.set(-0.181 * sway - 0.672 * twist, 0.221 * toss, -0.214 * run - 0.377 * toss, time)
    gape = clamp(gape, 0, 1)
    jaw.rotation.x = -0.436 * gape
    jaw.position.z = -0.868 - 0.177 * gape
    suit.fit()
    flick(now, gape, snap)
    trail(now, streak, snap)
    vapor(now, exhale * (1 - stun), snap)
  }
}
