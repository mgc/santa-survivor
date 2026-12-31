import * as T from 'three'
import { cabinOffset, workshopOffset } from './game/outpost.ts'
import { flags, onYard } from './game/yard.ts'
import { elevation, mapCenter } from './game/terrain.ts'
import { snowSpace } from './snow-frame.ts'

// Keep the glow, the snow contact shading and the nearest-lantern lookup
// on the current set of posts when an existing room changes maps.
export let trailLamps: T.Vector3[]
onYard(() => {
  trailLamps = flags.map(
    ([x, z, yaw]) => new T.Vector3(x + 1.2 * Math.cos(yaw), elevation(x, z) + 2.3, z),
  )
})
export const lampReach = 4.5
export function trailLight() {
  const size = 64
  const data = new Float32Array(size * size * 4)
  for (let z = 0; z < size; z++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) * 144) / size + mapCenter.x - 72
      const v = ((z + 0.5) * 144) / size + mapCenter.z - 72
      const i = (z * size + x) * 4
      let nearest = Infinity
      for (const p of trailLamps) {
        const d = (u - p.x) ** 2 + (v - p.z) ** 2
        if (d >= nearest) continue
        nearest = d
        p.toArray(data, i)
      }
    }
  const map = new T.DataTexture(data, size, size, T.RGBAFormat, T.FloatType)
  map.needsUpdate = true
  return map
}

export const trailShader = /* glsl */ `
  ${snowSpace}
  uniform highp sampler2D trail;
  vec3 lanternRay(vec3 p){
    return texture2D(trail,snowUV(p.xz)).xyz-p;
  }
  float lanternPower(float d2){
    float falloff=max(0.,1.-d2/${lampReach ** 2});
    return falloff*falloff/(.58+d2);
  }
`

// Directional light field for the cabin, engine bay and porch. Combine
// stationary lights once, in yard coordinates. Dynamic parts, cloth and
// wood can all sample it without loops over the fixtures in their shaders.
const fixtures = [
  ...[-1.426, 1.989, 6.197, 10.46, 13.41].map((x) => [x + workshopOffset, 3.493, -4.231, 1.207]),
  [2.1 + workshopOffset, 2.7, -7.92, 1.33],
  [12.83 + workshopOffset, 2.7, -7.92, 1.33],
  [-13.29 + cabinOffset, 2.22, -3.53, 1.541],
  [-10.54 + cabinOffset, 2.22, -3.53, 1.541],
  [-15.176 + cabinOffset, 1.86, -3.83, 0.82],
  [13.47 + workshopOffset, 5.75, -2.48, 0.552],
]
const width = 128,
  height = 32,
  depth = 48
const spacing = 0.3
const origin = [-19.2, -0.3, -13.2]

function workshopLightField() {
  const pixels = new Uint8Array(width * height * depth * 4)
  let i = 0
  for (let z = 0; z < depth; z++)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const u = origin[0] + (x + 0.5) * spacing,
          v = origin[1] + (y + 0.5) * spacing,
          w = origin[2] + (z + 0.5) * spacing
        let energy = 0,
          dx = 0,
          dy = 0,
          dz = 0
        for (let j = 0; j < fixtures.length; j++) {
          const f = fixtures[j]
          const a = f[0] - u,
            b = f[1] - v,
            c = f[2] - w
          const d2 = a * a + b * b + c * c
          const light = f[3] / (0.521 + d2)
          const weight = light / Math.sqrt(0.082 + d2)
          energy += light
          dx += a * weight
          dy += b * weight
          dz += c * weight
        }
        // The mean direction's length decreases as light becomes more diffuse.
        const k = 127.5 / energy
        pixels[i++] = Math.round(127.5 + dx * k)
        pixels[i++] = Math.round(127.5 + dy * k)
        pixels[i++] = Math.round(127.5 + dz * k)
        pixels[i++] = Math.min(255, Math.round(255 * Math.sqrt(energy / 5)))
      }
  return pixels
}

// Workshop fixtures never move relative to the square. Reuse the bake,
// keeping texture lifetimes independent when replacing a scene.
let workshopLight: Uint8Array | undefined
export function lampLight() {
  workshopLight ??= workshopLightField()
  const field = new T.Data3DTexture(workshopLight, width, height, depth)
  field.minFilter = field.magFilter = T.LinearFilter
  field.needsUpdate = true
  return field
}
export const lampShader = /* glsl */ `
  uniform highp sampler3D firelight;
  uniform float lamps;
  vec4 lampAt(vec3 p){
    vec3 uv=(p-vec3(${origin.join(',')}))/vec3(${[width, height, depth].map((n) => n * spacing).join(',')});
    vec4 sampleLight=texture(firelight,uv);
    return vec4(mat3(viewMatrix)*(sampleLight.rgb*2.-1.),5.*sampleLight.a*sampleLight.a*lamps);
  }
`

export function yardLamps() {
  // x, y, z, diameter, brightness, group (cabin, eaves, garland).
  const bulbs = [
    [-13.286, 2.222, -3.48, 3.35, 0.95, 0],
    [-10.539, 2.222, -3.48, 3.35, 0.95, 0],
    [-15.17, 1.86, -3.89, 4.31, 0.57, 0],
    [-15.48, 4.67, -5.28, 3.46, 0.57, 0],
    [-8.89, 4.73, -7.4, 3.46, 0.57, 0],
    [13.485, 5.624, -2.247, 3.71, 0.63, 1],
    [15.99, 5.75, -7.4, 3.46, 0.57, 1],
    ...[-1.426, 1.989, 6.197, 10.463, 13.413].map((x) => [x, 3.493, -3.949, 3.19, 0.893, 1]),
  ]
  // Match the four swags over the workbench in art/outpost.py.
  const bows = [-3.08, 0.826, 4.73, 9.89, 15.08]
  for (let i = 1; i < bows.length; i++) {
    for (let j = 1; j <= 27; j += 3) {
      const t = j / 27
      bulbs.push([
        T.MathUtils.lerp(bows[i - 1], bows[i], t),
        4.254 - 0.268 * Math.sin(t * Math.PI),
        -2.872,
        0.958,
        0.571,
        2,
      ])
    }
  }
  for (const bulb of bulbs) bulb[0] += bulb[5] === 0 ? cabinOffset : workshopOffset
  return bulbs
}

// A soft halo on each fixture costs a single transparent draw. Depth still
// occludes every fragment. A cutaway removes the whole halo at its source.
export function lampHalos(
  scene: T.Scene,
  wall: T.Plane,
  daylight: { value: number },
  enabled = new T.Vector3(),
) {
  const bulbs = yardLamps()
  const cut = new T.Vector4()
  const time = { value: 0 }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { power: { value: enabled }, cut: { value: cut }, t: time, daylight },
    vertexShader: `
      uniform vec3 power;
      uniform vec4 cut;
      uniform float t,daylight;
      attribute vec2 bulb;
      varying vec2 p;
      varying float intensity;
      void main(){
        vec4 source=instanceMatrix[3];
        vec4 q=viewMatrix*source;
        float d=length(q.xyz);
        int group=int(bulb.y);
        float gain=power[group]*smoothstep(1.38,3.5,d)*(1.-smoothstep(35.,74.,d));
        if(group>0 && dot(cut,source)<-.1) gain=0.;
        if(gain<=0.){gl_Position=vec4(2.,2.,2.,1.);return;}
        p=position.xy*2.;
        intensity=bulb.x*gain*(1.366-.39*daylight)*(.985+.071*sin(t*6.+source.x*3.));
        q.xy+=position.xy*instanceMatrix[0].x;
        gl_Position=projectionMatrix*q;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying float intensity;
      void main(){
        float d=dot(p,p);
        float f=max(0.,1.-d);
        float glow=f*f/(1.+14.*d);
        gl_FragColor=vec4(1.,.538,.119,intensity*glow);
      }`,
  })
  const geo = new T.PlaneGeometry(1, 1)
  const profile = new T.InstancedBufferAttribute(new Float32Array(2 * bulbs.length), 2)
  geo.setAttribute('bulb', profile)
  const batch = new T.InstancedMesh(geo, material, bulbs.length)
  const transform = new T.Matrix4()
  bulbs.forEach(([x, y, z, d, gain, group], i) => {
    batch.setMatrixAt(i, transform.makeScale(d, d, d).setPosition(x, y, z))
    profile.setXY(i, gain, group)
  })
  scene.add(batch)
  return (t: number, level: number, cabin: boolean, eaves: boolean, garland: boolean) => {
    time.value = t
    enabled.set(Number(cabin), level * Number(eaves), level * Number(garland))
    cut.set(wall.normal.x, wall.normal.y, wall.normal.z, wall.constant)
  }
}
