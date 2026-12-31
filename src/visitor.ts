import * as T from 'three'
import { arrowMount } from './archery.ts'
import { clear } from './game/movement.ts'
import { indoors } from './game/interior.ts'
import { type Enemy, type EnemyKind, type Corpse, type World } from './game/world.ts'
import { clamp, diff, dist, type Vec } from './game/geometry.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import { animalHole, type IceHole } from './game/ice.ts'
import { coldBreath } from './frost.ts'
import { tune } from './game/rules.ts'
import { snowHeight } from './snow.ts'
import { enemySupport, snowDepth, support } from './game/snowpack.ts'
import { attackSpec, lungeReach } from './game/combat.ts'
import type { guardRanks } from './guard-ranks.ts'
import { fixedInstances } from './scenery-view.ts'
import { contact, glow, Models, mix } from './models.ts'
import { krampus } from './krampus.ts'
import { wolfFur } from './wolf-fur.ts'
import { guardPose } from './defense.ts'
export { coalRelease } from './krampus.ts'

const smooth = T.MathUtils.smoothstep

function turn(part: T.Object3D, weight: number, x: number, y: number, z: number) {
  const r = part.rotation
  r.set(mix(r.x, x, weight), mix(r.y, y, weight), mix(r.z, z, weight))
}

function guard(m: Models, parent: T.Group) {
  const body = new T.Group()
  parent.add(body)
  m.make('Guard', body)
  const limbs = [-1, 1].map((side) => {
    const arm = m.make('GuardArm', body, side * 0.293, 0.928)
    arm.scale.x = side
    const leg = m.make('GuardBoot', parent, side * 0.119, 0.437)
    const eye = glow(body, side * 0.103, 1.242, -0.27, 0.23, 0xff742d, 0.49)
    return { arm, leg, side, eye }
  })
  return (
    t: number,
    phase: number,
    run: number,
    wind: number,
    lunge: number,
    stagger: number,
    down = 0,
    sideways = 1,
  ) => {
    const walk = Math.sin(phase) * run
    body.position.x = body.position.z = 0
    body.position.y = 0.031 * (Math.sin(t * 2.129) * 0.37 + Math.cos(phase * 2) * run)
    body.rotation.set(
      0.054 * wind - 0.149 * lunge + 0.067 * stagger,
      0.11 * walk,
      -0.064 * stagger,
    )
    // Pull back one shoulder, then carry the striking arm across the
    // target. The other arm stays low so the sweep differs from a stomp.
    body.rotation.y += 0.34 * wind - 0.48 * lunge
    for (const { arm, leg, side, eye } of limbs) {
      arm.rotation.y = 0
      leg.position.x = side * 0.119
      leg.position.z = leg.rotation.z = leg.rotation.y = 0
      eye.material.opacity = 0.57 + 0.42 * wind
      arm.rotation.x = 0.56 * walk * side + 0.163 + 1.965 * wind + 0.56 * lunge
      arm.rotation.z = side * (0.36 + 0.377 * wind + 0.032 * Math.sin(t * 2.7))
      if (side === -1) {
        arm.rotation.x += 0.31 * wind + 0.66 * lunge
        arm.rotation.z += side * (0.44 * wind - 0.53 * lunge)
        arm.rotation.y = 0.29 * wind - 0.48 * lunge
      } else {
        arm.rotation.x -= 1.46 * wind + 0.56 * lunge
        arm.rotation.z -= 0.22 * wind
      }
      leg.rotation.x = -walk * side * 0.665
      const lift = Math.max(0, Math.cos(phase) * side) * run
      // Shorten the standing leg at the forward and aft ends of its arc.
      const angle = leg.rotation.x
      leg.position.y = 0.35 * Math.cos(angle) - 0.041 * Math.sin(angle) + 0.08 + 0.091 * lift
    }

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

// The nose projects 1.61 m from the collision centre before a bite.
// Leave room for the nearest elf in that narrow lane. Shorten only
// the forward reach against a raised weapon, preserving the jaw timing.
function wolfStance(s: World, e: Enemy, now: number, rush: number) {
  const c = Math.cos(e.yaw),
    sn = Math.sin(e.yaw)
  let back = 0,
    brace = 0
  for (const id in s.players) {
    const p = s.players[id]
    if (!p.connected || !p.hp || p.y > 1) continue
    const dx = p.x - e.x,
      dz = p.z - e.z
    const ahead = dx * sn - dz * c
    if (ahead <= 0 || ahead > 2.38) continue
    const side = Math.abs(dx * c + dz * sn)
    if (side > 0.81) continue
    const weight =
      smooth(ahead, 0.4, 1) * (1 - smooth(side, 0.21, 0.81)) * (1 - smooth(ahead, 2.05, 2.38))
    back = Math.max(back, weight * clamp(2.048 - ahead, 0, 0.72))
    if (!rush || Math.cos(e.yaw - p.aim) >= -0.32) continue
    const guard = guardPose(p, now, s)
    if (guard)
      brace = Math.max(brace, weight * rush * (0.91 * guard.strength + 0.33 * guard.impact))
  }
  return { back, brace }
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
  roll.position.y = 0.781
  roll.add(body)
  body.position.y = -0.781
  const torso = m.make('WolfTorso', body, 0, 0.781)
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
  const fur = wolfFur(m, parent, [
    torso,
    tail,
    mask,
    jaw,
    ...ears.map((e) => e.ear),
    ...legs.flatMap((l) => [l.hip, l.shin, l.paw]),
  ])
  return (
    t: number,
    phase: number,
    run: number,
    wind: number,
    lunge: number,
    stagger: number,
    bite: number,
    { back, brace }: ReturnType<typeof wolfStance>,
    down = 0,
    sideways = 1,
    submerged = false,
    frozen = false,
  ) => {
    const collapse = smooth(down, 64, 381)
    const settle = smooth(down, 374, 583)
    const rise = Math.sin(Math.PI * clamp(down / 264, 0, 1))
    roll.rotation.z =
      sideways *
      (collapse * 1.571 + 0.156 * Math.sin(Math.PI * clamp((down - 243) / 209, 0, 1)))
    roll.position.set(
      -0.185 * sideways * collapse,
      0.781 - 0.311 * collapse + 0.155 * rise - 0.055 * settle,
      back,
    )
    const breath = Math.sin(t * 4.39)
    const beat = Math.cos(phase * 2 - 0.61 * Math.PI) * run
    const pitch = Math.cos(phase - 0.31 * Math.PI) * run
    const crouch = smooth(wind, 0.036, 0.735) * (1 - lunge)
    fur(crouch, beat)
    const thrust = lunge - brace
    const shift = 0.149 * crouch - 0.226 * thrust + 0.109 * stagger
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
    mask.position.z = -0.916 - 0.061 * thrust + 0.059 * crouch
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
    eyes.visible = down < 91 && !frozen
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
      const z =
        end * 0.502 + step + 0.079 * end * crouch - (end < 0 ? 0.284 : 0) * Math.max(0, thrust)
      const px = parent.position.x + c * x + s * (z + back)
      const pz = parent.position.z + c * (z + back) - s * x
      const ground =
        Math.abs(px - m.shadows.center.x) + Math.abs(pz - m.shadows.center.y) < 30
          ? snowHeight(px, pz, m.powder.value * support.paws)
          : elevation(px, pz) + snowDepth(px, pz, m.powder.value * support.paws)
      const grade = clamp(ground - parent.position.y, -0.32, 0.32)
      const height =
        0.071 + grade * (1 - collapse) + air + (end < 0 ? 0.09 * lunge : 0) + 0.163 * collapse
      if (!collapse && !submerged)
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
function sweepRing(
  ring: T.RingGeometry,
  boss: Enemy,
  ground: number,
  progress: number,
  cover: number,
) {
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
    const height = Math.max(elevation(x + px, z + pz), snowHeight(x + px, z + pz, cover)) - ground
    points.setXYZ(i, px * innerRadius, -pz * innerRadius, height)
    points.setXYZ(i + n + 1, px, -pz, height)
  }
  points.needsUpdate = true
  ring.computeBoundingSphere()
}

export function visitor(
  scene: T.Scene | T.Group,
  m: Models,
  hand?: T.Vector3,
  patrol?: ReturnType<typeof guardRanks>,
) {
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
  function sweepMarker() {
    const target = new T.Group()
    const circle = new T.Mesh(new T.RingGeometry(0.926, 1, 48), red),
      timer = new T.Mesh(circle.geometry.clone(), white)
    circle.rotation.x = timer.rotation.x = -Math.PI / 2
    target.add(circle, timer)
    target.visible = false
    scene.add(target)
    return { target, circle, timer }
  }
  function rig(kind: EnemyKind, template = false) {
    const footing = enemySupport(kind)
    const root = new T.Group()
    const shade = contact(
      root,
      kind === 'santa' ? 6.72 : 3.15,
      kind === 'santa' ? 5.9 : 2.75,
      0.78,
    )
    // Tilt the animal or guard independently of its contact shadow.
    const model = kind === 'bear' || kind === 'minion' ? new T.Group() : root
    if (model !== root) root.add(model)
    const animal = kind === 'wolf' ? wolf(m, root) : undefined
    const boss = kind === 'santa' ? krampus(m, root, hand) : undefined
    const update =
      kind === 'minion' ? guard(m, model) : kind === 'bear' ? bear(m, model) : undefined
    const crown = kind === 'bear' ? model.getObjectByName('BearCrown') : undefined
    // Guards signal with their striking arm. Only Santa marks a sweep.
    const marker = kind === 'santa' ? sweepMarker() : undefined
    if (!template) {
      scene.add(root)
      if (kind === 'minion') patrol?.register(root)
    }
    let phase = 0,
      run = 0,
      id = 0,
      lastSeen = 0,
      settled = false,
      setback = 0,
      lastStrike = 0

    let breath: ReturnType<typeof coldBreath> | undefined
    // Pitch the whole rig about its hips so only the muzzle and ears
    // surface. The last shiver gives way to a still head against the ice.
    function plunge(hole: IceHole, now: number, dead?: Corpse) {
      const age = Math.max(0, now - hole.at)
      const elapsed = dead ? clamp(now - dead.at, 0, 650) : 0
      const t = (dead ? dead.at + elapsed : now) * 0.001
      const dip = smooth(age, 0, 356)
      const slump = smooth(elapsed, 0, 570)
      const shiver = dip * (1 - slump) * (0.63 + 0.37 * Math.sin(t * 5))
      const yaw = hole.animal!.yaw
      id = dead ? -hole.animal!.id : hole.animal!.id
      settled = false
      shade.visible = false
      if (model !== root) {
        model.rotation.set(0, 0, 0)
        model.position.set(0, 0, 0)
      }
      if (crown) crown.visible = !dead?.by
      const depth = (animal ? 1.14 : 1.54) + 0.27 * (1 - smooth(age, 356, 720))
      root.position.set(
        hole.x,
        elevation(hole.x, hole.z) -
          dip * (depth + 0.146 * slump + 0.044 * Math.sin(t * 5.8) * (1 - slump)),
        hole.z,
      )
      root.rotation.set(
        dip * 0.62 - 0.12 * slump,
        -yaw,
        shiver * Math.sin(t * 44) * 0.063 + slump * 0.58,
        'YXZ',
      )
      if (!breath) {
        const nose = new T.Group()
        nose.position.set(0, animal ? -0.24 : 0.24, animal ? -1 : -1.32)
        root.add(nose)
        breath = coldBreath(nose)
      }
      breath(dead ? 0 : age)
      animal?.(t, phase, 0, 0, 0, 0, 0.46 * shiver, { back: 0, brace: 0 }, 0, 1, true, !!dead)
      update?.(t, phase, 0, 0, 0, 0)
    }

    function animate(e: Enemy, now: number, dt: number, cinema: boolean, s: World) {
      const hole = animalHole(s, e.id)
      if (hole) return plunge(hole, now)
      breath?.(0)
      const cfg = attackSpec(e)
      const move = dist(root.position, e)
      const snap = id !== e.id || move > 2.74 || now < lastSeen || now - lastSeen > 315
      const f = snap ? 1 : 1 - Math.exp(-dt * 20)
      if (snap) {
        if (crown) crown.visible = true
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
      const cover = cinema || indoors(e) ? 0 : m.powder.value
      const h = elevation(e.x, e.z) + snowDepth(e.x, e.z, cover * footing)
      const stunned = e.stunUntil > now
      const attacking = !!e.attackAt && e.attackAt > now
      const swinging = attacking && (!boss || e.attack === 'swing')
      const newStrike = lastStrike !== e.attackAt
      if (swinging) lastStrike = e.attackAt
      else if (stunned || boss) lastStrike = 0
      const wind = swinging ? clamp(1 - (e.attackAt - now) / cfg.windup, 0, 1) : 0
      const lungeTime = kind === 'minion' ? 145 : 264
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
        if (newStrike) sweepRing(circle.geometry, e, ground, 1, cover)
        sweepRing(timer.geometry, e, ground, 0.13 + 0.87 * wind, cover)
      }
      root.position.x = mix(root.position.x, e.x, f)
      root.position.z = mix(root.position.z, e.z, f)
      root.position.y = mix(root.position.y, h, f)
      const turnBy = diff(-e.yaw, root.rotation.y) * f
      root.rotation.y += boss ? clamp(turnBy, -9.8 * dt, 9.8 * dt) : turnBy
      const { x, z } = root.position
      shade.visible = indoors(e) || onDeck(x, z) || onBridge(x, z)
      shade.material.opacity = 0.78
      const size =
        kind === 'santa' ? 2.24 : kind === 'minion' ? 0.82 : kind === 'bear' ? 1.51 : 1.04
      const since = now - lastStrike
      const rush = animal ? smooth(since, -155, 8) * (1 - smooth(since, 48, 364)) : 0
      const stance = animal ? wolfStance(s, e, now, rush) : undefined
      if (stance) {
        // Ease back out of the crouch as an elf sidesteps a lunge.
        setback = mix(setback, stance.back, f)
        stance.back = shade.position.z = setback
      }
      m.shadows.cast(
        x + setback * Math.sin(root.rotation.y),
        z + setback * Math.cos(root.rotation.y),
        size,
        0.63 + size * 0.82,
        0.813,
        -root.rotation.y,
      )
      // On ice the body keeps travelling while the paws or boots brace.
      // Shorten the gait and plant the feet when skidding backwards.
      let stride = 1
      if (e.slide) {
        const forward = e.slide.vx * Math.sin(e.yaw) - e.slide.vz * Math.cos(e.yaw)
        stride = attacking || now < e.readyAt ? 0 : 0.41 * clamp(forward / cfg.speed, 0, 1)
      }
      if (boss) {
        boss(e, now, dt, move * f * stride, hit, snap, cinema)
        return
      }
      root.rotation.z =
        animal && hit
          ? hit * 0.19 * (e.recoil ?? 1)
          : stunned
            ? 0.128 * Math.sin(now * 0.024)
            : 0
      if (animal && stance) {
        const step = snap || stunned ? 0 : Math.min(move * f, dt * cfg.speed * 1.7) * stride
        phase = (phase + (step * 2 * Math.PI) / strideLength) % (2 * Math.PI)
        run = mix(
          run,
          smooth(step / (Math.max(dt, 0.001) * cfg.speed), 0.126, 0.782),
          1 - Math.exp(-dt * 16),
        )
        // Crouch and snarl, then thrust and close the jaw on the
        // telegraphed strike even if the player dodges it.
        const bite = smooth(since, -593, -188) * (1 - smooth(since, -58, 39))
        animal(now * 0.001, phase, run, wind, rush, hit, bite, stance)
        return
      }
      run = mix(
        run,
        snap || attacking || stunned ? 0 : clamp((move * 16) / cfg.speed, 0, 1) * stride,
        1 - Math.exp(-dt * 11),
      )
      phase += dt * (kind === 'bear' ? 6.97 : 12.9) * run
      const lift = kind === 'minion' ? smooth(wind, 0, 0.55) : wind
      update?.(now * 0.001, phase, run, lift * (1 - lunge), lunge, hit)
    }
    function fall(v: Corpse, age: number, x: number, z: number) {
      breath?.(0)
      if (id === -v.id && settled) return
      if (id !== v.id && id !== -v.id) run = phase = setback = 0
      id = -v.id
      settled = age >= fallTime
      const { side, yaw } = v
      const lean = smooth(age, 65, 415)
      // Fit the body to the drift in its own forward and lateral axes.
      // Late joiners reconstruct this same resting pose from the room clock.
      const c = Math.cos(yaw) * 0.5,
        s = Math.sin(yaw) * 0.5
      const cover = m.powder.value * footing
      const pitch = Math.atan(snowHeight(x + s, z - c, cover) - snowHeight(x - s, z + c, cover))
      const tilt = Math.atan(snowHeight(x + c, z + s, cover) - snowHeight(x - c, z - s, cover))
      shade.visible = onDeck(x, z) || onBridge(x, z)
      root.position.set(x, mix(elevation(x, z), snowHeight(x, z), lean) + snowDepth(x, z, cover), z)
      root.rotation.set(lean * pitch, -yaw, lean * tilt, 'YXZ')
      const stagger = Math.sin(Math.PI * clamp(age / 247, 0, 1))
      const speed = run * (1 - smooth(age, 0, 172))
      const t = (v.at + age) * 0.001
      if (animal) {
        // The fall starts at the last live pose and settles on the shared corpse.
        const back = setback * (1 - smooth(age, 0, 245))
        shade.position.z = back
        animal(t, phase, speed, 0, 0, stagger, 0, { back, brace: 0 }, age, side)
        return
      }
      const bear = v.kind === 'bear'
      const roll = smooth(age, 50, bear ? 547 : 440)
      const impact = bear ? 498 : 396
      const bounce = Math.sin(Math.PI * clamp((age - impact) / 207, 0, 1))
      if (bear) {
        // Roll about the centre of the chest, letting the heavy shoulder
        // meet the snow first. A player kill sends the crown to the elf.
        if (crown) crown.visible = !v.by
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
      update?.(t, phase, speed, 0, 0, stagger, age, side)
    }
    return {
      root,
      mount: arrowMount(
        root.getObjectByName(
          { bear: 'BearTorso', wolf: 'WolfTorso', minion: 'Guard', santa: 'YuleMantle' }[kind],
        ) ?? model,
        root.getObjectByName('BearMask') ?? root.getObjectByName('WolfMask'),
      ),
      target: marker?.target,
      plunge,
      animate,
      fall,
      kind,
    }
  }
  // After the bounce, every guard uses the same five meshes. Sample the
  // final pose once per body, including the slope, then submit one draw
  // per part for the whole field. Late arrivals need just one spare rig.
  function restingGuards() {
    const sample = rig('minion', true)
    const parts: {
      source: T.Mesh
      batch: T.InstancedMesh
      list: ReturnType<typeof fixedInstances>
    }[] = []
    const mirror = new T.Matrix4().makeScale(-1, 1, 1)
    sample.root.traverse((source) => {
      if (!(source instanceof T.Mesh)) return
      const paint = patrol && source.material === m.finished ? patrol.material : source.material
      const batch = new T.InstancedMesh(source.geometry, paint, tune.maxCorpses)
      batch.castShadow = source.castShadow
      batch.receiveShadow = source.receiveShadow
      // Put the mirrored arm's reflection on the mesh. Individual
      // instances must have a positive determinant for backface culling.
      if (source.scale.x < 0) batch.scale.x = -1
      batch.frustumCulled = false
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batch.count = 0
      scene.add(batch)
      parts.push({ source, batch, list: fixedInstances(batch) })
    })
    const poses = new WeakMap<Corpse, (T.Matrix4 | null)[]>()
    return {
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
          if (matrix) parts[i].list.add(matrix)
        }
      },
      finish() {
        for (const { list } of parts) list.finish()
      },
    }
  }
  let guards: ReturnType<typeof restingGuards> | undefined
  // Keep the same skeleton through a fatal hit, even if a whole pack
  // falls in one blast. Recycle it once the guard has come to rest.
  type Rig = ReturnType<typeof rig>
  const mounts = new Map<number, Rig['mount']>()
  const pinned = new Set<number>()
  const assigned = new Map<number, Rig>()
  const spare: Record<EnemyKind, Rig[]> = { wolf: [], bear: [], minion: [], santa: [] }
  // Include the deforming coat and its matching sun pass in the load
  // screen compilation even when the visitor only appears in the final battle.
  if (scene instanceof T.Scene && m.meshes.has('YuleHood')) {
    const ready = rig('santa')
    ready.root.visible = false
    spare.santa.push(ready)
  }
  // Bind the original coat before Low can swap in simplified faces.
  if (scene instanceof T.Scene && m.meshes.has('WolfTorso')) {
    const ready = rig('wolf')
    ready.root.visible = false
    spare.wolf.push(ready)
  }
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
    mounts.clear()
    pinned.clear()
    for (const a of Object.values(s.arrows)) {
      if (a.impact?.enemy !== undefined) pinned.add(a.impact.enemy)
    }
    hand?.set(NaN, NaN, NaN)
    for (const r of assigned.values()) {
      r.root.visible = false
      if (r.target) r.target.visible = false
    }
    if (!cinema)
      for (const v of s.corpses) {
        if (v.kind === 'crow') continue
        if (dist(v, me) > 62 || (m.hidden(v) && !clear(me, v, undefined, s))) continue
        const hole = animalHole(s, v.id)
        if (hole) {
          show(v).plunge(hole, now, v)
          continue
        }
        const age = clamp(now - v.at, 0, fallTime)
        const slide = 1 - smooth(age, 0, v.kind === 'bear' ? 478 : 340)
        const x = v.x - v.dx * slide,
          z = v.z - v.dz * slide
        const size = v.kind === 'bear' ? 1.72 : v.kind === 'wolf' ? 1.19 : 0.87
        m.shadows.cast(x, z, size, size * 1.57, 0.876, v.yaw)
        if (v.kind === 'minion' && age === fallTime && !pinned.has(v.id)) {
          guards ??= restingGuards()
          guards.add(v)
        } else show(v).fall(v, age, x, z)
      }
    guards?.finish()
    for (const entry of s.enemies) {
      if (!entry.hp || (cinema && entry.kind !== 'santa')) continue
      const e = cinema ? { ...entry, ...cinema, attackAt: 0, hitAt: 0, stunUntil: 0 } : entry
      if (!cinema && indoors(me) !== indoors(e)) continue
      if (!cinema && !indoors(me) && m.hidden(e) && !clear(me, e, undefined, s)) continue
      show(e).animate(e, now, dt, !!cinema, s)
    }
    for (const [id, r] of assigned) {
      if (r.root.visible) {
        mounts.set(id, r.mount)
        continue
      }
      spare[r.kind].push(r)
      assigned.delete(id)
    }
    let n = 0
    for (const v of s.flashes) {
      if (n * 3 + 6 > vertices.length) break
      const time = now - v.at
      if (time > 163 || v.kind !== 'turret') continue
      const f = clamp(time / 163, 0, 1)
      const start = v.from
      const end = v
      const point = (k: number) => {
        const x = mix(start.x, end.x, k),
          z = mix(start.z, end.z, k)
        const y = mix(1.04, v.height ?? 1.04, k) + Math.sin(Math.PI * k) * 0.21
        vertices.set([x, elevation(x, z) + snowDepth(x, z, m.powder.value) + y, z], n++ * 3)
      }
      point(f)
      point(1)
    }
    lines.visible = !!n
    tracers.setDrawRange(0, n)
    tracers.attributes.position.needsUpdate = true
    return mounts
  }
}
