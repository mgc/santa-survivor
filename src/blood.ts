import * as T from 'three'
import { snowFrame, snowSpace } from './snow-frame.ts'
import type { Spill } from './game/world.ts'
import { tune } from './game/rules.ts'
import { elevation, onDeck } from './game/terrain.ts'
import { random } from './models.ts'

const gravity = 14.5
const maxDrops = 132
type Droplet = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  size: number
  shade: number
  born: number
  duration: number
}

// Generate the fountain from one compact room event. A few coherent jets
// carry the larger drops in the direction of the blow. The mist fans out.
export function droplets([id, at, x, z, h, yaw, damage]: Spill, emit: (drop: Droplet) => void) {
  const rng = random(Math.imul(id, 49279))
  const power = Math.min(1, damage / 44)
  const count = Math.min(maxDrops, Math.round(91 + power * 41))
  const bottom = elevation(x * 0.01, z * 0.01) + h * 0.01
  for (let i = 0; i < count; i++) {
    const jet = i % 4
    const heavy = i < 16
    const scatter = i >= 56
    const direction =
      yaw * 0.01 + (scatter ? (rng() - 0.5) * 5.4 : (jet - 1.5) * 0.557 + (rng() - 0.5) * 0.249)
    const r = heavy
      ? 0.24 + rng() * 1.96
      : scatter
        ? 0.62 + rng() * 3.68
        : 1.14 + 0.725 * jet + 0.84 * rng()
    const vx = r * Math.sin(direction),
      vz = -r * Math.cos(direction)
    const vy = heavy
      ? rng() * 3.42 - 1.52
      : scatter
        ? rng() * 6.84 - 2.17
        : 3.77 + power * 1.02 - jet * 0.797 + rng() * 0.71
    const startX = x * 0.01 + (rng() - 0.5) * 0.27,
      startZ = z * 0.01 + (rng() - 0.5) * 0.27,
      y = bottom + 0.84 + 0.413 * rng()
    // Refine the positive root against the snow slope. The launch clock,
    // arc and final location are independent of the client's render rate.
    let duration = 0
    for (let j = 0; j < 3; j++) {
      const fall = y - elevation(startX + duration * vx, startZ + duration * vz)
      duration = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * gravity * fall))) / gravity
    }
    emit({
      x: startX,
      y,
      z: startZ,
      vx,
      vy,
      vz,
      duration: Math.max(0.05, duration),
      born: at + rng() * 61,
      size:
        (heavy ? 0.058 + 0.041 * rng() : scatter ? 0.016 + 0.028 * rng() : 0.024 + 0.035 * rng()) *
        (0.965 + 0.247 * power),
      shade: rng(),
    })
  }
}

// Render the spray as stretched droplets, then stamp the actual landing
// sites into the snow's existing track texture. No terrain decals to clip,
// sort, or accumulate. Only airborne droplets need work after the hit.
export function blood(scene: T.Scene, pass: T.Scene) {
  const spray = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshLambertMaterial({ emissive: 0x5e0010 }),
    maxDrops * 12,
  )
  // Set up the instanced colour attribute before the shader warm-up.
  spray.setColorAt(0, new T.Color())
  spray.instanceColor!.setUsage(T.DynamicDrawUsage)
  spray.count = 0
  spray.frustumCulled = false
  spray.instanceMatrix.setUsage(T.DynamicDrawUsage)
  scene.add(spray)

  // One batch also repaints a bounded history on rejoin or GPU restore.
  const quad = new T.PlaneGeometry(1, 1)
  const geo = new T.InstancedBufferGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute('position', quad.attributes.position)
  const coords = new T.InstancedBufferAttribute(
    new Float32Array(maxDrops * (tune.maxSpills + 12) * 4),
    4,
  )
  coords.setUsage(T.DynamicDrawUsage)
  geo.setAttribute('mark', coords)
  const stamps = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: T.CustomBlending,
      blendEquation: T.MaxEquation,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      uniforms: { mapCenter: snowFrame() },
      vertexShader: `
      ${snowSpace}
      attribute vec4 mark;
      varying vec2 q;
      varying float spin;
      void main(){
        q=position.xy*2.;
        float c=cos(mark.z),s=sin(mark.z);
        vec2 d=mat2(c,s,-s,c)*(position.xy*vec2(1.52,1.))*mark.w;
        spin=mark.x*4.91+mark.y*8.26;
        gl_Position=snowClip(mark.xy+d);
      }`,
      fragmentShader: `
      varying vec2 q;
      varying float spin;
      void main(){
        float a=atan(q.y,q.x);
        float r=length(q)+.073*sin(a*5.+spin)+.058*sin(a*7.-spin)+.049*sin(a*11.+spin);
        float blood=1.-smoothstep(.46,.91,r);
        gl_FragColor=vec4(0.,0.,blood,0.);
      }`,
    }),
  )
  stamps.frustumCulled = false
  stamps.visible = false
  pass.add(stamps)
  const color = new T.Color(),
    shape = new T.Object3D()
  const axis = new T.Vector3(0, 1, 0),
    direction = new T.Vector3()
  const active: Droplet[] = []
  let seen = 0
  function land(d: Droplet) {
    const x = d.x + d.duration * d.vx,
      z = d.z + d.duration * d.vz
    if (onDeck(x, z) || geo.instanceCount >= coords.count) return
    coords.setXYZW(
      geo.instanceCount++,
      x,
      z,
      Math.atan2(d.vz, d.vx),
      d.size * (4.41 + d.shade * 1.65),
    )
  }
  return {
    prepare() {
      spray.visible = stamps.visible = true
      spray.count = geo.instanceCount = 1
    },
    reset() {
      active.length = seen = spray.count = 0
      spray.visible = stamps.visible = false
    },
    update(log: Spill[], now: number) {
      geo.instanceCount = 0
      if ((log.at(-1)?.[0] ?? 0) > seen)
        for (const spill of log) {
          if (spill[0] <= seen) continue
          seen = spill[0]
          droplets(spill, (d) => {
            if ((now - d.born) * 0.001 >= d.duration || active.length >= spray.instanceMatrix.count)
              land(d)
            else active.push(d)
          })
        }
      spray.count = 0
      for (let i = active.length - 1; i >= 0; i--) {
        const d = active[i]
        const t = (now - d.born) * 0.001
        if (t < 0) continue
        if (t >= d.duration) {
          land(d)
          active[i] = active[active.length - 1]
          active.pop()
          continue
        }
        shape.position.set(d.x + t * d.vx, d.y + t * (d.vy - 0.5 * gravity * t), d.z + t * d.vz)
        direction.set(d.vx, d.vy - gravity * t, d.vz)
        const length = direction.length()
        shape.quaternion.setFromUnitVectors(axis, direction.normalize())
        const elongation = 1 + Math.min(3.3, 0.51 * length) * Math.exp(-t * 2.1)
        shape.scale.set(d.size * 0.79, d.size * elongation, d.size * 0.79)
        shape.updateMatrix()
        spray.setMatrixAt(spray.count, shape.matrix)
        spray.setColorAt(
          spray.count++,
          color.setRGB(0.38 + d.shade * 0.49, 0.002 + d.shade * 0.006, 0.009 + 0.012 * d.shade),
        )
      }
      spray.visible = !!spray.count
      if (spray.visible) {
        spray.instanceMatrix.needsUpdate = true
        spray.instanceColor!.needsUpdate = true
      }
      stamps.visible = geo.instanceCount > 0
      if (stamps.visible) {
        coords.clearUpdateRanges()
        coords.addUpdateRange(0, geo.instanceCount * 4)
        coords.needsUpdate = true
      }
      return stamps.visible
    },
  }
}
