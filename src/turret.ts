import * as T from 'three'
import { bodyRadius } from './game/damage.ts'
import { bearing, clamp, diff, dist, forward } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import { enemySupport, snowDepth } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import type { Defense, Flash, World } from './game/world.ts'
import type { Models } from './models.ts'
import { plumeLayer } from './plume.ts'
import { forInstances } from './scene-draw.ts'

// The gun in art/kit.py pivots 34.5 cm above the tripod. The lip of
// the bore is 1.029 m forward of that pivot, with a 13.6 cm bore radius.
const pivot = 0.345,
  axis = 0.69 + pivot,
  barrel = 1.029,
  radius = 0.133
const capacity = tune.maxFlashes
const chest = { wolf: 0.72, minion: 1.04, bear: 1.15, santa: 1.48 }

function launch(f: Flash, now: number, snow: number) {
  const from = f.from,
    kind = f.enemyKind ?? 'minion'
  const y = elevation(from.x, from.z) + snowDepth(from.x, from.z, snow) + axis
  const end = new T.Vector3(
    f.x,
    elevation(f.x, f.z) + snowDepth(f.x, f.z, snow * enemySupport(kind)) + chest[kind],
    f.z,
  )
  const yaw = bearing(from, f),
    dir = forward(yaw)
  // Stop at the near face. A blast at the actor origin is hidden by its torso.
  const distance = dist(from, f)
  const stop = Math.min(distance, bodyRadius(kind) + radius)
  end.x -= dir.x * stop
  end.z -= dir.z * stop
  const range = distance - stop
  // A guard touching the muzzle gets a contact burst, never a backwards shot.
  const flight = range <= barrel ? 0 : clamp((range - barrel) / 44, 0.045, 0.3)
  const lift = 0.5 * 26 * flight ** 2
  const pitch = Math.atan2(end.y - y + lift, Math.max(range, barrel))
  const muzzle = new T.Vector3(
    from.x + barrel * Math.cos(pitch) * dir.x,
    y + barrel * Math.sin(pitch),
    from.z + barrel * Math.cos(pitch) * dir.z,
  )
  return { f, now, flight, muzzle, end, lift, yaw, pitch, dir, stop }
}

export function turretEffects(scene: T.Scene, models: Models) {
  const group = new T.Group()
  group.visible = false
  scene.add(group)
  const clock = { value: 0 }
  // Six muzzle puffs plus either three trail puffs or nine at impact.
  const smoke = plumeLayer(group, clock, capacity * 15, 'world')
  const balls = new T.InstancedMesh(
    models.geometry('IronShot'),
    forInstances(models.painted),
    capacity,
  )
  const embers = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({
      color: 0xffbd52,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
    capacity * 12,
  )
  for (const mesh of [balls, embers]) {
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    group.add(mesh)
  }
  embers.renderOrder = 7
  const part = new T.Object3D()
  const shots: ReturnType<typeof launch>[] = []
  let n = 0
  function puff(
    x: number,
    y: number,
    z: number,
    size: number,
    seed: number,
    heat: number,
    fade: number,
  ) {
    smoke.origins.setXYZW(n, x, y, z, size)
    smoke.colors.setXYZW(n++, seed, heat, fade, 0)
  }

  return {
    reset() {
      shots.length = 0
      group.visible = false
    },
    // Start the effects and the two sounds on first receipt, even when a
    // guest's packet took longer than the flight. Combat still resolves once.
    fire(f: Flash, now: number) {
      if (shots.length === capacity) shots.shift()
      const shot = launch(f, now, models.powder.value)
      shots.push(shot)
      return shot.flight
    },
    impactAt(id: number, at: number) {
      // When several guns hit the same creature on one tick, react
      // to the first arrival regardless of their placement order.
      let first = Infinity
      for (const v of shots)
        if (v.f.enemyId === id && v.f.at === at) first = Math.min(first, v.now + v.flight * 1000)
      return first === Infinity ? at : first
    },
    aim(gun: T.Object3D, d: Defense, now: number) {
      const shot = shots.find(({ f }) => f.at === d.fireAt && f.from.x === d.x && f.from.z === d.z)
      const age = shot ? (now - shot.now) * 0.001 : 1
      const weight = 1 - T.MathUtils.smoothstep(age, 0.32, 0.72)
      const turn = shot ? diff(d.yaw, shot.yaw) * weight : 0
      const pitch = shot ? shot.pitch * weight : 0
      const kick = 0.23 * Math.sin(Math.PI * clamp(1 - age / 0.28, 0, 1) ** 3)
      const back = kick * Math.cos(pitch) - pivot * Math.sin(pitch)
      gun.rotation.set(pitch, turn, 0, 'YXZ')
      gun.position.set(
        Math.sin(turn) * back,
        axis - pivot * Math.cos(pitch) - kick * Math.sin(pitch),
        Math.cos(turn) * back,
      )
    },
    update(s: World, now: number) {
      if (!shots.length) return
      clock.value = (now % 100000) * 0.001
      balls.count = embers.count = n = 0
      for (let i = shots.length - 1; i >= 0; i--) {
        const v = shots[i]
        const { f, muzzle, dir, end, flight } = v
        const t = (now - v.now) * 0.001,
          age = t - flight
        // Keep the impact time through the end of a lethal fall.
        if (t < 0 || age > 0.86) {
          shots.splice(i, 1)
          continue
        }
        const seed = (f.id % 157) / 13
        if (t < 0.62) {
          const u = t / 0.62
          const heat = Math.max(0, 1 - t * 8)
          for (let j = 0; j < 6; j++) {
            const a = j * 2.4 + seed
            const depth = (0.08 + j * 0.114) * (1 + 1.7 * u)
            const spread = (0.05 + u * 0.4) * Math.sin(a)
            puff(
              muzzle.x + depth * dir.x - spread * dir.z + t * 0.3,
              muzzle.y +
                t * (0.66 + j * 0.07) +
                Math.cos(a) * (0.066 + u * 0.22) +
                depth * Math.sin(v.pitch),
              muzzle.z + depth * dir.z + spread * dir.x,
              0.21 + j * 0.037 + 0.43 * u,
              a,
              heat * 1.65 - 0.18 * u,
              (0.54 + heat * 0.44) * (1 - u),
            )
          }
        }
        // Follow a running target up to contact. Smoke stays at the strike.
        if (age < 0) {
          const target = s.enemies.find((e) => e.id === f.enemyId)
          if (target && dist(target, f) < 2) {
            end.x = target.x - dir.x * v.stop
            end.z = target.z - dir.z * v.stop
          }
          const u = t / flight
          part.position.lerpVectors(muzzle, end, u)
          part.position.y += v.lift * u * (1 - u)
          part.rotation.set(-t * 24, -v.yaw, 0)
          part.scale.setScalar(radius / 0.29) // Radius of the original IronShot is 29 cm.
          part.updateMatrix()
          balls.setMatrixAt(balls.count++, part.matrix)
          const { x, y, z } = part.position
          for (let j = 1; j <= 3; j++) {
            const d = j * 0.15
            puff(
              x - dir.x * d,
              y - d * Math.sin(v.pitch),
              z - dir.z * d,
              0.195 - j * 0.026,
              seed + j,
              1.25 - j * 0.24,
              0.83 - j * 0.12,
            )
          }
        } else if (age < 0.41) {
          const u = age / 0.41,
            spread = 1 - Math.exp(-age * 17)
          for (let j = 0; j < 9; j++) {
            const a = seed + j * 2.4,
              r = j ? spread * (0.22 + 0.04 * j) : 0
            puff(
              end.x + Math.cos(a) * r,
              end.y + age * 0.92 + r * Math.cos(j * 4),
              end.z + Math.sin(a) * r,
              (j ? 0.29 : 0.52) + spread * 0.27,
              a,
              1.7 - j * 0.061 - age * 6.5,
              (1 - u) * (j ? 0.8 : 1),
            )
          }
          for (let j = 0; j < 12; j++) {
            const a = seed + j * 2.4
            const rise = 2 + 3 * Math.cos(j * 4)
            const d = age * (4.6 - 6 * age)
            part.position.set(
              end.x + Math.sin(a) * d,
              end.y + age * (rise - 8 * age),
              end.z + Math.cos(a) * d,
            )
            part.rotation.set(-Math.atan2(rise - 16 * age, 4.6 - 12 * age), a, 0, 'YXZ')
            part.scale.set(0.028, 0.028, 0.159).multiplyScalar(1 - u)
            part.updateMatrix()
            embers.setMatrixAt(embers.count++, part.matrix)
          }
        }
      }
      smoke.show(n)
      for (const mesh of [balls, embers]) {
        mesh.visible = !!mesh.count
        if (mesh.count) mesh.instanceMatrix.needsUpdate = true
      }
      group.visible = !!(n + balls.count + embers.count)
    },
  }
}

export type TurretEffects = ReturnType<typeof turretEffects>
