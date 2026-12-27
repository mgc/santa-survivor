import * as T from 'three'
import { dist, type Vec } from './game/geometry.ts'
import { elevation } from './game/terrain.ts'
import { alongBole, boleLength, timberById, timberPose, footprint } from './game/timber.ts'
import { live, type World } from './game/world.ts'
import { random } from './models.ts'
import { plumeLayer } from './plume.ts'
import type { audio } from './audio.ts'

// Two pooled draws cover axe chips, needles, snow clods and a ground-hugging
// powder cloud. All lifetimes track room time, even across a dropped frame.
export function timberEffects(scene: T.Scene, sounds: ReturnType<typeof audio>) {
  const group = new T.Group()
  scene.add(group)
  const clock = { value: 0 },
    fog = plumeLayer(group, clock, 240)
  const shards = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshLambertMaterial(), 1000)
  shards.frustumCulled = false
  shards.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.add(shards)
  const part = new T.Object3D(),
    color = new T.Color()
  const rand = random(34296)
  const seeds = Array.from({ length: 172 }, () => ({
    s: rand(),
    r: rand(),
    k: rand(),
    a: rand() * Math.PI * 2,
    b: rand(),
    c: rand(),
    w: rand(),
  }))
  function chip(
    x: number,
    y: number,
    z: number,
    t: number,
    k: number,
    size: number,
    tint: number,
    flat: boolean,
  ) {
    if (shards.count >= shards.instanceMatrix.count) return
    part.position.set(x, y, z)
    part.rotation.set(t * 11 + k, k + t * 7, 3 * k + t * 15)
    part.scale.set(size, size * (flat ? 0.22 : 0.72), size * (flat ? 0.32 : 0.83))
    part.updateMatrix()
    shards.setMatrixAt(shards.count, part.matrix)
    shards.setColorAt(shards.count++, color.setHex(tint))
  }
  const started = new Set<number>(),
    struck = new Set<number>(),
    rushed = new Set<number>()
  let round = -1
  return (s: World, p: Vec, now: number, pan: (v: Vec) => number) => {
    if (round !== s.round) {
      round = s.round
      started.clear()
      struck.clear()
      rushed.clear()
    }
    let n = 0
    shards.count = 0
    clock.value = (now % 1000000) * 0.001
    for (const hit of s.flashes) {
      if (!hit.timberId || dist(p, hit) > 28) continue
      const t = (now - hit.at) * 0.001
      if (t < 0 || t > 0.7) continue
      const y = elevation(hit.x, hit.z) + (hit.height ?? 0.68)
      for (let i = 0; i < 24; i++) {
        const v = seeds[i]
        const a = v.a + (hit.id % 11)
        const h = y + t * (0.78 + v.k * 3.2 - 8 * t),
          r = t * (0.52 + v.r * 2.37)
        const x = hit.x + r * Math.cos(a),
          z = hit.z + r * Math.sin(a)
        if (h < elevation(x, z)) continue
        chip(
          x,
          h,
          z,
          t,
          a,
          (0.047 + v.b * 0.113) * (1 - t),
          i % 5 === 0 ? 0x79411e : i % 6 === 0 ? 0xe8efff : 0xffc36a,
          i % 6 !== 0,
        )
      }
    }
    if (live(s))
      for (const id in s.timber) {
        const f = s.timber[id].fall
        if (!f || now < f.at || now > f.impact + 1800) continue
        const site = timberById.get(id)!
        const elapsed = now - f.at,
          since = now - f.impact
        const at = footprint(f, p)
        const contact = alongBole(f.rest, f.yaw, f.contact)
        const d = dist(p, at)
        if (d > 63) continue
        const level = (1 - T.MathUtils.smoothstep(d, 26, 63)) / (1 + 0.063 * d)
        const side = pan(contact)
        if (!started.has(f.id)) {
          started.add(f.id)
          if (since < -200) {
            const speed = 2090 / (f.impact - f.at)
            sounds.play('timber-strain', 0.54 * level, speed, pan(site), 0, elapsed * speed * 0.001)
            if (elapsed < 200) sounds.play('timber-split', 0.71 * level, 0.79, pan(site))
          }
        }
        if (since >= -1350 && !rushed.has(f.id)) {
          rushed.add(f.id)
          if (since < 0)
            sounds.play('timber-rush', 0.81 * level, 0.81, side, 0, (1350 + since) * 0.00081)
        }
        if (since >= 0 && !struck.has(f.id)) {
          struck.add(f.id)
          if (since < 220) {
            sounds.play('timber-crash', 1.14 * level, 0.915, side * 0.64)
            sounds.play('timber-snow', 0.87 * level, 0.78, pan(at), 0.024)
            sounds.play('timber-split', 0.44 * level, 0.89, side, 0.108, 0.25)
          }
        }
        if (d > 39 || elapsed < 380) continue
        const dx = Math.sin(f.yaw),
          dz = -Math.cos(f.yaw)
        // Snow shed from the swaying canopy inherits the position of its
        // branch at release. Detached clumps follow their own ballistic arc.
        if (since < 1000)
          for (let i = 0; i < 64; i++) {
            const v = seeds[i],
              start = f.at + 405 + (f.impact - f.at - 505) * v.b
            const t = (now - start) * 0.001
            if (t < 0 || t > 1.32) continue
            const a = alongBole(timberPose(site, f, start), f.yaw, 5.7 + v.k * 7.4)
            const r = 1.1 + v.r
            const x = a.x + r * Math.cos(v.a) + t * dx * 1.54,
              z = a.z + r * Math.sin(v.a) + t * dz * 1.54
            const h = a.y + v.c - 8 * t * t
            if (h > elevation(x, z))
              chip(x, h, z, t, v.a, (0.042 + 0.116 * v.s) * (1 - 0.49 * t), 0xe2ecff, false)
          }
        if (since < -130) continue
        for (let i = 0; i < seeds.length; i++) {
          const v = seeds[i],
            u = v.b * boleLength
          const t = since * 0.001 - (v.w * 0.155 - 0.032) - (u < 4 ? 0.035 : 0.081)
          if (t < 0) continue
          const a = alongBole(f.rest, f.yaw, u)
          const sign = i % 2 ? -1 : 1
          const cloud = i < 39
          const age = t / (cloud ? 1.04 + v.r * 0.46 : 0.72 + v.c * 0.59)
          if (age > 1) continue
          const travel = 1 - Math.exp(-t * 5.4)
          const spread = sign * (0.32 + travel * (0.4 + v.s * 2.91))
          const x = a.x + spread * dz + travel * dx * v.c,
            z = a.z - spread * dx + travel * dz * v.c
          const y = elevation(x, z)
          if (cloud && n < fog.origins.count) {
            fog.origins.setXYZW(
              n,
              x,
              y + 0.11 + travel * (0.52 + v.k * 1.52),
              z,
              (0.33 + travel * 1.71 + age * 0.43) * (u < 4 ? 0.69 : 1),
            )
            fog.colors.setXYZW(n++, v.a, 0.03, 0.78 * (1 - age ** 1.57) * Math.min(1, t * 15), 1)
          } else {
            const h = 0.34 + t * (1.58 + v.k * 5.65 - 8 * t)
            if (h < 0) continue
            chip(
              x,
              y + h,
              z,
              t,
              v.a,
              (0.043 + v.r * 0.116) * (1 - age * 0.71),
              i % 4 === 0 ? 0x254639 : i % 7 === 0 ? 0x9f5e31 : 0xe6eeff,
              i % 4 === 0 || i % 7 === 0,
            )
          }
        }
      }
    fog.show(n)
    shards.visible = !!shards.count
    if (shards.count) {
      shards.instanceMatrix.needsUpdate = true
      shards.instanceColor!.needsUpdate = true
    }
    group.visible = !!(n || shards.count)
  }
}
