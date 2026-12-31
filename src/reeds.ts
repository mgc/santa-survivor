import * as T from 'three'
import { pond, valley } from './game/terrain.ts'
import type { Elf } from './game/player.ts'

// A 16 m square centred on the fen. The colour and sun lists get compacted
// independently so this is indexed by rest position, never by instance id.
const n = 64
const density = 4
const reach = 0.91 * density
type Traveller = Pick<Elf, 'x' | 'z' | 'y' | 'vx' | 'vz' | 'on' | 'connected'>

export class ReedField {
  private data = new Uint8Array(n * n * 2).fill(128)
  private offset = new Float32Array(n * n * 2)
  private speed = new Float32Array(n * n * 2)
  private aim = new Float32Array(n * n * 2)
  private active = new Uint16Array(n * n)
  private queued = new Uint8Array(n * n)
  private count = 0
  readonly map = new T.DataTexture(this.data, n, n, T.RGFormat)

  constructor() {
    this.map.magFilter = this.map.minFilter = T.LinearFilter
    this.map.needsUpdate = true
  }

  clear() {
    if (!this.count) return
    this.offset.fill(0)
    this.speed.fill(0)
    this.data.fill(128)
    this.queued.fill(0)
    this.map.needsUpdate = true
    this.count = 0
  }

  private touch(p: Traveller) {
    if (!p.connected || p.on || p.y > 0.98) return
    const x = (p.x - pond.x) * density + (n - 1) / 2
    const z = (p.z - pond.z) * density + (n - 1) / 2
    if (x < -reach || x >= n + reach || z < -reach || z >= n + reach) return
    const pace = Math.hypot(p.vx, p.vz)
    const dx = p.vx / Math.max(2.5, pace)
    const dz = p.vz / Math.max(2.5, pace)
    const force = 1 - T.MathUtils.smoothstep(p.y, 0.29, 0.98)
    for (let j = Math.max(0, Math.ceil(z - reach)); j < n && j <= z + reach; j++)
      for (let i = Math.max(0, Math.ceil(x - reach)); i < n && i <= x + reach; i++) {
        const u = i - x,
          v = j - z
        const r2 = u * u + v * v
        if (r2 >= reach * reach) continue
        const k = j * n + i
        if (!this.queued[k]) {
          this.queued[k] = 1
          this.active[this.count++] = k
        }
        // Push across the path with a little forward drag. Once the body
        // has passed don't pull the stem backwards towards the heels.
        const scale = force * (1 - r2 / (reach * reach)) ** 2
        const side = 0.41 / Math.sqrt(0.61 + r2)
        const sweep = 0.229 - side * Math.min(0, u * dx + v * dz)
        this.aim[k * 2] += scale * (sweep * dx + side * u)
        this.aim[k * 2 + 1] += scale * (sweep * dz + side * v)
      }
  }

  update(people: Traveller[], dt: number) {
    for (const p of people) this.touch(p)
    if (!this.count) return
    // Exact damped spring for a fixed target over this frame. A first
    // overshoot, then a quiet stop, including at low or variable FPS.
    const damp = 9.8,
      freq = 14
    const decay = Math.exp(-damp * dt)
    const c = decay * Math.cos(freq * dt)
    const s = (decay * Math.sin(freq * dt)) / freq
    let pending = 0,
      changed = false
    for (let i = 0; i < this.count; i++) {
      const k = this.active[i]
      const size = this.aim[k * 2] ** 2 + this.aim[k * 2 + 1] ** 2
      const gain = size > 0.23 ? Math.sqrt(0.23 / size) : 1
      let awake = false
      for (let axis = 0; axis < 2; axis++) {
        const j = k * 2 + axis
        const target = this.aim[j] * gain
        const x = this.offset[j] - target,
          v = this.speed[j]
        this.offset[j] = target + x * (c + damp * s) + v * s
        this.speed[j] = v * (c - damp * s) - (freq * freq + damp * damp) * x * s
        this.aim[j] = 0
        if (Math.abs(this.offset[j]) + 0.06 * Math.abs(this.speed[j]) > 0.001) awake = true
        const byte = T.MathUtils.clamp(128 + Math.round(216 * this.offset[j]), 0, 255)
        if (this.data[j] !== byte) {
          this.data[j] = byte
          changed = true
        }
      }
      if (awake) this.active[pending++] = k
      else {
        this.queued[k] = 0
        this.offset[2 * k] = this.offset[2 * k + 1] = this.speed[2 * k] = this.speed[2 * k + 1] = 0
      }
    }
    this.count = pending
    if (changed) this.map.needsUpdate = true
  }
}

export const reedDepthKey = 'reed-depth'

export function reedMaterial(
  base: T.MeshLambertMaterial,
  field: ReedField,
  breeze: { value: T.Vector2 },
  depth = false,
) {
  const mat = depth ? new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }) : base.clone()
  mat.customProgramCacheKey = () => (depth ? reedDepthKey : 'painted-reeds')
  mat.onBeforeCompile = (shader, renderer) => {
    if (!depth) base.onBeforeCompile(shader, renderer)
    shader.uniforms.reedField = { value: field.map }
    shader.uniforms.breeze = breeze
    shader.uniforms.crossWind = { value: valley ? 0.96 * valley.snow.wind : 0.21 }
    shader.uniforms.reedOrigin = { value: new T.Vector2(pond.x, pond.z) }
    shader.vertexShader =
      `uniform sampler2D reedField;
       uniform vec2 breeze,reedOrigin;
       uniform float crossWind;
       vec2 sway(vec3 p) {
         vec2 world=(instanceMatrix*vec4(p,1.)).xz;
         vec2 uv=(world-reedOrigin)*${density / n}+.5;
         vec2 bend=vec2(0.);
         if(all(lessThan(abs(uv-.5),vec2(.5))))
           bend=(texture2D(reedField,uv).rg*255.-128.)/216.;
         float wave=dot(world,vec2(.84,-.5));
         bend+=breeze.y*vec2(.96+.78*sin(4.*breeze.x-wave),crossWind+.55*cos(7.*breeze.x+.65*wave));
         // Inverse yaw only. The instance scale already accounts for
         // longer stalks having more leverage at the tip.
         vec2 axis=normalize(instanceMatrix[0].xz);
         return vec2(dot(bend,axis),dot(bend,vec2(-axis.y,axis.x)));
       }\n` +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `
          #include <uv_vertex>
          float stem=max(0.,position.y-.053);
          vec2 bend=sway(position)*min(1.,stem*1.15);
        `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
          #include <beginnormal_vertex>
          objectNormal.y-=1.47*dot(bend,objectNormal.xz);
        `,
        )
        .replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          transformed.xz+=stem*bend;
          transformed.y-=stem*(1.-sqrt(max(.32,1.-dot(bend,bend))));
        `,
        )
  }
  return mat
}
