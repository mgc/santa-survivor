import * as T from 'three'
import { cutHeight, timberPose } from './game/timber.ts'
import { indoors } from './game/interior.ts'
import {
  benchCrow,
  crowHome,
  crowPosition,
  crowPose,
  crowRoosts,
  restingHeight,
  roostTrees,
  roostCut,
} from './game/crow-flight.ts'
import { diff, dist, type Vec } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import { snowCover } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import type { Crow, FallenCrow, World } from './game/world.ts'
import { Models } from './models.ts'
import { snowHeight } from './snow.ts'

const smooth = T.MathUtils.smoothstep
const mix = T.MathUtils.lerp
const frequency = (2 * Math.PI) / 300

// A cool blue-green sheen across the vanes becomes violet at grazing
// angles. Preserve the ink grain and the warm edging of the valley's sun.
function plumage(m: Models) {
  const mat = m.painted.clone()
  mat.customProgramCacheKey = () => 'crow-plumage'
  mat.onBeforeCompile = (s, r) => {
    m.painted.onBeforeCompile(s, r)
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float rim=1.-clamp(abs(dot(normal,dir)),0.,1.);
      float gleam=pow(max(0.,dot(normal,normalize(axis+dir))),24.);
      vec3 tint=mix(vec3(.025,.166,.219),vec3(.161,.039,.214),smoothstep(.12,.71,rim));
      outgoingLight*=.62+.38*rim*rim;
      outgoingLight+=tint*(.016+.103*rim*rim+.79*gleam)*(.74+.26*daylight);
      #include <opaque_fragment>
    `,
    )
  }
  return mat
}

// The first forceful downstroke accompanies takeoff and another arrests
// the dive. Ease back into each bird's own cadence on the shared orbit.
function wingbeat(c: Crow, now: number) {
  const orbit = (now - c.epoch) * frequency + c.id * 2.4
  let beat = c.epoch,
    weight = 0
  if (c.mode === 'rise') {
    beat = c.start + 100
    weight = 1 - smooth(now - c.start, 220, 855)
  } else if (c.mode === 'dive' && c.hitAt !== undefined) {
    beat = c.hitAt + 80
    weight = smooth(now - c.hitAt, -810, -407) * (1 - smooth(now - c.hitAt, 225, 821))
  }
  return orbit + diff(0, (beat - c.epoch) * frequency + c.id * 2.4) * weight
}

// A downstroke lifts a few flecks of powder *after* the low pass. No
// event queue or particle spawning. A late snapshot sees the same instant
// of one short-lived wisp, even when the previous hit is still in flight.
function downdraft(scene: T.Scene) {
  const count = 19
  const geo = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', points)
  const mist = new T.Points(
    geo,
    new T.PointsMaterial({ color: 0xfffaff, size: 0.057, transparent: true, depthWrite: false }),
  )
  mist.visible = false
  mist.frustumCulled = false
  scene.add(mist)
  return (s: World, c?: Crow, at = 0) => {
    mist.visible = false
    if (c?.mode !== 'dive' || c.hitAt === undefined) return
    const f = (at - c.hitAt - 42) / 423
    if (f <= 0 || f >= 1) return
    const q = crowPose(c, c.hitAt, s)
    mist.visible = true
    mist.position.set(q.x, snowHeight(q.x, q.z, snowCover(s, at)) + 0.06, q.z)
    mist.rotation.y = -q.yaw
    for (let i = 0; i < count; i++) {
      const t = Math.max(0, f - 0.126 * (i % 3))
      const side = i % 2 ? 1 : -1
      points.setXYZ(
        i,
        side * (0.14 + 0.14 * Math.sin(i * 4.7) + t * (0.52 + 0.327 * Math.cos(i * 3.21))),
        (0.811 + 0.721 * Math.sin(i * 3.78)) * t * (1 - t),
        0.27 * Math.cos(5.7 * i) - 0.94 * t,
      )
    }
    points.needsUpdate = true
    mist.material.opacity = 0.873 * smooth(f, 0, 0.13) * (1 - smooth(f, 0.31, 1))
  }
}

function bird(scene: T.Scene, m: Models, paint: T.Material) {
  const root = new T.Group()
  root.name = 'Crow'
  scene.add(root)
  const body = m.make('CrowBody', root, 0, 0, 0, 1, paint)
  const tail = m.make('CrowTail', body, 0, -0.063, 0.214, 1, paint)
  const legs = m.make('CrowClaws', root, 0, -0.141)
  const head = m.make('CrowHead', body, 0, 0.218, -0.195, 1, paint)
  m.make('CrowEyes', head, 0, 0, 0, 1, m.lit)
  const jaw = m.make('CrowJaw', head, 0, -0.063, -0.13)
  const wings = [-1, 1].map((side) => {
    const shoulder = new T.Group()
    shoulder.position.set(side * 0.144, 0.077, -0.107)
    shoulder.scale.x = side
    body.add(shoulder)
    const arm = m.make('CrowWing', shoulder, 0, 0, 0, 1, paint)
    const fan = m.make('CrowFan', arm, 0.302, 0.019, 0.018, 1, paint)
    return { side, shoulder, arm, fan }
  })
  root.visible = false
  const inverse = new T.Quaternion()
  return {
    root,
    inverse,
    pose(s: World, c: Crow, now: number, fall?: FallenCrow) {
      const age = fall ? Math.max(0, now - fall.at) : 0
      // Begin at the exact wing and head pose on the frame of impact.
      if (fall) now = fall.at
      const p = crowPose(c, now, s)
      root.visible = true
      root.position.set(p.x, elevation(p.x, p.z) + p.y, p.z)
      root.rotation.set(p.pitch, -p.yaw, -p.bank, 'YXZ')
      if (fall) inverse.copy(root.quaternion).invert()

      const t = now * 0.001 + c.id * 2.363
      const elapsed = now - c.start
      const flying =
        c.mode === 'rise'
          ? smooth(elapsed, 0, 148)
          : c.mode === 'return' && !benchCrow(c)
            ? smooth(c.end - now, 0, 307)
            : p.airborne
              ? 1
              : 0
      const relax = 1 - smooth(age, 40, 340)
      const air = flying * relax
      const fold = 1 - air
      const beat = wingbeat(c, now)
      const close = 1 - smooth(dist(p, crowHome(c)), 0.14, 0.88)
      const strike = c.mode === 'dive' && c.hitAt !== undefined ? now - c.hitAt : -2000
      const swoop = smooth(strike, -1160, -820) * (1 - smooth(strike, 64, 411))
      const glide = smooth(strike, -826, -501) * (1 - smooth(strike, -194, 16)) * relax
      // Draw in the wing tips when the bird stops tracking the runner.
      const tuck = c.lockedAt
        ? smooth(now - c.lockedAt, 0, 100) * (1 - smooth(strike, -118, 24)) * relax
        : 0
      const call = c.mode === 'rise' ? smooth(elapsed, 0, 81) * (1 - smooth(elapsed, 272, 526)) : 0
      const beak = Math.max(call, swoop) * relax
      const breathing = 0.012 * Math.sin(4 * t)
      const power = (0.83 + 0.114 * Math.sin(4 * t)) * (1 - 0.83 * glide)
      body.position.y = breathing * fold + air * 0.032 * Math.cos(beat) * power
      body.rotation.x = fold * 0.036 * Math.sin(2.74 * t) - 0.302 * air - 0.109 * glide
      tail.rotation.x = 0.417 - 0.194 * air + 0.094 * air * Math.sin(beat - 0.281)
      tail.scale.x = 0.672 + 0.415 * air + 0.181 * beak
      const kick = smooth(strike, -261, -34) * (1 - smooth(strike, 24, 199))
      legs.rotation.x = -1.581 * air + 1.287 * kick
      // Fixed ankles, a rocking breast and short, independent turns of
      // the head. In a dive the bird locks its gaze forward and calls.
      const glance = 0.544 * Math.tanh(4.73 * Math.sin(1.23 * t))
      const nod = Math.max(0, Math.sin(3.45 * t)) ** 13
      head.rotation.set(
        -0.242 * nod * fold + 0.212 * air - 0.37 * p.pitch + 0.142 * beak,
        glance * fold - 0.47 * p.bank * air,
        -0.132 * fold * Math.cos(3 * t) + p.bank * 0.51,
        'YXZ',
      )
      jaw.rotation.x = -beak * (0.763 + 0.113 * Math.sin(28 * t))
      for (const { side, shoulder, arm, fan } of wings) {
        const lift = 0.47 * close + 0.138 * glide - 0.076 * side * p.bank
        shoulder.rotation.z = side * air * (lift - Math.sin(beat) * power * (1 - 0.56 * close))
        arm.rotation.set(
          1.39 * fold + 0.147 * air * Math.cos(beat),
          -1.268 * fold - 0.117 * air - 0.354 * glide - 0.58 * tuck,
          0,
          'YXZ',
        )
        // Fold the wrist over the secondaries when perched, then splay
        // the separated primary feathers with a slight lag at each reversal.
        fan.rotation.set(
          0.114 * air * Math.cos(beat),
          -0.655 * fold - 0.177 * glide,
          0.17 * fold - 0.268 * air * Math.cos(beat) * power,
          'YXZ',
        )
        fan.scale.set(0.555 + 0.445 * air, 1, 0.391 + 0.609 * air + 0.148 * swoop)
      }
      if (fall) {
        const { x, z, duration } = fall
        const u = duration ? Math.min(1, age / duration) : 1
        const arc = 0.5 * tune.gravity * (duration / 1000) ** 2 * u * (1 - u)
        const ground = snowHeight(x, z, snowCover(s, fall.at + age)) + restingHeight
        const roll = smooth(u, 0, 1)
        const bounce = Math.sin(Math.PI * Math.min(1, Math.max(0, age - duration) / 145))
        root.position.set(
          mix(p.x, x, u),
          mix(root.position.y, ground, u) + arc + 0.04 * bounce,
          mix(p.z, z, u),
        )
        const side = c.id % 2 ? -1 : 1
        const tilt = (1.52 + 0.08 * bounce) * side
        root.rotation.x = mix(p.pitch, 0, roll)
        root.rotation.z = mix(-p.bank, tilt, roll)
        head.rotation.z += 0.61 * side * roll
        m.shadows.cast(root.position.x, root.position.z, 0.56, 0.85, 0.72 * roll, p.yaw)
      } else if (p.airborne) {
        const shade = 1 - smooth(p.y, 0.85, 4.82)
        m.shadows.cast(p.x, p.z, 0.66 + 0.268 * air, 0.579, 0.603 * shade, p.yaw)
      }
    },
  }
}

export function crows(scene: T.Scene, m: Models) {
  const paint = plumage(m)
  const bark = m.canopy(m.painted)
  // The chase camera dips with a falling elf. Even on Low a high
  // branch can enter the top of the view as the ice breaks.
  m.warmup.add(new T.Mesh(m.geometry('CrowRoost0'), bark))
  const perches = crowRoosts.map((p, i) => {
    // Branches are part of the tree, even on days without a flock.
    const perch = m.make('CrowRoost' + i, scene, p.x, elevation(p.x, p.z) + p.y, p.z, 1, bark)
    perch.rotation.y = -p.yaw
    const rest = perch.position.clone()
    const tree = roostTrees[i]
    const offset = rest
      .clone()
      .sub(new T.Vector3(tree.x, elevation(tree.x, tree.z) + cutHeight, tree.z))
    return (s: World, now: number) => {
      const fall = s.timber[tree.id]?.fall
      const cut = roostCut(s, i, now)
      perch.visible = !cut || (!!fall && !fall.settled && now < fall.impact)
      if (!perch.visible) return
      perch.rotation.set(0, -p.yaw, 0)
      if (!cut || !fall) {
        perch.position.copy(rest)
        return
      }
      const pose = timberPose(tree, fall, now)
      axis.set(-Math.cos(fall.yaw), 0, -Math.sin(fall.yaw))
      rotation.setFromAxisAngle(axis, pose.tilt)
      perch.quaternion.premultiply(rotation)
      perch.position.copy(offset).applyQuaternion(rotation).add(pose)
    }
  })
  const axis = new T.Vector3(),
    rotation = new T.Quaternion()
  const flock = crowRoosts.map(() => bird(scene, m, paint))
  // The Workbench flock only needs models if it comes into view.
  function model(id: number) {
    while (id >= flock.length) flock.push(bird(scene, m, paint))
    return flock[id]
  }
  const mist = downdraft(scene)
  return (s: World, now: number, me: Vec, cinema = false, parent: T.Object3D = scene) => {
    if (!indoors(me)) for (const update of perches) update(s, now)
    for (const b of flock) b.root.visible = false
    mist(s)
    if (cinema) return flock
    for (const body of s.corpses)
      if (body.kind === 'crow' && dist(me, body) < 62) {
        const b = model(body.id)
        if (b.root.parent !== parent) parent.add(b.root)
        b.pose(s, body.flight, now, body)
      }
    for (const c of s.crows) {
      if (dist(me, crowPosition(c, now)) > 62) continue
      const b = model(c.id)
      if (b.root.parent !== parent) parent.add(b.root)
      b.pose(s, c, now)
      if (c.mode === 'dive') mist(s, c, now)
    }
    return flock
  }
}
