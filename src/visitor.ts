import * as T from 'three'
import { clear } from './game/movement.ts'
import { type Enemy, type EnemyKind, type World } from './game/world.ts'
import { clamp, diff, dist, type Vec } from './game/geometry.ts'
import { elevation, onBridge, onDeck } from './game/terrain.ts'
import { tune } from './game/rules.ts'
import { creature } from './game/combat.ts'
import { contact, glow, Models, mix } from './models.ts'

function twoFeet(m: Models, parent: T.Group, boss: boolean) {
  const body = new T.Group()
  parent.add(body)
  m.make(boss ? 'YuleMantle' : 'Guard', body)
  const hood = boss ? m.make('YuleHood', body, 0, 5.519, -0.612) : undefined
  const limbs = [-1, 1].map((side) => {
    const arm = m.make(
      boss ? 'YuleArm' : 'GuardArm',
      body,
      side * (boss ? 1.347 : 0.293),
      boss ? 5.023 : 0.928,
      boss ? -0.275 : 0,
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
      side * (boss ? 0.228 : 0.103),
      boss ? 0.254 : 1.242,
      boss ? -1.139 : -0.27,
      boss ? 0.49 : 0.23,
      0xff742d,
      0.49,
    )
    return { arm, leg, side, eye }
  })
  return (t: number, phase: number, run: number, wind: number, lunge: number, stagger: number) => {
    const walk = Math.sin(phase) * run
    body.position.y =
      (boss ? 0.096 : 0.031) * (Math.sin(t * 2.129) * 0.37 + Math.cos(phase * 2) * run)
    body.rotation.set(0.054 * wind - 0.149 * lunge + 0.067 * stagger, 0.11 * walk, -0.064 * stagger)
    if (hood) {
      hood.rotation.x = 0.064 * Math.sin(t * 2.77) + 0.247 * lunge - 0.181 * wind
      hood.rotation.y = 0.078 * Math.sin(t * 1.59) - 0.162 * walk
    }
    for (const { arm, leg, side, eye } of limbs) {
      eye.material.opacity = 0.57 + 0.42 * wind
      arm.rotation.x = (boss ? 0.173 : 0.56) * walk * side + 0.163 + 1.965 * wind + 0.56 * lunge
      arm.rotation.z = side * ((boss ? 0.154 : 0.36) + 0.377 * wind + 0.032 * Math.sin(t * 2.7))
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
  }
}
function fourFeet(m: Models, parent: T.Group, bear: boolean) {
  const name = bear ? 'Bear' : 'Wolf'
  const torso = m.make(name + 'Torso', parent, 0, 0.799, 0)
  const mask = m.make(name + 'Mask', torso, 0, 0.242, -0.831)
  const stride = [-1, 1].flatMap((side) =>
    [-1, 1].map((end) => {
      const hip = m.make(name + 'Thigh', parent, side * (bear ? 0.281 : 0.213), 0.849, end * 0.517)
      const paw = m.make(name + 'Paw', hip, 0, -0.4, 0)
      return { side, end, hip, paw }
    }),
  )
  if (bear) parent.scale.setScalar(1.419)
  return (t: number, phase: number, run: number, wind: number, lunge: number, stagger: number) => {
    torso.rotation.set(
      0.089 * wind - 0.359 * lunge + 0.06 * stagger,
      0.071 * run * Math.sin(phase),
      0.035 * Math.sin(t * 3),
    )
    torso.position.y =
      0.804 + 0.035 * run * Math.cos(phase * 2) + 0.013 * Math.sin(t * 4.1) + 0.072 * wind
    mask.rotation.x = -0.08 + 0.108 * Math.sin(phase * 2) * run + 0.421 * wind - 0.112 * lunge
    mask.rotation.y = 0.087 * Math.sin(t * 2.813)
    for (const { side, end, hip, paw } of stride) {
      const angle = phase + side * end * Math.PI * 0.5 + end * 0.209
      const step = Math.sin(angle) * run
      const air = Math.max(0, -Math.cos(angle)) * run
      const kneeBias = end * (0.113 + 0.477 * air)
      hip.rotation.x = step * 0.498 + kneeBias
      paw.rotation.x = -2 * kneeBias
      hip.position.y = 0.85 - 0.073 * step ** 2 + 0.047 * air
    }
  }
}

export function visitor(scene: T.Scene, m: Models) {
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
  function rig(kind: EnemyKind) {
    const root = new T.Group()
    const shade = contact(root, kind === 'santa' ? 6.72 : 3.15, kind === 'santa' ? 5.9 : 2.75, 0.78)
    const update =
      kind === 'santa' || kind === 'minion'
        ? twoFeet(m, root, kind === 'santa')
        : fourFeet(m, root, kind === 'bear')
    const target = new T.Group()
    const circle = new T.Mesh(ringGeo, red),
      timer = new T.Mesh(timerGeo, white)
    circle.rotation.x = timer.rotation.x = -Math.PI / 2
    target.add(circle, timer)
    scene.add(root, target)
    let phase = 0,
      run = 0,
      id = -1,
      lastStrike = 0
    function animate(e: Enemy, now: number, dt: number, cinema: boolean) {
      const cfg = creature[kind]
      const snap = id !== e.id || dist(root.position, e) > 2.74
      const move = dist(root.position, e)
      const f = snap ? 1 : 1 - Math.exp(-dt * 20)
      if (snap) {
        lastStrike = 0
        phase = run = 0
      }
      id = e.id
      const h = elevation(e.x, e.z)
      const swinging = !!e.attackAt && e.attackAt > now
      if (swinging) lastStrike = e.attackAt
      const wind = swinging ? clamp(1 - (e.attackAt - now) / cfg.windup, 0, 1) : 0
      const lunge = clamp(1 - Math.abs(now - lastStrike) / 264, 0, 1)
      const hit = Math.sin(Math.PI * clamp((now - e.hitAt) / 380, 0, 1))
      const stunned = e.stunUntil > now
      target.visible = swinging && !cinema && !stunned
      if (target.visible) {
        const x = e.attackPos.x,
          z = e.attackPos.z
        target.position.set(x, elevation(x, z) + 0.103, z)
        target.scale.setScalar(cfg.radius)
        timer.scale.setScalar(0.17 + 1.04 * wind)
        target.rotation.z = Math.atan((elevation(x + 0.3, z) - elevation(x - 0.3, z)) / 0.6)
        target.rotation.x = -Math.atan((elevation(x, z + 0.3) - elevation(x, z - 0.3)) / 0.6)
      }
      root.position.x = mix(root.position.x, e.x, f)
      root.position.z = mix(root.position.z, e.z, f)
      root.position.y = mix(root.position.y, h, f)
      root.rotation.y += diff(-e.yaw, root.rotation.y) * f
      const { x, z } = root.position
      shade.visible = onDeck(x, z) || onBridge(x, z)
      const size =
        kind === 'santa' ? 2.24 : kind === 'minion' ? 0.82 : kind === 'bear' ? 1.51 : 1.04
      m.shadows.cast(x, z, size, 0.63 + size * 0.82, 0.813, -root.rotation.y)
      root.rotation.z = stunned ? 0.128 * Math.sin(now * 0.024) : 0
      run = mix(
        run,
        snap || swinging || stunned ? 0 : clamp((move * 16) / cfg.speed, 0, 1),
        1 - Math.exp(-dt * 11),
      )
      phase += dt * (kind === 'santa' ? 3.74 : kind === 'bear' ? 6.97 : 12.9) * run
      update(now * 0.001, phase, run, wind * (1 - lunge), lunge, hit)
    }
    return { root, shade, target, animate }
  }
  // Reuse one rig per live slot of each species. Respawns never grow the pool.
  const cache: Record<EnemyKind, ReturnType<typeof rig>[]> = {
    wolf: [],
    bear: [],
    minion: [],
    santa: [],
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
    const seen = { wolf: 0, bear: 0, minion: 0, santa: 0 }
    for (const list of Object.values(cache))
      for (const r of list) r.root.visible = r.target.visible = false
    for (const entry of s.enemies) {
      if (cinema && entry.kind !== 'santa') continue
      const e = cinema ? { ...entry, ...cinema, attackAt: 0, hitAt: 0, stunUntil: 0 } : entry
      if (!cinema && m.hidden(e) && !clear(me, e, undefined, s)) continue
      const list = cache[e.kind]
      const i = seen[e.kind]++
      const r = (list[i] ??= rig(e.kind))
      r.root.visible = true
      r.animate(e, now, dt, !!cinema)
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
