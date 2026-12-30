import * as T from 'three'
import type { Elf } from './game/player.ts'
import type { World } from './game/world.ts'
import { dodging } from './game/duel.ts'
import { snowCover, snowDepth, support } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import { random } from './random.ts'
import { clamp, type Vec } from './game/geometry.ts'

// One swept capsule per body, in the same MAX pass as bootprints. Alpha
// stores the depth of the furrow and green the ridge of displaced powder.
// Make the wall irregular in world space, so stopping or turning doesn't
// make the cut sparkle. Runners and paws use a shallower profile.
function plough(pass: T.Scene) {
  const brush = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      vertexShader: `
        varying vec4 shape;
        varying vec4 mark;
        void main(){
          vec2 p=(instanceMatrix*vec4(position,1.)).xy;
          float w=length(instanceMatrix[0].xy), d=length(instanceMatrix[1].xy);
          shape=vec4(position.xy*vec2(w,d),.5*(d-w),2./w);
          mark=vec4(p,instanceMatrix[2][2],instanceMatrix[3][2]);
          gl_Position=vec4((p-vec2(0.,-36.))/72.,0.,1.);
        }`,
      fragmentShader: `
        varying vec4 shape;
        varying vec4 mark;
        void main(){
          float r=length(vec2(shape.x,max(0.,abs(shape.y)-shape.z)))*shape.w;
          if(r>1.)discard;
          float lumps=sin(7.9*mark.x+3.1*mark.y)*sin(9.2*mark.y-5.3*mark.x);
          float crumb=sin(17.2*mark.x-10.5*mark.y)*sin(16.7*mark.y+8.4*mark.x);
          r+=.043*lumps+.018*crumb;
          float cut=1.-smoothstep(.213,.796,r);
          float rolled=1.-smoothstep(.0,.197,abs(r-.742));
          gl_FragColor=vec4(0.,mark.w*rolled*(.71+.19*lumps+.099*crumb),0.,cut*mark.z);
        }`,
    }),
    96,
  )
  brush.frustumCulled = false
  brush.count = 0
  brush.instanceMatrix.setUsage(T.DynamicDrawUsage)
  pass.add(brush)
  return brush
}

type Sweep = Vec & { at: number; carry: number }
const chunkCount = 196

// Chunks split to either side of a moving body. Some roll back from the
// lip a moment later. They fall to the compacted floor under gravity,
// rather than hanging at a fixed height as the elf crosses a slope.
function slough(scene: T.Scene) {
  const clods = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial({ color: 0xbacff1, emissive: 0x202a4d }),
    chunkCount,
  )
  clods.instanceMatrix.setUsage(T.DynamicDrawUsage)
  clods.frustumCulled = false
  clods.count = 0
  scene.add(clods)
  const pose = new T.Object3D()
  const rng = random(2305)
  let slot = 0
  const chunks = Array.from({ length: chunkCount }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    base: 0,
    size: 0,
    age: 0,
    spin: 0,
  }))
  return {
    kick(
      p: Vec,
      dx: number,
      dz: number,
      speed: number,
      width: number,
      depth: number,
      cut: number,
      count: number,
    ) {
      const ground = elevation(p.x, p.z)
      for (let i = 0; i < count; i++) {
        const q = chunks[slot++ % chunks.length]
        const side = rng() < 0.5 ? -1 : 1
        const spill = rng() < 0.44
        const out = side * width * (spill ? 0.318 : 0.158 + rng() * 0.14)
        const ahead = spill ? -0.17 - rng() * 0.28 : 0.26 + rng() * 0.13
        const across = side * (spill ? -0.21 - rng() * 0.54 : 0.32 + rng() * 1.34)
        const along = (spill ? -0.32 : 0.17 * speed) + (rng() - 0.5) * 1.05
        q.x = p.x + ahead * dx - out * dz
        q.z = p.z + ahead * dz + out * dx
        q.y = ground + depth + (spill ? rng() * 0.12 : -rng() * 0.137)
        q.base = ground + depth * (spill ? 1 - cut : 0.95)
        q.vx = along * dx - across * dz
        q.vz = along * dz + across * dx
        q.vy = spill ? 0.18 + rng() * 0.51 : 0.79 + 1.89 * rng()
        q.spin = rng() * 16 - 8
        q.size = (0.008 + rng() ** 3 * 0.042) * (0.63 + 0.52 * depth)
        q.age = spill ? -0.12 * rng() : 0
      }
    },
    reset() {
      clods.count = 0
      for (const q of chunks) q.size = 0
    },
    draw(dt: number) {
      clods.count = 0
      for (const q of chunks) {
        if (!q.size) continue
        q.age += dt
        if (q.age < 0) continue
        q.vy -= 11.2 * dt
        q.x += q.vx * dt
        q.y += q.vy * dt
        q.z += q.vz * dt
        if (q.y < q.base - 0.08 || q.age > 0.72) {
          q.size = 0
          continue
        }
        const scale =
          q.size * Math.min(1, q.age * 25, (q.y - q.base + 0.08) * 7.4, (0.72 - q.age) * 6)
        pose.position.set(q.x, q.y, q.z)
        pose.rotation.set(q.spin * q.age, q.spin, q.age * 9)
        pose.scale.set(scale, scale * 0.77, scale * 1.31)
        pose.updateMatrix()
        clods.setMatrixAt(clods.count++, pose.matrix)
      }
      if (clods.count) clods.instanceMatrix.needsUpdate = true
    },
  }
}

export function snowWake(scene: T.Scene, pass: T.Scene) {
  const brush = plough(pass)
  const bits = slough(scene)
  const temp = new T.Object3D()
  const last = new Map<string, Sweep>()
  let cover = 0
  function sweep(id: string, p: Vec, width: number, floor: number, now: number, jump = 0) {
    // Never interpolate across teleports, respawns or a newly mounted seat.
    const before = last.get(id)
    const close =
      before &&
      now - before.at < 270 &&
      Math.abs(p.x - before.x) < 2.7 &&
      Math.abs(p.z - before.z) < 2.7
    const dx = close ? p.x - before.x : 0
    const dz = close ? p.z - before.z : 0
    const d = Math.hypot(dx, dz)
    const depth = snowDepth(p.x, p.z, cover)
    const cut = 1 - floor - jump / (depth || 1)
    if (depth < 0.01 || cut <= 0 || brush.count === brush.instanceMatrix.count) {
      if (before) last.delete(id)
      return
    }
    const current = before ?? { x: p.x, z: p.z, at: now, carry: 0 }
    const speed = clamp((d * 1000) / Math.max(1, now - current.at), 0, 12)
    if (d > 0.001 && depth > 0.12) {
      current.carry += d * (9 + 44 * cut) * Math.min(1, depth * 1.45)
      const count = Math.floor(current.carry)
      if (count) {
        bits.kick(p, dx / d, dz / d, speed, width, depth, cut, Math.min(16, count))
        current.carry -= count
      }
    }
    current.x = p.x
    current.z = p.z
    current.at = now
    if (!before) last.set(id, current)
    // Unused matrix lanes carry the pressure and the height of the bank.
    const bank = Math.min(1, depth * 2.7) * Math.sqrt(cut)
    temp.position.set(p.x - 0.5 * dx, p.z - 0.5 * dz, bank)
    temp.scale.set(width, d + width, cover * cut)
    temp.rotation.z = Math.atan2(dx, -dz)
    temp.updateMatrix()
    brush.setMatrixAt(brush.count++, temp.matrix)
  }
  function reset() {
    brush.count = 0
    last.clear()
    bits.reset()
    cover = 0
  }
  return {
    brush,
    reset,
    update(s: World, people: Elf[], now: number, dt: number) {
      const next = snowCover(s, now)
      if (!next) {
        if (cover) reset()
        return
      }
      cover = next
      const shoes = s.owned.includes('shoes')
      for (const p of people) {
        if (!p.connected || p.horse || p.on || (p.sled && !p.pushing)) continue
        const roll = dodging(p, now)
        const wide = roll || !p.hp
        const floor = p.pushing ? support.runners : shoes ? support.shoes : support.boots
        const width = 1.29 + 0.77 * snowDepth(p.x, p.z, cover)
        sweep(
          'elf' + p.i,
          p,
          wide ? width + 0.33 : shoes || p.pushing ? 1.27 : width,
          floor,
          now,
          p.y,
        )
      }
      for (const e of s.enemies) {
        if (!e.hp) continue
        const big = e.kind === 'bear' || e.kind === 'santa'
        sweep('beast' + e.id, e, big ? 2.69 : 1.63, big ? support.horse : support.paws, now)
      }
      if (s.horse) sweep('horse', s.horse.motion, 2.18, support.horse, now)
      for (const v of s.sleds) {
        for (const side of [-0.564, 0.564]) {
          const x = v.x + side * Math.cos(v.yaw),
            z = v.z + side * Math.sin(v.yaw)
          sweep('sled' + v.id + (side < 0 ? 'L' : 'R'), { x, z }, 0.62, support.runners, now)
        }
      }
      bits.draw(dt)
      if (brush.count) brush.instanceMatrix.needsUpdate = true
    },
  }
}
