import * as T from 'three'
import {
  bedding,
  boreHeight,
  borePitch,
  liftAmount,
  ropeAlong,
  ropeSide,
  type Shot,
} from './game/cannon-body.ts'
import { ballAt } from './game/cannon-fire.ts'
import { cannonTarget } from './game/cannon.ts'
import { clamp, dist } from './game/geometry.ts'
import { snowCover } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import type { Elf } from './game/player.ts'
import { live, type World } from './game/world.ts'
import { glow, random, type Models } from './models.ts'
import { plumeLayer } from './plume.ts'
import { forInstances } from './scene-draw.ts'

export type Handhold = {
  loop: T.Object3D
  side: number
  effort: number
  saw?: { pull: number; stance: number }
}

// One emitter per room. Stay at the ignition point even if someone picks
// the cannon back up while the powder smoke is still rolling out.
function discharge(scene: T.Scene, models: Models, flash: T.PointLight) {
  const smoke = new T.Group()
  scene.add(smoke)
  const clock = { value: 0 }
  const rng = random(7301)
  const puffs = Array.from({ length: 23 }, (_, i) => {
    const a = i * 2.39996
    const core = i < 5
    return {
      core,
      delay: core ? i * 0.008 : rng() * 0.13,
      seed: rng() * 8,
      life: core ? 0.51 : 1.15 + rng() * 1.52,
      x: Math.cos(a) * (core ? 0.32 : 1.25),
      y: Math.sin(a) * (core ? 0.33 : 1.04),
      d: core ? 1.32 + i * 0.69 : 0.41 + rng() * 4.13,
      size: core ? 1.61 : 0.75 + rng() * 0.57,
    }
  })
  const cloud = plumeLayer(smoke, clock, puffs.length)
  const light = glow(smoke, 0, 0, 0, 7, 0xffb04b)
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(0.035),
    new T.MeshBasicMaterial({
      color: 0xffd37a,
      blending: T.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
    42,
  )
  sparks.frustumCulled = false
  sparks.renderOrder = 7
  smoke.add(sparks)
  const embers = Array.from({ length: sparks.count }, () => {
    const a = rng() * Math.PI * 2
    const r = 1 + rng() * 5
    return {
      x: r * Math.cos(a),
      y: r * Math.sin(a) + 1,
      d: 5 + rng() * 16,
      life: 0.23 + rng() * 0.45,
    }
  })
  const particle = new T.Object3D()
  const ball = models.make('IronShot', scene)
  const trail = glow(scene, 0, 0, 0, 1.28, 0xff8f29)
  return (shot: Shot | null | undefined, now: number, eye: T.Vector3) => {
    smoke.visible = ball.visible = trail.visible = false
    if (!shot || now < shot.at) return
    const t = (clock.value = (now - shot.at) * 0.001)
    if (t < 3.2 && (!shot.impact || shot.impact.at > now)) {
      const q = ballAt(shot, t * 1000),
        prev = ballAt(shot, t * 1000 - 7)
      ball.visible = trail.visible = true
      ball.position.set(q.x, q.y, q.z)
      ball.rotation.x = -t * 24
      trail.position.set(prev.x, prev.y, prev.z)
      models.shadows.cast(q.x, q.z, 0.43, 0.43, 0.56)
    }
    if (t >= 2.86) return
    const { from, yaw, pitch } = shot
    // Share the transient light with Santa. A live attack always takes
    // priority. Anchor the flash at the shot, even if the bed moves.
    if (t < 0.36 && !flash.intensity) {
      flash.position.set(
        from.x + 0.72 * Math.sin(yaw),
        from.y + 0.72 * Math.sin(pitch),
        from.z - 0.72 * Math.cos(yaw),
      )
      flash.color.setHex(0xffab54)
      flash.intensity = 41 * Math.exp(-t * 14) * (1 - T.MathUtils.smoothstep(t, 0.18, 0.36))
    }
    const h = elevation(from.x, from.z)
    smoke.visible = true
    smoke.position.set(from.x, h, from.z)
    smoke.rotation.y = -yaw
    const y = from.y - h
    // The elf behind the breech looks through this cloud at the impact.
    // Open the middle after the flash. Keep the side silhouette dense.
    const dx = from.x - eye.x,
      dz = from.z - eye.z
    const aligned = (dx * Math.sin(yaw) - dz * Math.cos(yaw)) / Math.max(0.1, Math.hypot(dx, dz))
    const sightline =
      T.MathUtils.smoothstep(aligned, 0.73, 0.975) * T.MathUtils.smoothstep(t, 0.1, 0.26)
    light.position.set(0, y, -1.12)
    light.material.opacity = 1.6 * Math.exp(-t * 11)
    let n = 0
    for (const p of puffs) {
      const age = t - p.delay
      if (age < 0 || age >= p.life) continue
      const f = 1 - Math.exp(-age * (p.core ? 16 : 8))
      const u = age / p.life
      cloud.origins.setXYZW(
        n,
        p.x * f + age * 0.61,
        y + p.y * f + p.d * f * Math.sin(pitch) + age * 1.18,
        -p.d * f,
        p.size * (0.32 + 0.81 * f + u * 0.38),
      )
      const opacity = (1 - u ** 1.45) * 0.92 * (1 - 0.947 * sightline)
      cloud.colors.setXYZW(n++, p.seed, (p.core ? 1.67 : 1.05) - age * 3.4, opacity, 0)
    }
    cloud.show(n)
    n = 0
    for (const e of embers) {
      if (t >= e.life) continue
      const d = (1 - Math.exp(-t * 3)) / 3
      particle.position.set(e.x * d, y + (e.y + e.d * pitch) * d - 6 * t * t, -e.d * d)
      particle.rotation.set(Math.atan2(e.y - 12 * t, e.d), -Math.atan2(e.x, e.d), 0)
      particle.scale.set(0.76, 0.76, 5.8).multiplyScalar(1 - t / e.life)
      particle.updateMatrix()
      sparks.setMatrixAt(n++, particle.matrix)
    }
    sparks.count = n
    sparks.instanceMatrix.needsUpdate = true
  }
}

export function cannonView(scene: T.Scene, models: Models, flash: T.PointLight) {
  const base = new T.Group()
  scene.add(base)
  models.make('CannonBed', base)
  const tube = models.make('Carronade', base, 0, boreHeight)
  const fire = discharge(scene, models, flash)
  const dustClock = { value: 0 }
  const dust = plumeLayer(base, dustClock, 14)
  const loops = Array.from({ length: 6 }, (_, slot) => {
    const side = ropeSide(slot)
    const loop = models.make('HempGrip', base, side * 1.1, 0.624, -ropeAlong(slot))
    loop.matrixAutoUpdate = false
    const hint = glow(loop, 0, -0.286, 0, 0.95, 0xffbe32)
    return { loop, side, hint, effort: 0 }
  })
  const fuse = glow(tube, 0, 0.78, 1.319, 1.03, 0xffbe32)
  const slack = new T.InstancedMesh(
    models.geometry('HempGrip'),
    forInstances(models.finished),
    loops.length,
  )
  slack.name = 'SlackRopes'
  slack.castShadow = slack.receiveShadow = true
  slack.instanceMatrix.setUsage(T.DynamicDrawUsage)
  base.add(slack)
  models.view.filterCasters(base)
  return {
    update(s: World, me: Elf, now: number, dt: number, eye: T.Vector3) {
      const c = s.cannon
      fire(c?.shot, now, eye)
      base.visible = !!c
      if (!c) return
      const m = c.motion
      const bed = bedding(m, snowCover(s, now))
      const lift = liftAmount(c, now)
      const grips = Object.entries(c.grips)
      const first = grips[0]?.[1]
      const heave =
        first && c.liftedAt === null
          ? ropeSide(first.slot) * 0.069 * clamp((now - first.at) / 220, 0, 1)
          : 0
      const speed = Math.hypot(m.vx, m.vz)
      const pace = clamp(speed / 2, 0, 1)
      const wobble =
        pace * 0.019 * Math.sin(now * 0.012) + m.tension * 0.031 * Math.sin(now * 0.031)
      const elapsed = c.shot ? (now - c.shot.at) / 1000 : Infinity
      const kick =
        elapsed >= 0 && elapsed < 0.55 ? Math.sin(elapsed * 7.4) * Math.exp(-elapsed * 6) : 0
      // The ends of the runners squeeze out little fans of snow just
      // as the weight lands. The short failed lift is much lighter.
      const t = (dustClock.value = c.landing ? (now - c.landing.at - 154) * 0.001 : -1)
      const thud = c.landing?.cause === 'light' ? 0.46 : 1
      let bounce = 0
      dust.mesh.visible = false
      if (t >= 0 && t < 0.68) {
        bounce = 0.031 * thud * Math.abs(Math.sin(t * 29)) * Math.exp(-t * 15)
        const f = (1 - Math.exp(-t * 11)) * thud
        for (let i = 0; i < 14; i++) {
          const side = i % 2 ? -1 : 1
          const z = Math.floor(i / 2) * 0.53 - 1.59
          dust.origins.setXYZW(
            i,
            side * (0.97 + f * 0.61),
            0.16 + f * (0.19 + 0.08 * Math.cos(i * 3)),
            z * (1 + 0.19 * f),
            0.31 + f * (0.44 + 0.09 * Math.sin(i)),
          )
          dust.colors.setXYZW(i, i * 0.478, -0.5, 0.68 * thud * (1 - t / 0.68) ** 1.4, 1)
        }
        dust.show(14)
      }
      base.position.set(m.x, bed.y + lift + bounce + Math.abs(wobble), m.z)
      base.rotation.set(bed.pitch + 0.053 * kick, -m.yaw, bed.roll + heave + wobble, 'YXZ')
      tube.position.z = 0.37 * kick
      tube.rotation.x = borePitch + 0.076 * kick
      models.shadows.cast(m.x, m.z, 1.53, 2.36, 0.91 - lift * 0.78, m.yaw)
      const target =
        live(s) && !me.hand && !c.grips[me.id] && dist(me, m) < 4 ? cannonTarget(s, me) : undefined
      const glowStrength = 0.45 + 0.18 * Math.sin(now * 0.006)
      fuse.visible = !!target?.fire && c.readyAt <= now
      fuse.material.opacity = glowStrength
      const sn = Math.sin(m.yaw),
        cs = Math.cos(m.yaw)
      slack.count = 0
      for (const [slot, rope] of loops.entries()) {
        const grip = grips.find(([, g]) => g.slot === slot)
        const pull = grip && m.pulls[grip[0]]
        const along = pull ? pull.x * sn - pull.z * cs : 0
        const outward = pull ? rope.side * (pull.x * cs + pull.z * sn) : 0
        const near = slot === target?.slot
        const angle = grip
          ? 1.468 + 0.152 * m.tension
          : near
            ? 0.41 + 0.1 * Math.sin(now * 0.005)
            : 0.125 + pace * 0.19 * (1 + Math.sin(now * 0.008 + slot))
        rope.loop.rotation.z +=
          (angle * rope.side - rope.loop.rotation.z) * (1 - Math.exp(-dt * (grip ? 22 : 11)))
        // Both ends of the U are pinned at y=0. Shear its free end
        // along the bed, keeping the mittens on the moving hemp.
        rope.loop.scale.y = clamp(1 + outward * 1.6, 0.77, 1.5)
        rope.loop.updateMatrix()
        rope.loop.matrix.elements[6] = clamp(along * 1.7, -0.51, 0.51)
        // Three's instanced normal transform assumes orthogonal axes.
        // Use the full normal matrix under load. Keep the attachment
        // and its interaction glow in the hierarchy in both cases.
        if (grip) rope.loop.layers.enable(0)
        else {
          rope.loop.layers.disable(0)
          slack.setMatrixAt(slack.count++, rope.loop.matrix)
        }
        rope.hint.visible = near
        if (near) rope.hint.material.opacity = glowStrength
        rope.effort = grip
          ? c.liftedAt === null
            ? 1
            : Math.max(m.tension, clamp(Math.hypot(along, outward) * 1.67, 0, 1))
          : 0
      }
      slack.visible = slack.count > 0
      if (slack.visible) {
        slack.instanceMatrix.needsUpdate = true
        slack.computeBoundingSphere()
      }
    },
    grip(s: World, p: Elf): Handhold | undefined {
      const g = s.cannon?.grips[p.id]
      return g && loops[g.slot]
    },
  }
}
