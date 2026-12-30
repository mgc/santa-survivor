import * as T from 'three'
import { barrelRadius, blastRadius } from './game/damage.ts'
import { type Vec } from './game/geometry.ts'
import { tune } from './game/rules.ts'
import { snowCover, snowDepth } from './game/snowpack.ts'
import { elevation } from './game/terrain.ts'
import { live, type World } from './game/world.ts'
import { glow, random } from './models.ts'
import { plumeLayer } from './plume.ts'
import { snowHeight } from './snow.ts'

// The scale of the warning ring comes from the same rule as damage.
// Negative time means a burning fuse. At zero the ring becomes a wave.
const ground = `
uniform float clock;
uniform float radius;
uniform float fuse;
varying vec2 p;
void main(){
  float d=length(p);
  float a=atan(p.y,p.x);
  float rim=max(.014,fwidth(d)*.66);
  vec4 tint;
  if(clock<0.) {
    float f=clamp(1.+clock/fuse,0.,1.);
    float beat=.5+.5*sin(17.*f+26.*f*f);
    float edge=1.-smoothstep(.055,.075+rim,abs(d-radius+.076));
    float dashed=step(.29,fract(a*3.81972+.134))*(1.-smoothstep(.03,.053+rim,abs(d-radius+.316)));
    float inner=1.-smoothstep(0.,.087+rim,abs(d-mix(.54,radius-.32,f)));
    float band=(1.-smoothstep(radius-.156,radius,d))*(.071+.039*beat+.083*smoothstep(1.,radius,d));
    float alpha=clamp(edge*.94+.88*dashed+band+.7*inner,0.,1.);
    vec3 color=mix(vec3(1.,.187,.023),vec3(.88,.012,.006),.42+f*.58);
    color=mix(color,vec3(1.,.52,.069),.37*dashed+.44*inner+.154*beat);
    tint=vec4(color,alpha);
  } else {
    float wave=1.4*radius*(1.-exp(-5.35*clock));
    float shimmer=exp(-pow(abs(d-wave)*2.89,2.))*exp(-2.86*clock);
    float light=exp(-.064*d*d-3.71*clock);
    float soot=(1.-smoothstep(.12,2.45,d))*smoothstep(.15,1.05,clock)*(1.-smoothstep(1.2,2.6,clock));
    vec3 color=mix(vec3(1.,.16,.008),vec3(1.,.86,.42),clamp(2.*light+1.31*shimmer,0.,1.));
    tint=vec4(mix(color,vec3(.064,.038,.047),soot),clamp(light*2.56+shimmer*1.66+.57*soot,0.,1.));
  }
  gl_FragColor=tint;
  #include <colorspace_fragment>
}`

function billows(
  parent: T.Group,
  clock: { value: number },
  rng: () => number,
  scale: number,
  cannon: boolean,
) {
  const particles = Array.from({ length: cannon ? 48 : 31 }, (_, i) => {
    const smoke = i >= 31,
      snow = i >= 19 && !smoke,
      core = i < 4
    const a = i * 2.39996 + rng() * 0.68
    const radius = core ? 0.62 : snow ? 4.6 + rng() * 1.42 : 1.17 + 1.64 * rng()
    return {
      snow,
      core,
      seed: rng() * 7,
      x: Math.cos(a) * radius,
      z: Math.sin(a) * radius,
      rise: core ? 1.82 + i * 0.34 : snow ? 0.15 + rng() * 0.38 : 0.64 + 3.19 * rng(),
      delay: smoke ? 0.16 + rng() * 0.41 : core ? 0.022 * i : rng() * 0.105,
      size: smoke ? 1.92 + rng() : core ? 2.83 : snow ? 0.91 + rng() * 0.74 : 0.99 + rng() * 1.49,
      heat: smoke ? 0.13 : core ? 1.46 : 0.843 + 0.371 * rng(),
      life: smoke
        ? 2.62 + rng() * 1.13
        : core
          ? 2.61
          : snow
            ? 0.81 + rng() * 0.29
            : 1.42 + rng() * 1.16,
    }
  })
  const { origins, colors, mesh, show } = plumeLayer(parent, clock, particles.length)
  return (t: number, camera: T.Camera) => {
    mesh.visible = t >= 0
    if (t < 0) return
    const m = camera.matrixWorld.elements
    particles.sort((a, b) => (a.x - b.x) * m[8] + (a.rise - b.rise) * m[9] + (a.z - b.z) * m[10])
    let n = 0
    for (const p of particles) {
      const age = t - p.delay
      if (age < 0 || age >= p.life) continue
      const u = age / p.life
      const f = 1 - Math.exp(-age * (p.snow ? 6.8 : 9.6))
      const size = p.size * (0.181 + 0.91 * f + u * 0.22)
      const height = p.snow
        ? 0.104 + p.rise * f
        : 0.64 + p.rise * f * 0.78 + age * (p.core ? 1.671 : 1.26)
      const opacity = (p.snow ? 0.63 : 0.99) * (1 - u ** 1.7) * Math.min(1, age * 21)
      const heat = p.heat - (p.core ? 1.31 : 1.43) * age + 0.117 * Math.sin(5 * t + p.seed)
      origins.setXYZW(
        n,
        p.x * f * scale + age * age * 0.362,
        height * scale,
        p.z * f * scale,
        size * scale,
      )
      colors.setXYZW(n, p.seed, heat, opacity, Number(p.snow))
      n++
    }
    show(n)
  }
}

// Wooden staves and hot metal fragments have different weight and drag.
// These are visual only. The room resolves a single hit against cover.
function fragments(parent: T.Group, rng: () => number, metal: boolean) {
  const pieces = metal ? 36 : 14
  const bits = Array.from({ length: 118 }, (_, i) => {
    const angle = rng() * Math.PI * 2
    const speed = i < pieces ? (metal ? 11 + 13 * rng() : 3 + 6 * rng()) : 4 + 17 * rng()
    return {
      x: speed * Math.cos(angle),
      z: speed * Math.sin(angle),
      vy: 1 + rng() * 10,
      spin: rng() * 17,
      offset: rng(),
      size: rng() * 0.8 + 0.35,
      life: rng() * 0.627 + 0.492,
    }
  })
  const sparks = new T.InstancedMesh(
    new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xffd857 }),
    bits.length,
  )
  const debris = new T.InstancedMesh(
    metal ? new T.OctahedronGeometry(1) : new T.BoxGeometry(1, 1, 1),
    new T.MeshLambertMaterial({ color: metal ? 0xffffff : 0xa24322 }),
    pieces,
  )
  const object = new T.Object3D(),
    y = new T.Vector3(0, 1, 0),
    dir = new T.Vector3()
  const color = new T.Color()
  sparks.setColorAt(0, color)
  sparks.instanceColor!.setUsage(T.DynamicDrawUsage)
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  if (metal) {
    debris.setColorAt(0, color)
    debris.instanceColor!.setUsage(T.DynamicDrawUsage)
  }
  debris.instanceMatrix.setUsage(T.DynamicDrawUsage)
  sparks.frustumCulled = debris.frustumCulled = false
  parent.add(sparks, debris)
  return (t: number) => {
    debris.visible = t >= 0
    debris.count = sparks.count = 0
    const travel = metal ? (1 - Math.exp(-2.5 * t)) / 2.5 : t
    const heat = metal ? Math.exp(-9 * t) : 0
    for (let i = 0; i < (t < 0 ? 23 : bits.length); i++) {
      const b = bits[i]
      if (t < 0) {
        const u = (t * 3.71 + b.offset + 11) % 1
        object.position.set(
          0.08 + b.x * 0.026 * u,
          1.14 + 0.33 * u * (b.vy * 0.27 + 0.78) - 0.74 * u * u,
          0.074 + b.z * 0.024 * u,
        )
        object.scale.set(0.016, 0.079, 0.016).multiplyScalar((1 - u * 0.67) * b.size)
        dir.set(b.x * 0.026, 0.33 * (b.vy * 0.27 + 0.78) - 1.48 * u, b.z * 0.024).normalize()
        object.quaternion.setFromUnitVectors(y, dir)
      } else {
        if (t > b.life + 0.53) continue
        const solid = i < pieces
        const speed = solid ? 1.18 : 0.86
        const h = (metal ? 0.36 : 0.81) + speed * b.vy * t - 8 * t * t
        if (h < 0) continue
        const flight = solid ? travel : t
        object.position.set(b.x * flight, h, b.z * flight)
        if (solid) {
          const spin = b.spin * t * (metal ? 2.6 : 1)
          object.rotation.set(spin, b.offset * 6, spin * 0.75)
          if (metal) {
            object.scale.set(0.094, 0.19 + 0.12 * b.offset, 0.051).multiplyScalar(b.size)
            color.setHex(i % 3 === 0 ? 0xd2a04a : i % 3 === 1 ? 0x394856 : 0xb2c6d6)
            color.r += heat * 3
            color.g += heat * 0.64
            debris.setColorAt(debris.count, color)
          } else object.scale.set(0.153, 0.614, 0.062).multiplyScalar(b.size)
          object.updateMatrix()
          debris.setMatrixAt(debris.count++, object.matrix)
          continue
        }
        if (t > b.life) continue
        const f = 1 - t / b.life
        object.scale.set(0.041, 0.052 + 0.23 * f, 0.031).multiplyScalar((0.48 + 0.52 * f) * b.size)
        dir.set(b.x, b.vy * speed - 16 * t, b.z).normalize()
        object.quaternion.setFromUnitVectors(y, dir)
      }
      object.updateMatrix()
      sparks.setMatrixAt(sparks.count, object.matrix)
      sparks.setColorAt(
        sparks.count++,
        color.setRGB(1.81, t < 0 ? 1.16 : 0.35 + b.offset, 0.037 + b.offset * 0.26),
      )
    }
    sparks.instanceMatrix.needsUpdate = debris.instanceMatrix.needsUpdate = true
    if (debris.instanceColor) debris.instanceColor.needsUpdate = true
    if (sparks.instanceColor) sparks.instanceColor.needsUpdate = true
  }
}
function charge(scene: T.Scene, seed: number, grenade = false, cannon = false) {
  const root = new T.Group(),
    clock = { value: 0 }
  root.visible = false
  scene.add(root)
  const rng = random(seed)
  const radius = grenade ? blastRadius : barrelRadius
  const scale = radius / barrelRadius
  const updatePlumes = billows(root, clock, rng, scale, cannon)
  const spray = fragments(root, rng, grenade)
  const pulse = glow(root, 0.086, 1.177, 0.081, 1.4, 0xff872a, 0.91)
  const heat = glow(root, 0, 0.74, 0, 1.16, 0xff3812, 0.41)
  const snow = new T.PlaneGeometry(17, 17, 36, 36).rotateX(-Math.PI / 2)
  const wave = new T.Mesh(
    snow,
    new T.ShaderMaterial({
      uniforms: {
        clock,
        fuse: { value: tune.barrelFuse * 0.001 },
        radius: { value: radius },
      },
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 p;
    void main(){
      p=position.xz;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: ground,
    }),
  )
  wave.renderOrder = 2
  root.add(wave)
  return {
    root,
    id: -1,
    at: 0,
    cover: 0,
    place(id: number, v: Vec, at: number, cover: number) {
      this.at = at
      // Let a lit barrel follow accumulating snow without rebuilding the
      // whole warning mesh for a fraction of a centimetre each frame.
      if (this.id === id && Math.abs(cover - this.cover) < 0.005) return
      this.id = id
      this.cover = cover
      const height = elevation(v.x, v.z) + snowDepth(v.x, v.z, cover)
      root.position.set(v.x, height, v.z)
      const points = snow.attributes.position
      for (let i = 0; i < points.count; i++) {
        const x = v.x + points.getX(i), z = v.z + points.getZ(i)
        const base = elevation(x, z)
        const surface = cover ? Math.max(base, snowHeight(x, z)) + snowDepth(x, z, cover) : base
        points.setY(i, surface - height + 0.081)
      }
      points.needsUpdate = true
    },
    update(now: number, camera: T.Camera) {
      const t = (clock.value = (now - this.at) * (grenade ? 0.00135 : 0.001))
      root.visible = t < (cannon ? 4.34 : 2.62)
      if (!root.visible) {
        this.id = -1
        return
      }
      spray(t)
      updatePlumes(t, camera)
      const flame = 0.78 + 0.19 * Math.sin(58 * t) + 0.094 * Math.sin(78 * t)
      const light = Math.exp(-t * 5.31)
      const w = t < 0 ? flame * 1.171 : 8.74 * light + 2.82
      pulse.scale.set(w, w, 1)
      pulse.material.opacity = t < 0 ? 0.971 : 0.97 * light
      const size = t < 0 ? 1.81 * flame : 16.92 * scale
      heat.scale.set(size, size, 1)
      heat.material.opacity = t < 0 ? 0.44 : 1.43 * light
    },
  }
}

export function powder(scene: T.Scene) {
  const pool = [731, 3701, 1151, 5623].map((seed) => charge(scene, seed))
  const grenades = [charge(scene, 8329, true)]
  const impact = charge(scene, 3727, false, true)
  function reset() {
    for (const b of [...pool, ...grenades, impact]) {
      b.id = -1
      b.root.visible = false
    }
  }
  return {
    prepare(camera: T.Camera) {
      const b = pool[0]
      b.update(b.at + 150, camera)
      grenades[0].update(150, camera)
    },
    reset,
    update(s: World, now: number, camera: T.Camera) {
      // The shot is also in the room document. A dropped effects packet
      // must not leave the crew watching a cannonball disappear silently.
      const cover = snowCover(s, now)
      const shot = s.cannon?.shot
      const hit = shot?.impact
      if (hit && now >= hit.at && now - hit.at < 4340) impact.place(shot.id, hit, hit.at, cover)
      else if (!hit) {
        const blow = s.flashes.findLast((f) => f.kind === 'cannonHit')
        if (blow) impact.place(blow.id, blow, blow.at, cover)
      }
      if (impact.id >= 0) impact.update(now, camera)
      // A killing throw can win practice in the very same snapshot.
      if (!live(s) && s.drill !== 'won' && s.drill !== 'lost' && s.phase !== 'freedom')
        return reset()
      const slot = (id: number) => pool.find((b) => b.id === id) ?? pool.find((b) => b.id === -1)
      for (const b of s.barrels)
        if (b.explodeAt !== undefined) slot(b.id)?.place(b.id, b, b.explodeAt, cover)
      for (const f of s.flashes) {
        if (f.kind !== 'blast' || now - f.at >= 700) continue
        if (f.barrelId !== undefined) slot(f.barrelId)?.place(f.barrelId, f, f.at, cover)
        else {
          let burst = grenades.find((b) => b.id === f.id) ?? grenades.find((b) => b.id < 0)
          if (!burst) {
            burst = charge(scene, 8329 + grenades.length, true)
            grenades.push(burst)
          }
          burst.place(f.id, f, f.at, cover)
        }
      }
      for (const b of grenades) if (b.id >= 0) b.update(now, camera)
      for (const b of pool)
        if (b.id >= 0)
          b.update(s.barrels.some((v) => v.id === b.id) ? Math.min(b.at - 1, now) : now, camera)
    },
  }
}
